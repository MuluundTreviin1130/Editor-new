import fs from 'node:fs';
import path from 'node:path';
import { getSecret, saveSecret } from './services.js';
import { findBibPath } from './projects.js';
import { decodeLatexAccents } from './references.js';

function zenodoBaseUrl(sandbox) {
  const useSandbox =
    sandbox === true ||
    sandbox === 'true' ||
    sandbox === '1' ||
    (sandbox === undefined && String(getSecret('zenodo_sandbox') || '').toLowerCase() === 'true');
  return useSandbox ? 'https://sandbox.zenodo.org' : 'https://zenodo.org';
}

function isSandboxActive(sandbox) {
  if (sandbox !== undefined) {
    return sandbox === true || sandbox === 'true' || sandbox === '1';
  }
  return String(getSecret('zenodo_sandbox') || '').toLowerCase() === 'true';
}

export function getZenodoStatus() {
  const token = getSecret('zenodo_token');
  const sandbox = isSandboxActive();
  return {
    connected: Boolean(token),
    sandbox,
    baseUrl: zenodoBaseUrl(sandbox),
    modeLabel: sandbox ? 'Zenodo Sandbox' : 'Zenodo (Live · DOI)',
  };
}

export async function connectZenodo({ token, sandbox = false } = {}) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) throw new Error('Bitte ein Zenodo Personal Access Token eingeben.');
  const useSandbox = Boolean(sandbox);
  const base = zenodoBaseUrl(useSandbox);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${base}/api/deposit/depositions?size=1`, {
      headers: {
        Authorization: `Bearer ${cleanToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `Zenodo-Token ungültig oder fehlende Berechtigung (deposit:write / deposit:actions) für ${useSandbox ? 'sandbox.zenodo.org' : 'zenodo.org'}.`
      );
    }
    if (!res.ok) {
      throw new Error(`Zenodo-Verbindung fehlgeschlagen (HTTP ${res.status}).`);
    }
    saveSecret('zenodo_token', cleanToken);
    saveSecret('zenodo_sandbox', useSandbox ? 'true' : 'false');
    return {
      ok: true,
      connected: true,
      sandbox: useSandbox,
      baseUrl: base,
      message: `Mit ${useSandbox ? 'Zenodo Sandbox' : 'Zenodo'} verbunden.`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function disconnectZenodo() {
  saveSecret('zenodo_token', '');
  saveSecret('zenodo_sandbox', '');
  return { ok: true, connected: false };
}

export async function listZenodoDepositions(limit = 10) {
  const token = getSecret('zenodo_token');
  if (!token) throw new Error('Zenodo ist nicht verbunden.');
  const base = zenodoBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${base}/api/deposit/depositions?size=${Math.max(1, Math.min(25, Number(limit) || 10))}&sort=mostrecent`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Zenodo-Abfrage fehlgeschlagen (HTTP ${res.status}).`);
    const list = await res.json();
    return (Array.isArray(list) ? list : []).map((d) => ({
      id: d.id,
      title: d.metadata?.title || d.title || `Deposition #${d.id}`,
      state: d.state || 'unsubmitted',
      submitted: Boolean(d.submitted),
      doi: d.doi || d.metadata?.prereserve_doi?.doi || '',
      htmlUrl: d.links?.html || `${base}/deposit/${d.id}`,
      modified: d.modified || d.created || '',
      uploadType: d.metadata?.upload_type || 'publication',
    }));
  } finally {
    clearTimeout(timer);
  }
}

