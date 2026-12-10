import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './projects.js';
import { getSecret } from './services.js';
import { listReferences } from './references.js';

const STORE_FILE = path.join(ROOT, '.manuscript-citation-managers.json');

export const CITATION_MANAGERS = [
  {
    id: 'zotero',
    label: 'Zotero',
    mode: 'api_and_import',
    formats: ['.bib', '.ris'],
    description: 'Zotero Web API (User-ID + API-Key) oder BibTeX/RIS-Export.',
  },
  {
    id: 'mendeley',
    label: 'Mendeley',
    mode: 'api_and_import',
    formats: ['.bib', '.ris'],
    description: 'Mendeley Access-Token (API-Sync) oder BibTeX/RIS-Export.',
  },
  {
    id: 'jabref',
    label: 'JabRef',
    mode: 'file_import',
    formats: ['.bib'],
    description: 'Direkter Import von JabRef .bib-Bibliotheken.',
  },
  {
    id: 'endnote',
    label: 'EndNote',
    mode: 'file_import',
    formats: ['.ris', '.enw', '.xml', '.bib'],
    description: 'Import aus EndNote (.ris, .enw, EndNote XML oder BibTeX).',
  },
  {
    id: 'citavi',
    label: 'Citavi',
    mode: 'file_import',
    formats: ['.bib', '.ris'],
    description: 'Import aus Citavi (BibTeX- oder RIS-Export).',
  },
];

function readStore() {
  try {
    if (!fs.existsSync(STORE_FILE)) return { managers: {} };
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' && parsed.managers ? parsed : { managers: {} };
  } catch {
    return { managers: {} };
  }
}

function writeStore(data) {
  fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function cleanFieldValue(val) {
  let s = String(val || '').trim();
  if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('"') && s.endsWith('"'))) {
    s = s.slice(1, -1);
  }
  return s.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}

function makeCiteKey(authors, year, title, fallbackIdx = 1) {
  const firstAuthor = String(authors || '')
    .split(/\s+and\s+|,|;/i)[0]
    .trim()
    .split(/\s+/)
    .pop() || 'ref';
  const cleanAuthor = firstAuthor.toLowerCase().replace(/[^a-z0-9]/g, '') || 'ref';
  const cleanYear = String(year || '').replace(/[^0-9]/g, '').slice(0, 4) || 'nd';
  const titleWord = (String(title || '').toLowerCase().match(/[a-z]{4,}/) || [`item${fallbackIdx}`])[0];
  return `${cleanAuthor}${cleanYear}${titleWord}`;
}

