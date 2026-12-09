import fs from 'node:fs';
import path from 'node:path';
import {
  ensureBibPath,
  findBibPath,
  getReferencePdfDirs,
  getZoteroMapPath,
  readSourceText,
} from './projects.js';
import { getSecret } from './services.js';

const LATEX_ACCENT_MAP = {
  '"': { a: 'ä', e: 'ë', i: 'ï', o: 'ö', u: 'ü', y: 'ÿ', A: 'Ä', E: 'Ë', I: 'Ï', O: 'Ö', U: 'Ü', Y: 'Ÿ' },
  "'": { a: 'á', c: 'ć', e: 'é', i: 'í', l: 'ĺ', n: 'ń', o: 'ó', r: 'ŕ', s: 'ś', u: 'ú', y: 'ý', z: 'ź', A: 'Á', C: 'Ć', E: 'É', I: 'Í', N: 'Ń', O: 'Ó', S: 'Ś', U: 'Ú', Y: 'Ý', Z: 'Ź' },
  '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' },
  '^': { a: 'â', c: 'ĉ', e: 'ê', g: 'ĝ', h: 'ĥ', i: 'î', j: 'ĵ', o: 'ô', s: 'ŝ', u: 'û', w: 'ŵ', y: 'ŷ', A: 'Â', E: 'Ê', I: 'Î', O: 'Ô', U: 'Û' },
  '~': { a: 'ã', i: 'ĩ', n: 'ñ', o: 'õ', u: 'ũ', A: 'Ã', N: 'Ñ', O: 'Õ' },
  '=': { a: 'ā', e: 'ē', i: 'ī', o: 'ō', u: 'ū', A: 'Ā', E: 'Ē', I: 'Ī', O: 'Ō', U: 'Ū' },
  '.': { c: 'ċ', e: 'ė', g: 'ġ', I: 'İ', z: 'ż', Z: 'Ż' },
  c: { c: 'ç', C: 'Ç', s: 'ş', S: 'Ş', t: 'ţ', T: 'Ţ' },
  v: { c: 'č', C: 'Č', d: 'ď', D: 'Ď', e: 'ě', E: 'Ě', n: 'ň', N: 'Ň', r: 'ř', R: 'Ř', s: 'š', S: 'Š', t: 'ť', T: 'Ť', z: 'ž', Z: 'Ž' },
  u: { a: 'ă', A: 'Ă', g: 'ğ', G: 'Ğ', u: 'ŭ', U: 'Ŭ' },
  H: { o: 'ő', O: 'Ő', u: 'ű', U: 'Ű' },
  r: { a: 'å', A: 'Å', u: 'ů', U: 'Ů' },
  k: { a: 'ą', A: 'Ą', e: 'ę', E: 'Ę' },
};