function extractBalancedCommandArgs(src, cmdName) {
  const results = [];
  const re = new RegExp(`\\\\${cmdName}(?:\\[[^\\]]*\\])?\\{`, 'g');
  let m;
  while ((m = re.exec(src)) !== null) {
    let i = m.index + m[0].length;
    let depth = 1;
    while (i < src.length && depth > 0) {
      if (src[i] === '\\' && (src[i + 1] === '{' || src[i + 1] === '}')) {
        i += 2;
        continue;
      }
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    if (depth === 0) {
      results.push(src.slice(m.index + m[0].length, i - 1));
      re.lastIndex = i;
    }
  }
  return results;
}

export function extractManuscriptZenodoFields(latex = '', overrides = {}) {
  const src = String(latex || '');
  const titleArgs = extractBalancedCommandArgs(src, 'title');
  const absM = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/.exec(src);
  const kwM = /\\begin\{keyword\}([\s\S]*?)\\end\{keyword\}|\\keywords\{([\s\S]*?)\}|\\begin\{IEEEkeywords\}([\s\S]*?)\\end\{IEEEkeywords\}/.exec(src);

  const clean = (s) =>
    decodeLatexAccents(
      String(s || '')
        .replace(/\\corref\{[^}]*\}|\\fnref\{[^}]*\}|\\thanks\{[^}]*\}/g, '')
        .replace(/\\(?:textbf|textit|emph)\{([^{}]*)\}/g, '$1')
        .replace(/\\cite[a-zA-Z]*\*?(?:\[[^\]]*\])*\{[^{}]*\}/g, '')
        .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ')
        .replace(/[{}]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    );

  const title = String(overrides.title || '').trim() || clean(titleArgs[0]) || 'Research Manuscript';
  const description = String(overrides.description || '').trim() || clean(absM?.[1]) || 'Scientific manuscript archived via 4writing.';
  const rawKw = kwM?.[1] || kwM?.[2] || kwM?.[3] || '';
  const keywords = (Array.isArray(overrides.keywords) && overrides.keywords.length
    ? overrides.keywords
    : rawKw
        .replace(/\\sep/g, ',')
        .split(/[,;\n]+/)
        .map((k) => clean(k))
        .filter(Boolean)
  ).slice(0, 15);

  const creators = [];
  for (const rawAuthor of extractBalancedCommandArgs(src, 'author')) {
    const name = clean(rawAuthor);
    if (name) creators.push({ name });
  }
  if (!creators.length) creators.push({ name: 'Author' });

  const uploadType = ['publication', 'dataset', 'software', 'poster', 'presentation', 'other'].includes(overrides.uploadType)
    ? overrides.uploadType
    : 'publication';

  return {
    title,
    description,
    creators,
    keywords,
    uploadType,
    license: String(overrides.license || 'cc-by-4.0'),
    publicationType: String(overrides.publicationType || 'preprint'),
  };
}

export function buildZenodoMetadata({ latex = '', overrides = {} } = {}) {
  const f = extractManuscriptZenodoFields(latex, overrides);
  const zenodoJson = {
    title: f.title,
    upload_type: f.uploadType,
    ...(f.uploadType === 'publication' ? { publication_type: f.publicationType } : {}),
    description: f.description,
    creators: f.creators,
    keywords: f.keywords,
    access_right: 'open',
    license: f.license,
    prereserve_doi: true,
  };

  const authorLines = f.creators
    .map((c) => {
      const parts = c.name.trim().split(/\s+/);
      if (parts.length >= 2) {
        const family = parts[parts.length - 1];
        const given = parts.slice(0, -1).join(' ');
        return `  - family-names: "${family.replace(/"/g, '\\"')}"\n    given-names: "${given.replace(/"/g, '\\"')}"`;
      }
      return `  - name: "${c.name.replace(/"/g, '\\"')}"`;
    })
    .join('\n');

  const kwLines = f.keywords.length
    ? `keywords:\n${f.keywords.map((k) => `  - "${k.replace(/"/g, '\\"')}"`).join('\n')}\n`
    : '';

  const citationCff = [
    'cff-version: 1.2.0',
    'message: "If you use this manuscript, dataset, or code, please cite it as below."',
    `title: "${f.title.replace(/"/g, '\\"')}"`,
    'authors:',
    authorLines,
    `date-released: "${new Date().toISOString().slice(0, 10)}"`,
    `license: "${f.license.toUpperCase()}"`,
    kwLines.trimEnd(),
  ]
    .filter(Boolean)
    .join('\n') + '\n';

  return {
    fields: f,
    zenodoJson,
    citationCff,
  };
}