export function entryToBibtex(entry) {
  if (entry?.bibtex && /^@[a-z]+\{/i.test(String(entry.bibtex).trim())) {
    return String(entry.bibtex).trim();
  }
  const type = entry?.type && /^(article|inproceedings|book|incollection|phdthesis|misc|techreport)$/i.test(entry.type)
    ? entry.type.toLowerCase()
    : 'article';
  const key = String(entry?.key || makeCiteKey(entry?.authors, entry?.year, entry?.title)).replace(/[^A-Za-z0-9:_-]+/g, '');
  const fields = [];
  if (entry?.title) fields.push(`  title = {${String(entry.title).replace(/[{}]/g, '')}}`);
  if (entry?.authors) fields.push(`  author = {${String(entry.authors).replace(/[{}]/g, '')}}`);
  if (entry?.year) fields.push(`  year = {${String(entry.year).replace(/[^0-9]/g, '').slice(0, 4)}}`);
  if (entry?.journal) {
    const fName = type === 'inproceedings' ? 'booktitle' : 'journal';
    fields.push(`  ${fName} = {${String(entry.journal).replace(/[{}]/g, '')}}`);
  }
  if (entry?.doi) fields.push(`  doi = {${String(entry.doi).replace(/^https?:\/\/doi\.org\//i, '').trim()}}`);
  if (entry?.url) fields.push(`  url = {${String(entry.url).trim()}}`);
  return `@${type}{${key},\n${fields.join(',\n')}\n}`;
}

export function parseBibtexEntries(rawText, manager = 'jabref') {
  const text = String(rawText || '');
  const entries = [];
  let idx = 0;
  while (idx < text.length) {
    const at = text.indexOf('@', idx);
    if (at < 0) break;
    const headerM = /^@([a-zA-Z]+)\s*[{(]\s*([^,\s]+)\s*,/.exec(text.slice(at));
    if (!headerM) {
      idx = at + 1;
      continue;
    }
    const type = headerM[1].toLowerCase();
    const key = headerM[2].trim();
    const openChar = text[at + headerM[0].indexOf('{') >= 0 ? at + headerM[0].indexOf('{') : at + headerM[0].indexOf('(')];
    const closeChar = openChar === '(' ? ')' : '}';
    let depth = 0;
    let end = at;
    for (let i = at; i < text.length; i++) {
      if (text[i] === openChar) depth++;
      else if (text[i] === closeChar) {
        depth--;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    if (end <= at) break;
    const rawEntry = text.slice(at, end).trim();
    idx = end;
    if (type === 'comment' || type === 'preamble' || type === 'string') continue;

    const body = rawEntry.slice(headerM[0].length, -1);
    const fields = {};
    const fieldRe = /([a-zA-Z0-9_-]+)\s*=\s*(\{(?:[^{}]|\{[^{}]*\})*\}|"(?:[^"\\]|\\.)*"|[^,\n]+)/g;
    let fm;
    while ((fm = fieldRe.exec(body)) !== null) {
      fields[fm[1].toLowerCase()] = cleanFieldValue(fm[2]);
    }
    if (!fields.title && !fields.author) continue;
    entries.push({
      key,
      type,
      title: fields.title || 'Ohne Titel',
      authors: (fields.author || '').replace(/\s+and\s+/gi, ', '),
      year: (fields.year || '').slice(0, 4),
      journal: fields.journal || fields.booktitle || fields.publisher || '',
      doi: (fields.doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim(),
      url: fields.url || (fields.doi ? `https://doi.org/${fields.doi}` : ''),
      abstract: (fields.abstract || '').slice(0, 800),
      keywords: fields.keywords || '',
      bibtex: rawEntry,
      manager,
    });
  }
  return entries;
}

export function parseRisEntries(rawText, manager = 'endnote') {
  const lines = String(rawText || '').split(/\r?\n/);
  const entries = [];
  let cur = null;
  const flush = () => {
    if (!cur) return;
    if (cur.title || cur.authors.length) {
      const authors = cur.authors.join(', ');
      const key = makeCiteKey(authors, cur.year, cur.title, entries.length + 1);
      const entry = {
        key,
        type: cur.type || 'article',
        title: cur.title || 'Ohne Titel',
        authors,
        year: cur.year || '',
        journal: cur.journal || '',
        doi: cur.doi || '',
        url: cur.url || (cur.doi ? `https://doi.org/${cur.doi}` : ''),
        abstract: cur.abstract || '',
        keywords: cur.keywords.join(', '),
        manager,
      };
      entry.bibtex = entryToBibtex(entry);
      entries.push(entry);
    }
    cur = null;
  };
  for (const line of lines) {
    const m = /^([A-Z0-9]{2})\s{1,2}-\s*(.*)$/.exec(line);
    if (!m) continue;
    const tag = m[1];
    const val = m[2].trim();
    if (tag === 'TY') {
      flush();
      const mapType = { JOUR: 'article', CONF: 'inproceedings', CPAPER: 'inproceedings', BOOK: 'book', CHAP: 'incollection', THES: 'phdthesis' };
      cur = { type: mapType[val.toUpperCase()] || 'article', title: '', authors: [], year: '', journal: '', doi: '', url: '', abstract: '', keywords: [] };
      continue;
    }
    if (tag === 'ER') {
      flush();
      continue;
    }
    if (!cur) continue;
    if (tag === 'TI' || tag === 'T1') cur.title = cur.title || val;
    else if (tag === 'AU' || tag === 'A1') cur.authors.push(val);
    else if (tag === 'PY' || tag === 'Y1' || tag === 'DA') cur.year = cur.year || val.slice(0, 4);
    else if (tag === 'JO' || tag === 'JF' || tag === 'T2' || tag === 'BT') cur.journal = cur.journal || val;
    else if (tag === 'DO') cur.doi = val.replace(/^https?:\/\/doi\.org\//i, '').trim();
    else if (tag === 'UR') cur.url = cur.url || val;
    else if (tag === 'AB' || tag === 'N2') cur.abstract = cur.abstract || val.slice(0, 800);
    else if (tag === 'KW') cur.keywords.push(val);
  }
  flush();
  return entries;
}

export function parseEnwEntries(rawText, manager = 'endnote') {
  const lines = String(rawText || '').split(/\r?\n/);
  const entries = [];
  let cur = null;
  const flush = () => {
    if (!cur) return;
    if (cur.title || cur.authors.length) {
      const authors = cur.authors.join(', ');
      const entry = {
        key: makeCiteKey(authors, cur.year, cur.title, entries.length + 1),
        type: cur.type || 'article',
        title: cur.title || 'Ohne Titel',
        authors,
        year: cur.year || '',
        journal: cur.journal || '',
        doi: cur.doi || '',
        url: cur.url || (cur.doi ? `https://doi.org/${cur.doi}` : ''),
        abstract: cur.abstract || '',
        keywords: cur.keywords.join(', '),
        manager,
      };
      entry.bibtex = entryToBibtex(entry);
      entries.push(entry);
    }
    cur = null;
  };
  for (const line of lines) {
    const m = /^%([A-Za-z0-9])\s+(.*)$/.exec(line.trim());
    if (!m) {
      if (!line.trim() && cur) flush();
      continue;
    }
    const tag = m[1];
    const val = m[2].trim();
    if (tag === '0') {
      flush();
      cur = {
        type: /book/i.test(val) ? 'book' : /conference/i.test(val) ? 'inproceedings' : 'article',
        title: '',
        authors: [],
        year: '',
        journal: '',
        doi: '',
        url: '',
        abstract: '',
        keywords: [],
      };
      continue;
    }
    if (!cur) cur = { type: 'article', title: '', authors: [], year: '', journal: '', doi: '', url: '', abstract: '', keywords: [] };
    if (tag === 'T') cur.title = val;
    else if (tag === 'A') cur.authors.push(val);
    else if (tag === 'D') cur.year = val.slice(0, 4);
    else if (tag === 'J' || tag === 'B') cur.journal = cur.journal || val;
    else if (tag === 'R') cur.doi = val.replace(/^https?:\/\/doi\.org\//i, '').trim();
    else if (tag === 'U') cur.url = cur.url || val;
    else if (tag === 'X') cur.abstract = val.slice(0, 800);
    else if (tag === 'K') cur.keywords.push(val);
  }
  flush();
  return entries;
}

export function parseEndnoteXmlEntries(rawText, manager = 'endnote') {
  const xml = String(rawText || '');
  const clean = (s) =>
    String(s || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
  const entries = [];
  for (const m of xml.matchAll(/<record>([\s\S]*?)<\/record>/gi)) {
    const rec = m[1];
    const title = clean(/<title>([\s\S]*?)<\/title>/i.exec(rec)?.[1]);
    if (!title) continue;
    const authors = [...rec.matchAll(/<author>([\s\S]*?)<\/author>/gi)].map((a) => clean(a[1])).filter(Boolean);
    const year = clean(/<year>([\s\S]*?)<\/year>/i.exec(rec)?.[1]).slice(0, 4);
    const journal = clean(/<secondary-title>([\s\S]*?)<\/secondary-title>/i.exec(rec)?.[1] || /<full-title>([\s\S]*?)<\/full-title>/i.exec(rec)?.[1]);
    const doi = clean(/<electronic-resource-num>([\s\S]*?)<\/electronic-resource-num>/i.exec(rec)?.[1]).replace(/^https?:\/\/doi\.org\//i, '');
    const abstract = clean(/<abstract>([\s\S]*?)<\/abstract>/i.exec(rec)?.[1]).slice(0, 800);
    const entry = {
      key: makeCiteKey(authors.join(', '), year, title, entries.length + 1),
      type: 'article',
      title,
      authors: authors.join(', '),
      year,
      journal,
      doi,
      url: doi ? `https://doi.org/${doi}` : '',
      abstract,
      keywords: '',
      manager,
    };
    entry.bibtex = entryToBibtex(entry);
    entries.push(entry);
  }
  return entries;
}

export function parseCitationImport({ content = '', format = 'auto', manager = 'jabref' } = {}) {
  const raw = String(content || '').trim();
  if (!raw) return [];
  const fmt = String(format || 'auto').toLowerCase().replace(/^\./, '');
  if (fmt === 'bib' || fmt === 'bibtex' || (fmt === 'auto' && /@[a-z]+\s*\{/i.test(raw))) {
    return parseBibtexEntries(raw, manager);
  }
  if (fmt === 'xml' || (fmt === 'auto' && /<record>/i.test(raw))) {
    return parseEndnoteXmlEntries(raw, manager);
  }
  if (fmt === 'enw' || (fmt === 'auto' && /^%0\s+/m.test(raw))) {
    return parseEnwEntries(raw, manager);
  }
  if (fmt === 'ris' || (fmt === 'auto' && /^TY\s{1,2}-/m.test(raw))) {
    return parseRisEntries(raw, manager);
  }
  return parseBibtexEntries(raw, manager);
}

export function listCitationManagers() {
  const store = readStore();
  const zoteroConnected = Boolean(getSecret('zotero_user') && getSecret('zotero_key'));
  const mendeleyConnected = Boolean(getSecret('mendeley_token'));
  return CITATION_MANAGERS.map((meta) => {
    const saved = store.managers?.[meta.id] || {};
    const count = Array.isArray(saved.entries) ? saved.entries.length : 0;
    const apiConnected =
      meta.id === 'zotero' ? zoteroConnected : meta.id === 'mendeley' ? mendeleyConnected : false;
    return {
      ...meta,
      apiConnected,
      connected: apiConnected || count > 0,
      count,
      labelSource: saved.label || '',
      updatedAt: saved.updatedAt || '',
    };
  });
}

export function importCitationManagerLibrary({ manager = 'jabref', format = 'auto', content = '', label = '' } = {}) {
  const id = String(manager || '').toLowerCase();
  if (!CITATION_MANAGERS.some((m) => m.id === id)) {
    throw new Error('Unbekanntes Zitierprogramm.');
  }
  const parsed = parseCitationImport({ content, format, manager: id });
  if (!parsed.length) {
    throw new Error('Keine gültigen Literatureinträge erkannt (unterstützt: .bib, .ris, .enw, EndNote .xml).');
  }
  const store = readStore();
  const existing = Array.isArray(store.managers?.[id]?.entries) ? store.managers[id].entries : [];
  const byKey = new Map();
  for (const item of existing) {
    byKey.set(String(item.doi || item.key || item.title).toLowerCase(), item);
  }
  for (const item of parsed) {
    byKey.set(String(item.doi || item.key || item.title).toLowerCase(), item);
  }
  const merged = [...byKey.values()].slice(0, 3000);
  store.managers[id] = {
    label: String(label || `${id.toUpperCase()} Import`).slice(0, 120),
    updatedAt: new Date().toISOString(),
    entries: merged,
  };
  writeStore(store);
  return {
    ok: true,
    manager: id,
    imported: parsed.length,
    total: merged.length,
    managers: listCitationManagers(),
  };
}

export function clearCitationManagerLibrary(manager) {
  const id = String(manager || '').toLowerCase();
  const store = readStore();
  if (store.managers && store.managers[id]) {
    delete store.managers[id];
    writeStore(store);
  }
  return { ok: true, manager: id, managers: listCitationManagers() };
}

export async function syncCitationManager(manager) {
  const id = String(manager || '').toLowerCase();
  if (id === 'zotero') {
    const user = getSecret('zotero_user');
    const key = getSecret('zotero_key');
    if (!user || !key) {
      throw new Error('Zotero User-ID oder API-Key fehlt. Bitte zuerst in „Verbindungen → Zitierprogramme“ eintragen.');
    }
    const res = await fetch(`https://api.zotero.org/users/${encodeURIComponent(user)}/items/top?format=json&limit=100`, {
      headers: { 'Zotero-API-Key': key, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Zotero-Abruf fehlgeschlagen (HTTP ${res.status}).`);
    const rows = await res.json();
    const entries = (Array.isArray(rows) ? rows : [])
      .map((r, i) => {
        const d = r?.data || {};
        if (!d.title || d.itemType === 'attachment' || d.itemType === 'note') return null;
        const authors = (d.creators || [])
          .map((c) => c.name || [c.firstName, c.lastName].filter(Boolean).join(' '))
          .filter(Boolean)
          .join(', ');
        const year = String(d.date || '').match(/\d{4}/)?.[0] || '';
        const entry = {
          key: makeCiteKey(authors, year, d.title, i + 1),
          type: d.itemType === 'book' ? 'book' : d.itemType === 'conferencePaper' ? 'inproceedings' : 'article',
          title: d.title,
          authors,
          year,
          journal: d.publicationTitle || d.bookTitle || d.proceedingsTitle || '',
          doi: String(d.DOI || '').replace(/^https?:\/\/doi\.org\//i, '').trim(),
          url: d.url || (d.DOI ? `https://doi.org/${d.DOI}` : ''),
          abstract: String(d.abstractNote || '').slice(0, 800),
          keywords: (d.tags || []).map((t) => t.tag).filter(Boolean).join(', '),
          manager: 'zotero',
        };
        entry.bibtex = entryToBibtex(entry);
        return entry;
      })
      .filter(Boolean);
    const store = readStore();
    store.managers.zotero = {
      label: `Zotero Web (User ${user})`,
      updatedAt: new Date().toISOString(),
      entries,
    };
    writeStore(store);
    return { ok: true, manager: 'zotero', synced: entries.length, managers: listCitationManagers() };
  }

  if (id === 'mendeley') {
    const token = getSecret('mendeley_token');
    if (!token) {
      throw new Error('Mendeley Access-Token fehlt. Bitte zuerst in „Verbindungen → Zitierprogramme“ eintragen oder eine .bib/.ris-Datei importieren.');
    }
    const res = await fetch('https://api.mendeley.com/documents?limit=100&view=all', {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.mendeley-document.1+json' },
    });
    if (!res.ok) throw new Error(`Mendeley-Abruf fehlgeschlagen (HTTP ${res.status}).`);
    const rows = await res.json();
    const entries = (Array.isArray(rows) ? rows : [])
      .map((d, i) => {
        if (!d?.title) return null;
        const authors = (d.authors || [])
          .map((a) => [a.first_name, a.last_name].filter(Boolean).join(' '))
          .filter(Boolean)
          .join(', ');
        const year = d.year ? String(d.year) : '';
        const doi = String(d.identifiers?.doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim();
        const entry = {
          key: makeCiteKey(authors, year, d.title, i + 1),
          type: d.type === 'book' ? 'book' : d.type === 'conference_proceedings' ? 'inproceedings' : 'article',
          title: d.title,
          authors,
          year,
          journal: d.source || '',
          doi,
          url: (Array.isArray(d.websites) ? d.websites[0] : '') || (doi ? `https://doi.org/${doi}` : ''),
          abstract: String(d.abstract || '').slice(0, 800),
          keywords: (d.keywords || []).join(', '),
          manager: 'mendeley',
        };
        entry.bibtex = entryToBibtex(entry);
        return entry;
      })
      .filter(Boolean);
    const store = readStore();
    store.managers.mendeley = {
      label: 'Mendeley API Sync',
      updatedAt: new Date().toISOString(),
      entries,
    };
    writeStore(store);
    return { ok: true, manager: 'mendeley', synced: entries.length, managers: listCitationManagers() };
  }

  throw new Error('Für dieses Zitierprogramm bitte den Datei-Import (.bib, .ris, .enw, .xml) verwenden.');
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'been', 'were', 'which', 'their', 'into', 'also',
  'more', 'than', 'such', 'these', 'those', 'between', 'using', 'used', 'based', 'show', 'shows', 'shown',
  'der', 'die', 'das', 'und', 'für', 'mit', 'eine', 'einen', 'einem', 'einer', 'von', 'zum', 'zur', 'auf',
  'aus', 'bei', 'über', 'durch', 'wird', 'werden', 'sind', 'kann', 'können', 'sich', 'nach', 'oder', 'aber',
  'nicht', 'auch', 'als', 'wie', 'bei', 'dass', 'diese', 'dieser', 'dieses', 'zeigt', 'zeigen',
]);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\\[a-z]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/[^a-z0-9äöüß-]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

const MANAGER_LABELS = {
  project: 'Projekt-Bibliothek (.bib)',
  zotero: 'Zotero',
  mendeley: 'Mendeley',
  jabref: 'JabRef',
  endnote: 'EndNote',
  citavi: 'Citavi',
};

export async function findMatchingCitations({ sentence = '', sourcePath = '', includeExternal = true, limit = 12 } = {}) {
  const cleanSentence = String(sentence || '').trim();
  const queryTokens = [...new Set(tokenize(cleanSentence))];
  const yearHints = new Set(cleanSentence.match(/\b(19|20)\d{2}\b/g) || []);

  const candidates = [];
  const projectRefs = sourcePath ? listReferences(sourcePath) : [];
  const projectKeySet = new Set();
  const projectDoiSet = new Set();

  for (const ref of projectRefs) {
    const key = String(ref.bibkey || ref.key || '').trim();
    if (!key) continue;
    projectKeySet.add(key.toLowerCase());
    if (ref.doi) projectDoiSet.add(String(ref.doi).toLowerCase());
    const authors = Array.isArray(ref.authors) ? ref.authors.join(', ') : String(ref.author || ref.authors || '');
    candidates.push({
      key,
      title: String(ref.title || key),
      authors,
      year: String(ref.year || ''),
      journal: String(ref.journal || ref.venue || ref.publisher || ''),
      doi: String(ref.doi || ''),
      url: String(ref.url || (ref.doi ? `https://doi.org/${ref.doi}` : '')),
      abstract: String(ref.abstract || ''),
      keywords: String(ref.keywords || ''),
      bibtex: '',
      sourceManager: 'project',
      sourceLabel: MANAGER_LABELS.project,
      inProjectBib: true,
    });
  }

  const searchedSources = [{ id: 'project', label: MANAGER_LABELS.project, count: projectRefs.length }];

  if (includeExternal) {
    const store = readStore();
    // Auto-pull Zotero live if API configured and cache is empty
    if (getSecret('zotero_user') && getSecret('zotero_key') && !(store.managers?.zotero?.entries?.length)) {
      await syncCitationManager('zotero').catch(() => null);
    }
    const freshStore = readStore();
    for (const meta of CITATION_MANAGERS) {
      const entries = freshStore.managers?.[meta.id]?.entries || [];
      if (!entries.length) continue;
      searchedSources.push({ id: meta.id, label: meta.label, count: entries.length });
      for (const e of entries) {
        const dupByDoi = e.doi && projectDoiSet.has(String(e.doi).toLowerCase());
        const dupByKey = e.key && projectKeySet.has(String(e.key).toLowerCase());
        if (dupByDoi || dupByKey) continue;
        candidates.push({
          ...e,
          bibtex: entryToBibtex(e),
          sourceManager: meta.id,
          sourceLabel: meta.label,
          inProjectBib: false,
        });
      }
    }
  }

  const scored = candidates.map((c) => {
    const titleToks = new Set(tokenize(c.title));
    const authorToks = new Set(tokenize(c.authors));
    const bodyToks = new Set(tokenize(`${c.journal} ${c.abstract} ${c.keywords} ${c.key}`));

    let score = 0;
    const matchedTerms = [];
    for (const qt of queryTokens) {
      if (titleToks.has(qt)) {
        score += 4;
        matchedTerms.push(qt);
      } else if (authorToks.has(qt)) {
        score += 5;
        matchedTerms.push(qt);
      } else if (bodyToks.has(qt)) {
        score += 2;
        matchedTerms.push(qt);
      } else if ([...titleToks, ...bodyToks].some((t) => t.startsWith(qt.slice(0, 5)) && qt.length >= 5)) {
        score += 1;
      }
    }
    if (c.year && yearHints.has(String(c.year))) score += 4;
    if (c.inProjectBib && score > 0) score += 0.5;
    return {
      ...c,
      score: Math.round(score * 10) / 10,
      matchedTerms: [...new Set(matchedTerms)].slice(0, 6),
    };
  });

  scored.sort((a, b) => b.score - a.score || Number(b.year || 0) - Number(a.year || 0));
  const best = queryTokens.length
    ? scored.filter((s) => s.score > 0).slice(0, limit)
    : scored.slice(0, limit);

  return {
    ok: true,
    sentence: cleanSentence,
    queryTerms: queryTokens.slice(0, 12),
    searchedSources,
    totalCandidates: candidates.length,
    matches: best.length ? best : scored.slice(0, Math.min(6, limit)),
    hasDirectMatch: best.length > 0,
  };
}

export async function listCitationCollections() {
  const zoteroUser = String(getSecret('zotero_user') || '').trim();
  const zoteroKey = String(getSecret('zotero_key') || '').trim();
  const mendeleyToken = String(getSecret('mendeley_token') || '').trim();
  const collections = [];

  if (zoteroUser && zoteroKey) {
    try {
      const res = await fetch(`https://api.zotero.org/users/${encodeURIComponent(zoteroUser)}/collections?limit=100`, {
        headers: { 'Zotero-API-Key': zoteroKey, 'Zotero-API-Version': '3' },
      });
      if (res.ok) {
        const list = await res.json().catch(() => []);
        collections.push({ manager: 'zotero', id: '', name: 'Zotero · Hauptbibliothek' });
        for (const c of Array.isArray(list) ? list : []) {
          const id = String(c?.key || c?.data?.key || '').trim();
          const name = String(c?.data?.name || '').trim();
          if (id && name) collections.push({ manager: 'zotero', id, name: `Zotero · ${name}` });
        }
      }
    } catch {
      collections.push({ manager: 'zotero', id: '', name: 'Zotero · Hauptbibliothek' });
    }
  }

  if (mendeleyToken) {
    try {
      const res = await fetch('https://api.mendeley.com/folders?limit=100', {
        headers: { Authorization: `Bearer ${mendeleyToken}`, Accept: 'application/vnd.mendeley-folder.1+json' },
      });
      if (res.ok) {
        const list = await res.json().catch(() => []);
        collections.push({ manager: 'mendeley', id: '', name: 'Mendeley · Alle Dokumente' });
        for (const f of Array.isArray(list) ? list : []) {
          const id = String(f?.id || '').trim();
          const name = String(f?.name || '').trim();
          if (id && name) collections.push({ manager: 'mendeley', id, name: `Mendeley · ${name}` });
        }
      }
    } catch {
      collections.push({ manager: 'mendeley', id: '', name: 'Mendeley · Alle Dokumente' });
    }
  }

  return {
    ok: true,
    zoteroConnected: Boolean(zoteroUser && zoteroKey),
    mendeleyConnected: Boolean(mendeleyToken),
    collections,
  };
}

export async function saveCitationToFolder({ manager = 'zotero', folderId = '', item = {} } = {}) {
  const title = String(item?.title || '').trim();
  if (!title) throw new Error('Titel der Quelle fehlt.');
  const authors = String(item?.authors || '')
    .split(/,|;|\band\b/i)
    .map((s) => s.trim())
    .filter(Boolean);

  if (manager === 'zotero') {
    const userId = String(getSecret('zotero_user') || '').trim();
    const apiKey = String(getSecret('zotero_key') || '').trim();
    if (!userId || !apiKey) {
      throw new Error('Zotero ist noch nicht verbunden. Bitte unter „Verbindungen“ anmelden.');
    }
    const creators = authors.map((full) => {
      const parts = full.split(/\s+/);
      if (parts.length >= 2) {
        return { creatorType: 'author', firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
      }
      return { creatorType: 'author', name: full };
    });
    const payload = [
      {
        itemType: 'journalArticle',
        title,
        creators,
        date: String(item.year || ''),
        publicationTitle: String(item.journal || ''),
        DOI: String(item.doi || ''),
        url: String(item.url || ''),
        abstractNote: String(item.abstract || '').slice(0, 2000),
        collections: folderId ? [String(folderId)] : [],
      },
    ];
    const res = await fetch(`https://api.zotero.org/users/${encodeURIComponent(userId)}/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Zotero-API-Key': apiKey,
        'Zotero-API-Version': '3',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(`Zotero-Speicherung fehlgeschlagen (HTTP ${res.status}): ${msg.slice(0, 160)}`);
    }
    return { ok: true, manager: 'zotero', folderId, message: 'Quelle in Zotero gespeichert.' };
  }

  if (manager === 'mendeley') {
    const token = String(getSecret('mendeley_token') || '').trim();
    if (!token) {
      throw new Error('Mendeley ist noch nicht verbunden. Bitte unter „Verbindungen“ anmelden.');
    }
    const mAuthors = authors.map((full) => {
      const parts = full.split(/\s+/);
      return parts.length >= 2
        ? { first_name: parts.slice(0, -1).join(' '), last_name: parts[parts.length - 1] }
        : { last_name: full };
    });
    const docBody = {
      title,
      type: 'journal',
      authors: mAuthors,
      year: Number(item.year) || undefined,
      source: String(item.journal || '') || undefined,
      identifiers: item.doi ? { doi: String(item.doi) } : undefined,
      websites: item.url ? [String(item.url)] : undefined,
      abstract: String(item.abstract || '').slice(0, 2000) || undefined,
    };
    const createRes = await fetch('https://api.mendeley.com/documents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/vnd.mendeley-document.1+json',
        Accept: 'application/vnd.mendeley-document.1+json',
      },
      body: JSON.stringify(docBody),
    });
    if (!createRes.ok) {
      throw new Error(`Mendeley-Speicherung fehlgeschlagen (HTTP ${createRes.status}).`);
    }
    const created = await createRes.json().catch(() => ({}));
    if (folderId && created?.id) {
      await fetch(`https://api.mendeley.com/folders/${encodeURIComponent(folderId)}/documents`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/vnd.mendeley-document.1+json',
        },
        body: JSON.stringify({ id: created.id }),
      }).catch(() => {});
    }
    return { ok: true, manager: 'mendeley', folderId, documentId: created?.id || '', message: 'Quelle in Mendeley gespeichert.' };
  }

  throw new Error('Unbekannter Literaturverwalter. Unterstützt werden Zotero und Mendeley.');
}

