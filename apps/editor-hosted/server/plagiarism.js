import fs from 'node:fs';
import path from 'node:path';
import { validateServiceUrl } from './security.js';
import { getSecret } from './services.js';
import { PROJECTS_ROOT } from './projects.js';

const USER_AGENT = 'ManuskriptEditor/2.0 (academic-similarity-checker; mailto:support@manuskript.local)';

const TURNITIN_HOST_PATTERNS = [
  /(?:^|\.)turnitin\.com$/i,
  /(?:^|\.)turnitinuk\.com$/i,
  /(?:^|\.)ithenticate\.com$/i,
  /(?:^|\.)turnitincore\.com$/i,
];

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'can', 'will', 'their', 'they', 'them', 'been', 'also', 'into', 'than', 'then',
  'when', 'where', 'which', 'while', 'such', 'more', 'most', 'very', 'only', 'over', 'under',
  'between', 'through', 'during', 'about', 'after', 'before', 'these', 'those', 'there', 'here',
  'der', 'die', 'das', 'und', 'für', 'mit', 'von', 'den', 'dem', 'des', 'ein', 'eine', 'einer',
  'eines', 'einem', 'einen', 'ist', 'sind', 'war', 'waren', 'wird', 'werden', 'wurde', 'wurden',
  'hat', 'haben', 'nicht', 'auch', 'als', 'auf', 'aus', 'bei', 'bis', 'durch', 'nach', 'oder',
  'sich', 'über', 'unter', 'wie', 'zur', 'zum', 'sowie', 'diese', 'dieser', 'dieses', 'jedoch',
]);

export function validateTurnitinTenantUrl(rawUrl, { allowLoopbackForTest = false } = {}) {
  const safe = validateServiceUrl(rawUrl, {
    httpsOnly: !allowLoopbackForTest,
    allowLoopback: allowLoopbackForTest,
  });
  const parsed = new URL(safe);
  const host = parsed.hostname.toLowerCase();
  if (allowLoopbackForTest && (host === '127.0.0.1' || host === 'localhost')) {
    return safe.replace(/\/api(?:\/v1)?$/i, '').replace(/\/+$/, '');
  }
  const allowed = TURNITIN_HOST_PATTERNS.some((re) => re.test(host));
  if (!allowed) {
    throw new Error(
      'Die Turnitin-/iThenticate-Adresse muss auf eine offizielle Domain (*.turnitin.com, *.turnitinuk.com, *.ithenticate.com oder *.turnitincore.com) zeigen.'
    );
  }
  return `${parsed.origin}${parsed.pathname}`.replace(/\/api(?:\/v1)?\/?$/i, '').replace(/\/+$/, '');
}

export function isTurnitinConfigured() {
  return Boolean(getSecret('turnitin_url') && getSecret('turnitin_key'));
}

export function getTurnitinConfig({ allowLoopbackForTest = false } = {}) {
  const rawUrl = getSecret('turnitin_url');
  const apiKey = getSecret('turnitin_key');
  const integrationName = getSecret('turnitin_integration_name') || 'Manuskript-Editor';
  if (!rawUrl || !apiKey) return null;
  const baseUrl = validateTurnitinTenantUrl(rawUrl, { allowLoopbackForTest });
  return { baseUrl, apiKey, integrationName };
}

function turnitinHeaders(cfg, extra = {}) {
  return {
    Authorization: `Bearer ${cfg.apiKey}`,
    'X-Turnitin-Integration-Name': cfg.integrationName || 'Manuskript-Editor',
    'X-Turnitin-Integration-Version': '2.0.0',
    Accept: 'application/json',
    ...extra,
  };
}

function assertValidSubmissionId(id) {
  const clean = String(id || '').trim();
  if (!/^[A-Za-z0-9_-]{4,128}$/.test(clean)) {
    throw new Error('Ungültige Turnitin Submission-ID.');
  }
  return clean;
}

