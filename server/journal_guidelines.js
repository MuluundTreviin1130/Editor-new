import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { ROOT, DETECTED_COMPILER } from './projects.js';
import { getSecret } from './services.js';
import { assertPathWithin, assertSafeOutboundUrl, sanitizeSlug } from './security.js';
import { importTemplateBundle } from './templates.js';
import { validateLatexSource } from './pdf_compiler.js';
import { compileNativeTemplatePdf, detectNativeTexTools } from './native_latex.js';

export const GUIDELINES_DIR = path.join(ROOT, '.manuscript-guidelines');
const INDEX_FILE = path.join(GUIDELINES_DIR, 'index.json');

const REPO_CONFIG_FILE = path.join(GUIDELINES_DIR, 'repo_config.json');

export function getGuidelinesRepoConfig() {
  try {
    if (fs.existsSync(REPO_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(REPO_CONFIG_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        return {
          repository: String(parsed.repository || '').trim(),
          branch: String(parsed.branch || 'main').trim() || 'main',
          lastSyncedAt: String(parsed.lastSyncedAt || ''),
        };
      }
    }
  } catch {
    // ignore corrupt config
  }
  const idx = readIndexRaw();
  return {
    repository: String(idx.sourceRepo || '').trim(),
    branch: String(idx.branch || 'main').trim() || 'main',
    lastSyncedAt: String(idx.updatedAt || ''),
  };
}

export function saveGuidelinesRepoConfig({ repository = '', branch = 'main', lastSyncedAt = '' } = {}) {
  ensureDir();
  const prev = getGuidelinesRepoConfig();
  const next = {
    repository: String(repository || '').trim(),
    branch: String(branch || 'main').trim() || 'main',
    lastSyncedAt: lastSyncedAt || prev.lastSyncedAt || '',
  };
  fs.writeFileSync(REPO_CONFIG_FILE, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

// Baseline publisher fallback profiles ONLY used when no authentic imported ZIP/GitHub pack exists for a journal.
// IMPORTANT: Never fabricate global word/figure/table limits; set null whenever limits depend on the specific journal or conference track.
export const BASELINE_JOURNAL_PROFILES = [
  {
    id: 'baseline-elsevier',
    publisher: 'Elsevier',
    journal: 'Elsevier (Standard-Basis)',
    source: 'baseline',
    limits: { abstractMaxWords: null, maxWords: null, maxFigures: null, maxTables: null },
    limitNote: 'Kein pauschales Verlagslimit — Wort-, Abbildungs- und Tabellenlimits hängen vom jeweiligen Elsevier-Einzeljournal ab.',
    latexInstructions: 'Offizielle Klasse: elsarticle.cls oder cas-sc.cls / cas-dc.cls. Bibliografie je nach Journal: elsarticle-num, elsarticle-harv oder elsarticle-num-names.',
    checklist: [
      'Abstract eigenständig verständlich ohne unaufgelöste Abkürzungen (Wortlimit im konkreten Einzeljournal prüfen)',
      'Highlights (3–5 kurze Kernaussagen ≤ 85 Zeichen) und Keywords vorhanden (falls vom Journal verlangt)',
      'CRediT Author Contribution Statement enthalten',
      'Declaration of Competing Interests / Conflict of Interest angegeben',
      'Funding / Förderhinweis und Data Availability Statement vorhanden',
      'Alle Abbildungen und Tabellen im Fließtext referenziert und mit Caption versehen',
    ],
  },
  {
    id: 'baseline-ieee',
    publisher: 'IEEE',
    journal: 'IEEE Transactions / Conference (Standard-Basis)',
    source: 'baseline',
    limits: { abstractMaxWords: null, maxWords: null, maxFigures: null, maxTables: null },
    limitNote: 'IEEE nutzt seitenbasierte Vorgaben (Konferenzen meist 6–8 Seiten; Transactions je nach Zeitschrift) — kein festes Wortlimit.',
    latexInstructions: 'Offizielle Klasse: IEEEtran.cls (Optionen conference, journal, compsoc, comsoc, transmag). Bibliografie: IEEEtran.bst.',
    checklist: [
      'Abstract ohne Zitate, Gleichungen und unaufgelöste Abkürzungen (Umfang laut Call for Papers / Transactions-Profil)',
      'Index Terms / Keywords unmittelbar nach dem Abstract',
      'Nummerierte Zitate in Erscheinungsreihenfolge (IEEEtran)',
      'Alle Gleichungen, Tabellen und Abbildungen im Text verlinkt',
      'Funding / Acknowledgement-Fußnote auf Seite 1 oder am Schluss',
    ],
  },
  {
    id: 'baseline-springer-nature',
    publisher: 'Springer Nature',
    journal: 'Springer Nature / Nature Portfolio (Standard-Basis)',
    source: 'baseline',
    limits: { abstractMaxWords: null, maxWords: null, maxFigures: null, maxTables: null },
    limitNote: 'Umfangs- und Abstract-Limits variieren stark zwischen Nature-Portfolio-Titeln und Springer-Fachjournalen.',
    latexInstructions: 'Offizielle Klasse: sn-jnl.cls (Standard-Springer-Nature-Vorlage) bzw. llncs.cls für LNCS-Konferenzen.',
    checklist: [
      'Prägnanter Abstract mit Kernbefund gemäß Journalvorgabe',
      'Data Availability & Code Availability Statements verbindlich angegeben',
      'Ethics / IRB / Informed Consent (falls Human-/Tierdaten betroffen)',
      'Competing Interests und Author Contributions vollständig',
      'Reproduzierbare Methoden- und Statistikangaben (Stichprobengröße, Tests, Konfidenzintervalle)',
    ],
  },
  {
    id: 'baseline-mdpi',
    publisher: 'MDPI',
    journal: 'MDPI Journals (Standard-Basis)',
    source: 'baseline',
    limits: { abstractMaxWords: 200, maxWords: null, maxFigures: null, maxTables: null },
    limitNote: 'MDPI begrenzt den Abstract offiziell auf ca. 200 Wörter; eine feste Obergrenze für die Gesamtwortzahl gibt es nicht.',
    latexInstructions: 'Offizielle Klasse: Definitions/mdpi.cls mit mdpi.bst (nummerierter Zitierstil).',
    checklist: [
      'Strukturierter unnummerierter Abstract unter 200 Wörtern',
      '3–10 Keywords nach dem Abstract',
      'Pflichtabschnitte am Ende: Author Contributions, Funding, Institutional Review Board, Informed Consent, Data Availability, Conflicts of Interest',
      'Alle Abbildungen und Tabellen nach erster Erwähnung eingebunden',
    ],
  },
  {
    id: 'baseline-acm',
    publisher: 'ACM',
    journal: 'ACM Proceedings / Transactions (Standard-Basis)',
    source: 'baseline',
    limits: { abstractMaxWords: null, maxWords: null, maxFigures: null, maxTables: null },
    limitNote: 'ACM arbeitet mit Seitenlimits je Konferenz-Track bzw. Journal-Artikellänge — kein pauschales Wortlimit.',
    latexInstructions: 'Offizielle Klasse: acmart.cls (sigconf, acmsmall, manuscript) mit ACM-Reference-Format.bst.',
    checklist: [
      'CCS Concepts und Keywords vorhanden',
      'Double-Blind-Anonymisierung für Begutachtung eingehalten (falls Peer-Review-Phase)',
      'Barrierefreie Bildbeschreibungen (Alt-Text / aussagekräftige Captions)',
      'Artifacts / Code Availability & Reproduzierbarkeit beschrieben',
    ],
  },
  {
    id: 'baseline-consort-prisma',
    publisher: 'Reporting Guidelines',
    journal: 'CONSORT / PRISMA Checkliste (Standard-Basis)',
    source: 'baseline',
    limits: { abstractMaxWords: null, maxWords: null, maxFigures: null, maxTables: null },
    limitNote: 'Reporting-Guidelines definieren Berichtspflichten, keine Wortlimits.',
    latexInstructions: 'Kombination mit der jeweiligen Verlagsvorlage des Zieljournals.',
    checklist: [
      'Studientyp bzw. Review-Design explizit im Titel oder Abstract benannt',
      'Suchstrategie / Einschluss- & Ausschlusskriterien transparent dokumentiert',
      'Flow-Diagramm (Auswahlprozess / Stichprobenfluss) referenziert',
      'Bias-Risiko, Limitationen und Sensitivitätsanalysen diskutiert',
      'Protokoll-Registrierung und Finanzierungsquelle offengelegt',
    ],
  },
];

function ensureDir() {
  fs.mkdirSync(GUIDELINES_DIR, { recursive: true });
}

function readIndexRaw() {
  try {
    if (fs.existsSync(INDEX_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.journals)) return parsed;
    }
  } catch {
    // ignore corrupt
  }
  return { updatedAt: '', sourceRepo: '', branch: '', journals: [] };
}

function writeIndexRaw(index) {
  ensureDir();
  fs.writeFileSync(INDEX_FILE, JSON.stringify(index, null, 2), 'utf8');
}

function extractChecklistItemsFromText(rawText) {
  const lines = String(rawText || '').split(/\r?\n/);
  const items = [];
  const seen = new Set();
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length < 8) continue;
    const bulletMatch = /^(?:[-*•]\s*(?:\[[ xX]\]\s*)?|\d{1,2}[.)]\s+)(.+)$/.exec(line);
    if (bulletMatch) {
      const cleaned = bulletMatch[1].replace(/\*\*/g, '').replace(/`/g, '').trim();
      if (cleaned.length >= 10 && cleaned.length <= 260 && !seen.has(cleaned.toLowerCase())) {
        seen.add(cleaned.toLowerCase());
        items.push(cleaned);
      }
    }
  }
  if (items.length >= 3) return items.slice(0, 40);

  // Fallback: extract key sentences mentioning must/required/limit/check/abstract/section
  const sentences = String(rawText || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s.length >= 18 && s.length <= 240);
  for (const s of sentences) {
    if (/(?:must|should|require|limit|maximum|word|abstract|highlight|keyword|conflict|funding|data availability|ethics|blind|anonym|figure|table|citation|reference|muss|sollte|pflicht|maximal|wörter)/i.test(s)) {
      if (!seen.has(s.toLowerCase())) {
        seen.add(s.toLowerCase());
        items.push(s.trim());
      }
    }
    if (items.length >= 25) break;
  }
  return items;
}

function extractLimitsFromText(rawText) {
  const txt = String(rawText || '');
  const limits = {};
  const absM = /abstract[^.\n]{0,60}?(\d{2,3})\s*(?:words|wörter)/i.exec(txt);
  if (absM) limits.abstractMaxWords = Number(absM[1]);
  const wordM = /(?:manuscript|main text|total|article|paper)[^.\n]{0,50}?(?:max(?:imum)?|limit|up to|not exceed)[^.\n]{0,30}?(\d{3,5})\s*(?:words|wörter)/i.exec(txt);
  if (wordM) limits.maxWords = Number(wordM[1]);
  const figM = /(?:max(?:imum)?|up to|limit)[^.\n]{0,30}?(\d{1,2})\s*(?:figures|abbildungen)/i.exec(txt);
  if (figM) limits.maxFigures = Number(figM[1]);
  const tabM = /(?:max(?:imum)?|up to|limit)[^.\n]{0,30}?(\d{1,2})\s*(?:tables|tabellen)/i.exec(txt);
  if (tabM) limits.maxTables = Number(tabM[1]);
  return limits;
}

async function extractTextFromZipEntry(ext, buffer) {
  if (['.md', '.txt', '.csv', '.yml', '.yaml', '.tex'].includes(ext)) {
    return buffer.toString('utf8');
  }
  if (ext === '.json') {
    try {
      const parsed = JSON.parse(buffer.toString('utf8'));
      if (Array.isArray(parsed.checklist)) {
        return parsed.checklist.map((item) => `- ${typeof item === 'string' ? item : item?.text || item?.title || JSON.stringify(item)}`).join('\n');
      }
      return JSON.stringify(parsed, null, 2);
    } catch {
      return buffer.toString('utf8');
    }
  }
  if (ext === '.docx') {
    try {
      const res = await mammoth.extractRawText({ buffer });
      return String(res?.value || '');
    } catch {
      return '';
    }
  }
  if (ext === '.pdf') {
    try {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true }).promise;
      const pages = [];
      const maxPages = Math.min(doc.numPages || 0, 25);
      for (let i = 1; i <= maxPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        pages.push((content.items || []).map((it) => it.str || '').join(' '));
      }
      return pages.join('\n\n');
    } catch {
      return '';
    }
  }
  return '';
}

function cleanDisplayName(raw) {
  return String(raw || '')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function importJournalGuidelinesZip({ filename = 'journal-guidelines.zip', base64 = '', buffer = null, sourceRepo = '', branch = '' }) {
  const buf = buffer || Buffer.from(String(base64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
  if (!buf.length || buf.length > 35 * 1024 * 1024) {
    throw new Error('ZIP-Archiv ungültig oder größer als 35 MB.');
  }
  const zip = await JSZip.loadAsync(buf);
  const allowedExts = new Set(['.md', '.txt', '.json', '.csv', '.yml', '.yaml', '.docx', '.pdf']);

  // Detect whether the ZIP wraps everything in a single common root folder (e.g., "journal-guidelines/Elsevier/Applied Energy/...")
  const allValidPaths = [];
  for (const [rawName, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const cleanPath = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanPath || cleanPath.includes('..') || cleanPath.startsWith('__MACOSX/')) continue;
    const base = path.basename(cleanPath);
    if (!base || base.startsWith('.')) continue;
    if (!allowedExts.has(path.extname(base).toLowerCase())) continue;
    allValidPaths.push(cleanPath.split('/').filter(Boolean));
  }
  const uniqueTopDirs = new Set(allValidPaths.filter((p) => p.length >= 2).map((p) => p[0]));
  const hasSingleWrapperDir = uniqueTopDirs.size === 1 && allValidPaths.every((p) => p.length >= 3);

  // Group entries by publisher/journal path segments
  const grouped = new Map();
  let rawFileCount = 0;

  for (const [rawName, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const cleanPath = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanPath || cleanPath.includes('..') || cleanPath.startsWith('__MACOSX/')) continue;
    const base = path.basename(cleanPath);
    if (!base || base.startsWith('.')) continue;
    const ext = path.extname(base).toLowerCase();
    if (!allowedExts.has(ext)) continue;

    const parts = cleanPath.split('/').filter(Boolean);
    const relParts = hasSingleWrapperDir && parts.length >= 3 ? parts.slice(1) : parts;
    let publisher = 'Allgemein';
    let journal = cleanDisplayName(base);
    if (relParts.length >= 3) {
      publisher = cleanDisplayName(relParts[0]);
      journal = cleanDisplayName(relParts[1]);
    } else if (relParts.length === 2) {
      publisher = cleanDisplayName(relParts[0]);
      journal = cleanDisplayName(relParts[1]);
    }
    const groupKey = `${sanitizeSlug(publisher, 'publisher')}__${sanitizeSlug(journal, 'journal')}`;
    const contentBuf = await entry.async('nodebuffer');
    const extracted = (await extractTextFromZipEntry(ext, contentBuf)).trim();
    if (!extracted) continue;

    rawFileCount++;
    if (!grouped.has(groupKey)) {
      grouped.set(groupKey, {
        id: `zip-${groupKey}`,
        publisher,
        journal,
        source: sourceRepo ? `GitHub (${sourceRepo}${branch ? `@${branch}` : ''})` : `ZIP (${path.basename(filename)})`,
        files: [],
        texts: [],
        jsonChecklist: [],
        limits: {},
      });
    }
    const bucket = grouped.get(groupKey);
    bucket.files.push(cleanPath);
    bucket.texts.push(`--- Datei: ${base} ---\n${extracted.slice(0, 20000)}`);
    if (ext === '.json') {
      try {
        const parsed = JSON.parse(contentBuf.toString('utf8'));
        if (Array.isArray(parsed.checklist)) {
          for (const it of parsed.checklist) {
            const label = typeof it === 'string' ? it : it?.text || it?.title || '';
            if (label.trim()) bucket.jsonChecklist.push(label.trim());
          }
        }
        if (parsed.limits && typeof parsed.limits === 'object') {
          Object.assign(bucket.limits, parsed.limits);
        }
        if (parsed.publisher) bucket.publisher = String(parsed.publisher).trim();
        if (parsed.journal || parsed.name) bucket.journal = String(parsed.journal || parsed.name).trim();
      } catch {
        // ignore non-structured json
      }
    }
  }

  if (!grouped.size) {
    throw new Error('Im ZIP-Archiv wurden keine lesbaren Checklisten- oder Richtliniendateien (.md, .txt, .json, .docx, .pdf, .csv) gefunden.');
  }

  ensureDir();
  const existing = readIndexRaw();
  const byId = new Map((existing.journals || []).map((j) => [j.id, j]));

  const importedList = [];
  for (const bucket of grouped.values()) {
    const combinedText = bucket.texts.join('\n\n').slice(0, 60000);
    const checklist = bucket.jsonChecklist.length
      ? bucket.jsonChecklist.slice(0, 40)
      : extractChecklistItemsFromText(combinedText);
    const limits = { ...extractLimitsFromText(combinedText), ...bucket.limits };
    const textFile = assertPathWithin(GUIDELINES_DIR, path.join(GUIDELINES_DIR, `${bucket.id}.txt`));
    fs.writeFileSync(textFile, combinedText, 'utf8');

    const record = {
      id: bucket.id,
      publisher: bucket.publisher,
      journal: bucket.journal,
      source: bucket.source,
      files: bucket.files,
      checklist,
      limits,
      textFile: path.basename(textFile),
      importedAt: new Date().toISOString(),
    };
    byId.set(record.id, record);
    importedList.push(record);
  }

  const nextIndex = {
    updatedAt: new Date().toISOString(),
    sourceRepo: sourceRepo || existing.sourceRepo || '',
    branch: branch || existing.branch || '',
    journals: [...byId.values()].sort((a, b) => `${a.publisher} ${a.journal}`.localeCompare(`${b.publisher} ${b.journal}`)),
  };
  writeIndexRaw(nextIndex);

  return {
    ok: true,
    importedCount: importedList.length,
    filesParsed: rawFileCount,
    journals: importedList.map((j) => ({
      id: j.id,
      publisher: j.publisher,
      journal: j.journal,
      itemsCount: j.checklist.length,
      files: j.files,
      source: j.source,
    })),
  };
}

export function listJournalGuidelines() {
  const idx = readIndexRaw();
  const imported = (idx.journals || []).map((j) => ({
    id: j.id,
    publisher: j.publisher,
    journal: j.journal,
    source: j.source,
    files: j.files || [],
    itemsCount: Array.isArray(j.checklist) ? j.checklist.length : 0,
    limits: j.limits || {},
    imported: true,
  }));
  const baselines = BASELINE_JOURNAL_PROFILES.map((b) => ({
    id: b.id,
    publisher: b.publisher,
    journal: b.journal,
    source: 'baseline',
    files: [],
    itemsCount: b.checklist.length,
    limits: b.limits || {},
    imported: false,
  }));
  return {
    updatedAt: idx.updatedAt || '',
    sourceRepo: idx.sourceRepo || '',
    branch: idx.branch || '',
    importedCount: imported.length,
    journals: [...imported, ...baselines],
  };
}

export function resolveJournalGuideline({ journalId = '', publisher = '', templateId = '', docclassName = '' } = {}) {
  const idx = readIndexRaw();
  const imported = idx.journals || [];

  const hydrate = (entry) => {
    if (!entry) return null;
    let rawText = '';
    if (entry.textFile) {
      try {
        const filePath = assertPathWithin(GUIDELINES_DIR, path.join(GUIDELINES_DIR, entry.textFile));
        if (fs.existsSync(filePath)) rawText = fs.readFileSync(filePath, 'utf8');
      } catch {
        rawText = '';
      }
    }
    return { ...entry, rawText, imported: entry.source !== 'baseline' };
  };

  if (journalId) {
    const exactImp = imported.find((j) => j.id === journalId);
    if (exactImp) return hydrate(exactImp);
    const exactBase = BASELINE_JOURNAL_PROFILES.find((b) => b.id === journalId);
    if (exactBase) return hydrate(exactBase);
  }

  const hay = `${publisher} ${templateId} ${docclassName}`.toLowerCase();
  const tokens = hay.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);

  // First try authentic imported ZIP guidelines!
  if (imported.length) {
    let best = null;
    let bestScore = 0;
    for (const j of imported) {
      const target = `${j.publisher} ${j.journal} ${(j.files || []).join(' ')}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (target.includes(tok)) score += 2;
      }
      if (/elsarticle|cas-dc|elsevier/.test(hay) && /elsevier|elsarticle/.test(target)) score += 5;
      if (/ieee/.test(hay) && /ieee/.test(target)) score += 5;
      if (/springer|sn-jnl|nature/.test(hay) && /springer|nature/.test(target)) score += 5;
      if (/mdpi/.test(hay) && /mdpi/.test(target)) score += 5;
      if (/acm|acmart/.test(hay) && /acm/.test(target)) score += 5;
      if (/wiley/.test(hay) && /wiley/.test(target)) score += 5;
      if (score > bestScore) {
        bestScore = score;
        best = j;
      }
    }
    if (best && bestScore > 0) return hydrate(best);
  }

  // Fallback to baseline profile matching publisher/docclass
  if (/elsarticle|cas-dc|elsevier/.test(hay)) return hydrate(BASELINE_JOURNAL_PROFILES[0]);
  if (/ieee/.test(hay)) return hydrate(BASELINE_JOURNAL_PROFILES[1]);
  if (/springer|sn-jnl|nature/.test(hay)) return hydrate(BASELINE_JOURNAL_PROFILES[2]);
  if (/mdpi/.test(hay)) return hydrate(BASELINE_JOURNAL_PROFILES[3]);
  if (/acm|acmart/.test(hay)) return hydrate(BASELINE_JOURNAL_PROFILES[4]);
  return hydrate(imported[0] || BASELINE_JOURNAL_PROFILES[0]);
}