export function decodeLatexAccents(val) {
  let out = String(val || '');
  // Handle {\i} / \i dotless i inside accents first
  out = out.replace(/\\(["'`^~=.])\{\\i\}/g, (_, cmd) => LATEX_ACCENT_MAP[cmd]?.i || 'i');
  out = out.replace(/\\(["'`^~=.])\\i\b/g, (_, cmd) => LATEX_ACCENT_MAP[cmd]?.i || 'i');
  // Symbol accent commands: {\"u}, \"{u}, \"u, {\'e}, \'{e}, \'e, etc.
  out = out.replace(/\{\\(["'`^~=.])\s*\{?([A-Za-z])\}?\}/g, (m, cmd, ch) => LATEX_ACCENT_MAP[cmd]?.[ch] || ch);
  out = out.replace(/\\(["'`^~=.])\s*\{([A-Za-z])\}/g, (m, cmd, ch) => LATEX_ACCENT_MAP[cmd]?.[ch] || ch);
  out = out.replace(/\\(["'`^~=.])([A-Za-z])/g, (m, cmd, ch) => LATEX_ACCENT_MAP[cmd]?.[ch] || ch);
  // Letter accent commands: \v{c}, {\v{c}}, {\v c}, \c{c}, \u{g}, \H{o}, \r{a}, \k{a}
  out = out.replace(/\{\\([cvuHrk])\s*\{?([A-Za-z])\}?\}/g, (m, cmd, ch) => LATEX_ACCENT_MAP[cmd]?.[ch] || ch);
  out = out.replace(/\\([cvuHrk])\{([A-Za-z])\}/g, (m, cmd, ch) => LATEX_ACCENT_MAP[cmd]?.[ch] || ch);
  out = out.replace(/\\([cvuHrk])\s+([A-Za-z])/g, (m, cmd, ch) => LATEX_ACCENT_MAP[cmd]?.[ch] || ch);
  // Special letters & ligatures
  out = out
    .replace(/\{\\ss\}|\\ss\{\}|\\ss\b/g, 'ß')
    .replace(/\{\\aa\}|\\aa\{\}|\\aa\b/g, 'å')
    .replace(/\{\\AA\}|\\AA\{\}|\\AA\b/g, 'Å')
    .replace(/\{\\ae\}|\\ae\{\}|\\ae\b/g, 'æ')
    .replace(/\{\\AE\}|\\AE\{\}|\\AE\b/g, 'Æ')
    .replace(/\{\\oe\}|\\oe\{\}|\\oe\b/g, 'œ')
    .replace(/\{\\OE\}|\\OE\{\}|\\OE\b/g, 'Œ')
    .replace(/\{\\o\}|\\o\{\}|\\o\b/g, 'ø')
    .replace(/\{\\O\}|\\O\{\}|\\O\b/g, 'Ø')
    .replace(/\{\\l\}|\\l\{\}|\\l\b/g, 'ł')
    .replace(/\{\\L\}|\\L\{\}|\\L\b/g, 'Ł')
    .replace(/\\textendash\{\}|\\textendash\b/g, '–')
    .replace(/\\textemdash\{\}|\\textemdash\b/g, '—')
    .replace(/\\(?:textit|textbf|emph|textrm|textsc|textsf|texttt)\{([^{}]*)\}/g, '$1')
    .replace(/\\([&%$_#])/g, '$1')
    .replace(/~/g, ' ')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

function cleanBibValue(val) {
  let out = String(val || '').trim();
  while (
    (out.startsWith('{') && out.endsWith('}')) ||
    (out.startsWith('"') && out.endsWith('"'))
  ) {
    out = out.slice(1, -1).trim();
  }
  return decodeLatexAccents(out);
}

export function parseBibEntriesText(rawText) {
  const text = String(rawText || '');
  const entries = [];
  const startRe = /@([A-Za-z]+)\s*\{\s*([^,\s]+)\s*,/g;
  let m;
  while ((m = startRe.exec(text)) !== null) {
    const entryType = m[1].toLowerCase();
    if (entryType === 'string' || entryType === 'comment' || entryType === 'preamble') continue;
    const bibkey = m[2].trim();
    let i = m.index + m[0].length;
    let depth = 1;
    while (i < text.length && depth > 0) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') depth--;
      i++;
    }
    const rawBlock = text.slice(m.index, i).trim();
    const body = text.slice(m.index + m[0].length, i - 1);
    const fields = {};
    let p = 0;
    while (p < body.length) {
      while (p < body.length && /[\s,]/.test(body[p])) p++;
      if (p >= body.length) break;
      const eq = body.indexOf('=', p);
      if (eq < 0) break;
      const fieldName = body.slice(p, eq).trim().toLowerCase();
      p = eq + 1;
      while (p < body.length && /\s/.test(body[p])) p++;
      if (p >= body.length) break;

      let rawVal = '';
      if (body[p] === '{') {
        let d = 0;
        const valStart = p;
        while (p < body.length) {
          if (body[p] === '{') d++;
          else if (body[p] === '}') {
            d--;
            if (d === 0) {
              p++;
              break;
            }
          }
          p++;
        }
        rawVal = body.slice(valStart, p);
      } else if (body[p] === '"') {
        const valStart = p;
        p++;
        while (p < body.length) {
          if (body[p] === '\\') {
            p += 2;
            continue;
          }
          if (body[p] === '"') {
            p++;
            break;
          }
          p++;
        }
        rawVal = body.slice(valStart, p);
      } else {
        const valStart = p;
        while (p < body.length && body[p] !== ',') p++;
        rawVal = body.slice(valStart, p);
      }
      fields[fieldName] = cleanBibValue(rawVal);
    }

    entries.push({
      bibkey,
      type: entryType,
      title: fields.title || bibkey,
      creator: fields.author || fields.editor || '',
      venue: fields.journal || fields.booktitle || fields.publisher || fields.institution || '',
      date: fields.year || fields.date || '',
      volume: fields.volume || '',
      issue: fields.number || '',
      pages: fields.pages || '',
      doi: fields.doi || '',
      url: fields.url || (fields.doi ? `https://doi.org/${fields.doi}` : ''),
      note: fields.note || '',
      file: fields.file || '',
      rawBlock,
    });
    startRe.lastIndex = i;
  }
  return entries;
}

export function parseBibEntries(bibPath) {
  if (!bibPath || !fs.existsSync(bibPath)) return [];
  return parseBibEntriesText(fs.readFileSync(bibPath, 'utf8'));
}

export function citationNumbers(sourcePath) {
  const numbers = {};
  let text = '';
  try {
    text = readSourceText(sourcePath);
  } catch {
    return numbers;
  }
  let counter = 0;
  for (const m of text.matchAll(/\\(?:[A-Za-z]*cite[A-Za-z]*)\*?(?:\[[^\]]*\])*\{([^}]+)\}/g)) {
    for (const rawKey of m[1].split(',')) {
      const key = rawKey.trim();
      if (key && !(key in numbers)) {
        counter += 1;
        numbers[key] = counter;
      }
    }
  }
  return numbers;
}

export function citationKeys(sourcePath) {
  const bibPath = findBibPath(sourcePath);
  const entries = parseBibEntries(bibPath);
  const keys = new Set(entries.map((e) => e.bibkey));
  for (const k of Object.keys(citationNumbers(sourcePath))) {
    keys.add(k);
  }
  return [...keys];
}

export function citationForms(sourcePath) {
  const nums = citationNumbers(sourcePath);
  const out = {};
  for (const [k, v] of Object.entries(nums)) {
    out[k] = String(v);
  }
  return out;
}

const NAME_PARTICLES = new Set(['van', 'von', 'der', 'den', 'de', 'del', 'della', 'di', 'da', 'dos', 'das', 'du', 'la', 'le', 'st.', 'st', 'al', 'el', 'ben', 'bin', 'ten', 'ter']);

function extractSurname(rawAuthor) {
  const clean = decodeLatexAccents(rawAuthor).trim();
  if (!clean) return '';
  if (clean.includes(',')) {
    return clean.split(',')[0].trim();
  }
  // Corporate / institutional names without personal structure
  if (/\b(?:Commission|Agency|Ministry|Institute|University|Association|Organization|Organisation|Council|Society|Board|Office|Department|IEA|IRENA|IPCC|OECD|WHO|IEEE|ACM|UN|EU|Eurostat)\b/i.test(clean)) {
    return clean;
  }
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return clean;
  const surnameParts = [parts[parts.length - 1]];
  for (let i = parts.length - 2; i >= 1; i--) {
    if (NAME_PARTICLES.has(parts[i].toLowerCase())) {
      surnameParts.unshift(parts[i]);
    } else {
      break;
    }
  }
  return surnameParts.join(' ');
}

export function formatAuthorsShort(rawAuthors, style = 'harvard') {
  const raw = String(rawAuthors || '').trim();
  if (!raw) return '';
  let list = [];
  if (/\s+and\s+/i.test(raw)) {
    list = raw.split(/\s+and\s+/i).map((s) => s.trim()).filter(Boolean);
  } else if (raw.includes(';')) {
    list = raw.split(';').map((s) => s.trim()).filter(Boolean);
  } else {
    // Check if comma-separated full names ("Alice Smith, Bob Jones") vs single "Last, First"
    const commaParts = raw.split(',').map((s) => s.trim()).filter(Boolean);
    if (commaParts.length >= 2 && commaParts.every((p) => /\s/.test(p))) {
      list = commaParts;
    } else {
      list = [raw];
    }
  }
  const surnames = list.map(extractSurname).filter(Boolean);
  if (!surnames.length) return decodeLatexAccents(raw);
  if (surnames.length === 1) return surnames[0];
  if (surnames.length === 2) {
    return style === 'chicago' ? `${surnames[0]} and ${surnames[1]}` : `${surnames[0]} & ${surnames[1]}`;
  }
  if (style === 'chicago' && surnames.length === 3) {
    return `${surnames[0]}, ${surnames[1]}, and ${surnames[2]}`;
  }
  return `${surnames[0]} et al.`;
}

export function formatInTextCitation(style, keys = [], metaMap = {}) {
  const cleanKeys = (Array.isArray(keys) ? keys : String(keys || '').split(','))
    .map((k) => String(k || '').trim())
    .filter(Boolean);
  if (!cleanKeys.length) return '';
  if (style === 'harvard' || style === 'apa' || style === 'chicago') {
    const parts = cleanKeys.map((key) => {
      const entry = metaMap[key];
      const row = entry && typeof entry === 'object' ? entry : {};
      const authors = formatAuthorsShort(row.authors || row.creator || '', style);
      const year = String(row.year || row.date || '').replace(/[^0-9a-z]/gi, '').slice(0, 5);
      const label = authors || key;
      if (!year) return label;
      return style === 'chicago' ? `${label} ${year}` : `${label}, ${year}`;
    });
    return `(${parts.join('; ')})`;
  }
  const nums = cleanKeys.map((key, idx) => {
    const entry = metaMap[key];
    if (typeof entry === 'string' && entry.trim()) return entry.trim();
    if (entry && typeof entry === 'object' && entry.number) return String(entry.number);
    return String(idx + 1);
  });
  const body = nums.join(', ');
  return style === 'vancouver' ? `(${body})` : `[${body}]`;
}

export function citationMetadata(sourcePath) {
  const nums = citationNumbers(sourcePath);
  const bibPath = findBibPath(sourcePath);
  const entries = parseBibEntries(bibPath);
  const out = {};
  for (const e of entries) {
    out[e.bibkey] = {
      number: nums[e.bibkey] ? String(nums[e.bibkey]) : '',
      authors: e.creator || '',
      creator: e.creator || '',
      year: String(e.date || '').slice(0, 4),
      title: e.title || e.bibkey,
      venue: e.venue || '',
      doi: e.doi || '',
    };
  }
  for (const [k, v] of Object.entries(nums)) {
    if (!out[k]) {
      out[k] = { number: String(v), authors: '', creator: '', year: '', title: k, venue: '', doi: '' };
    } else if (!out[k].number) {
      out[k].number = String(v);
    }
  }
  return out;
}

function loadZoteroLinks(sourcePath) {
  const zPath = getZoteroMapPath(sourcePath);
  if (!zPath || !fs.existsSync(zPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(zPath, 'utf8')) || {};
  } catch {
    return {};
  }
}

export function findLocalReferencePdf(sourcePath, bibkey) {
  if (!bibkey) return '';
  const dirs = getReferencePdfDirs(sourcePath);
  const cleanKey = String(bibkey).replace(/[^A-Za-z0-9_.:+-]/g, '');
  for (const dir of dirs) {
    const exact = path.join(dir, `${cleanKey}.pdf`);
    if (fs.existsSync(exact)) return exact;
    try {
      for (const file of fs.readdirSync(dir)) {
        if (!file.toLowerCase().endsWith('.pdf')) continue;
        if (file.toLowerCase().startsWith(cleanKey.toLowerCase())) {
          return path.join(dir, file);
        }
      }
    } catch {
      // ignore
    }
  }
  return '';
}

export function listReferences(sourcePath, filterKeys = []) {
  const bibPath = findBibPath(sourcePath);
  const entries = parseBibEntries(bibPath);
  const numbers = citationNumbers(sourcePath);
  const zoteroMap = loadZoteroLinks(sourcePath);

  const byKey = new Map(entries.map((e) => [e.bibkey, e]));
  const wanted = filterKeys.length ? filterKeys : entries.map((e) => e.bibkey);

  const rows = [];
  for (const key of wanted) {
    const entry = byKey.get(key) || {
      bibkey: key,
      title: key,
      creator: '',
      venue: '',
      date: '',
      volume: '',
      issue: '',
      pages: '',
      doi: '',
      url: '',
      note: '',
    };
    const localPdf = findLocalReferencePdf(sourcePath, key);
    rows.push({
      ...entry,
      number: numbers[key] || null,
      local_pdf: Boolean(localPdf),
      zotero: zoteroMap[key] || null,
    });
  }

  return rows.sort((a, b) => (a.number || 999999) - (b.number || 999999));
}

// ---------------- Zotero Web API v3 ----------------

export function hasZoteroWeb() {
  return Boolean(getSecret('zotero_key') && getSecret('zotero_user'));
}

export async function searchZoteroWeb(query) {
  const apiKey = getSecret('zotero_key');
  const userId = getSecret('zotero_user');
  const q = String(query || '').trim();
  if (!apiKey || !userId || q.length < 2) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const prefix = userId.startsWith('groups/') ? userId : `users/${userId}`;
    const url = `https://api.zotero.org/${prefix}/items?q=${encodeURIComponent(q)}&limit=12&itemType=-attachment`;
    const res = await fetch(url, {
      headers: {
        'Zotero-API-Version': '3',
        'Zotero-API-Key': apiKey,
      },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (Array.isArray(data) ? data : []).map((item) => {
      const d = item.data || {};
      const creators = (d.creators || [])
        .map((c) => c.lastName || c.name || '')
        .filter(Boolean)
        .slice(0, 3)
        .join(', ');
      return {
        bibkey: d.citationKey || item.key,
        title: d.title || 'Ohne Titel',
        creator: creators,
        date: (d.date || '').slice(0, 4),
        source: d.publicationTitle || d.publisher || 'Zotero Web',
        doi: d.DOI || '',
        url: d.url || (d.DOI ? `https://doi.org/${d.DOI}` : ''),
        key: item.key,
        library: userId.startsWith('groups/') ? userId.slice(7) : 'personal',
      };
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function parseZoteroCreators(authorStr) {
  return String(authorStr || '')
    .split(/\s+and\s+|,\s*(?=[A-ZÄÖÜ])|;\s*/i)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((name) => {
      const parts = name.split(/\s+/);
      if (parts.length >= 2) {
        return {
          creatorType: 'author',
          firstName: parts.slice(0, -1).join(' '),
          lastName: parts[parts.length - 1],
        };
      }
      return { creatorType: 'author', name };
    });
}

export async function saveZoteroWeb(sourcePath, items = []) {
  const apiKey = getSecret('zotero_key');
  const userId = getSecret('zotero_user');
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return { saved: 0, target: 'none', zoteroConnected: Boolean(apiKey && userId) };

  if (apiKey && userId) {
    const prefix = userId.startsWith('groups/') ? userId : `users/${userId}`;
    const payload = list.map((item) => {
      const itemType =
        item.type === 'book'
          ? 'book'
          : item.type === 'conference'
            ? 'conferencePaper'
            : item.type === 'preprint'
              ? 'preprint'
              : item.type === 'chapter'
                ? 'bookSection'
                : 'journalArticle';
      const entry = {
        itemType,
        title: String(item.title || item.url || 'Quelle'),
        creators: parseZoteroCreators(item.authors || item.author || item.creator || ''),
        url: String(item.url || ''),
        DOI: String(item.doi || ''),
        date: String(item.year || item.date || ''),
      };
      if (itemType === 'book') {
        entry.publisher = String(item.publisher || item.source || item.venue || '');
      } else if (itemType === 'conferencePaper') {
        entry.proceedingsTitle = String(item.journal || item.source || item.venue || '');
        if (item.publisher) entry.publisher = String(item.publisher);
      } else if (itemType === 'preprint') {
        entry.repository = String(item.journal || item.source || 'Preprint');
      } else {
        entry.publicationTitle = String(item.journal || item.source || item.venue || '');
      }
      return entry;
    });
    const res = await fetch(`https://api.zotero.org/${prefix}/items`, {
      method: 'POST',
      headers: {
        'Zotero-API-Version': '3',
        'Zotero-API-Key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      return { saved: list.length, target: 'zotero-web', zoteroConnected: true };
    }
  }

  // Fallback: save directly into project references.bib so nothing is lost offline/without Zotero!
  if (sourcePath) {
    let added = 0;
    for (const item of list) {
      if (item.doi) {
        try {
          await importDoiToBib(sourcePath, item.doi);
          added++;
          continue;
        } catch {
          // fall through to metadata entry
        }
      }
      importMetadataToBib(sourcePath, item);
      added++;
    }
    return {
      saved: added,
      target: 'bibtex',
      zoteroConnected: false,
      note: 'In references.bib gespeichert (für direkten Zotero-Cloud-Sync oben Zotero API-Key & User-ID verbinden).',
    };
  }

  throw new Error('Zotero ist nicht verbunden (ZOTERO_API_KEY / ZOTERO_USER_ID fehlt).');
}

export async function searchCitations(sourcePath, query) {
  const q = String(query || '').trim().toLowerCase();
  const refs = listReferences(sourcePath);
  const matches = refs.filter((r) => {
    if (!q) return true;
    const hay = `${r.bibkey} ${r.title} ${r.creator} ${r.venue} ${r.date}`.toLowerCase();
    return q.split(/\s+/).every((part) => hay.includes(part));
  });
  const remote = q.length >= 2 && hasZoteroWeb() ? await searchZoteroWeb(q) : [];
  return {
    local: matches.slice(0, 30).map((r) => ({
      bibkey: r.bibkey,
      title: r.title,
      creator: r.creator,
      date: r.date,
      source: r.venue || r.bibkey,
      key: r.zotero?.key || '',
      library: r.zotero?.library || 'personal',
    })),
    items: remote,
    building: false,
    zotero_web: hasZoteroWeb(),
    notice: remote.length ? `${remote.length} Treffer aus Zotero Web` : '',
  };
}

// ---------------- DOI / arXiv -> BibTeX Builder & Importer ----------------

export function buildBibKey({ author = '', year = '', title = '' }, existingKeys = new Set()) {
  const firstAuthor = String(author || 'ref')
    .split(/,| and /i)[0]
    .trim()
    .split(/\s+/)
    .at(-1)
    ?.toLowerCase()
    .replace(/[^a-z0-9]/g, '') || 'ref';
  const yr = String(year || '').replace(/[^0-9]/g, '').slice(0, 4) || 'nd';
  const word = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .find((w) => w.length > 3 && !['with', 'from', 'that', 'this', 'using', 'based'].includes(w)) || 'study';
  const base = `${firstAuthor}${yr}${word}`;
  let key = base;
  let i = 2;
  while (existingKeys.has(key)) {
    key = `${base}${String.fromCharCode(96 + i)}`;
    i++;
  }
  return key;
}

export function formatBibtexEntry(meta, existingKeys = new Set()) {
  const rawType = String(meta.type || '').toLowerCase();
  const type =
    rawType === 'book'
      ? 'book'
      : rawType === 'conference' || rawType === 'inproceedings'
        ? 'inproceedings'
        : rawType === 'chapter'
          ? 'incollection'
          : meta.venue && /conference|proceedings|symposium/i.test(meta.venue)
            ? 'inproceedings'
            : 'article';
  const bibkey = meta.bibkey || buildBibKey(meta, existingKeys);
  const lines = [`@${type}{${bibkey},`];
  const push = (field, val) => {
    const clean = String(val || '').replace(/\s+/g, ' ').trim();
    if (clean) lines.push(`  ${field} = {${clean}},`);
  };
  push('author', meta.author || meta.creator);
  push('title', meta.title);
  push(type === 'inproceedings' || type === 'incollection' ? 'booktitle' : 'journal', meta.journal || meta.venue || meta.source);
  push('publisher', meta.publisher);
  push('year', meta.year || meta.date);
  push('volume', meta.volume);
  push('number', meta.issue);
  push('pages', meta.pages);
  push('doi', meta.doi);
  push('url', meta.url);
  lines.push('}');
  return { bibkey, entry: lines.join('\n') };
}

export function extractDoi(input) {
  const raw = String(input || '').trim();
  const doiMatch = /(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)/i.exec(raw);
  if (doiMatch) return { kind: 'doi', id: doiMatch[1].replace(/[.,;]+$/, '') };
  const arxivMatch = /(?:arxiv\.org\/(?:abs|pdf)\/|arxiv[:/\s]+)(\d{4}\.\d{4,5}(?:v\d+)?)/i.exec(raw);
  if (arxivMatch) return { kind: 'arxiv', id: arxivMatch[1] };
  return null;
}

export async function lookupDoiMetadata(doiOrArxiv) {
  const parsed = extractDoi(doiOrArxiv);
  if (!parsed) throw new Error('Bitte eine gültige DOI (z. B. 10.1016/...) oder arXiv-ID eingeben.');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    if (parsed.kind === 'arxiv') {
      const res = await fetch(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(parsed.id)}`, {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`arXiv-Abfrage fehlgeschlagen (HTTP ${res.status}).`);
      const xml = await res.text();
      const entryXml = /<entry>([\s\S]*?)<\/entry>/.exec(xml)?.[1];
      if (!entryXml) throw new Error('arXiv-Eintrag nicht gefunden.');
      const title = (/<title>([\s\S]*?)<\/title>/.exec(entryXml)?.[1] || '').replace(/\s+/g, ' ').trim();
      const authors = [...entryXml.matchAll(/<author>\s*<name>([^<]+)<\/name>/g)].map((m) => m[1].trim()).join(' and ');
      const published = /<published>(\d{4})/.exec(entryXml)?.[1] || '';
      return {
        type: 'article',
        title,
        author: authors,
        venue: `arXiv preprint arXiv:${parsed.id}`,
        year: published,
        url: `https://arxiv.org/abs/${parsed.id}`,
        doi: '',
      };
    }

    const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(parsed.id)}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'ManuskriptEditor/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`DOI ${parsed.id} wurde bei Crossref nicht gefunden.`);
    const data = await res.json();
    const w = data.message || {};
    const authors = (w.author || [])
      .map((a) => [a.family, a.given].filter(Boolean).join(', '))
      .filter(Boolean)
      .join(' and ');
    const year =
      w.published?.['date-parts']?.[0]?.[0] ||
      w['published-print']?.['date-parts']?.[0]?.[0] ||
      w['published-online']?.['date-parts']?.[0]?.[0] ||
      '';
    return {
      type: w.type === 'proceedings-article' ? 'inproceedings' : w.type === 'book' ? 'book' : 'article',
      title: Array.isArray(w.title) ? w.title[0] : w.title || parsed.id,
      author: authors,
      venue: Array.isArray(w['container-title']) ? w['container-title'][0] : '',
      year: String(year),
      volume: w.volume || '',
      issue: w.issue || '',
      pages: w.page || '',
      doi: parsed.id,
      url: `https://doi.org/${parsed.id}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function appendEntryToBib(sourcePath, meta) {
  const bibPath = ensureBibPath(sourcePath);
  const existing = parseBibEntries(bibPath);
  const existingKeys = new Set(existing.map((e) => e.bibkey));
  if (meta.doi) {
    const dup = existing.find((e) => e.doi && e.doi.toLowerCase() === meta.doi.toLowerCase());
    if (dup) {
      return { key: dup.bibkey, bibkey: dup.bibkey, duplicate: true, entry: '', total: existing.length };
    }
  }
  const { bibkey, entry } = formatBibtexEntry(meta, existingKeys);
  const prev = fs.existsSync(bibPath) ? fs.readFileSync(bibPath, 'utf8') : '';
  const sep = prev && !prev.endsWith('\n\n') ? (prev.endsWith('\n') ? '\n' : '\n\n') : '';
  fs.writeFileSync(bibPath, `${prev}${sep}${entry}\n`, 'utf8');
  return { key: bibkey, bibkey, duplicate: false, entry, total: existing.length + 1 };
}

export async function importDoiToBib(sourcePath, doiOrArxiv) {
  const meta = await lookupDoiMetadata(doiOrArxiv);
  const saved = appendEntryToBib(sourcePath, meta);
  return { ...saved, title: meta.title, doi: meta.doi };
}

export function importMetadataToBib(sourcePath, meta) {
  const saved = appendEntryToBib(sourcePath, {
    type: meta.type || '',
    title: meta.title || 'Quelle',
    author: meta.authors || meta.author || meta.creator || '',
    journal: meta.journal || '',
    venue: meta.venue || meta.journal || meta.source || '',
    publisher: meta.publisher || '',
    year: meta.year || meta.date || '',
    doi: meta.doi || '',
    url: meta.url || '',
  });
  return { ...saved, title: meta.title || 'Quelle' };
}

export function importRawBibtex(sourcePath, rawBibtex) {
  const incoming = parseBibEntriesText(rawBibtex);
  if (!incoming.length) {
    throw new Error('Kein gültiger BibTeX-Eintrag gefunden (z. B. @article{schluessel, ...}).');
  }
  const bibPath = ensureBibPath(sourcePath);
  const existing = parseBibEntries(bibPath);
  const existingKeys = new Set(existing.map((e) => e.bibkey));
  const existingDoi = new Set(existing.map((e) => (e.doi || '').toLowerCase()).filter(Boolean));
  const existingTitle = new Set(existing.map((e) => `${e.title}|${e.date}`.toLowerCase()));

  const blocks = [];
  const keys = [];
  const duplicates = [];

  for (const item of incoming) {
    const doiLower = (item.doi || '').toLowerCase();
    const titleSig = `${item.title}|${item.date}`.toLowerCase();
    if ((doiLower && existingDoi.has(doiLower)) || (item.title && existingTitle.has(titleSig))) {
      duplicates.push(item.bibkey);
      continue;
    }
    let finalKey = item.bibkey;
    if (existingKeys.has(finalKey)) {
      let suffix = 2;
      while (existingKeys.has(`${finalKey}_${suffix}`)) suffix++;
      finalKey = `${finalKey}_${suffix}`;
    }
    existingKeys.add(finalKey);
    if (doiLower) existingDoi.add(doiLower);
    if (item.title) existingTitle.add(titleSig);

    const updatedBlock = item.rawBlock.replace(
      /^(@[A-Za-z]+\s*\{\s*)([^,\s]+)(\s*,)/,
      `$1${finalKey}$3`
    );
    blocks.push(updatedBlock);
    keys.push(finalKey);
  }

  if (blocks.length) {
    const prev = fs.existsSync(bibPath) ? fs.readFileSync(bibPath, 'utf8') : '';
    const sep = prev && !prev.endsWith('\n\n') ? (prev.endsWith('\n') ? '\n' : '\n\n') : '';
    fs.writeFileSync(bibPath, `${prev}${sep}${blocks.join('\n\n')}\n`, 'utf8');
  }

  return {
    imported: keys.length,
    duplicates: duplicates.length,
    keys,
    key: keys[0] || duplicates[0] || '',
    total: existing.length + keys.length,
  };
}
