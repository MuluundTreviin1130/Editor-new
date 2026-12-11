import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { ROOT } from './projects.js';
import { assertPathWithin, sanitizeSlug } from './security.js';
import { fetchSafeRemotePdf, getSecret, resolveOpenAccessPdf } from './services.js';
import { ensureFreshCloudToken } from './oauth.js';

const MAX_PDF_BYTES = 30 * 1024 * 1024; // 30 MB per PDF

export function getLibraryRoot() {
  const custom = String(process.env.MANUSCRIPT_LIBRARY_DIR || '').trim();
  const dir = custom ? path.resolve(custom) : path.join(ROOT, '.manuscript-library');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getLibraryFile() {
  const root = getLibraryRoot();
  const fp = path.resolve(root, 'library.json');
  assertPathWithin(root, fp);
  return fp;
}

function getPdfDir() {
  const root = getLibraryRoot();
  const dir = path.resolve(root, 'pdfs');
  assertPathWithin(root, dir);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getTextDir() {
  const root = getLibraryRoot();
  const dir = path.resolve(root, 'texts');
  assertPathWithin(root, dir);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function defaultLibraryData() {
  return {
    version: 1,
    storageMode: 'local',
    cloudSync: {
      provider: '',
      folder: '4writing-Bibliothek',
      lastSyncedAt: '',
    },
    folders: [
      { id: 'inbox', name: 'Eingang / Ungelesen', parentId: '', color: '#16665b', createdAt: new Date().toISOString() },
      { id: 'core', name: 'Kernliteratur', parentId: '', color: '#2b59c3', createdAt: new Date().toISOString() },
    ],
    items: [],
  };
}

function readLibraryData() {
  const fp = getLibraryFile();
  if (!fs.existsSync(fp)) {
    const initial = defaultLibraryData();
    fs.writeFileSync(fp, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return defaultLibraryData();
    if (!Array.isArray(parsed.folders)) parsed.folders = defaultLibraryData().folders;
    if (!Array.isArray(parsed.items)) parsed.items = [];
    if (!parsed.cloudSync || typeof parsed.cloudSync !== 'object') {
      parsed.cloudSync = { provider: '', folder: '4writing-Bibliothek', lastSyncedAt: '' };
    }
    return parsed;
  } catch {
    return defaultLibraryData();
  }
}

function writeLibraryData(data) {
  const fp = getLibraryFile();
  const tmp = `${fp}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, fp);
}

export function normalizeDoi(raw) {
  return String(raw || '')
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .replace(/[.,;)\s]+$/, '')
    .toLowerCase();
}

function normalizeTitleKey(title, year) {
  const t = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/gi, ' ')
    .trim()
    .slice(0, 96);
  return t ? `${t}::${String(year || '').trim()}` : '';
}

function makeBibKey(item, usedKeys = new Set()) {
  const existing = String(item.bibkey || item.key || '').trim().replace(/[^a-zA-Z0-9_:-]/g, '');
  if (existing && !usedKeys.has(existing.toLowerCase())) {
    usedKeys.add(existing.toLowerCase());
    return existing;
  }
  const firstAuthor = String(
    item.authorList?.[0]?.name ||
    String(item.authors || '').split(/[,;&]|\band\b/i)[0] ||
    'ref'
  )
    .trim()
    .split(/\s+/)
    .pop() || 'ref';
  const slugAuthor = sanitizeSlug(firstAuthor, 'ref').replace(/-/g, '').slice(0, 18) || 'ref';
  const yr = String(item.year || '').match(/\d{4}/)?.[0] || '';
  const titleWord = sanitizeSlug(
    String(item.title || '')
      .split(/\s+/)
      .find((w) => w.length >= 4 && !/^(the|and|for|with|from|into|over|that|this|eine|einer|über|und|der|die|das)$/i.test(w)) || '',
    ''
  )
    .replace(/-/g, '')
    .slice(0, 12);
  let base = `${slugAuthor}${yr}${titleWord ? `_${titleWord}` : ''}`;
  if (!base || /^\d/.test(base)) base = `ref_${base || 'entry'}`;
  let candidate = base;
  let suffix = 2;
  while (usedKeys.has(candidate.toLowerCase())) {
    candidate = `${base}_${suffix++}`;
  }
  usedKeys.add(candidate.toLowerCase());
  return candidate;
}

function normalizeStringArray(val, max = 30) {
  if (!val) return [];
  const arr = Array.isArray(val) ? val : String(val).split(/[,;]\s*/);
  const out = [];
  const seen = new Set();
  for (const raw of arr) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean.slice(0, 120));
    if (out.length >= max) break;
  }
  return out;
}

function normalizeAuthorList(rawList, authorsStr = '') {
  if (Array.isArray(rawList) && rawList.length) {
    return rawList
      .slice(0, 40)
      .map((a) => {
        if (typeof a === 'string') return { name: a.trim(), orcid: '', affiliation: '', country: '' };
        return {
          name: String(a?.name || a?.display_name || '').trim(),
          orcid: String(a?.orcid || '').trim(),
          affiliation: String(a?.affiliation || a?.institution || '').trim(),
          country: String(a?.country || a?.country_code || '').trim().toUpperCase().slice(0, 4),
        };
      })
      .filter((a) => a.name);
  }
  if (!authorsStr) return [];
  return String(authorsStr)
    .split(/\s*;\s*|\s+and\s+|\s*,\s*(?=[A-ZÄÖÜ][a-zäöüß]+\s)/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30)
    .map((name) => ({ name, orcid: '', affiliation: '', country: '' }));
}

function sanitizeIncomingItem(raw, usedKeys, defaults = {}) {
  const now = new Date().toISOString();
  const doi = normalizeDoi(raw?.doi);
  const title = String(raw?.title || '').replace(/\s+/g, ' ').trim() || 'Ohne Titel';
  const yearNum = Number(String(raw?.year || '').match(/\d{4}/)?.[0] || 0) || null;
  const authorList = normalizeAuthorList(raw?.authorList || raw?.authorsDetailed, raw?.authors);
  const authors =
    String(raw?.authors || '').trim() ||
    authorList.map((a) => a.name).join(', ');
  const countries = normalizeStringArray(
    raw?.countries || authorList.map((a) => a.country).filter(Boolean),
    15
  ).map((c) => c.toUpperCase());
  const institutions = normalizeStringArray(
    raw?.institutions || authorList.map((a) => a.affiliation).filter(Boolean),
    15
  );
  const keywords = normalizeStringArray(raw?.keywords || raw?.concepts || raw?.topics, 25);
  const topics = normalizeStringArray(raw?.topics || raw?.concepts, 15);
  const folders = normalizeStringArray(
    [...(Array.isArray(raw?.folders) ? raw.folders : []), ...(defaults.folderId ? [defaults.folderId] : [])],
    20
  );
  const tags = normalizeStringArray(
    [...(Array.isArray(raw?.tags) ? raw.tags : []), ...(Array.isArray(defaults.tags) ? defaults.tags : [])],
    25
  );
  const projects = normalizeStringArray(
    [...(Array.isArray(raw?.projects) ? raw.projects : []), ...(defaults.projectKey ? [defaults.projectKey] : [])],
    20
  );

  return {
    id: String(raw?.id || crypto.randomUUID()),
    bibkey: makeBibKey({ ...raw, title, authors, authorList, year: yearNum }, usedKeys),
    title,
    authors,
    authorList,
    year: yearNum,
    journal: String(raw?.journal || raw?.venue || '').trim(),
    publisher: String(raw?.publisher || '').trim(),
    doi,
    url: String(raw?.url || (doi ? `https://doi.org/${doi}` : '')).trim(),
    pdfUrl: String(raw?.pdfUrl || raw?.oaPdfUrl || '').trim(),
    type: String(raw?.type || 'article').trim().toLowerCase(),
    abstract: String(raw?.abstract || '').trim().slice(0, 12000),
    keywords,
    topics,
    countries,
    institutions,
    cited_by_count: Math.max(0, Number(raw?.cited_by_count || raw?.citations || 0) || 0),
    referenced_works: Array.isArray(raw?.referenced_works) ? raw.referenced_works.slice(0, 60).map(String) : [],
    openalexId: String(raw?.openalexId || raw?.workId || '').trim(),
    quartile: String(raw?.quartile || '').trim().toUpperCase(),
    openAccess: Boolean(raw?.openAccess || raw?.pdfUrl),
    retracted: Boolean(raw?.retracted),
    retractionNote: String(raw?.retractionNote || '').trim(),
    tldr: String(raw?.tldr || '').trim(),
    sourceDb: String(raw?.databaseLabel || raw?.database || raw?.source || 'Manuell').trim(),
    folders,
    tags,
    projects,
    readStatus: ['unread', 'reading', 'read', 'cited'].includes(raw?.readStatus) ? raw.readStatus : 'unread',
    rating: Math.max(0, Math.min(5, Number(raw?.rating || 0) || 0)),
    notes: String(raw?.notes || '').slice(0, 30000),
    annotations: Array.isArray(raw?.annotations) ? raw.annotations.slice(0, 100) : [],
    pdfFile: String(raw?.pdfFile || ''),
    pdfSize: Number(raw?.pdfSize || 0) || 0,
    pdfPageCount: Number(raw?.pdfPageCount || 0) || 0,
    hasFullText: Boolean(raw?.hasFullText),
    aiProfile: raw?.aiProfile && typeof raw.aiProfile === 'object' ? raw.aiProfile : null,
    elicitFields: raw?.elicitFields && typeof raw.elicitFields === 'object' ? raw.elicitFields : {},
    prismaStatus: ['unscreened', 'included', 'excluded', 'maybe'].includes(raw?.prismaStatus) ? raw.prismaStatus : 'unscreened',
    prismaReason: String(raw?.prismaReason || '').trim(),
    clusterId: raw?.clusterId ?? null,
    clusterLabel: String(raw?.clusterLabel || '').trim(),
    addedAt: String(raw?.addedAt || now),
    updatedAt: now,
  };
}

function computeStorageStats(data) {
  const libFile = getLibraryFile();
  const pdfDir = getPdfDir();
  const textDir = getTextDir();
  let metadataBytes = 0;
  try { metadataBytes = fs.statSync(libFile).size; } catch { metadataBytes = 0; }
  let pdfBytes = 0;
  let pdfFiles = 0;
  try {
    for (const f of fs.readdirSync(pdfDir)) {
      const st = fs.statSync(path.join(pdfDir, f));
      if (st.isFile()) {
        pdfBytes += st.size;
        pdfFiles += 1;
      }
    }
  } catch { /* ignore */ }
  let textBytes = 0;
  try {
    for (const f of fs.readdirSync(textDir)) {
      const st = fs.statSync(path.join(textDir, f));
      if (st.isFile()) textBytes += st.size;
    }
  } catch { /* ignore */ }

  return {
    itemCount: data.items.length,
    folderCount: data.folders.length,
    pdfCount: pdfFiles,
    metadataBytes,
    pdfBytes,
    textBytes,
    totalBytes: metadataBytes + pdfBytes + textBytes,
    metadataMb: Number((metadataBytes / (1024 * 1024)).toFixed(2)),
    pdfMb: Number((pdfBytes / (1024 * 1024)).toFixed(2)),
    totalMb: Number(((metadataBytes + pdfBytes + textBytes) / (1024 * 1024)).toFixed(2)),
    storageMode: data.storageMode || 'local',
    cloudSync: data.cloudSync || { provider: '', folder: '4writing-Bibliothek', lastSyncedAt: '' },
  };
}

export function getLibrarySnapshot({ folderId = '', projectKey = '', tag = '', readStatus = '', query = '', onlyWithPdf = false } = {}) {
  const data = readLibraryData();
  const q = String(query || '').trim().toLowerCase();
  const allTags = new Set();
  const folderCounts = new Map();
  let unassignedCount = 0;
  for (const item of data.items) {
    for (const t of item.tags || []) allTags.add(t);
    if (!item.folders?.length) unassignedCount += 1;
    for (const fid of item.folders || []) {
      folderCounts.set(fid, (folderCounts.get(fid) || 0) + 1);
    }
  }

  let items = data.items;
  if (folderId === '__unassigned__') {
    items = items.filter((it) => !it.folders?.length);
  } else if (folderId) {
    items = items.filter((it) => (it.folders || []).includes(folderId));
  }
  if (projectKey) {
    items = items.filter((it) => (it.projects || []).includes(projectKey));
  }
  if (tag) {
    items = items.filter((it) => (it.tags || []).includes(tag));
  }
  if (readStatus) {
    items = items.filter((it) => it.readStatus === readStatus);
  }
  if (onlyWithPdf) {
    items = items.filter((it) => Boolean(it.pdfFile || it.pdfUrl));
  }
  if (q) {
    const tokens = q.split(/\s+/).filter(Boolean);
    items = items.filter((it) => {
      const hay = [
        it.title,
        it.authors,
        it.journal,
        it.publisher,
        it.doi,
        it.year,
        it.bibkey,
        it.notes,
        (it.keywords || []).join(' '),
        (it.tags || []).join(' '),
        it.clusterLabel,
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
  }

  const folders = data.folders.map((f) => ({
    ...f,
    count: folderCounts.get(f.id) || 0,
  }));

  return {
    ok: true,
    folders,
    unassignedCount,
    tags: [...allTags].sort((a, b) => a.localeCompare(b)),
    items,
    stats: computeStorageStats(data),
  };
}

export function createLibraryFolder({ name = '', parentId = '', color = '#16665b' } = {}) {
  const cleanName = String(name || '').trim().slice(0, 80);
  if (!cleanName) throw new Error('Ordnername darf nicht leer sein.');
  const data = readLibraryData();
  const cleanParent = String(parentId || '').trim();
  if (cleanParent && !data.folders.some((f) => f.id === cleanParent)) {
    throw new Error('Übergeordneter Ordner nicht gefunden.');
  }
  const folder = {
    id: `fld_${crypto.randomBytes(5).toString('hex')}`,
    name: cleanName,
    parentId: cleanParent,
    color: /^#[0-9a-f]{3,8}$/i.test(String(color || '')) ? String(color) : '#16665b',
    createdAt: new Date().toISOString(),
  };
  data.folders.push(folder);
  writeLibraryData(data);
  return { ok: true, folder, folders: data.folders };
}

export function renameLibraryFolder(id, name) {
  const cleanName = String(name || '').trim().slice(0, 80);
  if (!cleanName) throw new Error('Ordnername darf nicht leer sein.');
  const data = readLibraryData();
  const folder = data.folders.find((f) => f.id === id);
  if (!folder) throw new Error('Ordner nicht gefunden.');
  folder.name = cleanName;
  writeLibraryData(data);
  return { ok: true, folder };
}

export function deleteLibraryFolder(id) {
  const data = readLibraryData();
  const idx = data.folders.findIndex((f) => f.id === id);
  if (idx < 0) throw new Error('Ordner nicht gefunden.');
  data.folders.splice(idx, 1);
  for (const f of data.folders) {
    if (f.parentId === id) f.parentId = '';
  }
  for (const item of data.items) {
    if (Array.isArray(item.folders)) {
      item.folders = item.folders.filter((fid) => fid !== id);
    }
  }
  writeLibraryData(data);
  return { ok: true, id };
}

export function upsertLibraryItems(incoming = [], { folderId = '', projectKey = '', tags = [] } = {}) {
  const list = Array.isArray(incoming) ? incoming : [incoming];
  if (!list.length) return { ok: true, added: 0, updated: 0, total: 0, items: [] };
  const data = readLibraryData();
  const usedKeys = new Set(data.items.map((it) => String(it.bibkey || '').toLowerCase()).filter(Boolean));
  const byDoi = new Map();
  const byTitle = new Map();
  for (const it of data.items) {
    if (it.doi) byDoi.set(it.doi, it);
    const tk = normalizeTitleKey(it.title, it.year);
    if (tk) byTitle.set(tk, it);
  }

  let added = 0;
  let updated = 0;
  const touched = [];

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const doi = normalizeDoi(raw.doi);
    const tk = normalizeTitleKey(raw.title, raw.year);
    const existing = (doi && byDoi.get(doi)) || (tk && byTitle.get(tk)) || null;

    if (existing) {
      // Merge richer metadata without losing user notes, PDF, or AI extractions
      if (folderId && !(existing.folders || []).includes(folderId)) {
        existing.folders = [...(existing.folders || []), folderId];
      }
      if (projectKey && !(existing.projects || []).includes(projectKey)) {
        existing.projects = [...(existing.projects || []), projectKey];
      }
      if (Array.isArray(tags) && tags.length) {
        existing.tags = normalizeStringArray([...(existing.tags || []), ...tags], 25);
      }
      if (!existing.abstract && raw.abstract) existing.abstract = String(raw.abstract).trim().slice(0, 12000);
      if (!existing.pdfUrl && raw.pdfUrl) existing.pdfUrl = String(raw.pdfUrl).trim();
      if (!existing.quartile && raw.quartile) existing.quartile = String(raw.quartile).trim().toUpperCase();
      if (!existing.tldr && raw.tldr) existing.tldr = String(raw.tldr).trim();
      if (Number(raw.cited_by_count || 0) > Number(existing.cited_by_count || 0)) {
        existing.cited_by_count = Number(raw.cited_by_count);
      }
      if (Array.isArray(raw.keywords) && raw.keywords.length) {
        existing.keywords = normalizeStringArray([...(existing.keywords || []), ...raw.keywords], 25);
      }
      if (Array.isArray(raw.topics) && raw.topics.length) {
        existing.topics = normalizeStringArray([...(existing.topics || []), ...raw.topics], 15);
      }
      if (Array.isArray(raw.countries) && raw.countries.length) {
        existing.countries = normalizeStringArray([...(existing.countries || []), ...raw.countries], 15).map((c) => c.toUpperCase());
      }
      if (Array.isArray(raw.institutions) && raw.institutions.length) {
        existing.institutions = normalizeStringArray([...(existing.institutions || []), ...raw.institutions], 15);
      }
      if (raw.retracted) {
        existing.retracted = true;
        if (raw.retractionNote) existing.retractionNote = String(raw.retractionNote);
      }
      if (raw.elicitFields && typeof raw.elicitFields === 'object') {
        existing.elicitFields = { ...(existing.elicitFields || {}), ...raw.elicitFields };
      }
      existing.updatedAt = new Date().toISOString();
      updated += 1;
      touched.push(existing);
    } else {
      const fresh = sanitizeIncomingItem(raw, usedKeys, { folderId, projectKey, tags });
      data.items.unshift(fresh);
      if (fresh.doi) byDoi.set(fresh.doi, fresh);
      const ntk = normalizeTitleKey(fresh.title, fresh.year);
      if (ntk) byTitle.set(ntk, fresh);
      added += 1;
      touched.push(fresh);
    }
  }

  writeLibraryData(data);
  return {
    ok: true,
    added,
    updated,
    total: data.items.length,
    items: touched.slice(0, 50),
    stats: computeStorageStats(data),
  };
}

export function updateLibraryItem(id, patch = {}) {
  const data = readLibraryData();
  const item = data.items.find((it) => it.id === id);
  if (!item) throw new Error('Eintrag in „Meine Bibliothek“ nicht gefunden.');

  if (typeof patch.title === 'string' && patch.title.trim()) item.title = patch.title.trim();
  if (typeof patch.authors === 'string') item.authors = patch.authors.trim();
  if (patch.year !== undefined) item.year = Number(patch.year) || null;
  if (typeof patch.journal === 'string') item.journal = patch.journal.trim();
  if (typeof patch.publisher === 'string') item.publisher = patch.publisher.trim();
  if (typeof patch.doi === 'string') item.doi = normalizeDoi(patch.doi);
  if (typeof patch.url === 'string') item.url = patch.url.trim();
  if (typeof patch.pdfUrl === 'string') item.pdfUrl = patch.pdfUrl.trim();
  if (typeof patch.abstract === 'string') item.abstract = patch.abstract.trim().slice(0, 12000);
  if (typeof patch.notes === 'string') item.notes = patch.notes.slice(0, 30000);
  if (Array.isArray(patch.folders)) item.folders = normalizeStringArray(patch.folders, 20);
  if (Array.isArray(patch.tags)) item.tags = normalizeStringArray(patch.tags, 25);
  if (Array.isArray(patch.projects)) item.projects = normalizeStringArray(patch.projects, 20);
  if (Array.isArray(patch.keywords)) item.keywords = normalizeStringArray(patch.keywords, 25);
  if (['unread', 'reading', 'read', 'cited'].includes(patch.readStatus)) item.readStatus = patch.readStatus;
  if (patch.rating !== undefined) item.rating = Math.max(0, Math.min(5, Number(patch.rating) || 0));
  if (Array.isArray(patch.annotations)) item.annotations = patch.annotations.slice(0, 100);
  if (patch.aiProfile && typeof patch.aiProfile === 'object') item.aiProfile = patch.aiProfile;
  if (patch.elicitFields && typeof patch.elicitFields === 'object') {
    item.elicitFields = { ...(item.elicitFields || {}), ...patch.elicitFields };
  }
  if (['unscreened', 'included', 'excluded', 'maybe'].includes(patch.prismaStatus)) {
    item.prismaStatus = patch.prismaStatus;
  }
  if (typeof patch.prismaReason === 'string') item.prismaReason = patch.prismaReason.trim().slice(0, 600);
  if (patch.clusterId !== undefined) item.clusterId = patch.clusterId;
  if (typeof patch.clusterLabel === 'string') item.clusterLabel = patch.clusterLabel.trim().slice(0, 120);

  item.updatedAt = new Date().toISOString();
  writeLibraryData(data);
  return { ok: true, item };
}

export function deleteLibraryItems(ids = []) {
  const idSet = new Set((Array.isArray(ids) ? ids : [ids]).map(String));
  if (!idSet.size) return { ok: true, deleted: 0 };
  const data = readLibraryData();
  const pdfDir = getPdfDir();
  const textDir = getTextDir();
  let deleted = 0;
  const kept = [];
  for (const item of data.items) {
    if (idSet.has(item.id)) {
      deleted += 1;
      if (item.pdfFile) {
        try {
          const p = path.resolve(pdfDir, path.basename(item.pdfFile));
          assertPathWithin(pdfDir, p);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch { /* ignore */ }
      }
      try {
        const t = path.resolve(textDir, `${path.basename(item.id)}.txt`);
        assertPathWithin(textDir, t);
        if (fs.existsSync(t)) fs.unlinkSync(t);
      } catch { /* ignore */ }
    } else {
      kept.push(item);
    }
  }
  data.items = kept;
  writeLibraryData(data);
  return { ok: true, deleted, stats: computeStorageStats(data) };
}

export async function extractPdfPagesLocal(buffer) {
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
      isEvalSupported: false,
      verbosity: 0,
    });
    const doc = await loadingTask.promise;
    const maxPages = Math.min(doc.numPages || 0, 40);
    const pages = [];
    for (let p = 1; p <= maxPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const line = (tc.items || [])
        .map((it) => (typeof it?.str === 'string' ? it.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (line) pages.push(`[Seite ${p}] ${line}`);
    }
    const metaInfo = await doc.getMetadata().catch(() => null);
    await doc.destroy().catch(() => {});
    const fullText = pages.join('\n\n').slice(0, 120000);
    const doiMatch = /\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/.exec(fullText);
    const yearMatch = /\b(19\d{2}|20[0-3]\d)\b/.exec(fullText.slice(0, 3000));
    return {
      text: fullText,
      pageCount: doc.numPages || maxPages,
      doi: doiMatch ? normalizeDoi(doiMatch[1]) : '',
      year: yearMatch ? Number(yearMatch[1]) : null,
      title: String(metaInfo?.info?.Title || '').trim(),
      author: String(metaInfo?.info?.Author || '').trim(),
    };
  } catch {
    return { text: '', pageCount: 0, doi: '', year: null, title: '', author: '' };
  }
}

export async function attachLibraryPdf(id, { filename = 'paper.pdf', base64 = '', buffer = null, extractorFn = null } = {}) {
  const data = readLibraryData();
  const item = data.items.find((it) => it.id === id);
  if (!item) throw new Error('Eintrag in „Meine Bibliothek“ nicht gefunden.');

  const buf = Buffer.isBuffer(buffer)
    ? buffer
    : Buffer.from(String(base64 || '').replace(/^data:[^;]+;base64,/, '').trim(), 'base64');
  if (!buf.length) throw new Error('Leere PDF-Datei.');
  if (buf.length > MAX_PDF_BYTES) {
    throw new Error(`PDF überschreitet das Limit von ${Math.round(MAX_PDF_BYTES / (1024 * 1024))} MB.`);
  }
  if (buf.subarray(0, 4).toString('ascii') !== '%PDF') {
    throw new Error('Die Datei ist kein gültiges PDF-Dokument.');
  }

  const pdfDir = getPdfDir();
  const safeName = `${sanitizeSlug(item.id, 'item')}.pdf`;
  const pdfPath = path.resolve(pdfDir, safeName);
  assertPathWithin(pdfDir, pdfPath);
  fs.writeFileSync(pdfPath, buf);

  let extracted = null;
  if (typeof extractorFn === 'function') {
    try {
      extracted = await extractorFn(buf, filename);
    } catch {
      extracted = null;
    }
  }
  if (!extracted || !extracted.text) {
    extracted = await extractPdfPagesLocal(buf);
  }

  if (extracted?.text) {
    const textDir = getTextDir();
    const txtPath = path.resolve(textDir, `${sanitizeSlug(item.id, 'item')}.txt`);
    assertPathWithin(textDir, txtPath);
    fs.writeFileSync(txtPath, extracted.text, 'utf8');
    item.hasFullText = true;
  }

  item.pdfFile = safeName;
  item.pdfSize = buf.length;
  item.pdfPageCount = Number(extracted?.pageCount || 0) || item.pdfPageCount || 0;
  if (!item.doi && extracted?.doi) item.doi = extracted.doi;
  if (!item.year && extracted?.year) item.year = extracted.year;
  if ((!item.title || item.title === 'Ohne Titel') && extracted?.title && extracted.title.length >= 5) {
    item.title = extracted.title;
  }
  item.openAccess = true;
  item.updatedAt = new Date().toISOString();

  writeLibraryData(data);
  return { ok: true, item, extractedChars: extracted?.text?.length || 0, stats: computeStorageStats(data) };
}

export async function createLibraryItemFromPdf({ filename = 'paper.pdf', base64 = '', folderId = '', projectKey = '', extractorFn = null } = {}) {
  const cleanTitle = path.basename(String(filename || 'paper.pdf'), path.extname(String(filename || 'paper.pdf')))
    .replace(/[_-]+/g, ' ')
    .trim() || 'Hochgeladenes PDF';
  const created = upsertLibraryItems([{ title: cleanTitle, type: 'article', sourceDb: 'PDF-Upload' }], { folderId, projectKey });
  const item = created.items[0];
  if (!item) throw new Error('Eintrag konnte nicht angelegt werden.');
  return attachLibraryPdf(item.id, { filename, base64, extractorFn });
}

export function getLibraryItemById(id) {
  const data = readLibraryData();
  return data.items.find((it) => it.id === id) || null;
}

export function getLibraryPdfFile(id) {
  const item = getLibraryItemById(id);
  if (!item || !item.pdfFile) throw new Error('Für diesen Eintrag ist kein lokales PDF gespeichert.');
  const pdfDir = getPdfDir();
  const fp = path.resolve(pdfDir, path.basename(item.pdfFile));
  assertPathWithin(pdfDir, fp);
  if (!fs.existsSync(fp)) throw new Error('PDF-Datei fehlt im lokalen Speicher.');
  return {
    filePath: fp,
    filename: `${sanitizeSlug(item.bibkey || item.title, 'paper')}.pdf`,
    item,
  };
}

export function getLibraryFullText(id) {
  const item = getLibraryItemById(id);
  if (!item) return { item: null, text: '' };
  const textDir = getTextDir();
  const fp = path.resolve(textDir, `${sanitizeSlug(item.id, 'item')}.txt`);
  assertPathWithin(textDir, fp);
  const text = fs.existsSync(fp) ? fs.readFileSync(fp, 'utf8') : '';
  return { item, text };
}

// ---------------- Multi-Format Bibliometric Exports ----------------

function escapeBibValue(val) {
  return String(val || '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}

export function libraryItemsToBibtex(items = []) {
  return items
    .map((it) => {
      const bibType =
        it.type === 'book'
          ? 'book'
          : it.type === 'chapter'
            ? 'incollection'
            : it.type === 'conference'
              ? 'inproceedings'
              : it.type === 'preprint'
                ? 'misc'
                : 'article';
      const fields = [
        `  title = {${escapeBibValue(it.title)}}`,
        it.authors ? `  author = {${escapeBibValue(it.authors)}}` : '',
        it.year ? `  year = {${it.year}}` : '',
        it.journal ? `  ${bibType === 'inproceedings' ? 'booktitle' : 'journal'} = {${escapeBibValue(it.journal)}}` : '',
        it.publisher ? `  publisher = {${escapeBibValue(it.publisher)}}` : '',
        it.doi ? `  doi = {${escapeBibValue(it.doi)}}` : '',
        it.url ? `  url = {${escapeBibValue(it.url)}}` : '',
        it.keywords?.length ? `  keywords = {${escapeBibValue(it.keywords.join(', '))}}` : '',
        it.abstract ? `  abstract = {${escapeBibValue(it.abstract.slice(0, 2000))}}` : '',
        it.notes ? `  annote = {${escapeBibValue(it.notes.slice(0, 1000))}}` : '',
      ].filter(Boolean);
      return `@${bibType}{${it.bibkey || 'ref'},\n${fields.join(',\n')}\n}`;
    })
    .join('\n\n');
}

export function libraryItemsToRis(items = []) {
  return items
    .map((it) => {
      const ty =
        it.type === 'book'
          ? 'BOOK'
          : it.type === 'chapter'
            ? 'CHAP'
            : it.type === 'conference'
              ? 'CONF'
              : 'JOUR';
      const lines = [`TY  - ${ty}`, `TI  - ${it.title || ''}`];
      const authors = (it.authorList?.length ? it.authorList.map((a) => a.name) : String(it.authors || '').split(/;\s*|,\s*/)).filter(Boolean);
      for (const a of authors) lines.push(`AU  - ${a}`);
      if (it.year) lines.push(`PY  - ${it.year}`);
      if (it.journal) lines.push(`JO  - ${it.journal}`);
      if (it.publisher) lines.push(`PB  - ${it.publisher}`);
      if (it.doi) lines.push(`DO  - ${it.doi}`);
      if (it.url) lines.push(`UR  - ${it.url}`);
      if (it.abstract) lines.push(`AB  - ${it.abstract.replace(/\r?\n/g, ' ')}`);
      for (const kw of it.keywords || []) lines.push(`KW  - ${kw}`);
      if (it.notes) lines.push(`N1  - ${it.notes.replace(/\r?\n/g, ' ')}`);
      lines.push('ER  - ');
      return lines.join('\r\n');
    })
    .join('\r\n\r\n');
}

export function libraryItemsToCslJson(items = []) {
  const csl = items.map((it) => ({
    id: it.bibkey || it.id,
    type:
      it.type === 'book'
        ? 'book'
        : it.type === 'chapter'
          ? 'chapter'
          : it.type === 'conference'
            ? 'paper-conference'
            : 'article-journal',
    title: it.title || '',
    author: (it.authorList?.length ? it.authorList.map((a) => a.name) : String(it.authors || '').split(/,\s*/))
      .filter(Boolean)
      .map((name) => {
        const parts = name.trim().split(/\s+/);
        return parts.length > 1
          ? { given: parts.slice(0, -1).join(' '), family: parts[parts.length - 1] }
          : { literal: name.trim() };
      }),
    issued: it.year ? { 'date-parts': [[Number(it.year)]] } : undefined,
    'container-title': it.journal || undefined,
    publisher: it.publisher || undefined,
    DOI: it.doi || undefined,
    URL: it.url || undefined,
    abstract: it.abstract || undefined,
    keyword: it.keywords?.join(', ') || undefined,
    note: it.notes || undefined,
  }));
  return JSON.stringify(csl, null, 2);
}

function csvCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function libraryItemsToCsv(items = []) {
  const extraCols = [];
  const seenExtra = new Set();
  for (const it of items) {
    for (const k of Object.keys(it.elicitFields || {})) {
      if (!seenExtra.has(k)) {
        seenExtra.add(k);
        extraCols.push(k);
      }
    }
  }
  const headers = [
    'bibkey',
    'title',
    'authors',
    'year',
    'journal',
    'publisher',
    'type',
    'doi',
    'cited_by_count',
    'quartile',
    'open_access',
    'retracted',
    'countries',
    'institutions',
    'keywords',
    'read_status',
    'prisma_status',
    'cluster',
    'tags',
    'notes',
    'ai_research_question',
    'ai_method',
    'ai_findings',
    'ai_limitations',
    'pdf_url',
    ...extraCols,
  ];
  const rows = items.map((it) => [
    it.bibkey,
    it.title,
    it.authors,
    it.year || '',
    it.journal,
    it.publisher,
    it.type,
    it.doi,
    it.cited_by_count || 0,
    it.quartile || '',
    it.openAccess ? 'yes' : 'no',
    it.retracted ? 'yes' : 'no',
    (it.countries || []).join('; '),
    (it.institutions || []).join('; '),
    (it.keywords || []).join('; '),
    it.readStatus || 'unread',
    it.prismaStatus || 'unscreened',
    it.clusterLabel || '',
    (it.tags || []).join('; '),
    it.notes || '',
    it.aiProfile?.researchQuestion || '',
    it.aiProfile?.method || '',
    it.aiProfile?.findings || '',
    it.aiProfile?.limitations || '',
    it.pdfUrl || '',
    ...extraCols.map((c) => it.elicitFields?.[c] ?? ''),
  ]);
  return '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\r\n');
}

export function libraryItemsToVosviewerJson(items = []) {
  const kwCounts = new Map();
  const kwYearSum = new Map();
  const kwCiteSum = new Map();
  const pairWeights = new Map();

  for (const it of items) {
    const kws = normalizeStringArray(it.keywords?.length ? it.keywords : it.topics, 12).map((k) => k.toLowerCase());
    const yr = Number(it.year) || 0;
    const cites = Number(it.cited_by_count) || 0;
    for (const k of kws) {
      kwCounts.set(k, (kwCounts.get(k) || 0) + 1);
      if (yr) kwYearSum.set(k, (kwYearSum.get(k) || 0) + yr);
      kwCiteSum.set(k, (kwCiteSum.get(k) || 0) + cites);
    }
    for (let i = 0; i < kws.length; i++) {
      for (let j = i + 1; j < kws.length; j++) {
        const [a, b] = kws[i] < kws[j] ? [kws[i], kws[j]] : [kws[j], kws[i]];
        const key = `${a}|||${b}`;
        pairWeights.set(key, (pairWeights.get(key) || 0) + 1);
      }
    }
  }

  const topKws = [...kwCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 120);
  const idMap = new Map(topKws.map(([kw], idx) => [kw, idx + 1]));
  const vosItems = topKws.map(([kw, count], idx) => ({
    id: idx + 1,
    label: kw,
    cluster: (idx % 5) + 1,
    weights: {
      Occurrences: count,
      Citations: kwCiteSum.get(kw) || 0,
    },
    scores: {
      'Avg. pub. year': kwYearSum.has(kw) ? Number((kwYearSum.get(kw) / count).toFixed(2)) : 0,
      'Avg. citations': Number(((kwCiteSum.get(kw) || 0) / count).toFixed(2)),
    },
  }));
  const links = [];
  for (const [key, strength] of pairWeights.entries()) {
    const [a, b] = key.split('|||');
    const source_id = idMap.get(a);
    const target_id = idMap.get(b);
    if (source_id && target_id) {
      links.push({ source_id, target_id, strength });
    }
  }
  return JSON.stringify(
    {
      network: {
        items: vosItems,
        links: links.sort((a, b) => b.strength - a.strength).slice(0, 600),
      },
      config: {
        terminology: { item: 'keyword', items: 'keywords', link: 'co-occurrence link', links: 'co-occurrence links' },
      },
    },
    null,
    2
  );
}

export function selectLibraryItems({ ids = [], folderId = '', projectKey = '', itemsOverride = null } = {}) {
  if (Array.isArray(itemsOverride) && itemsOverride.length) {
    const used = new Set();
    return itemsOverride.map((r) => sanitizeIncomingItem(r, used));
  }
  const data = readLibraryData();
  let items = data.items;
  if (Array.isArray(ids) && ids.length) {
    const set = new Set(ids.map(String));
    items = items.filter((it) => set.has(it.id));
  } else if (folderId) {
    items = items.filter((it) => (it.folders || []).includes(folderId));
  } else if (projectKey) {
    items = items.filter((it) => (it.projects || []).includes(projectKey));
  }
  return items;
}

export function exportLibraryData({ ids = [], folderId = '', projectKey = '', format = 'bibtex', itemsOverride = null } = {}) {
  const items = selectLibraryItems({ ids, folderId, projectKey, itemsOverride });
  const fmt = String(format || 'bibtex').toLowerCase();
  if (fmt === 'ris') {
    return { filename: '4writing-library.ris', mime: 'application/x-research-info-systems; charset=utf-8', content: libraryItemsToRis(items), count: items.length };
  }
  if (fmt === 'csl' || fmt === 'csl-json' || fmt === 'json') {
    return { filename: '4writing-library.csl.json', mime: 'application/json; charset=utf-8', content: libraryItemsToCslJson(items), count: items.length };
  }
  if (fmt === 'csv' || fmt === 'excel') {
    return { filename: '4writing-library.csv', mime: 'text/csv; charset=utf-8', content: libraryItemsToCsv(items), count: items.length };
  }
  if (fmt === 'vosviewer') {
    return { filename: '4writing-vosviewer.json', mime: 'application/json; charset=utf-8', content: libraryItemsToVosviewerJson(items), count: items.length };
  }
  return { filename: '4writing-library.bib', mime: 'application/x-bibtex; charset=utf-8', content: libraryItemsToBibtex(items), count: items.length };
}

// ---------------- OpenAlex Batch Enrichment (.bib Enrichment + Retraction Check) ----------------

function reconstructAbstract(inverted) {
  if (!inverted || typeof inverted !== 'object') return '';
  const words = [];
  for (const [word, positions] of Object.entries(inverted)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0 && pos < 4000) words[pos] = word;
    }
  }
  return words.filter(Boolean).join(' ').trim();
}

export async function enrichLibraryItemsFromOpenAlex(ids = []) {
  const data = readLibraryData();
  const idSet = Array.isArray(ids) && ids.length ? new Set(ids.map(String)) : null;
  const targets = data.items.filter((it) => (!idSet || idSet.has(it.id)) && (it.doi || it.title));
  if (!targets.length) return { ok: true, enriched: 0, retractedFound: 0, totalChecked: 0 };

  const apiKey = getSecret('openalex');
  const headers = {
    Accept: 'application/json',
    'User-Agent': '4writing-editor/1.0 (mailto:support@4writing.app)',
  };

  let enriched = 0;
  let retractedFound = 0;

  // Batch by DOI in chunks of 40 (OpenAlex filter=doi:...|...)
  const withDoi = targets.filter((t) => t.doi);
  for (let i = 0; i < withDoi.length; i += 40) {
    const chunk = withDoi.slice(i, i + 40);
    const filterExpr = chunk.map((t) => `https://doi.org/${t.doi}`).join('|');
    const params = new URLSearchParams({
      filter: `doi:${filterExpr}`,
      'per-page': String(chunk.length),
      select: 'id,doi,title,publication_year,cited_by_count,is_retracted,abstract_inverted_index,open_access,best_oa_location,primary_location,authorships,keywords,topics,concepts,referenced_works',
    });
    if (apiKey) params.set('api_key', apiKey);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      const res = await fetch(`https://api.openalex.org/works?${params.toString()}`, { headers, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json().catch(() => ({}));
      const works = Array.isArray(json.results) ? json.results : [];
      const byDoi = new Map(works.map((w) => [normalizeDoi(w.doi), w]));

      for (const item of chunk) {
        const w = byDoi.get(item.doi);
        if (!w) continue;
        item.openalexId = String(w.id || item.openalexId || '');
        if (typeof w.cited_by_count === 'number') item.cited_by_count = w.cited_by_count;
        if (w.publication_year && !item.year) item.year = Number(w.publication_year);
        if (w.is_retracted) {
          item.retracted = true;
          item.retractionNote = 'Laut OpenAlex als zurückgezogen (Retracted) markiert.';
          retractedFound += 1;
        }
        const abs = reconstructAbstract(w.abstract_inverted_index);
        if (abs && !item.abstract) item.abstract = abs.slice(0, 12000);
        const oaPdf = w.best_oa_location?.pdf_url || w.open_access?.oa_url || w.primary_location?.pdf_url || '';
        if (oaPdf && !item.pdfUrl) item.pdfUrl = String(oaPdf);
        if (w.open_access?.is_oa || oaPdf) item.openAccess = true;
        const kws = [
          ...(Array.isArray(w.keywords) ? w.keywords.map((k) => k.display_name || k.keyword) : []),
          ...(Array.isArray(w.topics) ? w.topics.map((t) => t.display_name) : []),
          ...(Array.isArray(w.concepts) ? w.concepts.slice(0, 6).map((c) => c.display_name) : []),
        ].filter(Boolean);
        if (kws.length) item.keywords = normalizeStringArray([...(item.keywords || []), ...kws], 25);
        const topics = (Array.isArray(w.topics) ? w.topics.map((t) => t.display_name) : []).filter(Boolean);
        if (topics.length) item.topics = normalizeStringArray([...(item.topics || []), ...topics], 15);
        if (Array.isArray(w.authorships) && w.authorships.length) {
          const detailed = w.authorships.slice(0, 30).map((au) => ({
            name: String(au?.author?.display_name || '').trim(),
            orcid: String(au?.author?.orcid || '').trim(),
            affiliation: String(au?.institutions?.[0]?.display_name || '').trim(),
            country: String(au?.countries?.[0] || au?.institutions?.[0]?.country_code || '').trim().toUpperCase(),
          })).filter((a) => a.name);
          if (detailed.length) {
            item.authorList = detailed;
            if (!item.authors) item.authors = detailed.map((a) => a.name).join(', ');
            const cs = detailed.map((a) => a.country).filter(Boolean);
            if (cs.length) item.countries = normalizeStringArray([...(item.countries || []), ...cs], 15).map((c) => c.toUpperCase());
            const insts = detailed.map((a) => a.affiliation).filter(Boolean);
            if (insts.length) item.institutions = normalizeStringArray([...(item.institutions || []), ...insts], 15);
          }
        }
        if (Array.isArray(w.referenced_works) && w.referenced_works.length) {
          item.referenced_works = w.referenced_works.slice(0, 50).map(String);
        }
        item.updatedAt = new Date().toISOString();
        enriched += 1;
      }
    } catch {
      // continue next batch
    }
  }

  writeLibraryData(data);
  return {
    ok: true,
    enriched,
    retractedFound,
    totalChecked: withDoi.length,
    stats: computeStorageStats(data),
  };
}

// ---------------- Local Mass PDF ZIP Export (User PDFs + Legal OA Auto-Fetch + Paywall Report) ----------------

export async function buildLibraryPdfZip({ ids = [], folderId = '', projectKey = '', itemsOverride = null, fetchMissingOa = true, maxOaFetch = 30 } = {}) {
  const items = selectLibraryItems({ ids, folderId, projectKey, itemsOverride });
  if (!items.length) throw new Error('Keine Literatur-Einträge für den Massenexport ausgewählt.');

  const zip = new JSZip();
  const pdfFolder = zip.folder('pdfs');
  const pdfDir = getPdfDir();
  const reportRows = [
    ['bibkey', 'title', 'year', 'doi', 'status', 'file_or_link'],
  ];

  let localPdfCount = 0;
  let oaFetchedCount = 0;
  let paywallCount = 0;
  let oaAttempts = 0;

  for (const it of items) {
    const cleanName = `${sanitizeSlug(it.bibkey || it.title, 'paper').slice(0, 64)}.pdf`;
    // 1. Prefer locally stored PDF
    if (it.pdfFile) {
      try {
        const fp = path.resolve(pdfDir, path.basename(it.pdfFile));
        assertPathWithin(pdfDir, fp);
        if (fs.existsSync(fp)) {
          pdfFolder.file(cleanName, fs.readFileSync(fp));
          localPdfCount += 1;
          reportRows.push([it.bibkey, it.title, it.year || '', it.doi || '', 'local_pdf', `pdfs/${cleanName}`]);
          continue;
        }
      } catch {
        // fall through to OA lookup
      }
    }

    // 2. Legal Open-Access PDF auto-fetch
    let fetched = false;
    if (fetchMissingOa && oaAttempts < maxOaFetch && (it.pdfUrl || it.doi)) {
      oaAttempts += 1;
      try {
        let candidateUrl = it.pdfUrl || '';
        if (!candidateUrl && it.doi) {
          const resolved = await resolveOpenAccessPdf({ doi: it.doi, url: it.url, title: it.title });
          if (resolved?.ok && resolved.pdfUrl) candidateUrl = resolved.pdfUrl;
        }
        if (candidateUrl) {
          const remote = await fetchSafeRemotePdf(candidateUrl);
          if (remote?.buffer?.length) {
            pdfFolder.file(cleanName, remote.buffer);
            oaFetchedCount += 1;
            fetched = true;
            reportRows.push([it.bibkey, it.title, it.year || '', it.doi || '', 'oa_downloaded', `pdfs/${cleanName}`]);
          }
        }
      } catch {
        // Paywall or unreachable OA host -> recorded in report
      }
    }

    if (!fetched) {
      paywallCount += 1;
      const doiLink = it.doi ? `https://doi.org/${it.doi}` : (it.url || '');
      reportRows.push([it.bibkey, it.title, it.year || '', it.doi || '', 'paywall_or_no_oa_pdf', doiLink]);
    }
  }

  zip.file('library.bib', libraryItemsToBibtex(items));
  zip.file('metadata.csv', libraryItemsToCsv(items));
  zip.file('vosviewer_network.json', libraryItemsToVosviewerJson(items));
  zip.file(
    'pdf_export_report.csv',
    '\uFEFF' + reportRows.map((r) => r.map(csvCell).join(',')).join('\r\n')
  );

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return {
    buffer,
    filename: `4writing-bibliothek-${new Date().toISOString().slice(0, 10)}.zip`,
    summary: {
      totalItems: items.length,
      localPdfCount,
      oaFetchedCount,
      paywallCount,
    },
  };
}

// ---------------- Optional BYO-Cloud Backup/Sync (Dropbox, OneDrive, Nextcloud) ----------------

export async function syncLibraryToCloud(provider, { folder = '4writing-Bibliothek' } = {}) {
  const id = String(provider || '').toLowerCase().trim();
  const cleanFolder = String(folder || '4writing-Bibliothek').replace(/^\/+|\/+$/g, '').replace(/\.\./g, '') || '4writing-Bibliothek';
  const data = readLibraryData();
  const files = [
    { name: 'library.json', buffer: Buffer.from(JSON.stringify(data, null, 2), 'utf8'), mime: 'application/json' },
    { name: 'library.bib', buffer: Buffer.from(libraryItemsToBibtex(data.items), 'utf8'), mime: 'text/plain' },
    { name: 'metadata.csv', buffer: Buffer.from(libraryItemsToCsv(data.items), 'utf8'), mime: 'text/csv' },
  ];

  const uploaded = [];
  if (id === 'dropbox') {
    let token = await ensureFreshCloudToken('dropbox');
    if (!token) throw new Error('Dropbox ist noch nicht verbunden. Bitte unter „Verbindungen → Cloud-Anbieter“ anmelden.');
    for (const f of files) {
      const remotePath = `/${cleanFolder}/${f.name}`;
      const res = await fetch('https://content.dropboxapi.com/2/files/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
          'Dropbox-API-Arg': JSON.stringify({ path: remotePath, mode: 'overwrite', autorename: false, mute: false }),
        },
        body: f.buffer,
      });
      if (!res.ok) throw new Error(`Dropbox-Sync fehlgeschlagen (HTTP ${res.status}).`);
      uploaded.push(remotePath);
    }
  } else if (id === 'onedrive') {
    let token = await ensureFreshCloudToken('onedrive');
    if (!token) throw new Error('Microsoft OneDrive ist noch nicht verbunden. Bitte unter „Verbindungen → Cloud-Anbieter“ anmelden.');
    for (const f of files) {
      const remoteRel = `${cleanFolder}/${f.name}`;
      const encoded = remoteRel.split('/').map(encodeURIComponent).join('/');
      const res = await fetch(`https://graph.microsoft.com/v1.0/me/drive/root:/${encoded}:/content`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': f.mime },
        body: f.buffer,
      });
      if (!res.ok) throw new Error(`OneDrive-Sync fehlgeschlagen (HTTP ${res.status}).`);
      uploaded.push(remoteRel);
    }
  } else if (id === 'nextcloud') {
    const baseUrl = String(getSecret('nextcloud_url') || '').replace(/\/+$/, '');
    const user = getSecret('nextcloud_user');
    const pass = getSecret('nextcloud_password');
    if (!baseUrl || !user || !pass) throw new Error('Nextcloud / WebDAV ist noch nicht verbunden.');
    const auth = Buffer.from(`${user}:${pass}`).toString('base64');
    await fetch(`${baseUrl}/${encodeURIComponent(cleanFolder)}`, {
      method: 'MKCOL',
      headers: { Authorization: `Basic ${auth}` },
    }).catch(() => {});
    for (const f of files) {
      const res = await fetch(`${baseUrl}/${encodeURIComponent(cleanFolder)}/${encodeURIComponent(f.name)}`, {
        method: 'PUT',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': f.mime },
        body: f.buffer,
      });
      if (!res.ok) throw new Error(`Nextcloud-Sync fehlgeschlagen (HTTP ${res.status}).`);
      uploaded.push(`${cleanFolder}/${f.name}`);
    }
  } else {
    throw new Error('Bitte Dropbox, OneDrive oder Nextcloud als Cloud-Ziel wählen.');
  }

  data.storageMode = 'local+cloud';
  data.cloudSync = {
    provider: id,
    folder: cleanFolder,
    lastSyncedAt: new Date().toISOString(),
  };
  writeLibraryData(data);
  return { ok: true, provider: id, folder: cleanFolder, files: uploaded, cloudSync: data.cloudSync };
}
