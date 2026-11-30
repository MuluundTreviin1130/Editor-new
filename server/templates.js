import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { closeBrace } from './projection.js';
import { projectKey, projectMetaDir } from './projects.js';
import { assertPathWithin, sanitizeSlug } from './security.js';

export const TEMPLATES = [
  { id: 'article', label: 'Standard-Artikel (1-spaltig, article)', docclass: '\\documentclass[11pt,a4paper,onecolumn]{article}', bibstyle: 'plain', columns: 1, installed: true, missing: [] },
  { id: 'article-twocol', label: 'Standard-Artikel (2-spaltig, article)', docclass: '\\documentclass[11pt,a4paper,twocolumn]{article}', bibstyle: 'plain', columns: 2, installed: true, missing: [] },
  { id: 'elsarticle', label: 'Elsevier (1-spaltig, elsarticle)', docclass: '\\documentclass[preprint,12pt,times,numbers]{elsarticle}', bibstyle: 'elsarticle-num', columns: 1, installed: true, missing: [] },
  { id: 'elsarticle-twocol', label: 'Elsevier (2-spaltig / 5p, elsarticle)', docclass: '\\documentclass[5p,times,numbers]{elsarticle}', bibstyle: 'elsarticle-num', columns: 2, installed: true, missing: [] },
  { id: 'IEEEtran', label: 'IEEE Transactions (2-spaltig, IEEEtran)', docclass: '\\documentclass[journal]{IEEEtran}', bibstyle: 'IEEEtran', columns: 2, installed: true, missing: [] },
  { id: 'acmart', label: 'ACM (2-spaltig, acmart)', docclass: '\\documentclass[sigconf]{acmart}', bibstyle: 'ACM-Reference-Format', columns: 2, installed: true, missing: [] },
  { id: 'svjour3', label: 'Springer (2-spaltig, svjour3)', docclass: '\\documentclass[twocolumn]{svjour3}', bibstyle: 'spbasic', columns: 2, installed: true, missing: [] },
  { id: 'revtex4-2', label: 'APS / Physical Review (2-spaltig, revtex4-2)', docclass: '\\documentclass[aps,reprint]{revtex4-2}', bibstyle: 'apsrev4-2', columns: 2, installed: true, missing: [] },
];

export function detectDocumentColumns(sourceText) {
  const src = String(sourceText || '');
  const m = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
  if (!m) return 1;
  const opts = (m[1] || '').split(',').map((o) => o.trim().toLowerCase()).filter(Boolean);
  const cls = m[2].trim();
  if (opts.includes('onecolumn')) return 1;
  if (opts.includes('twocolumn') || (cls === 'elsarticle' && opts.includes('5p'))) return 2;
  if (cls === 'IEEEtran' && !opts.includes('onecolumn')) return 2;
  if (cls === 'revtex4-2' && opts.includes('reprint')) return 2;
  if (cls === 'acmart' && opts.includes('sigconf')) return 2;
  if (/\\begin\{multicols\}\s*\{2\}/.test(src)) return 2;
  return 1;
}

