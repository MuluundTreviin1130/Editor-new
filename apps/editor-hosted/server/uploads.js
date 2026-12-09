import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import { ROOT, findBibPath } from './projects.js';
import { assertPathWithin, sanitizeSlug } from './security.js';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB per file
const ALLOWED_EXTS = new Map([
  ['.pdf', { kind: 'pdf', mime: 'application/pdf' }],
  ['.csv', { kind: 'data', mime: 'text/csv; charset=utf-8' }],
  ['.tsv', { kind: 'data', mime: 'text/tab-separated-values; charset=utf-8' }],
  ['.png', { kind: 'image', mime: 'image/png' }],
  ['.jpg', { kind: 'image', mime: 'image/jpeg' }],
  ['.jpeg', { kind: 'image', mime: 'image/jpeg' }],
  ['.webp', { kind: 'image', mime: 'image/webp' }],
  ['.svg', { kind: 'image', mime: 'image/svg+xml' }],
  ['.bib', { kind: 'bib', mime: 'text/plain; charset=utf-8' }],
  ['.txt', { kind: 'doc', mime: 'text/plain; charset=utf-8' }],
  ['.md', { kind: 'doc', mime: 'text/markdown; charset=utf-8' }],
  ['.docx', { kind: 'doc', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }],
]);

function getUploadsDir(sourcePath) {
  const projectDir = path.resolve(path.dirname(sourcePath));
  assertPathWithin(ROOT, projectDir);
  const dir = path.resolve(projectDir, 'uploads');
  assertPathWithin(projectDir, dir);
  return { projectDir, uploadsDir: dir };
}

function getIndexPath(uploadsDir) {
  const indexPath = path.resolve(uploadsDir, 'index.json');
  assertPathWithin(uploadsDir, indexPath);
  return indexPath;
}