async function timedFetch(url, options = {}, timeoutMs = 8000, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ---------------- LaTeX-aware Prose Extraction & Fingerprinting ----------------

export function stripLatexToPlainProse(raw) {
  let text = String(raw || '');
  const beginDoc = text.indexOf('\\begin{document}');
  if (beginDoc >= 0) {
    text = text.slice(beginDoc + '\\begin{document}'.length);
  }
  const endDoc = text.indexOf('\\end{document}');
  if (endDoc >= 0) {
    text = text.slice(0, endDoc);
  }
  return text
    .replace(/(^|[^\\])%[^\n]*/g, '$1 ')
    .replace(/\\begin\{(?:equation|align|gather|multline|eqnarray|lstlisting|verbatim|tikzpicture|table|tabular|tabularx|bibliography)\*?\}[\s\S]*?\\end\{(?:equation|align|gather|multline|eqnarray|lstlisting|verbatim|tikzpicture|table|tabular|tabularx|bibliography)\*?\}/gi, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/\\(?:cite[a-z]*|ref|eqref|autoref|pageref|label|bibliography|bibliographystyle|usepackage|documentclass|includegraphics|input|include)\*?(?:\[[^\]]*\])*\{[^{}]*\}/g, ' ')
    .replace(/\\(?:section|subsection|subsubsection|paragraph|chapter|title|author|caption|textbf|textit|emph|underline|texttt)\*?(?:\[[^\]]*\])*\{([^{}]*)\}/g, ' $1 ')
    .replace(/\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/[{}~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractManuscriptSentences(sourceText) {
  const src = String(sourceText || '');
  const docStart = src.indexOf('\\begin{document}');
  const bodyOffset = docStart >= 0 ? docStart + '\\begin{document}'.length : 0;
  const docEnd = src.indexOf('\\end{document}');
  const bodyEnd = docEnd > bodyOffset ? docEnd : src.length;
  const body = src.slice(bodyOffset, bodyEnd);

  // Blank out comments and non-prose environments while preserving exact string length/offsets
  const maskRegion = (input, regex) =>
    input.replace(regex, (m) => ' '.repeat(m.length));

  let masked = body;
  masked = maskRegion(masked, /%[^\n]*/g);
  masked = maskRegion(
    masked,
    /\\begin\{(?:equation|align|gather|multline|eqnarray|lstlisting|verbatim|tikzpicture|tabular|tabularx)\*?\}[\s\S]*?\\end\{(?:equation|align|gather|multline|eqnarray|lstlisting|verbatim|tikzpicture|tabular|tabularx)\*?\}/gi
  );

  const sentences = [];
  let cursor = 0;
  const splitter = /(?<=[.!?])(?:\s+|\n+)|\n{2,}/g;
  const pushChunk = (relStart, relEnd) => {
    const rawSlice = body.slice(relStart, relEnd);
    const trimmed = rawSlice.trim();
    if (trimmed.length < 45) return;
    if (/^\\(?:section|subsection|subsubsection|begin|end|caption|label|bibliography|maketitle|tableofcontents)/i.test(trimmed)) {
      return;
    }
    const clean = stripLatexToPlainProse(trimmed);
    const words = tokenizeWords(clean);
    if (words.length < 9) return;
    const leadingWs = rawSlice.length - rawSlice.trimStart().length;
    const start = bodyOffset + relStart + leadingWs;
    const end = start + trimmed.length;
    const hasCitation = /\\cite[a-zA-Z]*\*?(?:\[[^\]]*\])*\{[^}]+\}|\([A-Z][A-Za-z-]+(?:\s+et\s+al\.?)?,?\s*\d{4}\)|\[\d+(?:,\s*\d+)*\]/.test(trimmed);
    const isQuoted = /(?:``[^']+''|"[^"]{12,}"|„[^“]{12,}“)/.test(trimmed);
    sentences.push({
      start,
      end,
      raw: trimmed,
      clean,
      words,
      hasCitation,
      isQuoted,
    });
  };

  let m;
  while ((m = splitter.exec(masked)) !== null) {
    pushChunk(cursor, m.index);
    cursor = m.index + m[0].length;
  }
  pushChunk(cursor, masked.length);
  return sentences;
}

export function tokenizeWords(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9äöüß]+/gi, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

export function buildShingles(words, n = 4) {
  const out = new Set();
  if (!Array.isArray(words) || words.length < n) return out;
  for (let i = 0; i <= words.length - n; i++) {
    out.add(words.slice(i, i + n).join(' '));
  }
  return out;
}

export function longestContiguousWordRun(wordsA, wordsB) {
  if (!wordsA.length || !wordsB.length) return { length: 0, startA: 0, startB: 0 };
  const positions = new Map();
  for (let j = 0; j < wordsB.length; j++) {
    const w = wordsB[j];
    if (!positions.has(w)) positions.set(w, []);
    positions.get(w).push(j);
  }
  let bestLen = 0;
  let bestA = 0;
  let bestB = 0;
  for (let i = 0; i < wordsA.length; i++) {
    const hits = positions.get(wordsA[i]);
    if (!hits) continue;
    for (const j of hits) {
      let k = 1;
      while (i + k < wordsA.length && j + k < wordsB.length && wordsA[i + k] === wordsB[j + k]) {
        k++;
      }
      if (k > bestLen) {
        bestLen = k;
        bestA = i;
        bestB = j;
      }
    }
  }
  return { length: bestLen, startA: bestA, startB: bestB };
}

export function computeTextOverlap(wordsA, wordsB) {
  if (!wordsA.length || !wordsB.length) {
    return { similarityPercent: 0, containment4: 0, containment3: 0, jaccard: 0, contiguousWords: 0, matchedWords: '' };
  }
  const s4A = buildShingles(wordsA, 4);
  const s4B = buildShingles(wordsB, 4);
  let overlap4 = 0;
  for (const sh of s4A) if (s4B.has(sh)) overlap4++;
  const containment4 = s4A.size ? overlap4 / s4A.size : 0;

  const s3A = buildShingles(wordsA, 3);
  const s3B = buildShingles(wordsB, 3);
  let overlap3 = 0;
  for (const sh of s3A) if (s3B.has(sh)) overlap3++;
  const containment3 = s3A.size ? overlap3 / s3A.size : 0;

  const contentA = new Set(wordsA.filter((w) => w.length >= 4 && !STOPWORDS.has(w)));
  const contentB = new Set(wordsB.filter((w) => w.length >= 4 && !STOPWORDS.has(w)));
  let sharedContent = 0;
  for (const w of contentA) if (contentB.has(w)) sharedContent++;
  const unionSize = contentA.size + contentB.size - sharedContent;
  const jaccard = unionSize ? sharedContent / unionSize : 0;

  const run = longestContiguousWordRun(wordsA, wordsB);
  const runRatio = run.length / Math.max(1, wordsA.length);
  const composite = Math.min(
    1,
    Math.max(containment4, containment3 * 0.85, runRatio * 0.95, jaccard * 0.8)
  );
  return {
    similarityPercent: Math.round(composite * 100),
    containment4,
    containment3,
    jaccard,
    contiguousWords: run.length,
    matchedWords: run.length >= 4 ? wordsA.slice(run.startA, run.startA + run.length).join(' ') : '',
  };
}

function selectQuerySentences(sentences, maxCount = 10) {
  if (sentences.length <= maxCount) return sentences;
  // Pick evenly distributed substantive sentences (prefer longer uncited prose)
  const scored = sentences.map((s, idx) => ({
    s,
    idx,
    weight: Math.min(40, s.words.length) + (s.hasCitation ? 0 : 8) - (s.isQuoted ? 10 : 0),
  }));
  const step = sentences.length / maxCount;
  const chosen = [];
  for (let b = 0; b < maxCount; b++) {
    const start = Math.floor(b * step);
    const end = Math.max(start + 1, Math.floor((b + 1) * step));
    const bucket = scored.slice(start, end).sort((a, b2) => b2.weight - a.weight);
    if (bucket[0]) chosen.push(bucket[0].s);
  }
  return chosen;
}

function buildSearchQuery(sentence) {
  const distinctive = sentence.words
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w))
    .slice(0, 12);
  return distinctive.length >= 4 ? distinctive.join(' ') : sentence.words.slice(0, 12).join(' ');
}