export function setDocumentColumns(sourceText, targetCols = 1) {
  const cols = Number(targetCols) === 2 ? 2 : 1;
  const src = String(sourceText || '');
  const m = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
  if (!m) {
    const header = cols === 2 ? '\\documentclass[11pt,a4paper,twocolumn]{article}\n' : '\\documentclass[11pt,a4paper,onecolumn]{article}\n';
    return { text: header + src, columns: cols, changed: true };
  }
  const cls = m[2].trim();
  let opts = (m[1] || '').split(',').map((o) => o.trim()).filter(Boolean);

  if (cls === 'elsarticle') {
    if (cols === 2) {
      opts = opts.filter((o) => !/^(?:preprint|1p|3p|5p|onecolumn|twocolumn)$/i.test(o));
      opts.unshift('5p');
    } else {
      opts = opts.filter((o) => !/^(?:5p|twocolumn|onecolumn)$/i.test(o));
      if (!opts.some((o) => /^(?:preprint|1p|3p)$/i.test(o))) {
        opts.unshift('preprint');
      }
    }
  } else if (cls === 'IEEEtran') {
    opts = opts.filter((o) => !/^(?:onecolumn|twocolumn)$/i.test(o));
    if (cols === 1) opts.push('onecolumn');
  } else if (cls === 'revtex4-2') {
    opts = opts.filter((o) => !/^(?:reprint|preprint|onecolumn|twocolumn)$/i.test(o));
    opts.push(cols === 2 ? 'reprint' : 'preprint');
  } else if (cls === 'acmart') {
    opts = opts.filter((o) => !/^(?:sigconf|manuscript|onecolumn|twocolumn)$/i.test(o));
    opts.push(cols === 2 ? 'sigconf' : 'manuscript');
  } else {
    opts = opts.filter((o) => !/^(?:onecolumn|twocolumn)$/i.test(o));
    if (cols === 2) opts.push('twocolumn');
    else opts.push('onecolumn');
  }

  const nextClass = opts.length ? `\\documentclass[${opts.join(',')}]{${cls}}` : `\\documentclass{${cls}}`;
  const nextText = src.slice(0, m.index) + nextClass + src.slice(m.index + m[0].length);
  return {
    text: nextText,
    columns: detectDocumentColumns(nextText),
    changed: nextText !== src,
  };
}

const customTemplates = new Map();
const templatePreviewState = new Map();

function backupFile(sourcePath) {
  return path.join(projectMetaDir(sourcePath), 'template-backup.tex');
}

function hasBackup(sourcePath) {
  return fs.existsSync(backupFile(sourcePath));
}

function customTemplatesDir(sourcePath) {
  return path.join(projectMetaDir(sourcePath), 'templates');
}

function loadCustomTemplates(sourcePath) {
  const dir = customTemplatesDir(sourcePath);
  if (!fs.existsSync(dir)) return [];
  const items = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, entry.name, 'template.json'), 'utf8'));
      if (meta?.id) items.push(meta);
    } catch {
      // ignore
    }
  }
  return items;
}

export function listTemplates(sourcePath) {
  const customs = loadCustomTemplates(sourcePath);
  for (const c of customs) customTemplates.set(c.id, c);
  return {
    templates: [...TEMPLATES, ...customs],
    backup: hasBackup(sourcePath),
  };
}

export function applyTemplate(sourcePath, text, templateId) {
  const all = [...TEMPLATES, ...loadCustomTemplates(sourcePath)];
  const tpl = all.find((t) => t.id === templateId) || customTemplates.get(templateId);
  if (!tpl) throw new Error('Unbekannte Vorlage.');
  const src = String(text || '');

  const bFile = backupFile(sourcePath);
  if (!fs.existsSync(bFile)) {
    fs.mkdirSync(path.dirname(bFile), { recursive: true });
    fs.writeFileSync(bFile, src, 'utf8');
  }

  let next = src;
  const docMatch = /\\documentclass(?:\[[^\]]*\])?\s*\{/.exec(next);
  if (docMatch) {
    const open = docMatch.index + docMatch[0].length - 1;
    const close = closeBrace(next, open);
    if (close > open) {
      next = next.slice(0, docMatch.index) + tpl.docclass + next.slice(close);
    }
  } else {
    next = `${tpl.docclass}\n${next}`;
  }

  if (tpl.bibstyle && /\\bibliographystyle\s*\{[^}]*\}/.test(next)) {
    next = next.replace(/\\bibliographystyle\s*\{[^}]*\}/, `\\bibliographystyle{${tpl.bibstyle}}`);
  }

  const copied = [];
  if (tpl.filesDir && fs.existsSync(tpl.filesDir)) {
    const targetDir = path.dirname(sourcePath);
    for (const file of fs.readdirSync(tpl.filesDir)) {
      if (!/\.(cls|sty|bst)$/i.test(file)) continue;
      fs.copyFileSync(path.join(tpl.filesDir, file), path.join(targetDir, file));
      copied.push(file);
    }
  }

  return {
    text: next,
    copied,
    backup: true,
  };
}