// ---------------- GitHub Branch Sync (LaTeX Templates + Guidelines ZIP + Codebase Audit) ----------------

async function ghApiFetch(apiPath, { token = '' } = {}) {
  const pat = token || getSecret('github');
  const url = apiPath.startsWith('https://') ? apiPath : `https://api.github.com${apiPath}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ManuskriptEditor/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (pat) headers.Authorization = `Bearer ${pat}`;
  const res = await fetch(url, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const hint = !pat && (res.status === 404 || res.status === 401 || res.status === 403)
      ? ' (Falls das Repository privat ist, bitte zuerst unter „Verbindungen → GitHub“ anmelden.)'
      : '';
    throw new Error(`${data.message || `GitHub API Fehler (HTTP ${res.status})`}${hint}`);
  }
  return data;
}

function normalizeRepo(rawRepo) {
  const clean = String(rawRepo || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(clean)) {
    throw new Error('Bitte Repository im Format besitzer/repo angeben (z. B. nutzer/Editor-new).');
  }
  return clean;
}

export async function listGitHubBranchTree(repository, branch = '') {
  const cleanRepo = normalizeRepo(repository);
  const repoInfo = await ghApiFetch(`/repos/${cleanRepo}`);
  const targetBranch = String(branch || repoInfo.default_branch || 'main').trim();
  const tree = await ghApiFetch(`/repos/${cleanRepo}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`);
  const blobs = (tree.tree || []).filter((n) => n.type === 'blob');
  return {
    repository: cleanRepo,
    branch: targetBranch,
    defaultBranch: repoInfo.default_branch || 'main',
    files: blobs.map((n) => ({
      path: n.path,
      name: path.basename(n.path),
      ext: path.extname(n.path).toLowerCase(),
      sha: n.sha,
      size: Number(n.size) || 0,
    })),
  };
}

async function fetchGitHubBlobBuffer(repository, sha, filePath) {
  if (sha) {
    const blob = await ghApiFetch(`/repos/${repository}/git/blobs/${encodeURIComponent(sha)}`);
    if (blob.content) return Buffer.from(String(blob.content).replace(/\s+/g, ''), 'base64');
  }
  const encodedPath = String(filePath).split('/').map(encodeURIComponent).join('/');
  const data = await ghApiFetch(`/repos/${repository}/contents/${encodedPath}`);
  if (data.content) return Buffer.from(String(data.content).replace(/\s+/g, ''), 'base64');
  if (data.sha) {
    const blob = await ghApiFetch(`/repos/${repository}/git/blobs/${encodeURIComponent(data.sha)}`);
    if (blob.content) return Buffer.from(String(blob.content).replace(/\s+/g, ''), 'base64');
  }
  throw new Error(`Datei ${filePath} konnte nicht von GitHub geladen werden.`);
}

async function verifyTemplateCompilation(tplId, filesDir) {
  const tools = detectNativeTexTools();
  const result = {
    compiler: tools.primary || 'none',
    pdfVerified: false,
    note: '',
  };
  if (!tools.available || !filesDir || !fs.existsSync(filesDir)) {
    result.note = tools.available
      ? 'Vorlagenverzeichnis fehlt.'
      : 'Kein lokaler TeX-Compiler installiert — Vorlagendateien wurden unverändert importiert.';
    return result;
  }
  try {
    const files = fs.readdirSync(filesDir);
    const starterTex = files.find((f) => f.endsWith('.tex'));
    const clsFile = files.find((f) => f.endsWith('.cls'));
    const tmpDir = path.join(ROOT, '.manuscript-templates', '.verify-tmp', sanitizeSlug(tplId, 'tpl'));
    fs.mkdirSync(tmpDir, { recursive: true });
    for (const f of files) {
      const src = path.join(filesDir, f);
      if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(tmpDir, f));
    }
    const testTexPath = path.join(tmpDir, '__verify_template.tex');
    if (starterTex && fs.existsSync(path.join(tmpDir, starterTex))) {
      fs.copyFileSync(path.join(tmpDir, starterTex), testTexPath);
    } else {
      const clsName = clsFile ? path.basename(clsFile, '.cls') : 'article';
      fs.writeFileSync(
        testTexPath,
        `\\documentclass{${clsName}}\n\\begin{document}\nTemplate verification test.\n\\end{document}\n`,
        'utf8'
      );
    }
    const testSource = fs.readFileSync(testTexPath, 'utf8');
    const syntax = validateLatexSource(testSource);
    const outPdf = path.join(tmpDir, '__verify_template.pdf');
    const nativeRes = await compileNativeTemplatePdf({
      sourcePath: testTexPath,
      sourceText: testSource,
      template: null,
      outPdfPath: outPdf,
      skipAdaptation: true,
    });
    const pdfExists = Boolean(nativeRes.ok) && fs.existsSync(outPdf) && fs.statSync(outPdf).size > 500;
    result.compiler = nativeRes.engine || tools.primary || 'none';
    result.pdfVerified = pdfExists;
    result.note = pdfExists
      ? `PDF erfolgreich mit ${result.compiler} verifiziert${syntax?.warnings?.length ? ` (${syntax.warnings.length} Hinweise)` : ''}.`
      : nativeRes.errorSummary || 'Nativer LaTeX-Testlauf erzeugte keine gültige PDF-Ausgabe.';
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup
    }
  } catch (error) {
    result.pdfVerified = false;
    result.note = `PDF-Verifikation fehlgeschlagen: ${String(error?.message || error).slice(0, 180)}`;
  }
  return result;
}

export const OFFICIAL_TEMPLATE_REPO = 'MuluundTreviin1130/Editor-new';
export const OFFICIAL_TEMPLATE_BRANCH = 'main';
export const OFFICIAL_TEMPLATE_PREFIX = 'latex-publisher-packages';

export async function syncTemplatesFromGitHubBranch(sourcePath, { repository, branch = OFFICIAL_TEMPLATE_BRANCH, verifyPdf = true, pathPrefix = OFFICIAL_TEMPLATE_PREFIX } = {}) {
  const tree = await listGitHubBranchTree(repository, branch);
  const imported = [];
  const errors = [];
  const prefix = String(pathPrefix || '').replace(/^\/+|\/+$/g, '');
  const inPackage = (filePath) => !prefix || filePath === prefix || filePath.startsWith(`${prefix}/`);

  // 1. Import template .zip archives inside the official package tree
  const zipFiles = tree.files.filter(
    (f) => f.ext === '.zip' && inPackage(f.path) && !/(?:guideline|checklist|richtlinie)/i.test(f.path)
  );
  for (const zf of zipFiles.slice(0, 20)) {
    try {
      const buf = await fetchGitHubBlobBuffer(tree.repository, zf.sha, zf.path);
      const res = await importTemplateBundle(sourcePath, {
        filename: zf.name,
        base64: buf.toString('base64'),
        publisher: `GitHub (${tree.repository}@${tree.branch})`,
        sourceRepo: `${tree.repository}@${tree.branch}`,
      });
      const filesDir = path.join(ROOT, '.manuscript-templates', res.id);
      const verification = await verifyImportedTemplate(res.id, filesDir, verifyPdf);
      imported.push({ ...res, sourcePath: zf.path, ...verification });
    } catch (err) {
      errors.push({ path: zf.path, message: err.message });
    }
  }

  // 2. Also detect directories containing authentic .cls files directly on the branch
  const clsFiles = tree.files.filter((f) => f.ext === '.cls' && inPackage(f.path));
  const seenDirs = new Set();
  for (const cf of clsFiles.slice(0, 25)) {
    const dir = path.dirname(cf.path);
    if (seenDirs.has(dir)) continue;
    seenDirs.add(dir);
    try {
      const dirFiles = tree.files.filter((f) => {
        const parent = path.posix.dirname(f.path);
        const inside = parent === dir || parent.startsWith(`${dir}/`);
        return inside && /\.(cls|sty|bst|def|clo|cfg|fd|tex|bib|pdf)$/i.test(f.path) && (Number(f.size) || 0) <= 25 * 1024 * 1024;
      });
      const packZip = new JSZip();
      for (const df of dirFiles.slice(0, 120)) {
        const b = await fetchGitHubBlobBuffer(tree.repository, df.sha, df.path);
        const rel = path.posix.relative(dir, df.path) || df.name;
        packZip.file(rel, b);
      }
      const zipBuf = await packZip.generateAsync({ type: 'nodebuffer' });
      const packName = `${sanitizeSlug(dir === '.' ? path.basename(cf.name, '.cls') : path.basename(dir), 'template')}.zip`;
      const res = await importTemplateBundle(sourcePath, {
        filename: packName,
        base64: zipBuf.toString('base64'),
        publisher: `GitHub (${tree.repository}@${tree.branch})`,
        sourceRepo: `${tree.repository}@${tree.branch}`,
      });
      const filesDir = path.join(ROOT, '.manuscript-templates', res.id);
      const verification = await verifyImportedTemplate(res.id, filesDir, verifyPdf);
      imported.push({ ...res, sourcePath: dir, ...verification });
    } catch (err) {
      errors.push({ path: cf.path, message: err.message });
    }
  }

  return {
    ok: true,
    repository: tree.repository,
    branch: tree.branch,
    compiler: DETECTED_COMPILER || 'none',
    imported,
    errors,
    totalFilesScanned: tree.files.length,
  };
}

export function officialSiblingPdfName(names) {
  const list = Array.isArray(names) ? names.map((name) => path.basename(String(name))) : [];
  const texBases = new Set(
    list.filter((name) => name.toLowerCase().endsWith('.tex')).map((name) => name.slice(0, -4).toLowerCase()),
  );
  return list
    .filter((name) => {
      const lower = name.toLowerCase();
      return lower.endsWith('.pdf') && !name.startsWith('__') && texBases.has(lower.slice(0, -4));
    })
    .sort((a, b) => a.localeCompare(b))[0] || '';
}

async function verifyImportedTemplate(tplId, filesDir, verifyPdf) {
  if (filesDir && fs.existsSync(filesDir)) {
    const official = officialSiblingPdfName(fs.readdirSync(filesDir));
    if (official) {
      const bytes = fs.readFileSync(path.join(filesDir, official));
      const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
      return {
        compiler: 'publisher-pdf',
        pdfVerified: true,
        byteExact: true,
        sha256,
        note: `Offizielle PDF „${official}“ unverändert von GitHub, SHA-256 ${sha256.slice(0, 12)}.`,
      };
    }
  }
  if (!verifyPdf) return { pdfVerified: false, note: 'Keine offizielle PDF in diesem Paket. Dateien wurden unverändert übernommen.' };
  const compiled = await verifyTemplateCompilation(tplId, filesDir);
  return {
    ...compiled,
    byteExact: false,
    note: compiled.note
      ? `${compiled.note} Das ist keine Verlags-PDF.`
      : 'Keine offizielle PDF in diesem Paket.',
  };
}

export async function syncGuidelinesFromGitHubBranch({ repository, branch = OFFICIAL_TEMPLATE_BRANCH, zipPath = '' } = {}) {
  const tree = await listGitHubBranchTree(repository, branch);
  let targetZips = [];
  if (zipPath) {
    const found = tree.files.find((f) => f.path === zipPath || f.name === zipPath);
    if (!found) throw new Error(`ZIP-Datei „${zipPath}“ im Branch „${tree.branch}“ nicht gefunden.`);
    targetZips = [found];
  } else {
    targetZips = tree.files.filter(
      (f) => f.ext === '.zip' && /(?:guideline|checklist|richtlinie|journal|author|verlag|policy)/i.test(f.path)
    );
    if (!targetZips.length) {
      targetZips = tree.files.filter((f) => f.ext === '.zip');
    }
  }

  if (targetZips.length) {
    const results = [];
    for (const zf of targetZips.slice(0, 6)) {
      const buf = await fetchGitHubBlobBuffer(tree.repository, zf.sha, zf.path);
      try {
        const res = await importJournalGuidelinesZip({
          filename: zf.name,
          buffer: buf,
          sourceRepo: tree.repository,
          branch: tree.branch,
        });
        results.push({ path: zf.path, ...res });
      } catch {
        // Skip zip archives that only contain LaTeX .cls files and no guideline text
      }
    }
    if (results.length) {
      saveGuidelinesRepoConfig({ repository: tree.repository, branch: tree.branch, lastSyncedAt: new Date().toISOString() });
      return {
        ok: true,
        repository: tree.repository,
        branch: tree.branch,
        archivesImported: results.length,
        journals: results.flatMap((r) => r.journals || []),
      };
    }
  }

  // Fallback: pack guideline/checklist folders OR all readable docs directly from a dedicated guidelines repo
  let docFiles = tree.files.filter(
    (f) => /(?:guideline|checklist|richtlinie|journal|author|template|verlag|policy|profile)/i.test(f.path) && /\.(md|txt|json|csv|yml|yaml|docx|pdf)$/i.test(f.path)
  );
  if (!docFiles.length) {
    docFiles = tree.files.filter(
      (f) => /\.(md|txt|json|csv|yml|yaml|docx|pdf)$/i.test(f.path) && !/(?:^|\/)(?:package(?:-lock)?\.json|tsconfig\.json|license(?:\.md)?)$/i.test(f.path)
    );
  }
  if (!docFiles.length) {
    throw new Error(`Keine Journal-Checklisten oder Richtliniendateien (.md, .txt, .json, .pdf, .docx, .zip) im Branch „${tree.branch}“ gefunden.`);
  }
  const zip = new JSZip();
  for (const df of docFiles.slice(0, 100)) {
    const buf = await fetchGitHubBlobBuffer(tree.repository, df.sha, df.path);
    zip.file(df.path, buf);
  }
  const combinedBuf = await zip.generateAsync({ type: 'nodebuffer' });
  const res = await importJournalGuidelinesZip({
    filename: `${tree.repository.replace('/', '_')}-${tree.branch}.zip`,
    buffer: combinedBuf,
    sourceRepo: tree.repository,
    branch: tree.branch,
  });
  saveGuidelinesRepoConfig({ repository: tree.repository, branch: tree.branch, lastSyncedAt: new Date().toISOString() });
  return {
    ok: true,
    repository: tree.repository,
    branch: tree.branch,
    archivesImported: 1,
    ...res,
  };
}

const CODE_AUDIT_EXTS = new Set(['.csv', '.tsv', '.json', '.py', '.r', '.ipynb', '.m', '.jl', '.md', '.txt', '.tex', '.yml', '.yaml', '.log']);

export async function listGitHubCodebaseFiles(repository, branch = '') {
  const tree = await listGitHubBranchTree(repository, branch);
  const candidates = tree.files
    .filter((f) => CODE_AUDIT_EXTS.has(f.ext) && f.size <= 400_000)
    .sort((a, b) => {
      const score = (p) => (/(?:result|metric|table|summary|output|eval|stat|data)/i.test(p) ? 0 : /(?:src|script|analysis|model|notebook)/i.test(p) ? 1 : 2);
      return score(a.path) - score(b.path) || a.path.localeCompare(b.path);
    })
    .slice(0, 120);
  return {
    ok: true,
    repository: tree.repository,
    branch: tree.branch,
    files: candidates,
  };
}

export async function fetchGitHubCodebaseFilesForAudit(repository, branch = '', selectedPaths = []) {
  const tree = await listGitHubBranchTree(repository, branch);
  const wanted = Array.isArray(selectedPaths) && selectedPaths.length
    ? tree.files.filter((f) => selectedPaths.includes(f.path))
    : tree.files
        .filter((f) => CODE_AUDIT_EXTS.has(f.ext) && f.size <= 200_000)
        .filter((f) => /(?:result|metric|table|summary|output|eval|stat|analysis|main|model|readme)/i.test(f.path))
        .slice(0, 12);

  const fetched = [];
  let totalBytes = 0;
  for (const item of wanted.slice(0, 18)) {
    if (totalBytes > 240_000) break;
    try {
      const buf = await fetchGitHubBlobBuffer(tree.repository, item.sha, item.path);
      let text = buf.toString('utf8');
      if (item.ext === '.ipynb') {
        try {
          const nb = JSON.parse(text);
          const parts = [];
          for (const cell of nb.cells || []) {
            const src = Array.isArray(cell.source) ? cell.source.join('') : String(cell.source || '');
            parts.push(`[${cell.cell_type || 'cell'}]\n${src}`);
            if (Array.isArray(cell.outputs)) {
              for (const out of cell.outputs.slice(0, 3)) {
                const txt = Array.isArray(out.text) ? out.text.join('') : out.data?.['text/plain'] ? (Array.isArray(out.data['text/plain']) ? out.data['text/plain'].join('') : String(out.data['text/plain'])) : '';
                if (txt) parts.push(`[output]\n${txt.slice(0, 1200)}`);
              }
            }
          }
          text = parts.join('\n\n');
        } catch {
          // keep raw
        }
      }
      const trimmed = text.slice(0, 28_000);
      totalBytes += trimmed.length;
      fetched.push({ path: item.path, ext: item.ext, size: item.size, content: trimmed });
    } catch {
      // skip unreadable file
    }
  }
  return {
    repository: tree.repository,
    branch: tree.branch,
    files: fetched,
  };
}

function htmlToCleanGuidelineText(html = '') {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(?:nav|footer|svg)[\s\S]*?<\/(?:nav|footer|svg)>/gi, ' ')
    .replace(/<(?:\/p|\/div|\/li|\/h[1-6]|br\s*\/?)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export async function verifyLiveJournalGuidelines({ url = '', journalName = '' } = {}) {
  const rawUrl = String(url || '').trim();
  const fetchedAt = new Date().toISOString();
  if (!rawUrl || !/^https:\/\//i.test(rawUrl)) {
    return {
      ok: true,
      verified: false,
      url: rawUrl,
      fetchedAt,
      reason: 'Ungültige oder nicht sichere URL. Es werden nur offizielle HTTPS-Verlagsseiten abgerufen.',
    };
  }
  try {
    const safeUrl = await assertSafeOutboundUrl(rawUrl, { httpsOnly: true, allowLoopback: false });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 11_000);
    let res;
    try {
      res = await fetch(safeUrl, {
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; 4writing-GuidelineVerifier/1.0; +https://4writing.app)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          'Accept-Language': 'en-US,en;q=0.9,de;q=0.8',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      return {
        ok: true,
        verified: false,
        url: safeUrl,
        finalUrl: res.url || safeUrl,
        httpStatus: res.status,
        fetchedAt,
        reason: `Die Verlags-Website antwortete mit HTTP ${res.status} (z. B. Zugriffsschutz oder Bot-Filter). Bitte öffne die offizielle Seite direkt über den Link oder lade die Richtlinien als PDF/Text hoch — die KI rät keine unbelegten Regeln.`,
      };
    }

    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    const bodyRaw = await res.text();
    if (/cloudflare|just a moment|enable javascript|access denied|captcha|bot protection/i.test(bodyRaw.slice(0, 4000)) && bodyRaw.length < 18000) {
      return {
        ok: true,
        verified: false,
        url: safeUrl,
        finalUrl: res.url || safeUrl,
        fetchedAt,
        reason: 'Die Verlags-Website schützt diese Seite mit einem Bot-Check. Öffne sie bitte direkt im Browser und füge den Richtlinientext oder das PDF unten ein.',
      };
    }

    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(bodyRaw);
    const pageTitle = titleMatch ? htmlToCleanGuidelineText(titleMatch[1]).slice(0, 140) : journalName || safeUrl;
    const cleanText = contentType.includes('text/plain')
      ? bodyRaw.trim()
      : htmlToCleanGuidelineText(bodyRaw);

    if (cleanText.length < 180) {
      return {
        ok: true,
        verified: false,
        url: safeUrl,
        finalUrl: res.url || safeUrl,
        fetchedAt,
        reason: 'Die Verlagsseite lädt ihre Richtlinien rein dynamisch über JavaScript und lieferte keinen lesbaren Volltext. Bitte über den Link öffnen und den Text/das PDF manuell hochladen.',
      };
    }

    const checklist = extractChecklistItemsFromText(cleanText);
    const limits = extractLimitsFromText(cleanText);
    return {
      ok: true,
      verified: true,
      url: safeUrl,
      finalUrl: res.url || safeUrl,
      fetchedAt,
      pageTitle,
      charCount: cleanText.length,
      excerpt: cleanText.slice(0, 1400),
      fullText: cleanText.slice(0, 24000),
      checklist,
      limits,
    };
  } catch (err) {
    return {
      ok: true,
      verified: false,
      url: rawUrl,
      fetchedAt,
      reason: `Verlags-Website derzeit nicht direkt erreichbar (${err?.name === 'AbortError' ? 'Zeitüberschreitung' : (err?.message || 'Netzwerkfehler')}). Bitte Link öffnen oder Richtlinien-PDF hochladen.`,
    };
  }
}