function readIndex(uploadsDir) {
  const indexPath = getIndexPath(uploadsDir);
  if (!fs.existsSync(indexPath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeIndex(uploadsDir, items) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const indexPath = getIndexPath(uploadsDir);
  fs.writeFileSync(indexPath, JSON.stringify(items, null, 2), 'utf8');
}

function sanitizeDisplayName(rawName) {
  const base = path.basename(String(rawName || 'datei')).replace(/[\r\n\0<>:"/\\|?*]+/g, ' ').trim();
  return base.slice(0, 140) || 'datei';
}

function escapeLatexCell(val) {
  return String(val ?? '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDelimitedRows(text, delimiter = ',') {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const src = String(text || '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

function detectDelimiter(text, ext) {
  if (ext === '.tsv') return '\t';
  const firstLine = String(text || '').split(/\r?\n/, 1)[0] || '';
  const counts = [
    [';', (firstLine.match(/;/g) || []).length],
    [',', (firstLine.match(/,/g) || []).length],
    ['\t', (firstLine.match(/\t/g) || []).length],
  ].sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

async function extractPdfText(buffer) {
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
    const maxPages = Math.min(doc.numPages || 0, 25);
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
    const fullText = pages.join('\n\n').slice(0, 60000);
    const doiMatch = /\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/.exec(fullText);
    const yearMatch = /\b(19\d{2}|20[0-3]\d)\b/.exec(fullText.slice(0, 2500));
    const pdfTitle = String(metaInfo?.info?.Title || '').trim();
    const pdfAuthor = String(metaInfo?.info?.Author || '').trim();
    return {
      text: fullText,
      pageCount: doc.numPages || maxPages,
      doi: doiMatch ? doiMatch[1].replace(/[.,;)]+$/, '') : '',
      year: yearMatch ? yearMatch[1] : '',
      title: pdfTitle && pdfTitle.length >= 4 && !/^untitled/i.test(pdfTitle) ? pdfTitle : '',
      author: pdfAuthor,
    };
  } catch {
    return { text: '', pageCount: 0, doi: '', year: '', title: '', author: '' };
  }
}

async function extractContentMetadata(buffer, ext, displayName) {
  const info = ALLOWED_EXTS.get(ext);
  if (!info) return { extractedText: '', summary: '', meta: {} };

  if (info.kind === 'pdf') {
    const pdf = await extractPdfText(buffer);
    const parts = [];
    if (pdf.pageCount) parts.push(`${pdf.pageCount} S.`);
    if (pdf.year) parts.push(pdf.year);
    if (pdf.doi) parts.push(`DOI ${pdf.doi}`);
    return {
      extractedText: pdf.text,
      summary: parts.join(' · ') || 'PDF-Dokument',
      meta: {
        pageCount: pdf.pageCount,
        doi: pdf.doi,
        year: pdf.year,
        title: pdf.title || displayName.replace(/\.pdf$/i, ''),
        author: pdf.author,
      },
    };
  }

  if (info.kind === 'data') {
    const raw = buffer.toString('utf8');
    const delim = detectDelimiter(raw, ext);
    const rows = parseDelimitedRows(raw, delim);
    const cols = rows[0]?.length || 0;
    const previewLines = rows.slice(0, 35).map((r) => r.join(' | ')).join('\n');
    return {
      extractedText: previewLines.slice(0, 30000),
      summary: `${rows.length} Zeilen · ${cols} Spalten`,
      meta: { rows: rows.length, cols, delimiter: delim },
    };
  }

  if (info.kind === 'bib') {
    const raw = buffer.toString('utf8');
    const entries = [...raw.matchAll(/@[a-zA-Z]+\s*\{\s*([^,\s]+)\s*,/g)].map((m) => m[1]);
    return {
      extractedText: raw.slice(0, 30000),
      summary: `${entries.length} BibTeX-Einträge`,
      meta: { bibCount: entries.length, keys: entries.slice(0, 20) },
    };
  }

  if (ext === '.docx') {
    try {
      const res = await mammoth.extractRawText({ buffer });
      const txt = String(res?.value || '').trim().slice(0, 45000);
      const words = txt ? txt.split(/\s+/).length : 0;
      return {
        extractedText: txt,
        summary: `${words} Wörter`,
        meta: { words },
      };
    } catch {
      return { extractedText: '', summary: 'Word-Dokument', meta: {} };
    }
  }

  if (info.kind === 'doc') {
    const txt = buffer.toString('utf8').trim().slice(0, 45000);
    const words = txt ? txt.split(/\s+/).length : 0;
    return {
      extractedText: txt,
      summary: `${words} Wörter`,
      meta: { words },
    };
  }

  // Image
  return {
    extractedText: '',
    summary: ext.replace('.', '').toUpperCase() + '-Abbildung',
    meta: {},
  };
}

function publicItem(item) {
  return {
    id: item.id,
    name: item.name,
    ext: item.ext,
    kind: item.kind,
    size: item.size,
    uploadedAt: item.uploadedAt,
    aiContext: Boolean(item.aiContext),
    hasText: Boolean(item.hasText),
    summary: item.summary || '',
    meta: item.meta || {},
    previewUrl: item.kind === 'image' ? `/api/uploads/${encodeURIComponent(item.id)}/preview` : '',
  };
}

export function listUploads(sourcePath) {
  const { uploadsDir } = getUploadsDir(sourcePath);
  return readIndex(uploadsDir).map(publicItem);
}

export async function saveUpload(sourcePath, { filename, base64, aiContext = false } = {}) {
  const { uploadsDir } = getUploadsDir(sourcePath);
  const displayName = sanitizeDisplayName(filename);
  const ext = path.extname(displayName).toLowerCase();
  const typeInfo = ALLOWED_EXTS.get(ext);
  if (!typeInfo) {
    throw new Error(`Dateityp „${ext || 'unbekannt'}“ wird nicht unterstützt. Erlaubt: PDF, CSV, TSV, PNG, JPG, WEBP, SVG, BIB, TXT, MD, DOCX.`);
  }
  const cleanB64 = String(base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanB64) throw new Error('Leere Datei übergeben.');
  const buffer = Buffer.from(cleanB64, 'base64');
  if (!buffer.length) throw new Error('Die Datei enthält keine Daten.');
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error(`Datei überschreitet das Limit von ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`);
  }

  fs.mkdirSync(uploadsDir, { recursive: true });
  const id = crypto.randomUUID();
  const slug = sanitizeSlug(displayName.slice(0, displayName.length - ext.length), 'datei').slice(0, 48);
  const storedName = `${id.slice(0, 8)}-${slug}${ext}`;
  const filePath = path.resolve(uploadsDir, storedName);
  assertPathWithin(uploadsDir, filePath);
  fs.writeFileSync(filePath, buffer);

  const { extractedText, summary, meta } = await extractContentMetadata(buffer, ext, displayName);
  let textFile = '';
  if (extractedText) {
    textFile = `${id.slice(0, 8)}-${slug}.extracted.txt`;
    const txtPath = path.resolve(uploadsDir, textFile);
    assertPathWithin(uploadsDir, txtPath);
    fs.writeFileSync(txtPath, extractedText, 'utf8');
  }

  const entry = {
    id,
    name: displayName,
    storedName,
    textFile,
    ext,
    kind: typeInfo.kind,
    mime: typeInfo.mime,
    size: buffer.length,
    uploadedAt: new Date().toISOString(),
    aiContext: Boolean(aiContext && Boolean(extractedText)),
    hasText: Boolean(extractedText),
    summary,
    meta,
  };

  const items = readIndex(uploadsDir);
  items.unshift(entry);
  writeIndex(uploadsDir, items);
  return publicItem(entry);
}

export function updateUpload(sourcePath, id, { aiContext } = {}) {
  const { uploadsDir } = getUploadsDir(sourcePath);
  const items = readIndex(uploadsDir);
  const item = items.find((x) => x.id === id);
  if (!item) throw new Error('Datei nicht gefunden.');
  if (typeof aiContext === 'boolean') {
    item.aiContext = aiContext && Boolean(item.hasText);
  }
  writeIndex(uploadsDir, items);
  return publicItem(item);
}

export function deleteUpload(sourcePath, id) {
  const { uploadsDir } = getUploadsDir(sourcePath);
  const items = readIndex(uploadsDir);
  const idx = items.findIndex((x) => x.id === id);
  if (idx < 0) throw new Error('Datei nicht gefunden.');
  const [removed] = items.splice(idx, 1);
  for (const fname of [removed.storedName, removed.textFile]) {
    if (!fname) continue;
    try {
      const target = path.resolve(uploadsDir, fname);
      assertPathWithin(uploadsDir, target);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // ignore missing file
    }
  }
  writeIndex(uploadsDir, items);
  return { ok: true, id };
}

export function getUploadFile(sourcePath, id) {
  const { uploadsDir } = getUploadsDir(sourcePath);
  const item = readIndex(uploadsDir).find((x) => x.id === id);
  if (!item) throw new Error('Datei nicht gefunden.');
  const filePath = path.resolve(uploadsDir, item.storedName);
  assertPathWithin(uploadsDir, filePath);
  if (!fs.existsSync(filePath)) throw new Error('Dateidaten fehlen.');
  return {
    filePath,
    mime: item.mime || 'application/octet-stream',
    name: item.name,
    ext: item.ext,
    kind: item.kind,
  };
}

export function getUploadFullText(sourcePath, id) {
  const { uploadsDir } = getUploadsDir(sourcePath);
  const item = readIndex(uploadsDir).find((x) => x.id === id);
  if (!item) throw new Error('Datei nicht gefunden.');
  if (!item.textFile) return { item: publicItem(item), text: '' };
  const txtPath = path.resolve(uploadsDir, item.textFile);
  assertPathWithin(uploadsDir, txtPath);
  const text = fs.existsSync(txtPath) ? fs.readFileSync(txtPath, 'utf8') : '';
  return { item: publicItem(item), text };
}

export function copyUploadToFigures(sourcePath, id) {
  const { projectDir, uploadsDir } = getUploadsDir(sourcePath);
  const item = readIndex(uploadsDir).find((x) => x.id === id);
  if (!item || item.kind !== 'image') throw new Error('Nur Bilddateien können als Abbildung eingefügt werden.');
  const srcPath = path.resolve(uploadsDir, item.storedName);
  assertPathWithin(uploadsDir, srcPath);
  if (!fs.existsSync(srcPath)) throw new Error('Bilddatei nicht gefunden.');

  const figuresDir = path.resolve(projectDir, 'Figures');
  assertPathWithin(projectDir, figuresDir);
  fs.mkdirSync(figuresDir, { recursive: true });

  const slug = sanitizeSlug(item.name.slice(0, item.name.length - item.ext.length), 'figure');
  let targetName = `${slug}${item.ext}`;
  let destPath = path.resolve(figuresDir, targetName);
  assertPathWithin(figuresDir, destPath);
  if (fs.existsSync(destPath)) {
    targetName = `${slug}_${item.id.slice(0, 6)}${item.ext}`;
    destPath = path.resolve(figuresDir, targetName);
    assertPathWithin(figuresDir, destPath);
  }
  fs.copyFileSync(srcPath, destPath);

  const relPath = `Figures/${targetName}`;
  const labelKey = `fig:${slug.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}`;
  const captionTitle = escapeLatexCell(item.name.slice(0, item.name.length - item.ext.length).replace(/[_-]+/g, ' '));
  const latexSnippet = [
    '\\begin{figure}[t]',
    '  \\centering',
    `  \\includegraphics[width=0.9\\linewidth]{${relPath}}`,
    `  \\caption{${captionTitle}.}`,
    `  \\label{${labelKey}}`,
    '\\end{figure}',
  ].join('\n');
  return { ok: true, relPath, labelKey, latexSnippet };
}

export function buildUploadTableLatex(sourcePath, id) {
  const { uploadsDir } = getUploadsDir(sourcePath);
  const item = readIndex(uploadsDir).find((x) => x.id === id);
  if (!item || item.kind !== 'data') throw new Error('Nur CSV/TSV-Dateien können als Tabelle eingefügt werden.');
  const srcPath = path.resolve(uploadsDir, item.storedName);
  assertPathWithin(uploadsDir, srcPath);
  const raw = fs.readFileSync(srcPath, 'utf8');
  const delim = detectDelimiter(raw, item.ext);
  const rows = parseDelimitedRows(raw, delim);
  if (!rows.length) throw new Error('Die Datendatei enthält keine Zeilen.');

  const maxCols = Math.min(12, Math.max(...rows.map((r) => r.length)));
  const maxRows = Math.min(rows.length, 40);
  const header = rows[0].slice(0, maxCols);
  const bodyRows = rows.slice(1, maxRows);
  const colSpec = header.map((_c, idx) => (idx === 0 ? 'l' : 'r')).join('');
  const slug = sanitizeSlug(item.name.slice(0, item.name.length - item.ext.length), 'data');
  const captionTitle = escapeLatexCell(item.name.slice(0, item.name.length - item.ext.length).replace(/[_-]+/g, ' '));
  const lines = [
    '\\begin{table}[t]',
    '  \\centering',
    `  \\caption{${captionTitle}.}`,
    `  \\label{tab:${slug}}`,
    `  \\begin{tabular}{${colSpec}}`,
    '    \\toprule',
    `    ${header.map((c) => `\\textbf{${escapeLatexCell(c)}}`).join(' & ')} \\\\`,
    '    \\midrule',
    ...bodyRows.map((r) => {
      const padded = Array.from({ length: maxCols }, (_, i) => escapeLatexCell(r[i] ?? ''));
      return `    ${padded.join(' & ')} \\\\`;
    }),
    '    \\bottomrule',
    '  \\end{tabular}',
    '\\end{table}',
  ];
  return {
    ok: true,
    rows: bodyRows.length,
    cols: maxCols,
    truncated: rows.length > maxRows,
    latexSnippet: lines.join('\n'),
  };
}

export function importUploadToBib(sourcePath, id) {
  const { projectDir, uploadsDir } = getUploadsDir(sourcePath);
  const item = readIndex(uploadsDir).find((x) => x.id === id);
  if (!item) throw new Error('Datei nicht gefunden.');

  let bibPath = findBibPath(sourcePath);
  if (!bibPath) {
    bibPath = path.resolve(projectDir, 'references.bib');
    assertPathWithin(projectDir, bibPath);
  }
  const existing = fs.existsSync(bibPath) ? fs.readFileSync(bibPath, 'utf8') : '';
  const existingKeys = new Set([...existing.matchAll(/@[a-zA-Z]+\s*\{\s*([^,\s]+)\s*,/g)].map((m) => m[1].toLowerCase()));

  if (item.kind === 'bib') {
    const srcPath = path.resolve(uploadsDir, item.storedName);
    assertPathWithin(uploadsDir, srcPath);
    const incoming = fs.readFileSync(srcPath, 'utf8');
    const blocks = incoming.split(/(?=@[a-zA-Z]+\s*\{)/).map((b) => b.trim()).filter((b) => b.startsWith('@'));
    const addedKeys = [];
    const toAppend = [];
    for (const block of blocks) {
      const m = /^@[a-zA-Z]+\s*\{\s*([^,\s]+)\s*,/.exec(block);
      if (!m) continue;
      const key = m[1];
      if (existingKeys.has(key.toLowerCase())) continue;
      existingKeys.add(key.toLowerCase());
      addedKeys.push(key);
      toAppend.push(block);
    }
    if (toAppend.length) {
      const sep = existing.trim() ? '\n\n' : '';
      fs.writeFileSync(bibPath, existing.trimEnd() + sep + toAppend.join('\n\n') + '\n', 'utf8');
    }
    return { ok: true, added: addedKeys.length, keys: addedKeys };
  }

  if (item.kind === 'pdf') {
    const meta = item.meta || {};
    const title = String(meta.title || item.name.replace(/\.pdf$/i, '')).replace(/[{}]/g, '').trim();
    const author = String(meta.author || 'Unknown Author').replace(/[{}]/g, '').trim();
    const year = String(meta.year || new Date().getFullYear());
    const firstAuthorWord = sanitizeSlug(author.split(/[\s,;]+/)[0] || title.split(/\s+/)[0] || 'source', 'source');
    let key = `${firstAuthorWord}${year}`;
    let suffix = 2;
    while (existingKeys.has(key.toLowerCase())) {
      key = `${firstAuthorWord}${year}_${suffix++}`;
    }
    const fields = [
      `  title = {${title}}`,
      `  author = {${author}}`,
      `  year = {${year}}`,
    ];
    if (meta.doi) fields.push(`  doi = {${meta.doi}}`);
    const entry = `@article{${key},\n${fields.join(',\n')}\n}`;
    const sep = existing.trim() ? '\n\n' : '';
    fs.writeFileSync(bibPath, existing.trimEnd() + sep + entry + '\n', 'utf8');
    return { ok: true, added: 1, keys: [key], citeCommand: `\\cite{${key}}` };
  }

  throw new Error('Nur PDF- oder BibTeX-Dateien können als Quelle in references.bib übernommen werden.');
}

export function buildActiveUploadsContext(sourcePath, maxChars = 10000) {
  try {
    const { uploadsDir } = getUploadsDir(sourcePath);
    const active = readIndex(uploadsDir).filter((x) => x.aiContext && x.textFile);
    if (!active.length) return { count: 0, names: [], text: '' };
    const perFileBudget = Math.max(1200, Math.floor(maxChars / active.length));
    const blocks = [];
    const names = [];
    let used = 0;
    for (const item of active) {
      if (used >= maxChars) break;
      const txtPath = path.resolve(uploadsDir, item.textFile);
      assertPathWithin(uploadsDir, txtPath);
      if (!fs.existsSync(txtPath)) continue;
      const raw = fs.readFileSync(txtPath, 'utf8').trim();
      if (!raw) continue;
      const remaining = Math.min(perFileBudget, maxChars - used);
      const excerpt = raw.slice(0, remaining);
      blocks.push(`#### Hochgeladene Datei: ${item.name} (${item.summary || item.kind})\n${excerpt}`);
      names.push(item.name);
      used += excerpt.length;
    }
    return { count: names.length, names, text: blocks.join('\n\n') };
  } catch {
    return { count: 0, names: [], text: '' };
  }
}