export function resetTemplate(sourcePath) {
  const bFile = backupFile(sourcePath);
  if (!fs.existsSync(bFile)) {
    throw new Error('Für dieses Manuskript liegt keine Sicherung vor.');
  }
  const backup = fs.readFileSync(bFile, 'utf8');
  fs.unlinkSync(bFile);
  return { text: backup, restored: true };
}

export async function importTemplateBundle(sourcePath, { filename, base64 }) {
  const cleanName = String(filename || '').trim();
  const ext = path.extname(cleanName).toLowerCase();
  if (!['.zip', '.cls', '.tex'].includes(ext)) {
    throw new Error('Bitte eine .zip-, .cls- oder .tex-Vorlage auswählen.');
  }
  const buf = Buffer.from(String(base64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
  if (!buf.length || buf.length > 20 * 1024 * 1024) {
    throw new Error('Vorlagendatei ungültig oder größer als 20 MB.');
  }

  const id = sanitizeSlug(path.basename(cleanName, ext), 'custom-tpl');
  const tplDir = path.join(customTemplatesDir(sourcePath), id);
  fs.mkdirSync(tplDir, { recursive: true });

  let fileCount = 0;
  let docclassName = id;
  let docclassLine = `\\documentclass[11pt,a4paper]{${id}}`;

  if (ext === '.zip') {
    const zip = await JSZip.loadAsync(buf);
    for (const [entryName, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const cleanEntry = entryName.replace(/\\/g, '/').replace(/^\/+/, '');
      if (!cleanEntry || cleanEntry.includes('..')) continue;
      const entryExt = path.extname(cleanEntry).toLowerCase();
      if (!['.cls', '.sty', '.bst', '.tex'].includes(entryExt)) continue;
      const dest = assertPathWithin(tplDir, path.join(tplDir, path.basename(cleanEntry)));
      const content = await entry.async('nodebuffer');
      fs.writeFileSync(dest, content);
      fileCount++;
      if (entryExt === '.cls') {
        docclassName = path.basename(cleanEntry, '.cls');
        docclassLine = `\\documentclass{${docclassName}}`;
      } else if (entryExt === '.tex') {
        const texStr = content.toString('utf8');
        const m = /\\documentclass(?:\[[^\]]*\])?\s*\{[^}]+\}/.exec(texStr);
        if (m) docclassLine = m[0];
      }
    }
  } else {
    const dest = assertPathWithin(tplDir, path.join(tplDir, path.basename(cleanName)));
    fs.writeFileSync(dest, buf);
    fileCount = 1;
    if (ext === '.tex') {
      const m = /\\documentclass(?:\[[^\]]*\])?\s*\{[^}]+\}/.exec(buf.toString('utf8'));
      if (m) docclassLine = m[0];
    } else {
      docclassLine = `\\documentclass{${path.basename(cleanName, '.cls')}}`;
    }
  }

  const meta = {
    id,
    label: `${path.basename(cleanName, ext)} (Import)`,
    docclass: docclassLine,
    bibstyle: 'plain',
    installed: true,
    missing: [],
    filesDir: tplDir,
  };
  fs.writeFileSync(path.join(tplDir, 'template.json'), JSON.stringify(meta, null, 2), 'utf8');
  customTemplates.set(id, meta);
  return { ok: true, id, label: meta.label, files: fileCount };
}

export function createTemplatePreview(sourcePath, text, templateId) {
  const tpl = [...TEMPLATES, ...loadCustomTemplates(sourcePath)].find((t) => t.id === templateId) || TEMPLATES[0];
  const token = crypto.createHash('sha256').update(`${projectKey(sourcePath)}:${tpl.id}:${Date.now()}`).digest('hex').slice(0, 16);
  templatePreviewState.set(token, { template: tpl.id, title: tpl.label, text });
  return {
    token,
    title: tpl.label,
    template: tpl.id,
  };
}