export async function pushManuscriptToZenodo({
  sourcePath = '',
  latex = '',
  bibText = '',
  siLatex = '',
  title = '',
  description = '',
  uploadType = 'publication',
  depositionId = '',
  sandbox,
} = {}) {
  const token = getSecret('zenodo_token');
  if (!token) throw new Error('Zenodo ist nicht verbunden. Bitte unter Verbindungen ein Zenodo Access Token eintragen.');
  const useSandbox = isSandboxActive(sandbox);
  const base = zenodoBaseUrl(useSandbox);
  const headers = { Authorization: `Bearer ${token}` };

  const metaPack = buildZenodoMetadata({
    latex,
    overrides: { title, description, uploadType },
  });

  // 1. Create or load draft deposition
  let dep;
  if (depositionId) {
    const r = await fetch(`${base}/api/deposit/depositions/${encodeURIComponent(depositionId)}`, {
      headers: { ...headers, Accept: 'application/json' },
    });
    if (!r.ok) throw new Error(`Zenodo-Deposition #${depositionId} konnte nicht geladen werden (HTTP ${r.status}).`);
    dep = await r.json();
  } else {
    const r = await fetch(`${base}/api/deposit/depositions`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ metadata: metaPack.zenodoJson }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      throw new Error(d?.message || `Zenodo-Deposition konnte nicht erstellt werden (HTTP ${r.status}).`);
    }
    dep = d;
  }

  // Update metadata if reusing an existing draft
  if (depositionId && dep?.id) {
    await fetch(`${base}/api/deposit/depositions/${dep.id}`, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ metadata: metaPack.zenodoJson }),
    });
  }

  // 2. Upload manuscript files into the deposition bucket
  const bucketUrl = dep?.links?.bucket;
  const filesToUpload = [
    { name: 'manuscript.tex', content: String(latex || '') },
    { name: '.zenodo.json', content: JSON.stringify(metaPack.zenodoJson, null, 2) },
    { name: 'CITATION.cff', content: metaPack.citationCff },
  ];

  let resolvedBib = bibText;
  if (!resolvedBib && sourcePath) {
    const bibPath = findBibPath(sourcePath);
    if (bibPath && fs.existsSync(bibPath)) {
      resolvedBib = fs.readFileSync(bibPath, 'utf8');
    }
  }
  if (resolvedBib && resolvedBib.trim()) {
    filesToUpload.push({ name: 'references.bib', content: resolvedBib });
  }

  let resolvedSi = siLatex;
  if (!resolvedSi && sourcePath) {
    const siPath = path.join(path.dirname(sourcePath), 'supplementary.tex');
    if (fs.existsSync(siPath)) resolvedSi = fs.readFileSync(siPath, 'utf8');
  }
  if (resolvedSi && resolvedSi.trim()) {
    filesToUpload.push({ name: 'supplementary.tex', content: resolvedSi });
  }

  const uploadedFiles = [];
  for (const file of filesToUpload) {
    if (bucketUrl) {
      const up = await fetch(`${bucketUrl}/${encodeURIComponent(file.name)}`, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/octet-stream' },
        body: Buffer.from(file.content, 'utf8'),
      });
      if (!up.ok) throw new Error(`Datei-Upload ${file.name} zu Zenodo fehlgeschlagen (HTTP ${up.status}).`);
      uploadedFiles.push(file.name);
    } else if (dep?.id) {
      const form = new FormData();
      form.append('name', file.name);
      form.append('file', new Blob([file.content], { type: 'text/plain' }), file.name);
      const up = await fetch(`${base}/api/deposit/depositions/${dep.id}/files`, {
        method: 'POST',
        headers,
        body: form,
      });
      if (!up.ok) throw new Error(`Datei-Upload ${file.name} zu Zenodo fehlgeschlagen (HTTP ${up.status}).`);
      uploadedFiles.push(file.name);
    }
  }

  const reservedDoi = dep?.metadata?.prereserve_doi?.doi || dep?.doi || '';
  const editUrl = dep?.links?.html || `${base}/deposit/${dep?.id}`;

  return {
    ok: true,
    depositionId: dep?.id,
    doi: reservedDoi,
    editUrl,
    sandbox: useSandbox,
    uploadedFiles,
    title: metaPack.fields.title,
    message: reservedDoi
      ? `Zenodo-Entwurf erstellt · Reservierte DOI: ${reservedDoi}`
      : `Zenodo-Entwurf #${dep?.id} mit ${uploadedFiles.length} Dateien hochgeladen.`,
  };
}