function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words = [];
  for (const [token, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0 && pos < 2000) words[pos] = token;
    }
  }
  return words.filter(Boolean).join(' ');
}

function cleanXml(str) {
  return String(str || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function queryOpenAlexCandidates(query, fetchImpl = fetch) {
  const params = new URLSearchParams({
    search: query,
    'per-page': '4',
    select: 'id,doi,display_name,publication_year,abstract_inverted_index,authorships,primary_location',
  });
  const apiKey = getSecret('openalex');
  if (apiKey) params.set('api_key', apiKey);
  const res = await timedFetch(
    `https://api.openalex.org/works?${params.toString()}`,
    { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
    6500,
    fetchImpl
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data.results) ? data.results : []).map((w) => {
    const abstract = reconstructOpenAlexAbstract(w.abstract_inverted_index);
    const doi = String(w.doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim();
    const authors = (w.authorships || [])
      .slice(0, 3)
      .map((a) => a?.author?.display_name)
      .filter(Boolean)
      .join(', ');
    return {
      database: 'OpenAlex',
      title: String(w.display_name || '').trim(),
      authors,
      year: w.publication_year || '',
      doi,
      url: doi ? `https://doi.org/${encodeURIComponent(doi)}` : (w.primary_location?.landing_page_url || w.id || ''),
      text: `${w.display_name || ''}. ${abstract}`.trim(),
    };
  }).filter((c) => c.text.length >= 40);
}

async function queryEuropePmcCandidates(query, fetchImpl = fetch) {
  const params = new URLSearchParams({
    query,
    format: 'json',
    resultType: 'core',
    pageSize: '4',
  });
  const res = await timedFetch(
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${params.toString()}`,
    { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
    6500,
    fetchImpl
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const list = data?.resultList?.result || [];
  return list.map((r) => {
    const doi = String(r.doi || '').trim();
    const abstract = cleanXml(r.abstractText || '');
    return {
      database: 'Europe PMC',
      title: cleanXml(r.title || ''),
      authors: String(r.authorString || '').slice(0, 120),
      year: r.pubYear || '',
      doi,
      url: doi
        ? `https://doi.org/${encodeURIComponent(doi)}`
        : r.pmid
          ? `https://europepmc.org/article/MED/${encodeURIComponent(r.pmid)}`
          : '',
      text: `${cleanXml(r.title || '')}. ${abstract}`.trim(),
    };
  }).filter((c) => c.text.length >= 40);
}

async function queryCrossrefCandidates(query, fetchImpl = fetch) {
  const params = new URLSearchParams({
    'query.bibliographic': query,
    rows: '4',
    select: 'DOI,title,abstract,author,issued,URL',
  });
  const res = await timedFetch(
    `https://api.crossref.org/works?${params.toString()}`,
    { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
    6500,
    fetchImpl
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const items = data?.message?.items || [];
  return items.map((it) => {
    const title = cleanXml(Array.isArray(it.title) ? it.title[0] : it.title || '');
    const abstract = cleanXml(it.abstract || '');
    const authors = (it.author || [])
      .slice(0, 3)
      .map((a) => [a.given, a.family].filter(Boolean).join(' '))
      .filter(Boolean)
      .join(', ');
    const year = it.issued?.['date-parts']?.[0]?.[0] || '';
    const doi = String(it.DOI || '').trim();
    return {
      database: 'Crossref',
      title,
      authors,
      year,
      doi,
      url: doi ? `https://doi.org/${encodeURIComponent(doi)}` : String(it.URL || ''),
      text: `${title}. ${abstract}`.trim(),
    };
  }).filter((c) => c.text.length >= 40);
}

async function queryArxivCandidates(query, fetchImpl = fetch) {
  const q = query.split(/\s+/).slice(0, 8).map((w) => `all:${w}`).join('+AND+');
  const url = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(q).replace(/%2B/g, '+')}&max_results=3`;
  const res = await timedFetch(url, { headers: { 'User-Agent': USER_AGENT } }, 6500, fetchImpl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const entries = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
    const chunk = m[1];
    const title = cleanXml(/<title>([\s\S]*?)<\/title>/i.exec(chunk)?.[1] || '');
    const summary = cleanXml(/<summary>([\s\S]*?)<\/summary>/i.exec(chunk)?.[1] || '');
    const idUrl = cleanXml(/<id>([\s\S]*?)<\/id>/i.exec(chunk)?.[1] || '');
    const published = /<published>(\d{4})/i.exec(chunk)?.[1] || '';
    const authors = [...chunk.matchAll(/<name>([\s\S]*?)<\/name>/gi)].slice(0, 3).map((x) => cleanXml(x[1])).join(', ');
    if ((title + summary).length >= 40) {
      entries.push({
        database: 'arXiv',
        title,
        authors,
        year: published,
        doi: '',
        url: idUrl,
        text: `${title}. ${summary}`.trim(),
      });
    }
  }
  return entries;
}

function collectLocalReferenceDocuments(activeSourcePath = '', extraReferenceText = '') {
  const docs = [];
  const cleanExtra = String(extraReferenceText || '').trim();
  if (cleanExtra.length >= 40) {
    docs.push({
      id: 'user-reference',
      database: 'Eigene Vergleichsvorlage',
      title: 'Eingefügter Vergleichstext / Vorarbeit',
      sourceType: 'self_draft',
      sentences: extractManuscriptSentences(cleanExtra),
      fallbackWords: tokenizeWords(stripLatexToPlainProse(cleanExtra)),
    });
  }
  // Scan other .tex manuscripts inside PROJECTS_ROOT (strictly excluding active project)
  try {
    if (fs.existsSync(PROJECTS_ROOT)) {
      const resolvedActive = activeSourcePath ? path.resolve(activeSourcePath) : '';
      const entries = fs.readdirSync(PROJECTS_ROOT, { withFileTypes: true }).slice(0, 12);
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const dirPath = path.join(PROJECTS_ROOT, ent.name);
        const texFiles = fs.readdirSync(dirPath).filter((f) => f.endsWith('.tex')).slice(0, 2);
        for (const tf of texFiles) {
          const full = path.resolve(dirPath, tf);
          if (resolvedActive && full === resolvedActive) continue;
          const raw = fs.readFileSync(full, 'utf8').slice(0, 80000);
          const sents = extractManuscriptSentences(raw);
          if (sents.length) {
            docs.push({
              id: `proj:${ent.name}/${tf}`,
              database: 'Eigenes Projektarchiv',
              title: `${ent.name} (${tf})`,
              sourceType: 'self_draft',
              sentences: sents,
              fallbackWords: tokenizeWords(stripLatexToPlainProse(raw)),
            });
          }
        }
      }
    }
  } catch {
    // ignore local archive read errors
  }
  return docs;
}

export async function runOpenSciencePlagiarismCheck({
  sourceText = '',
  activeSourcePath = '',
  referenceText = '',
  checkOpenScience = true,
  checkSelfOverlap = true,
  maxSentencesToQuery = 8,
  fetchImpl = fetch,
} = {}) {
  const sentences = extractManuscriptSentences(sourceText);
  if (!sentences.length) {
    throw new Error('Der Text enthält noch keine ausreichend langen Sätze (mind. 9 Wörter) für eine Ähnlichkeitsprüfung.');
  }

  const totalCheckedWords = sentences.reduce((sum, s) => sum + s.words.length, 0);
  const matches = [];
  const matchedSentenceIndices = new Set();
  const externalMatchedIndices = new Set();
  const selfMatchedIndices = new Set();
  const dbStats = {
    localSelf: { label: 'Vorarbeiten & andere Projekte', status: checkSelfOverlap ? 'ok' : 'skipped', hits: 0 },
    openalex: { label: 'OpenAlex', status: checkOpenScience ? 'ok' : 'skipped', hits: 0 },
    europepmc: { label: 'Europe PMC', status: checkOpenScience ? 'ok' : 'skipped', hits: 0 },
    crossref: { label: 'Crossref', status: checkOpenScience ? 'ok' : 'skipped', hits: 0 },
    arxiv: { label: 'arXiv', status: checkOpenScience ? 'ok' : 'skipped', hits: 0 },
  };

  // 1. Cross-Document Self-Plagiarism (Compare against pasted prior drafts & OTHER saved projects only;
  //    repetitions inside the SAME manuscript are normal academic writing and never flagged as plagiarism.)
  if (checkSelfOverlap) {
    const localDocs = collectLocalReferenceDocuments(activeSourcePath, referenceText);
    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i];
      for (const doc of localDocs) {
        let bestOv = null;
        let bestExcerpt = '';
        if (doc.sentences.length) {
          for (const rs of doc.sentences) {
            const ov = computeTextOverlap(s.words, rs.words);
            if (!bestOv || ov.similarityPercent > bestOv.similarityPercent) {
              bestOv = ov;
              bestExcerpt = rs.clean;
            }
          }
        } else if (doc.fallbackWords.length) {
          bestOv = computeTextOverlap(s.words, doc.fallbackWords);
          bestExcerpt = String(referenceText || '').slice(0, 260);
        }
        if (bestOv && (bestOv.contiguousWords >= 6 || bestOv.containment4 >= 0.4 || bestOv.containment3 >= 0.5)) {
          selfMatchedIndices.add(i);
          matchedSentenceIndices.add(i);
          dbStats.localSelf.hits++;
          matches.push({
            id: `self-doc-${i}-${doc.id}`,
            sourceType: 'self_draft',
            severity: bestOv.contiguousWords >= 8 || bestOv.similarityPercent >= 55 ? 'high' : 'medium',
            database: doc.database,
            sourceTitle: doc.title,
            sourceAuthors: '',
            sourceYear: '',
            sourceUrl: '',
            doi: '',
            similarityPercent: bestOv.similarityPercent,
            contiguousWords: bestOv.contiguousWords,
            matchedWords: bestOv.matchedWords,
            manuscriptExcerpt: s.clean.slice(0, 260),
            sourceExcerpt: bestExcerpt.slice(0, 260),
            start: s.start,
            end: s.end,
            hasCitation: s.hasCitation,
            isQuoted: s.isQuoted,
          });
        }
      }
    }
  }

  // 2. Open-Science Literature Databases (OpenAlex, Europe PMC, Crossref, arXiv)
  if (checkOpenScience) {
    const queryList = selectQuerySentences(sentences, Math.max(2, Math.min(12, maxSentencesToQuery)));
    const sentenceIndexMap = new Map(sentences.map((s, idx) => [s, idx]));

    const queryAllForSentence = async (s) => {
      const q = buildSearchQuery(s);
      if (!q || q.length < 12) return;
      const results = await Promise.allSettled([
        queryOpenAlexCandidates(q, fetchImpl),
        queryEuropePmcCandidates(q, fetchImpl),
        queryCrossrefCandidates(q, fetchImpl),
        queryArxivCandidates(q, fetchImpl),
      ]);

      const dbKeys = ['openalex', 'europepmc', 'crossref', 'arxiv'];
      const candidates = [];
      results.forEach((r, idx) => {
        if (r.status === 'fulfilled') {
          candidates.push(...r.value);
        } else if (dbStats[dbKeys[idx]].hits === 0) {
          dbStats[dbKeys[idx]].status = 'partial';
        }
      });

      const seenUrls = new Set();
      let bestForSentence = null;
      for (const cand of candidates) {
        const dedupKey = (cand.doi || cand.title || '').toLowerCase().slice(0, 80);
        if (!dedupKey || seenUrls.has(dedupKey)) continue;
        seenUrls.add(dedupKey);
        const candWords = tokenizeWords(cand.text);
        const ov = computeTextOverlap(s.words, candWords);
        const isHit =
          ov.contiguousWords >= 6 ||
          ov.containment4 >= 0.38 ||
          (ov.containment3 >= 0.34 && ov.contiguousWords >= 4) ||
          (ov.jaccard >= 0.34 && ov.contiguousWords >= 4);
        if (!isHit) continue;
        if (!bestForSentence || ov.similarityPercent > bestForSentence.ov.similarityPercent) {
          bestForSentence = { cand, ov };
        }
      }

      if (bestForSentence) {
        const { cand, ov } = bestForSentence;
        const sIdx = sentenceIndexMap.get(s) ?? 0;
        externalMatchedIndices.add(sIdx);
        matchedSentenceIndices.add(sIdx);
        const dbKey = cand.database.toLowerCase().replace(/\s+/g, '');
        if (dbStats[dbKey]) dbStats[dbKey].hits++;
        matches.push({
          id: `ext-${sIdx}-${cand.doi || cand.title.slice(0, 16)}`,
          sourceType: 'literature',
          severity: ov.contiguousWords >= 8 || ov.similarityPercent >= 50 ? 'high' : 'medium',
          database: cand.database,
          sourceTitle: cand.title || 'Wissenschaftliche Publikation',
          sourceAuthors: cand.authors || '',
          sourceYear: cand.year || '',
          sourceUrl: /^https?:\/\//i.test(cand.url || '') ? cand.url : '',
          doi: cand.doi || '',
          similarityPercent: ov.similarityPercent,
          contiguousWords: ov.contiguousWords,
          matchedWords: ov.matchedWords,
          manuscriptExcerpt: s.clean.slice(0, 260),
          sourceExcerpt: cand.text.slice(0, 280),
          start: s.start,
          end: s.end,
          hasCitation: s.hasCitation,
          isQuoted: s.isQuoted,
        });
      }
    };

    // Run in controlled batches of 3 to respect free open-science API rate limits
    for (let i = 0; i < queryList.length; i += 3) {
      await Promise.all(queryList.slice(i, i + 3).map((s) => queryAllForSentence(s)));
    }
  }

  matches.sort((a, b) => {
    const sevRank = (x) => (x.severity === 'high' ? 2 : 1);
    return sevRank(b) - sevRank(a) || b.similarityPercent - a.similarityPercent || b.contiguousWords - a.contiguousWords;
  });

  const calcWordPct = (idxSet) => {
    let w = 0;
    for (const idx of idxSet) w += sentences[idx]?.words.length || 0;
    return totalCheckedWords ? Math.min(100, Math.round((w / totalCheckedWords) * 100)) : 0;
  };

  return {
    engine: 'open-science',
    checkedAt: new Date().toISOString(),
    totalSentences: sentences.length,
    totalWords: totalCheckedWords,
    overallSimilarityPercent: calcWordPct(matchedSentenceIndices),
    externalSimilarityPercent: calcWordPct(externalMatchedIndices),
    selfSimilarityPercent: calcWordPct(selfMatchedIndices),
    uncitedMatchesCount: matches.filter((m) => m.sourceType === 'literature' && !m.hasCitation && !m.isQuoted).length,
    databases: Object.entries(dbStats).map(([id, info]) => ({ id, ...info })),
    matches,
    turnitinConnected: isTurnitinConfigured(),
  };
}

// ---------------- Official Turnitin Core API (iThenticate v2) Connector ----------------

export async function testTurnitinConnection({ allowLoopbackForTest = false, fetchImpl = fetch } = {}) {
  const cfg = getTurnitinConfig({ allowLoopbackForTest });
  if (!cfg) {
    return {
      ok: false,
      message: 'Turnitin / iThenticate ist nicht verbunden. Bitte Tenant-URL und API-Key eintragen.',
    };
  }
  const started = Date.now();
  const res = await timedFetch(
    `${cfg.baseUrl}/api/v1/features-enabled`,
    { headers: turnitinHeaders(cfg) },
    9000,
    fetchImpl
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: `Turnitin / iThenticate meldet HTTP ${res.status}${errText ? ` (${errText.slice(0, 120)})` : ''} – Tenant-URL & API-Key prüfen.`,
    };
  }
  const data = await res.json().catch(() => ({}));
  const simEnabled = data?.similarity?.enabled !== false;
  return {
    ok: true,
    latencyMs: Date.now() - started,
    features: data,
    message: `Turnitin / iThenticate Core API aktiv${simEnabled ? ' (Similarity Report bereit)' : ''}.`,
  };
}

export async function submitManuscriptToTurnitin({
  sourceText = '',
  title = 'Manuscript',
  ownerId = 'manuskript-author',
  ownerEmail = '',
  ownerName = 'Author',
  addToIndex = false,
  allowLoopbackForTest = false,
  fetchImpl = fetch,
} = {}) {
  const cfg = getTurnitinConfig({ allowLoopbackForTest });
  if (!cfg) {
    throw new Error('Turnitin / iThenticate ist nicht verbunden. Bitte zuerst unter „Verbindungen → Apps & Dienste“ Tenant-URL und API-Key hinterlegen.');
  }
  const plainText = stripLatexToPlainProse(sourceText);
  if (plainText.length < 120) {
    throw new Error('Das Manuskript ist zu kurz für eine Turnitin-/iThenticate-Prüfung (mind. 120 Zeichen Fließtext).');
  }

  const cleanTitle = String(title || 'Manuscript').trim().slice(0, 180) || 'Manuscript';
  const cleanOwner = String(ownerId || ownerEmail || 'manuskript-author').replace(/[^A-Za-z0-9_.@-]/g, '_').slice(0, 80);

  // Step 1: Create Submission
  const createRes = await timedFetch(
    `${cfg.baseUrl}/api/v1/submissions`,
    {
      method: 'POST',
      headers: turnitinHeaders(cfg, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        owner: cleanOwner,
        title: cleanTitle,
        submitter: cleanOwner,
        owner_default_permission_set: 'USER',
        extract_text_only: false,
        metadata: {
          owners: [{ id: cleanOwner, given_name: String(ownerName || 'Author').slice(0, 60), email: ownerEmail || undefined }],
        },
      }),
    },
    15000,
    fetchImpl
  );
  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !created?.id) {
    throw new Error(created?.message || `Turnitin-Einreichung fehlgeschlagen (HTTP ${createRes.status}).`);
  }
  const submissionId = assertValidSubmissionId(created.id);

  // Step 2: Upload Manuscript Original Text
  const safeFilename = cleanTitle.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60) || 'manuscript';
  const uploadRes = await timedFetch(
    `${cfg.baseUrl}/api/v1/submissions/${encodeURIComponent(submissionId)}/original`,
    {
      method: 'PUT',
      headers: turnitinHeaders(cfg, {
        'Content-Type': 'binary/octet-stream',
        'Content-Disposition': `inline; filename="${safeFilename}.txt"`,
      }),
      body: Buffer.from(plainText, 'utf8'),
    },
    20000,
    fetchImpl
  );
  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throw new Error(`Turnitin-Dateiupload fehlgeschlagen (HTTP ${uploadRes.status}): ${errText.slice(0, 140)}`);
  }

  // Step 3: Trigger Similarity Report Generation (default: do NOT index pre-submission drafts!)
  const simRes = await timedFetch(
    `${cfg.baseUrl}/api/v1/submissions/${encodeURIComponent(submissionId)}/similarity`,
    {
      method: 'PUT',
      headers: turnitinHeaders(cfg, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        indexing_settings: {
          add_to_index: Boolean(addToIndex),
        },
        generation_settings: {
          search_repositories: ['INTERNET', 'SUBMITTED_WORK', 'PUBLICATION', 'CROSSREF', 'CROSSREF_POSTED_CONTENT'],
          auto_exclude_self_matching_scope: 'NONE',
        },
        view_settings: {
          exclude_quotes: false,
          exclude_bibliography: true,
        },
      }),
    },
    15000,
    fetchImpl
  );
  if (!simRes.ok && simRes.status !== 202) {
    const errText = await simRes.text().catch(() => '');
    throw new Error(`Turnitin Similarity-Start fehlgeschlagen (HTTP ${simRes.status}): ${errText.slice(0, 140)}`);
  }

  return {
    ok: true,
    engine: 'turnitin',
    submissionId,
    status: 'PROCESSING',
    title: cleanTitle,
    addToIndex: Boolean(addToIndex),
    submittedAt: new Date().toISOString(),
  };
}

export async function getTurnitinSimilarityStatus({
  submissionId,
  viewerUserId = 'manuskript-author',
  locale = 'de-DE',
  allowLoopbackForTest = false,
  fetchImpl = fetch,
} = {}) {
  const cfg = getTurnitinConfig({ allowLoopbackForTest });
  if (!cfg) {
    throw new Error('Turnitin / iThenticate ist nicht verbunden.');
  }
  const cleanId = assertValidSubmissionId(submissionId);
  const res = await timedFetch(
    `${cfg.baseUrl}/api/v1/submissions/${encodeURIComponent(cleanId)}/similarity`,
    { headers: turnitinHeaders(cfg) },
    12000,
    fetchImpl
  );
  if (res.status === 404) {
    return { ok: true, submissionId: cleanId, status: 'PROCESSING', ready: false };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || `Turnitin-Statusabfrage fehlgeschlagen (HTTP ${res.status}).`);
  }
  const status = String(data?.status || 'PROCESSING').toUpperCase();
  const ready = status === 'COMPLETE';

  let viewerUrl = '';
  if (ready) {
    try {
      const cleanViewer = String(viewerUserId || 'manuskript-author').replace(/[^A-Za-z0-9_.@-]/g, '_').slice(0, 80);
      const vRes = await timedFetch(
        `${cfg.baseUrl}/api/v1/submissions/${encodeURIComponent(cleanId)}/viewer-url`,
        {
          method: 'POST',
          headers: turnitinHeaders(cfg, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            viewer_user_id: cleanViewer,
            locale: String(locale || 'de-DE').slice(0, 12),
            viewer_default_permission_set: 'INSTRUCTOR',
          }),
        },
        10000,
        fetchImpl
      );
      const vData = await vRes.json().catch(() => ({}));
      if (vRes.ok && typeof vData?.viewer_url === 'string' && /^https:\/\//i.test(vData.viewer_url)) {
        viewerUrl = vData.viewer_url;
      }
    } catch {
      // viewer URL is optional if tenant restricts launch links
    }
  }

  return {
    ok: true,
    engine: 'turnitin',
    submissionId: cleanId,
    status,
    ready,
    overallMatchPercentage: Number(data?.overall_match_percentage ?? 0),
    internetMatchPercentage: Number(data?.internet_match_percentage ?? 0),
    publicationMatchPercentage: Number(data?.publication_match_percentage ?? 0),
    submittedWorksMatchPercentage: Number(data?.submitted_works_match_percentage ?? 0),
    topMatches: Array.isArray(data?.top_matches)
      ? data.top_matches.slice(0, 20).map((m) => ({
          name: String(m?.name || m?.source_name || 'Quelle').trim(),
          percentage: Number(m?.percentage ?? m?.match_percentage ?? 0),
          matchedWordCount: Number(m?.matched_word_count_total ?? 0),
          type: String(m?.source_type || m?.submission_type || '').trim(),
        }))
      : [],
    viewerUrl,
    checkedAt: new Date().toISOString(),
  };
}
