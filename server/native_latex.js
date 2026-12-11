import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { closeBrace } from './projection.js';

const ROOT = process.cwd();

export function getTinyTexBinDirs() {
  const home = os.homedir();
  const dirs = [];
  const custom = String(process.env.MANUSCRIPT_TINYTEX_DIR || '').trim();
  if (custom) dirs.push(custom);
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    dirs.push(path.join(appData, 'TinyTeX', 'bin', 'windows'));
    dirs.push(path.join(appData, 'TinyTeX', 'bin', 'win32'));
  } else if (process.platform === 'darwin') {
    dirs.push(path.join(home, 'Library', 'TinyTeX', 'bin', 'universal-darwin'));
    dirs.push(path.join(home, '.TinyTeX', 'bin', 'universal-darwin'));
  } else {
    dirs.push(path.join(home, '.TinyTeX', 'bin', 'x86_64-linux'));
    dirs.push(path.join(home, '.TinyTeX', 'bin', 'aarch64-linux'));
  }
  return dirs;
}

const PUBLISHER_PACKAGE_CANDIDATE_ROOTS = [
  process.env.LATEX_PUBLISHER_PACKAGES_DIR || '',
  '/app/latex-publisher-packages',
  path.join(ROOT, 'latex-publisher-packages'),
].filter(Boolean);

export function officialPublisherPdfPath(tpl) {
  const sourceFile = String(tpl?.sourceFile || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!sourceFile || sourceFile.includes('..') || !/\.tex$/i.test(sourceFile)) return '';
  const pdfRel = sourceFile.replace(/\.tex$/i, '.pdf');
  for (const root of PUBLISHER_PACKAGE_CANDIDATE_ROOTS) {
    const full = path.resolve(root, pdfRel);
    const rootResolved = path.resolve(root);
    if (!full.startsWith(rootResolved + path.sep)) continue;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  }
  return '';
}

// Maps built-in template IDs to their required publisher files (class/style/bst) and optional package folder hints
const TEMPLATE_ASSET_SPECS = {
  mdpi: {
    requiredFiles: ['Definitions/mdpi.cls', 'Definitions/mdpi.bst', 'Definitions/journalnames.tex'],
    folderHints: ['MDPI', 'mdpi'],
    copyWholeSubdirs: ['Definitions'],
  },
  'elsarticle-num': { requiredFiles: ['elsarticle.cls', 'elsarticle-num.bst'], folderHints: ['Elsevier-elsarticle', 'elsarticle'] },
  'elsarticle-harv': { requiredFiles: ['elsarticle.cls', 'elsarticle-harv.bst'], folderHints: ['Elsevier-elsarticle', 'elsarticle'] },
  'elsarticle-num-names': { requiredFiles: ['elsarticle.cls', 'elsarticle-num-names.bst'], folderHints: ['Elsevier-elsarticle', 'elsarticle'] },
  'elsarticle-5p': { requiredFiles: ['elsarticle.cls', 'elsarticle-num.bst'], folderHints: ['Elsevier-elsarticle', 'elsarticle'] },
  'cas-sc': { requiredFiles: ['cas-sc.cls', 'cas-model2-names.bst'], folderHints: ['Elsevier-CAS', 'cas'] },
  'cas-dc': { requiredFiles: ['cas-dc.cls', 'cas-model2-names.bst'], folderHints: ['Elsevier-CAS', 'cas'] },
  'ieee-journal': { requiredFiles: ['IEEEtran.cls', 'IEEEtran.bst'], folderHints: ['IEEE'] },
  'ieee-conf': { requiredFiles: ['IEEEtran.cls', 'IEEEtran.bst'], folderHints: ['IEEE'] },
  'ieee-comsoc': { requiredFiles: ['IEEEtran.cls', 'IEEEtran.bst'], folderHints: ['IEEE'] },
  'ieee-compsoc-journal': { requiredFiles: ['IEEEtran.cls', 'IEEEtran.bst'], folderHints: ['IEEE'] },
  'ieee-compsoc-conf': { requiredFiles: ['IEEEtran.cls', 'IEEEtran.bst'], folderHints: ['IEEE'] },
  'ieee-transmag': { requiredFiles: ['IEEEtran.cls', 'IEEEtran.bst'], folderHints: ['IEEE'] },
  'sn-jnl-1col': { requiredFiles: ['sn-jnl.cls', 'sn-mathphys-num.bst'], folderHints: ['Springer-Nature', 'sn-jnl', 'springer'] },
  'sn-jnl-2col': { requiredFiles: ['sn-jnl.cls', 'sn-mathphys-num.bst'], folderHints: ['Springer-Nature', 'sn-jnl', 'springer'] },
  'nature-portfolio': { requiredFiles: ['sn-jnl.cls', 'sn-nature.bst'], folderHints: ['Springer-Nature', 'sn-jnl', 'springer'] },
  llncs: { requiredFiles: ['llncs.cls', 'splncs04.bst'], folderHints: ['LLNCS', 'llncs', 'Springer-LNCS'] },
  'medphys-2021': { requiredFiles: ['article.cls', 'medphy.bst'], folderHints: ['MedicalPhysics', 'medphys', 'AAPM'] },
  'revtex-aps': { requiredFiles: ['revtex4-2.cls', 'apsrev4-2.bst'], folderHints: ['REVTeX', 'revtex'] },
  'revtex-aip': { requiredFiles: ['revtex4-2.cls', 'aipnum4-2.bst'], folderHints: ['REVTeX', 'revtex'] },
  'revtex-sor': { requiredFiles: ['revtex4-2.cls', 'sor4-2.rtx', 'aipauth4-2.bst'], folderHints: ['REVTeX', 'revtex'] },
  achemso: { requiredFiles: ['achemso.cls', 'achemso.bst'], folderHints: ['ACS', 'achemso'] },
  'aastex-701': { requiredFiles: ['aastex701.cls', 'aasjournalv7.bst'], folderHints: ['AAS', 'aastex'] },
  'aastex-702': { requiredFiles: ['aastex702.cls', 'aasjournalv7.bst'], folderHints: ['AAS', 'aastex'] },
  'oup-authoring': { requiredFiles: ['oup-authoring-template.cls', 'abbrvnat.bst'], folderHints: ['OUP', 'oup'] },
  'plos-one': { requiredFiles: ['article.cls', 'plos2025.bst'], folderHints: ['PLOS', 'plos'] },
  'acl-pdflatex': { requiredFiles: ['article.cls', 'acl.sty', 'acl_natbib.bst'], folderHints: ['ACL', 'acl'] },
  'acl-lualatex': { requiredFiles: ['article.cls', 'acl.sty', 'acl_natbib.bst'], folderHints: ['ACL', 'acl'] },
  'icml-2026': { requiredFiles: ['article.cls', 'icml2026.sty', 'icml2026.bst'], folderHints: ['ICML', 'icml'] },
  'uai-2026': { requiredFiles: ['uai2026.cls', 'plainnat.bst'], folderHints: ['UAI', 'uai'] },
  'colt-2026': { requiredFiles: ['colt2026.cls', 'plainnat.bst'], folderHints: ['COLT', 'colt'] },
  'rss-2026': { requiredFiles: ['IEEEtran.cls', 'plainnat.bst'], folderHints: ['RSS', 'IEEE'] },
  pvldb: { requiredFiles: ['acmart.cls', 'ACM-Reference-Format.bst'], folderHints: ['ACM', 'PVLDB', 'acmart'] },
  'usenix-2019': { requiredFiles: ['article.cls', 'usenix2019_v3.sty', 'plain.bst'], folderHints: ['USENIX', 'usenix'] },
  'acmart-sigconf': { requiredFiles: ['acmart.cls', 'ACM-Reference-Format.bst'], folderHints: ['ACM', 'acmart'] },
  'acmart-manuscript': { requiredFiles: ['acmart.cls', 'ACM-Reference-Format.bst'], folderHints: ['ACM', 'acmart'] },
  'acmart-acmsmall': { requiredFiles: ['acmart.cls', 'ACM-Reference-Format.bst'], folderHints: ['ACM', 'acmart'] },
  'acmart-acmsmall-submission': { requiredFiles: ['acmart.cls', 'ACM-Reference-Format.bst'], folderHints: ['ACM', 'acmart'] },
  'wiley-njd-v5': {
    requiredFiles: ['WileyNJDv5.cls', 'wileyNJD-AMA.bst'],
    folderHints: ['Wiley', 'wiley', 'WileyNJDv5'],
    copyWholeSubdirs: ['Fonts'],
  },
  'article-1col': { requiredFiles: ['article.cls', 'plainnat.bst'], folderHints: [] },
  'article-2col': { requiredFiles: ['article.cls', 'plainnat.bst'], folderHints: [] },
  scrartcl: { requiredFiles: ['scrartcl.cls', 'plainnat.bst'], folderHints: [] },
};

function commandPath(cmd) {
  try {
    const out = execFileSync(process.platform === 'win32' ? 'where' : 'which', [cmd], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2500,
    }).trim();
    const first = out.split(/\r?\n/)[0] || '';
    if (first) return first;
  } catch {
    // Fall through to portable TinyTeX lookup
  }
  const suffix = process.platform === 'win32' ? '.exe' : '';
  for (const dir of getTinyTexBinDirs()) {
    const candidate = path.join(dir, `${cmd}${suffix}`);
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {}
  }
  return '';
}

export function detectNativeTexTools() {
  const pdflatex = commandPath('pdflatex');
  const xelatex = commandPath('xelatex');
  const lualatex = commandPath('lualatex');
  const bibtex = commandPath('bibtex');
  const biber = commandPath('biber');
  const latexmk = commandPath('latexmk');
  const tectonic = commandPath('tectonic');
  const kpsewhich = commandPath('kpsewhich');
  const primary = pdflatex
    ? 'pdflatex'
    : xelatex
      ? 'xelatex'
      : lualatex
        ? 'lualatex'
        : tectonic
          ? 'tectonic'
          : '';
  return {
    available: Boolean(primary),
    primary,
    pdflatex: Boolean(pdflatex),
    xelatex: Boolean(xelatex),
    lualatex: Boolean(lualatex),
    bibtex: Boolean(bibtex),
    biber: Boolean(biber),
    latexmk: Boolean(latexmk),
    tectonic: Boolean(tectonic),
    kpsewhich: Boolean(kpsewhich),
  };
}

export function getPublisherPackageRoots() {
  const seen = new Set();
  const roots = [];
  for (const candidate of PUBLISHER_PACKAGE_CANDIDATE_ROOTS) {
    const resolved = path.resolve(candidate);
    if (seen.has(resolved)) continue;
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      seen.add(resolved);
      roots.push(resolved);
    }
  }
  return roots;
}

const kpseCache = new Map();
function kpseFind(fileName) {
  if (!fileName) return '';
  if (kpseCache.has(fileName)) return kpseCache.get(fileName);
  try {
    const out = execFileSync('kpsewhich', [fileName], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    }).trim();
    kpseCache.set(fileName, out);
    return out;
  } catch {
    kpseCache.set(fileName, '');
    return '';
  }
}

function walkFiles(dir, maxDepth = 4, depth = 0, out = []) {
  if (depth > maxDepth || !fs.existsSync(dir)) return out;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === '__MACOSX') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkFiles(full, maxDepth, depth + 1, out);
      } else {
        out.push(full);
      }
    }
  } catch {
    // ignore unreadable subdirs
  }
  return out;
}

function findFileInPackageRoots(relOrBaseName, extraDirs = []) {
  const cleanRel = String(relOrBaseName || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const baseName = path.basename(cleanRel);
  const searchRoots = [...extraDirs.filter((d) => d && fs.existsSync(d)), ...getPublisherPackageRoots()];

  for (const root of searchRoots) {
    // Direct match at root
    const direct = path.join(root, cleanRel);
    if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;

    // Search one to four levels down
    const files = walkFiles(root, 4);
    if (cleanRel.includes('/')) {
      const suffix = `/${cleanRel}`;
      const matchRel = files.find((f) => f.replace(/\\/g, '/').endsWith(suffix));
      if (matchRel) return matchRel;
    }
    const matchBase = files.find((f) => path.basename(f) === baseName);
    if (matchBase) return matchBase;
  }
  return '';
}

export function findPublisherAssetsForTemplate(tpl) {
  const id = String(tpl?.id || '').trim();
  const spec = TEMPLATE_ASSET_SPECS[id] || null;
  const extraDirs = tpl?.filesDir && fs.existsSync(tpl.filesDir) ? [tpl.filesDir] : [];
  const requiredFiles = spec?.requiredFiles
    ? [...spec.requiredFiles]
    : [
        tpl?.docclassName ? `${tpl.docclassName}.cls` : '',
        tpl?.bibstyle ? `${tpl.bibstyle}.bst` : '',
      ].filter(Boolean);

  const resolvedFiles = {};
  const missingFiles = [];
  const packageDirs = new Set(extraDirs);
  const sourceOrigins = new Set();

  for (const req of requiredFiles) {
    const pkgHit = findFileInPackageRoots(req, extraDirs);
    if (pkgHit) {
      resolvedFiles[req] = pkgHit;
      // Add directory containing the file AND parent if req had a subdir (like Definitions/mdpi.cls)
      const dir = path.dirname(pkgHit);
      packageDirs.add(dir);
      if (req.includes('/')) {
        packageDirs.add(path.dirname(dir));
      }
      sourceOrigins.add(pkgHit.startsWith(ROOT) || pkgHit.startsWith('/app/latex-publisher-packages') ? 'bundled-package' : 'custom-template');
      continue;
    }
    const kpseHit = kpseFind(req) || (req.includes('/') ? kpseFind(path.basename(req)) : '');
    if (kpseHit) {
      resolvedFiles[req] = kpseHit;
      sourceOrigins.add('texlive');
      continue;
    }
    missingFiles.push(req);
  }

  return {
    available: missingFiles.length === 0,
    requiredFiles,
    resolvedFiles,
    missingFiles,
    packageDirs: [...packageDirs],
    copyWholeSubdirs: spec?.copyWholeSubdirs || [],
    sourceOrigins: [...sourceOrigins],
  };
}

function normalizeClassToken(value) {
  return String(value || '')
    .replace(/\\/g, '/')
    .replace(/\.cls$/i, '')
    .trim()
    .toLowerCase();
}

/** True when the TeX log's loaded class is the official publisher class, not a stand-in. */
export function officialClassMatches(tpl, loadedClassPath) {
  const loadedBase = normalizeClassToken(loadedClassPath).split('/').pop();
  if (!loadedBase) return false;
  const expected = new Set();
  const add = (value) => {
    const base = normalizeClassToken(value).split('/').pop();
    if (base) expected.add(base);
  };
  add(tpl?.docclassName);
  const spec = TEMPLATE_ASSET_SPECS[String(tpl?.id || '').toLowerCase()];
  for (const file of spec?.requiredFiles || []) {
    if (/\.cls$/i.test(file)) add(file);
  }
  if (String(tpl?.id || '').toLowerCase() === 'mdpi') add('mdpi');
  if (!expected.size) return true;
  return expected.has(loadedBase);
}

let cachedMdpiJournals = null;
export function listValidMdpiJournals() {
  if (cachedMdpiJournals) return cachedMdpiJournals;
  const journalFile = findFileInPackageRoots('Definitions/journalnames.tex');
  const map = new Map(); // id -> { id, fullName, shortName }
  if (journalFile && fs.existsSync(journalFile)) {
    try {
      const content = fs.readFileSync(journalFile, 'utf8');
      const re = /\\DeclareOption\{([a-z0-9_-]+)\}\{([\s\S]*?)\n\}/gi;
      let m;
      while ((m = re.exec(content)) !== null) {
        const opt = m[1].trim().toLowerCase();
        const body = m[2];
        const fullM = /\\gdef\\@journalfull\{([^}]*)\}/.exec(body);
        const shortM = /\\gdef\\@journalshort\{([^}]*)\}/.exec(body);
        map.set(opt, {
          id: opt,
          fullName: fullM ? fullM[1].trim() : opt,
          shortName: shortM ? shortM[1].trim() : opt,
        });
      }
    } catch {
      // ignore parse errors
    }
  }
  if (!map.has('journal')) {
    map.set('journal', { id: 'journal', fullName: 'Journal Not Specified', shortName: 'Journal' });
  }
  cachedMdpiJournals = map;
  return map;
}

export function resolveMdpiJournalOption(requestedOption = '', manuscriptJournal = '') {
  const valid = listValidMdpiJournals();
  const tryMatch = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean) return '';
    const lower = clean.toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (valid.has(lower)) return lower;
    const norm = clean.toLowerCase().replace(/\s+/g, ' ');
    for (const [id, info] of valid.entries()) {
      if (info.fullName.toLowerCase() === norm || info.shortName.toLowerCase() === norm) {
        return id;
      }
    }
    return '';
  };

  const fromReq = tryMatch(requestedOption);
  if (fromReq) return { journalOption: fromReq, matchedFrom: 'explicit', info: valid.get(fromReq) };

  const fromManuscript = tryMatch(manuscriptJournal);
  if (fromManuscript) return { journalOption: fromManuscript, matchedFrom: 'manuscript', info: valid.get(fromManuscript) };

  return {
    journalOption: 'journal',
    matchedFrom: 'default',
    info: valid.get('journal') || { id: 'journal', fullName: 'Journal Not Specified', shortName: 'Journal' },
  };
}

// ── Brace-safe LaTeX extraction helpers ──────────────────────────────────────

function extractBracedCommand(text, cmdRegex, startPos = 0) {
  const re = new RegExp(cmdRegex.source, cmdRegex.flags.includes('g') ? cmdRegex.flags : `${cmdRegex.flags}g`);
  re.lastIndex = startPos;
  const m = re.exec(text);
  if (!m) return null;
  const openIdx = m.index + m[0].length - 1;
  if (text[openIdx] !== '{') return null;
  const closeIdx = closeBrace(text, openIdx);
  if (closeIdx <= openIdx) return null;
  return {
    start: m.index,
    end: closeIdx,
    opt: m[1] !== undefined ? m[1] : '',
    value: text.slice(openIdx + 1, closeIdx - 1),
    full: text.slice(m.index, closeIdx),
  };
}

function extractAllBracedCommands(text, cmdRegex) {
  const results = [];
  let pos = 0;
  while (pos < text.length) {
    const hit = extractBracedCommand(text, cmdRegex, pos);
    if (!hit) break;
    results.push(hit);
    pos = hit.end;
  }
  return results;
}

function removeAllBracedCommands(text, cmdRegex) {
  const hits = extractAllBracedCommands(text, cmdRegex);
  if (!hits.length) return text;
  let out = '';
  let last = 0;
  for (const h of hits) {
    out += text.slice(last, h.start);
    last = h.end;
  }
  out += text.slice(last);
  return out;
}

function extractEnv(text, envName) {
  const startRe = new RegExp(`\\\\begin\\{${envName}\\}(?:\\[[^\\]]*\\])?`);
  const endToken = `\\end{${envName}}`;
  const m = startRe.exec(text);
  if (!m) return null;
  const endIdx = text.indexOf(endToken, m.index + m[0].length);
  if (endIdx < 0) return null;
  return {
    start: m.index,
    end: endIdx + endToken.length,
    inner: text.slice(m.index + m[0].length, endIdx),
  };
}

function parseKeyValFields(raw) {
  const fields = {};
  const str = String(raw || '');
  const keyRe = /([a-zA-Z0-9_-]+)\s*=\s*\{/g;
  let pos = 0;
  while (pos < str.length) {
    keyRe.lastIndex = pos;
    const m = keyRe.exec(str);
    if (!m) break;
    const open = m.index + m[0].length - 1;
    const close = closeBrace(str, open);
    if (close <= open) break;
    fields[m[1].toLowerCase()] = str.slice(open + 1, close - 1).trim();
    pos = close;
  }
  return fields;
}

function formatAffiliationText(affil) {
  if (!affil) return '';
  if (affil.organization || affil.department || affil.addressline || affil.city || affil.country) {
    return [affil.department, affil.organization, affil.addressline, affil.postcode, affil.city, affil.state, affil.country]
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .join(', ');
  }
  return String(affil.raw || '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * pdflatex cannot digest raw Unicode Greek/math (U+03B5 ε etc.). Map only the
 * compile copy — never rewrite publisher .cls/.sty from latex-publisher-packages.
 * Inverse of the HTML projection that shows \\varepsilon as ε.
 */
const PDFLATEX_UNICODE_MATH = {
  '\u03B1': '\\alpha',
  '\u03B2': '\\beta',
  '\u03B3': '\\gamma',
  '\u03B4': '\\delta',
  '\u03B5': '\\varepsilon',
  '\u03F5': '\\epsilon',
  '\u03B6': '\\zeta',
  '\u03B7': '\\eta',
  '\u03B8': '\\theta',
  '\u03D1': '\\vartheta',
  '\u03B9': '\\iota',
  '\u03BA': '\\kappa',
  '\u03BB': '\\lambda',
  '\u03BC': '\\mu',
  '\u00B5': '\\mu',
  '\u03BD': '\\nu',
  '\u03BE': '\\xi',
  '\u03C0': '\\pi',
  '\u03C1': '\\rho',
  '\u03C3': '\\sigma',
  '\u03C4': '\\tau',
  '\u03C5': '\\upsilon',
  '\u03C6': '\\varphi',
  '\u03D5': '\\phi',
  '\u03C7': '\\chi',
  '\u03C8': '\\psi',
  '\u03C9': '\\omega',
  '\u0393': '\\Gamma',
  '\u0394': '\\Delta',
  '\u0398': '\\Theta',
  '\u039B': '\\Lambda',
  '\u039E': '\\Xi',
  '\u03A0': '\\Pi',
  '\u03A3': '\\Sigma',
  '\u03A6': '\\Phi',
  '\u03A8': '\\Psi',
  '\u03A9': '\\Omega',
  '\u00B1': '\\pm',
  '\u00D7': '\\times',
  '\u00B7': '\\cdot',
  '\u2219': '\\cdot',
  '\u22C5': '\\cdot',
  '\u2264': '\\leq',
  '\u2265': '\\geq',
  '\u2260': '\\neq',
  '\u221E': '\\infty',
  '\u2248': '\\approx',
  '\u223C': '\\sim',
  '\u2192': '\\rightarrow',
  '\u2208': '\\in',
  '\u2202': '\\partial',
  '\u2207': '\\nabla',
  '\u2211': '\\sum',
  '\u220F': '\\prod',
  '\u221A': '\\sqrt',
};

(function addMathItalicGreek(map) {
  // Word/Google-Docs equations often insert Mathematical Italic Greek (U+1D6FC…).
  const small = [
    'alpha', 'beta', 'gamma', 'delta', 'varepsilon', 'zeta', 'eta', 'theta',
    'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', '', 'pi', 'rho', 'varsigma',
    'sigma', 'tau', 'upsilon', 'varphi', 'chi', 'psi', 'omega',
  ];
  small.forEach((cmd, i) => {
    if (!cmd) return;
    map[String.fromCodePoint(0x1D6FC + i)] = `\\${cmd}`;
  });
  map[String.fromCodePoint(0x1D718)] = '\\epsilon';
  const capital = [
    '', '', 'Gamma', 'Delta', '', '', '', 'Theta', '', '', 'Lambda', '', '',
    'Xi', '', 'Pi', '', 'Sigma', '', '', '', 'Phi', '', 'Psi', 'Omega',
  ];
  capital.forEach((cmd, i) => {
    if (!cmd) return;
    map[String.fromCodePoint(0x1D6E2 + i)] = `\\${cmd}`;
  });
}(PDFLATEX_UNICODE_MATH));

const PDFLATEX_UNICODE_DECL_MARKER = '% 4writing-pdflatex-unicode';

function mapUnicodeOutsideUrls(text, mapper) {
  const parts = String(text || '').split(/(\\url\{[^}]*\}|\\href\{[^{}]*\}\{[^{}]*\})/g);
  return parts.map((part, i) => (i % 2 === 1 ? part : mapper(part))).join('');
}

export function sanitizeTexForEngine(text, engine = 'pdflatex') {
  let out = String(text || '');
  // Normalize line endings
  out = out.replace(/\r\n/g, '\n');
  if (engine === 'pdflatex') {
    // Fix common Unicode traps in real manuscripts (e.g. "city´s" U+00B4 in MES main.tex line 56!)
    out = mapUnicodeOutsideUrls(out, (chunk) => chunk
      .replace(/\u00B4/g, "'")
      .replace(/\u2018/g, '`')
      .replace(/\u2019/g, "'")
      .replace(/\u201C/g, '``')
      .replace(/\u201D/g, "''")
      .replace(/\u00A0/g, '~')
      .replace(/\u2013/g, '--')
      .replace(/\u2014/g, '---')
      .replace(/\u2026/g, '\\ldots{}')
      .replace(/\u2212/g, '-')
      .replace(/\u200B/g, ''));
    out = mapUnicodeOutsideUrls(out, (chunk) => {
      let next = chunk;
      for (const [ch, cmd] of Object.entries(PDFLATEX_UNICODE_MATH)) {
        if (next.includes(ch)) next = next.split(ch).join(`\\ensuremath{${cmd}}`);
      }
      return next;
    });
  }
  return out;
}

function texHasMappedBmpUnicode(tex) {
  const src = String(tex || '');
  return Object.keys(PDFLATEX_UNICODE_MATH).some((ch) => ch.codePointAt(0) <= 0xFFFF && src.includes(ch));
}

/** BMP Greek only — operators like \sqrt take arguments and must not be declared here. */
export function injectPdfLatexUnicodeDeclarations(tex) {
  const src = String(tex || '');
  if (!src || src.includes(PDFLATEX_UNICODE_DECL_MARKER)) return src;
  if (/\\usepackage\{fontspec\}/.test(src)) return src;
  if (!texHasMappedBmpUnicode(src)) return src;
  const decls = Object.entries(PDFLATEX_UNICODE_MATH)
    .filter(([ch, cmd]) => {
      const cp = ch.codePointAt(0);
      if (cp > 0xFFFF || cp < 0x0370 || cp > 0x03FF) return false;
      if (!src.includes(ch)) return false;
      return /^\\[A-Za-z]+$/.test(cmd);
    })
    .map(([ch, cmd]) => {
      const cp = ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
      return `\\DeclareUnicodeCharacter{${cp}}{\\ensuremath{${cmd}}}`;
    });
  if (!decls.length) return src;
  const block = `\n${PDFLATEX_UNICODE_DECL_MARKER}\n\\ifdefined\\DeclareUnicodeCharacter\n${decls.join('\n')}\n\\fi\n`;
  if (/\\usepackage\[utf8\]\{inputenc\}/.test(src)) {
    return src.replace(/\\usepackage\[utf8\]\{inputenc\}/, (m) => `${m}${block}`);
  }
  return src.replace(/(\\begin\{document\})/, `${block}$1`);
}

function ensureSafeMicrotype(tex) {
  return String(tex || '').replace(/\\usepackage(?:\[([^\]]*)\])?\{microtype\}/g, (_m, rawOpts) => {
    const opts = String(rawOpts || '').trim();
    if (/expansion\s*=/.test(opts)) return opts ? `\\usepackage[${opts}]{microtype}` : '\\usepackage{microtype}';
    return opts ? `\\usepackage[${opts},expansion=false]{microtype}` : '\\usepackage[expansion=false]{microtype}';
  });
}

export function parseManuscriptStructure(rawTex) {
  const src = String(rawTex || '').replace(/\r\n/g, '\n');
  const beginDocM = /\\begin\{document\}/.exec(src);
  const endDocM = /\\end\{document\}/.exec(src);
  const preamble = beginDocM ? src.slice(0, beginDocM.index) : '';
  const body = beginDocM
    ? src.slice(beginDocM.index + beginDocM[0].length, endDocM ? endDocM.index : src.length)
    : src;

  const frontmatterEnv = extractEnv(body, 'frontmatter');
  const metadataScope = `${preamble}\n${frontmatterEnv ? frontmatterEnv.inner : body.slice(0, Math.min(body.length, 6000))}`;

  // Title
  const titleHit =
    extractBracedCommand(metadataScope, /\\Title\s*\{/) ||
    extractBracedCommand(metadataScope, /\\title(?:\[([^\]]*)\])?\s*\{/);
  const title = titleHit ? titleHit.value.replace(/\s+/g, ' ').trim() : 'Untitled Manuscript';

  // Journal
  const journalHit = extractBracedCommand(metadataScope, /\\journal\s*\{/);
  const journal = journalHit ? journalHit.value.replace(/\s+/g, ' ').trim() : '';

  // Affiliations
  const affiliations = [];
  const affilMap = new Map();
  const rawAffils = [
    ...extractAllBracedCommands(metadataScope, /\\affiliation(?:\[([^\]]*)\])?\s*\{/),
    ...extractAllBracedCommands(metadataScope, /\\affil(?:\[([^\]]*)\])?\s*\{/),
    ...extractAllBracedCommands(metadataScope, /\\address(?:\[([^\]]*)\])?\s*\{/),
    ...extractAllBracedCommands(metadataScope, /\\institute(?:\[([^\]]*)\])?\s*\{/),
  ];
  for (let i = 0; i < rawAffils.length; i++) {
    const h = rawAffils[i];
    const key = (h.opt || String(i + 1)).trim();
    const kv = parseKeyValFields(h.value);
    const entry = {
      key,
      index: affiliations.length + 1,
      organization: kv.organization || kv.institution || '',
      department: kv.department || '',
      addressline: kv.addressline || kv.streetaddress || '',
      city: kv.city || '',
      state: kv.state || '',
      postcode: kv.postcode || '',
      country: kv.country || '',
      raw: h.value.trim(),
    };
    entry.formatted = formatAffiliationText(entry);
    if (entry.formatted) {
      affiliations.push(entry);
      affilMap.set(key, entry);
    }
  }

  // Corresponding author texts & emails
  const cortextMap = new Map();
  for (const h of extractAllBracedCommands(metadataScope, /\\cortext(?:\[([^\]]*)\])?\s*\{/)) {
    cortextMap.set((h.opt || 'cor1').trim(), h.value.trim());
  }

  // Authors (ordered with following \ead / \email)
  const authors = [];
  const authorHits = extractAllBracedCommands(metadataScope, /\\author(?:\[([^\]]*)\])?\s*\{/);
  const eadHits = [
    ...extractAllBracedCommands(metadataScope, /\\ead(?:\[([^\]]*)\])?\s*\{/),
    ...extractAllBracedCommands(metadataScope, /\\email(?:\[([^\]]*)\])?\s*\{/),
  ].sort((a, b) => a.start - b.start);

  for (let i = 0; i < authorHits.length; i++) {
    const h = authorHits[i];
    const nextStart = authorHits[i + 1] ? authorHits[i + 1].start : metadataScope.length;
    const rawName = h.value;
    const corMatch = /\\corref\{([^}]*)\}/.exec(rawName);
    const cleanName = rawName
      .replace(/\\corref\{[^}]*\}/g, '')
      .replace(/\\fnref\{[^}]*\}/g, '')
      .replace(/\\inst\{[^}]*\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanName) continue;

    const between = metadataScope.slice(h.end, nextStart);
    const hasCormark = /\\cormark\b/.test(between);
    const matchingEad = eadHits.find((e) => e.start >= h.end && e.start < nextStart);
    const refs = (h.opt || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const resolvedIndices = refs
      .map((r) => affilMap.get(r)?.index)
      .filter((idx) => Number.isFinite(idx));
    if (!resolvedIndices.length && affiliations.length === 1) {
      resolvedIndices.push(1);
    }

    authors.push({
      name: cleanName,
      affilRefs: refs,
      affilIndices: resolvedIndices,
      isCorresponding: Boolean(corMatch || hasCormark || matchingEad),
      corRef: corMatch ? corMatch[1].trim() : '',
      corText: corMatch ? cortextMap.get(corMatch[1].trim()) || 'Corresponding author' : '',
      email: matchingEad ? matchingEad.value.trim() : '',
    });
  }

  // Fallback if MDPI \Author{...} was used
  if (!authors.length) {
    const mdpiAuthor = extractBracedCommand(metadataScope, /\\AuthorNames\s*\{/) || extractBracedCommand(metadataScope, /\\Author\s*\{/);
    if (mdpiAuthor) {
      const names = mdpiAuthor.value
        .replace(/\$\^\{[^}]*\}\$/g, '')
        .split(/,\s*|\s+and\s+/i)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const name of names) {
        authors.push({ name, affilRefs: [], affilIndices: affiliations.length ? [1] : [], isCorresponding: false, email: '' });
      }
    }
  }

  // Abstract
  const abstractEnv = extractEnv(metadataScope, 'abstract') || extractEnv(body, 'abstract');
  const abstractCmd = !abstractEnv ? extractBracedCommand(metadataScope, /\\abstract(?:\[([^\]]*)\])?\s*\{/) : null;
  const abstract = (abstractEnv ? abstractEnv.inner : abstractCmd ? abstractCmd.value : '').trim();

  // Keywords
  const kwEnv =
    extractEnv(metadataScope, 'keyword') ||
    extractEnv(metadataScope, 'keywords') ||
    extractEnv(metadataScope, 'IEEEkeywords') ||
    extractEnv(body, 'keyword') ||
    extractEnv(body, 'keywords') ||
    extractEnv(body, 'IEEEkeywords');
  const kwCmd =
    !kwEnv
      ? extractBracedCommand(metadataScope, /\\keywords?\s*\{/)
      : null;
  const rawKw = (kwEnv ? kwEnv.inner : kwCmd ? kwCmd.value : '').trim();
  const keywords = rawKw
    ? rawKw
        .split(/\\sep|;|,\s*(?=[A-Za-z0-9])/)
        .map((k) => k.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
    : [];

  // Bibliography files
  const bibHit = extractBracedCommand(body, /\\bibliography\s*\{/) || extractBracedCommand(src, /\\addbibresource\s*\{/);
  const bibliography = bibHit ? bibHit.value.trim() : '';

  // Preamble custom definitions (preserve \newcolumntype, \newcommand, \renewcommand, \DeclareMathOperator, \graphicspath, \definecolor)
  const preambleLines = preamble.split('\n');
  const userPackages = [];
  const customDefs = [];
  for (let i = 0; i < preambleLines.length; i++) {
    const line = preambleLines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('%')) continue;
    if (/^\\documentclass\b/.test(trimmed)) continue;
    if (/^\\journal\b/.test(trimmed)) continue;
    if (/^\\(?:Title|TitleCitation|Author|AuthorNames|AuthorCitation|address|corres|abstract|keyword|firstpage|pubvolume|issuenum|articlenumber|pubyear|copyrightyear|datereceived|dateaccepted|datepublished|hreflink|title|author|affiliation|affil|ead|email|cortext)\b/.test(trimmed)) {
      continue;
    }
    const pkgM = /^\\usepackage(?:\[([^\]]*)\])?\{([^}]+)\}/.exec(trimmed);
    if (pkgM) {
      const opts = pkgM[1] || '';
      const pkgs = pkgM[2].split(',').map((p) => p.trim()).filter(Boolean);
      for (const pkg of pkgs) {
        userPackages.push({ name: pkg, opts });
      }
      continue;
    }
    // Multi-line \newcommand or \renewcommand
    if (/^\\(?:newcommand|renewcommand|providecommand|newcolumntype|DeclareMathOperator|definecolor|graphicspath)\b/.test(trimmed)) {
      let block = line;
      let balance = (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
      while (balance > 0 && i + 1 < preambleLines.length) {
        i++;
        block += `\n${preambleLines[i]}`;
        balance += (preambleLines[i].match(/\{/g) || []).length - (preambleLines[i].match(/\}/g) || []).length;
      }
      customDefs.push(block);
    }
  }

  // Clean body (remove source frontmatter/title/author/abstract/keyword blocks so target class builds its own)
  let bodyClean = body;
  if (frontmatterEnv) {
    bodyClean = bodyClean.slice(0, frontmatterEnv.start) + bodyClean.slice(frontmatterEnv.end);
  }
  for (const envName of ['abstract', 'keyword', 'keywords', 'IEEEkeywords']) {
    const e = extractEnv(bodyClean, envName);
    if (e && e.start < 4000) {
      bodyClean = bodyClean.slice(0, e.start) + bodyClean.slice(e.end);
    }
  }
  bodyClean = bodyClean.replace(/\\maketitle\b/g, '');
  bodyClean = removeAllBracedCommands(bodyClean, /\\title(?:\[([^\]]*)\])?\s*\{/);
  bodyClean = removeAllBracedCommands(bodyClean, /\\author(?:\[([^\]]*)\])?\s*\{/);
  bodyClean = removeAllBracedCommands(bodyClean, /\\affiliation(?:\[([^\]]*)\])?\s*\{/);
  bodyClean = removeAllBracedCommands(bodyClean, /\\affil(?:\[([^\]]*)\])?\s*\{/);
  bodyClean = removeAllBracedCommands(bodyClean, /\\address(?:\[([^\]]*)\])?\s*\{/);
  bodyClean = removeAllBracedCommands(bodyClean, /\\institute(?:\[([^\]]*)\])?\s*\{/);
  bodyClean = removeAllBracedCommands(bodyClean, /\\ead(?:\[([^\]]*)\])?\s*\{/);
  bodyClean = removeAllBracedCommands(bodyClean, /\\email(?:\[([^\]]*)\])?\s*\{/);
  bodyClean = removeAllBracedCommands(bodyClean, /\\cortext(?:\[([^\]]*)\])?\s*\{/);
  bodyClean = removeAllBracedCommands(bodyClean, /\\keywords?\s*\{/);
  bodyClean = bodyClean.replace(/\\cormark(?:\[[^\]]*\])?/g, '');
  bodyClean = bodyClean.replace(/\\chapter(\*?)\s*(?:\[[^\]]*\])?\s*\{/g, '\\section$1{');
  bodyClean = bodyClean.replace(/^\s+/, '');

  return {
    preamble,
    body,
    bodyClean,
    title,
    journal,
    authors,
    affiliations,
    abstract,
    keywords,
    bibliography,
    userPackages,
    customDefs,
  };
}

// AASTeX 7.0.2 preserves paragraph column commands while building alignments.
// Apply the same compatibility fix to the older class implementations in generated previews.
const legacyRevtexArrayPatch = String.raw`\usepackage{etoolbox}
\makeatletter
\patchcmd{\@mkpream@array@new}{\@mkpream@relax}{%
  \def\@startpbox##1{\unexpanded\expandafter{\expandafter\@startpbox\expandafter{##1}}}%
  \let\@endpbox\relax
  \@mkpream@relax
}{}{\PackageError{manuscript-editor}{Cannot apply table compatibility patch}{}}
\makeatother`;

// Promote wide tabularx / fixed-width tables to table* in 2-column classes so they don't clip into margins
function promoteWideFloatsForTwoColumn(body, enable = true) {
  if (!enable) return body;
  return body.replace(/\\begin\{table\}(\[[^\]]*\])?([\s\S]*?)\\end\{table\}/g, (full, pos, inner) => {
    const isWide =
      /\\begin\{tabularx\}/.test(inner) ||
      /L\{[0-9.]+cm\}/.test(inner) ||
      /\\begin\{tabular\}\{[^}]*[lcrpXLC]{5,}/.test(inner);
    if (!isWide) return full;
    const cleanPos = pos && /b/i.test(pos) && !/t/i.test(pos) ? '[!b]' : '[!t]';
    return `\\begin{table*}${cleanPos}${inner}\\end{table*}`;
  });
}

// Filter user packages to remove those already loaded or conflicting with a publisher class
function buildFilteredPackageLines(userPackages, { drop = new Set(), ensure = [] }) {
  const seen = new Set();
  const lines = [];
  for (const pkg of userPackages) {
    const name = pkg.name;
    if (drop.has(name) || seen.has(name)) continue;
    seen.add(name);
    let opts = pkg.opts || '';
    if (name === 'microtype' && !/expansion\s*=/.test(opts)) {
      opts = opts ? `${opts},expansion=false` : 'expansion=false';
    }
    lines.push(opts ? `\\usepackage[${opts}]{${name}}` : `\\usepackage{${name}}`);
  }
  for (const item of ensure) {
    const name = typeof item === 'string' ? item : item.name;
    const opts = typeof item === 'string' ? '' : item.opts || '';
    if (drop.has(name) || seen.has(name)) continue;
    seen.add(name);
    lines.push(opts ? `\\usepackage[${opts}]{${name}}` : `\\usepackage{${name}}`);
  }
  return lines;
}

function normalizeBibliographySection(body, bibstyle, { omitBibStyle = false, mdpiWrap = false } = {}) {
  let out = body;
  if (omitBibStyle) {
    out = out.replace(/^[ \t]*\\bibliographystyle\{[^}]*\}\s*\r?\n?/gm, '');
  } else if (bibstyle) {
    if (/\\bibliographystyle\{[^}]*\}/.test(out)) {
      out = out.replace(/\\bibliographystyle\{[^}]*\}/, `\\bibliographystyle{${bibstyle}}`);
    } else if (/\\bibliography\{/.test(out)) {
      out = out.replace(/\\bibliography\{/, `\\bibliographystyle{${bibstyle}}\n\\bibliography{`);
    }
  }

  if (mdpiWrap) {
    if (/\\bibliography\{([^}]+)\}/.test(out)) {
      out = out.replace(
        /\\bibliography\{([^}]+)\}/,
        [
          '\\begin{adjustwidth}{-\\extralength}{0cm}',
          '\\reftitle{References}',
          '\\externalbibliography{yes}',
          '\\bibliography{$1}',
          '\\PublishersNote{}',
          '\\end{adjustwidth}',
        ].join('\n'),
      );
    }
  }
  return out;
}

function getFamilyForTemplate(tpl) {
  const id = String(tpl?.id || '').toLowerCase();
  const cls = String(tpl?.docclassName || '').toLowerCase();
  if (id === 'mdpi' || cls.includes('mdpi')) return 'mdpi';
  if (cls === 'cas-sc' || cls === 'cas-dc' || id === 'cas-sc' || id === 'cas-dc') return 'elsevier-cas';
  if (cls === 'elsarticle' || id.startsWith('elsarticle')) return 'elsarticle';
  if (cls === 'ieeetran' || id.startsWith('ieee-') || id === 'rss-2026') return 'ieee';
  if (cls === 'acmart' || id.startsWith('acmart') || id === 'pvldb') return 'acmart';
  if (cls === 'llncs' || id === 'llncs') return 'llncs';
  if (cls === 'sn-jnl' || id.startsWith('sn-jnl') || id === 'nature-portfolio') return 'sn-jnl';
  if (cls === 'revtex4-2' || id.startsWith('revtex')) return 'revtex';
  if (cls === 'achemso' || id === 'achemso') return 'achemso';
  if (cls.startsWith('aastex') || id.startsWith('aastex')) return 'aastex';
  if (cls === 'oup-authoring-template' || id === 'oup-authoring') return 'oup';
  if (cls === 'wileynjdv5' || id === 'wiley-njd-v5') return 'wiley';
  if (id === 'usenix-2019') return 'usenix';
  if (id === 'plos-one') return 'plos';
  if (id.startsWith('acl-')) return 'acl';
  if (id === 'icml-2026') return 'icml';
  if (id === 'uai-2026') return 'uai';
  if (id === 'colt-2026') return 'colt';
  if (id === 'medphys-2021') return 'medphys';
  return 'standard';
}

function formatAuthorCitation(authors) {
  return authors
    .map((a) => {
      const parts = a.name.trim().split(/\s+/);
      if (parts.length < 2) return a.name;
      const last = parts[parts.length - 1];
      const initials = parts
        .slice(0, -1)
        .map((p) => `${p[0]}.`)
        .join('');
      return `${last}, ${initials}`;
    })
    .join('; ');
}

export function adaptManuscriptForTemplate(rawTex, tpl, options = {}) {
  const preferredEngine = options.engine || tpl?.nativeCompiler || 'pdflatex';
  const cleanSrc = sanitizeTexForEngine(rawTex, preferredEngine);
  const parsed = parseManuscriptStructure(cleanSrc);
  const family = getFamilyForTemplate(tpl);
  const requestedCols = Number(options.columns) === 1 ? 1 : Number(options.columns) === 2 ? 2 : (tpl?.columns || 1);
  const isLuaOrXe = preferredEngine === 'lualatex' || preferredEngine === 'xelatex';

  // Keep user's custom definitions (except \graphicspath which we augment with project dir via TEXINPUTS)
  const safeCustomDefs = parsed.customDefs.filter((d) => !/^\\graphicspath\b/.test(d.trim()));
  const meta = {
    family,
    journalOption: '',
    engine: preferredEngine,
    columns: requestedCols,
  };

  // ── 1. MDPI (Definitions/mdpi.cls) ─────────────────────────────────────────
  if (family === 'mdpi') {
    const resolvedJournal = resolveMdpiJournalOption(options.journalOption || '', parsed.journal);
    meta.journalOption = resolvedJournal.journalOption;
    meta.journalInfo = resolvedJournal.info;
    meta.columns = 1;

    const dropPkgs = new Set(['geometry', 'inputenc', 'fontenc', 'xcolor', 'colortbl', 'graphicx', 'amsmath', 'amssymb', 'booktabs', 'tabularx', 'microtype', 'natbib', 'hyperref', 'cite', 'float', 'caption']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: ['array', 'longtable', 'multirow', 'ragged2e', 'xurl', 'placeins'],
    });

    const authorsFormatted = parsed.authors.length
      ? parsed.authors
          .map((a, idx) => {
            const supParts = [];
            if (a.affilIndices.length) supParts.push(a.affilIndices.join(','));
            if (a.isCorresponding) supParts.push('*');
            const sup = supParts.length ? ` $^{${supParts.join(',')}}$` : '';
            const sep = idx === parsed.authors.length - 1 ? '' : idx === parsed.authors.length - 2 ? ' and ' : ', ';
            return `${a.name}${sup}${sep}`;
          })
          .join('')
      : 'Author Name $^{1,}$*';

    const authorNamesPlain = parsed.authors.length ? parsed.authors.map((a) => a.name).join(', ') : 'Author Name';
    const authorCitation = parsed.authors.length ? formatAuthorCitation(parsed.authors) : 'Author, N.';

    const addressLines = parsed.affiliations.length
      ? parsed.affiliations.map((af) => `$^{${af.index}}$ \\quad ${af.formatted}`).join('\\\\\n')
      : '$^{1}$ \\quad Affiliation 1';

    const corAuthors = parsed.authors.filter((a) => a.isCorresponding || a.email);
    const corresLine = corAuthors.length
      ? corAuthors.map((a) => `Correspondence: ${a.email || a.name}`).join('; ')
      : 'Correspondence: author@example.org';

    // MDPI \abstract{...} must be a single paragraph (no blank lines / \par inside!)
    const mdpiAbstract = (parsed.abstract || 'Abstract text.')
      .replace(/\n\s*\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const mdpiKeywords = parsed.keywords.length ? parsed.keywords.join('; ') : 'keyword 1; keyword 2';

    const body = normalizeBibliographySection(parsed.bodyClean, '', { omitBibStyle: true, mdpiWrap: true });

    const tex = [
      `\\documentclass[${resolvedJournal.journalOption},article,submit,pdftex,moreauthors]{Definitions/mdpi}`,
      `% manuscript-template-id: ${tpl.id}`,
      `% mdpi-journal-option: ${resolvedJournal.journalOption}`,
      '',
      '\\firstpage{1}',
      '\\makeatletter',
      '\\setcounter{page}{\\@firstpage}',
      '\\makeatother',
      '\\pubvolume{1}',
      '\\issuenum{1}',
      '\\articlenumber{0}',
      `\\pubyear{${new Date().getFullYear()}}`,
      `\\copyrightyear{${new Date().getFullYear()}}`,
      '\\datereceived{ }',
      '\\dateaccepted{ }',
      '\\datepublished{ }',
      '\\hreflink{https://doi.org/}',
      '',
      ...pkgLines,
      ...safeCustomDefs,
      '',
      `\\Title{${parsed.title}}`,
      `\\TitleCitation{${parsed.title}}`,
      `\\Author{${authorsFormatted}}`,
      `\\AuthorNames{${authorNamesPlain}}`,
      `\\AuthorCitation{${authorCitation}}`,
      `\\address{%\n${addressLines}}`,
      `\\corres{${corresLine}}`,
      `\\abstract{${mdpiAbstract}}`,
      `\\keyword{${mdpiKeywords}}`,
      '',
      '\\begin{document}',
      body,
      '\\end{document}',
      '',
    ].join('\n');

    return { tex, meta };
  }

  // ── 2. Elsevier elsarticle (preserve native frontmatter cleanly) ───────────
  if (family === 'elsarticle') {
    let docLine = tpl.docclass || '\\documentclass[preprint,12pt]{elsarticle}';
    const isTwoCol = requestedCols === 2 || /twocolumn|5p/.test(docLine);
    meta.columns = isTwoCol ? 2 : 1;
    if (options.columns === 2 && !/twocolumn|5p/.test(docLine)) {
      docLine = '\\documentclass[final,5p,times,twocolumn]{elsarticle}';
    } else if (options.columns === 1 && /twocolumn|5p/.test(docLine)) {
      docLine = '\\documentclass[preprint,12pt]{elsarticle}';
    }

    let next = cleanSrc;
    const dm = /\\documentclass(?:\[[^\]]*\])?\s*\{/.exec(next);
    if (dm) {
      const open = dm.index + dm[0].length - 1;
      const close = closeBrace(next, open);
      if (close > open) {
        next = `${next.slice(0, dm.index)}${docLine}\n% manuscript-template-id: ${tpl.id}${next.slice(close)}`;
      }
    }
    if (isTwoCol) {
      // Remove manual 1-column geometry override so 5p journal layout uses authentic Elsevier 2-column margins
      next = next.replace(/^[ \t]*\\usepackage(?:\[[^\]]*\])?\{geometry\}\s*\r?\n?/gm, '');
      next = promoteWideFloatsForTwoColumn(next, true);
    }
    next = next.replace(/\\chapter(\*?)\s*(?:\[[^\]]*\])?\s*\{/g, '\\section$1{');
    next = ensureSafeMicrotype(next);
    next = normalizeBibliographySection(next, tpl.bibstyle || 'elsarticle-num');
    return { tex: next, meta };
  }

  // ── 3. Elsevier CAS (cas-sc / cas-dc) ──────────────────────────────────────
  if (family === 'elsevier-cas') {
    const isTwoCol = tpl.docclassName === 'cas-dc' || requestedCols === 2;
    meta.columns = isTwoCol ? 2 : 1;
    const docLine = isTwoCol ? '\\documentclass[a4paper,fleqn]{cas-dc}' : '\\documentclass[a4paper,fleqn]{cas-sc}';
    const dropPkgs = new Set(['geometry', 'inputenc', 'fontenc', 'xcolor', 'graphicx', 'natbib', 'hyperref', 'cite']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: [{ name: 'natbib', opts: 'numbers' }, 'amsmath', 'amssymb', 'booktabs', 'tabularx', 'array', 'longtable', 'multirow', 'ragged2e', 'xurl', 'placeins'],
    });
    // Actually cas-sc/cas-dc expects \usepackage[numbers]{natbib} or \usepackage[authoryear]{natbib}; let's allow natbib explicitly
    const casPkgLines = [
      '\\usepackage[authoryear]{natbib}',
      ...pkgLines,
    ];

    const authorBlocks = parsed.authors.length
      ? parsed.authors.map((a) => {
          const ref = a.affilIndices.length ? `[${a.affilIndices.join(',')}]` : '[1]';
          const parts = [`\\author${ref}{${a.name}}`];
          if (a.isCorresponding) parts.push('\\cormark[1]');
          if (a.email) parts.push(`\\ead{${a.email}}`);
          return parts.join('\n');
        })
      : ['\\author[1]{Author Name}'];

    const affilBlocks = parsed.affiliations.length
      ? parsed.affiliations.map((af) => {
          const fields = [];
          if (af.organization) fields.push(`organization={${af.organization}}`);
          if (af.addressline) fields.push(`addressline={${af.addressline}}`);
          if (af.city) fields.push(`city={${af.city}}`);
          if (af.country) fields.push(`country={${af.country}}`);
          const inner = fields.length ? fields.join(', ') : `organization={${af.formatted}}`;
          return `\\affiliation[${af.index}]{${inner}}`;
        })
      : ['\\affiliation[1]{organization={Institution}}'];

    const hasCor = parsed.authors.some((a) => a.isCorresponding);
    const body = normalizeBibliographySection(
      promoteWideFloatsForTwoColumn(parsed.bodyClean, isTwoCol),
      tpl.bibstyle || 'cas-model2-names',
    );

    const tex = [
      docLine,
      `% manuscript-template-id: ${tpl.id}`,
      ...casPkgLines,
      ...safeCustomDefs,
      '',
      '\\begin{document}',
      '\\let\\WriteBookmarks\\relax',
      '\\def\\floatpagepagefraction{1}',
      '\\def\\textpagefraction{.001}',
      `\\shorttitle{${parsed.title.slice(0, 70)}}`,
      `\\shortauthors{${parsed.authors.map((a) => a.name).join(', ').slice(0, 70) || 'Author'}}`,
      `\\title[mode=title]{${parsed.title}}`,
      ...authorBlocks,
      ...(hasCor ? ['\\cortext[cor1]{Corresponding author}'] : []),
      ...affilBlocks,
      '',
      '\\begin{abstract}',
      parsed.abstract || 'Abstract text.',
      '\\end{abstract}',
      ...(parsed.keywords.length ? ['\\begin{keywords}', parsed.keywords.join(' \\sep '), '\\end{keywords}'] : []),
      '\\maketitle',
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  // ── 4. IEEE (IEEEtran conference / journal / comsoc / compsoc / transmag / RSS)
  if (family === 'ieee') {
    let docLine = tpl.docclass || '\\documentclass[conference]{IEEEtran}';
    const isConf = /conference/i.test(docLine);
    const isTwoCol = requestedCols !== 1;
    meta.columns = isTwoCol ? 2 : 1;
    if (!isTwoCol && !/onecolumn/i.test(docLine)) {
      docLine = docLine.replace(/\\documentclass\[([^\]]*)\]/, '\\documentclass[$1,onecolumn]');
    }
    const isRss = tpl.id === 'rss-2026';
    const dropPkgs = new Set(['geometry', 'inputenc', 'fontenc', 'natbib', 'cite', 'hyperref']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: [
        { name: 'inputenc', opts: 'utf8' },
        { name: 'fontenc', opts: 'T1' },
        ...(isRss ? [{ name: 'natbib', opts: 'numbers,sort&compress' }] : ['cite']),
        'amsmath',
        'amssymb',
        'graphicx',
        'booktabs',
        'tabularx',
        'array',
        'longtable',
        'multirow',
        'xcolor',
        'ragged2e',
        'xurl',
        'placeins',
      ],
    });
    // Put inputenc/fontenc/cite explicitly since dropPkgs skipped user duplicates
    const ieeeHeadPkgs = [
      '\\usepackage[utf8]{inputenc}',
      '\\usepackage[T1]{fontenc}',
      isRss ? '\\usepackage[numbers,sort&compress]{natbib}' : '\\usepackage{cite}',
      ...pkgLines,
    ];

    let authorBlock = '\\author{Author Name}';
    if (isConf && parsed.authors.length) {
      // Group authors by affiliation for clean IEEE Conference \IEEEauthorblockN / \IEEEauthorblockA layout
      const groups = new Map();
      for (const a of parsed.authors) {
        const key = a.affilIndices.join(',') || '0';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(a);
      }
      const renderedGroups = [];
      for (const [key, list] of groups.entries()) {
        const names = list.map((a) => a.name).join(', ');
        const affilText = key
          .split(',')
          .map((idx) => parsed.affiliations.find((af) => String(af.index) === idx)?.formatted)
          .filter(Boolean)
          .join(' \\\\ ');
        const emails = list.map((a) => a.email).filter(Boolean).join(', ');
        renderedGroups.push(
          [
            `\\IEEEauthorblockN{${names}}`,
            `\\IEEEauthorblockA{${affilText || 'Institution'}${emails ? `\\\\\nEmail: ${emails}` : ''}}`,
          ].join('\n'),
        );
      }
      authorBlock = `\\author{%\n${renderedGroups.join('\n\\and\n')}\n}`;
    } else if (parsed.authors.length) {
      const names = parsed.authors.map((a) => a.name).join(', ');
      const thanks = parsed.affiliations.map((af) => af.formatted).join('; ');
      const emails = parsed.authors.map((a) => a.email).filter(Boolean).join(', ');
      authorBlock = `\\author{${names}${thanks || emails ? `\\thanks{${[thanks, emails ? `Email: ${emails}` : ''].filter(Boolean).join('. ')}}` : ''}}`;
    }

    const body = normalizeBibliographySection(
      promoteWideFloatsForTwoColumn(parsed.bodyClean, isTwoCol),
      tpl.bibstyle || 'IEEEtran',
    );

    const tex = [
      docLine,
      `% manuscript-template-id: ${tpl.id}`,
      ...ieeeHeadPkgs,
      ...safeCustomDefs,
      '',
      '\\begin{document}',
      `\\title{${parsed.title}}`,
      authorBlock,
      '\\maketitle',
      '',
      '\\begin{abstract}',
      parsed.abstract || 'Abstract text.',
      '\\end{abstract}',
      ...(parsed.keywords.length ? ['', '\\begin{IEEEkeywords}', parsed.keywords.join(', '), '\\end{IEEEkeywords}'] : []),
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  // ── 5. ACM (acmart: sigconf / manuscript / acmsmall / pvldb) ───────────────
  if (family === 'acmart') {
    const docLine = tpl.docclass || '\\documentclass[sigconf]{acmart}';
    const isTwoCol = /sigconf/.test(docLine);
    meta.columns = isTwoCol ? 2 : 1;
    // CRITICAL FIX: acmart loads newtxmath which defines \Bbbk — loading amssymb causes fatal "! Command \Bbbk already defined"!
    const dropPkgs = new Set(['amssymb', 'geometry', 'inputenc', 'fontenc', 'xcolor', 'graphicx', 'booktabs', 'natbib', 'hyperref', 'microtype', 'cite', 'float', 'caption']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: ['tabularx', 'array', 'longtable', 'multirow', 'ragged2e', 'xurl', 'placeins'],
    });

    const authorBlocks = parsed.authors.length
      ? parsed.authors.map((a) => {
          const af = parsed.affiliations.find((x) => a.affilIndices.includes(x.index)) || parsed.affiliations[0];
          const lines = [`\\author{${a.name}}`];
          if (a.email) lines.push(`\\email{${a.email}}`);
          if (af) {
            lines.push('\\affiliation{%');
            if (af.organization) lines.push(`  \\institution{${af.organization}}`);
            else lines.push(`  \\institution{${af.formatted}}`);
            if (af.addressline) lines.push(`  \\department{${af.addressline}}`);
            if (af.city) lines.push(`  \\city{${af.city}}`);
            if (af.country) lines.push(`  \\country{${af.country}}`);
            lines.push('}');
          }
          return lines.join('\n');
        })
      : ['\\author{Author Name}\n\\affiliation{\\institution{Institution}\\country{Country}}'];

    const body = normalizeBibliographySection(
      promoteWideFloatsForTwoColumn(parsed.bodyClean, isTwoCol),
      tpl.bibstyle || 'ACM-Reference-Format',
    );

    const tex = [
      docLine,
      `% manuscript-template-id: ${tpl.id}`,
      ...pkgLines,
      ...safeCustomDefs,
      '',
      '\\begin{document}',
      `\\title{${parsed.title}}`,
      ...authorBlocks,
      '',
      '\\begin{abstract}',
      parsed.abstract || 'Abstract text.',
      '\\end{abstract}',
      ...(parsed.keywords.length ? [`\\keywords{${parsed.keywords.join(', ')}}`] : []),
      '\\maketitle',
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  // ── 6. Springer LNCS (llncs) ───────────────────────────────────────────────
  if (family === 'llncs') {
    meta.columns = 1;
    const dropPkgs = new Set(['geometry', 'inputenc', 'fontenc', 'natbib', 'hyperref']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: ['amsmath', 'amssymb', 'graphicx', 'booktabs', 'tabularx', 'array', 'longtable', 'multirow', 'xcolor', 'ragged2e', 'xurl', 'placeins'],
    });

    const authorLine = parsed.authors.length
      ? parsed.authors
          .map((a) => `${a.name}${a.affilIndices.length ? `\\inst{${a.affilIndices.join(',')}}` : ''}`)
          .join(' \\and\n')
      : 'Author Name';

    const instituteLine = parsed.affiliations.length
      ? parsed.affiliations
          .map((af) => {
            const emails = parsed.authors.filter((a) => a.affilIndices.includes(af.index) && a.email).map((a) => a.email);
            return `${af.formatted}${emails.length ? ` \\\\ \\email{${emails.join(', ')}}` : ''}`;
          })
          .join('\n\\and\n')
      : 'Institution';

    const body = normalizeBibliographySection(parsed.bodyClean, tpl.bibstyle || 'splncs04');
    const tex = [
      tpl.docclass || '\\documentclass[runningheads]{llncs}',
      `% manuscript-template-id: ${tpl.id}`,
      '\\usepackage[utf8]{inputenc}',
      '\\usepackage[T1]{fontenc}',
      ...pkgLines,
      ...safeCustomDefs,
      '',
      '\\begin{document}',
      `\\title{${parsed.title}}`,
      `\\titlerunning{${parsed.title.slice(0, 60)}}`,
      `\\author{${authorLine}}`,
      `\\authorrunning{${parsed.authors[0]?.name || 'Author'} et al.}`,
      `\\institute{${instituteLine}}`,
      '\\maketitle',
      '',
      '\\begin{abstract}',
      parsed.abstract || 'Abstract text.',
      ...(parsed.keywords.length ? [`\\keywords{${parsed.keywords.join(' \\and ')}}`] : []),
      '\\end{abstract}',
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  // ── 7. Springer Nature (sn-jnl / nature-portfolio) ─────────────────────────
  if (family === 'sn-jnl') {
    const isTwoCol = tpl.id === 'sn-jnl-2col' || requestedCols === 2;
    meta.columns = isTwoCol ? 2 : 1;
    const dropPkgs = new Set(['geometry', 'inputenc', 'fontenc', 'natbib', 'hyperref', 'cite', 'xcolor']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: ['graphicx', 'multirow', 'amsmath', 'amssymb', 'booktabs', 'tabularx', 'array', 'longtable', 'ragged2e', 'xurl', 'placeins'],
    });

    const authorLines = parsed.authors.length
      ? parsed.authors.map((a) => {
          const parts = a.name.split(/\s+/);
          const sur = parts.pop() || a.name;
          const fnm = parts.join(' ') || sur;
          const star = a.isCorresponding ? '*' : '';
          const ref = a.affilIndices.length ? `[${a.affilIndices.join(',')}]` : '[1]';
          return `\\author${star}${ref}{\\fnm{${fnm}} \\sur{${sur}}}${a.email ? `\\email{${a.email}}` : ''}`;
        })
      : ['\\author*[1]{\\fnm{Author} \\sur{Name}}'];

    const affilLines = parsed.affiliations.length
      ? parsed.affiliations.map((af) => `\\affil[${af.index}]{\\orgname{${af.organization || af.formatted}}${af.city ? `, \\city{${af.city}}` : ''}${af.country ? `, \\country{${af.country}}` : ''}}`)
      : ['\\affil[1]{\\orgname{Institution}}'];

    const body = normalizeBibliographySection(
      promoteWideFloatsForTwoColumn(parsed.bodyClean, isTwoCol),
      '',
      { omitBibStyle: true }, // sn-jnl sets bibstyle via class option (sn-mathphys-num / sn-nature)
    );

    const tex = [
      tpl.docclass || '\\documentclass[pdflatex,sn-mathphys-num]{sn-jnl}',
      `% manuscript-template-id: ${tpl.id}`,
      ...pkgLines,
      ...safeCustomDefs,
      '',
      '\\begin{document}',
      `\\title[Article Title]{${parsed.title}}`,
      ...authorLines,
      ...affilLines,
      `\\abstract{${(parsed.abstract || 'Abstract text.').replace(/\n\s*\n+/g, ' ')}}`,
      ...(parsed.keywords.length ? [`\\keywords{${parsed.keywords.join(', ')}}`] : []),
      '\\maketitle',
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  // ── 8. APS / AIP / SOR REVTeX 4.2 ──────────────────────────────────────────
  if (family === 'revtex') {
    meta.columns = 2;
    const dropPkgs = new Set(['geometry', 'inputenc', 'fontenc', 'natbib', 'cite', 'hyperref']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: ['amsmath', 'amssymb', 'graphicx', 'booktabs', 'tabularx', 'array', 'longtable', 'multirow', 'xcolor', 'ragged2e', 'xurl', 'placeins'],
    });
    const authorLines = parsed.authors.length
      ? parsed.authors.map((a) => {
          const af = parsed.affiliations.find((x) => a.affilIndices.includes(x.index)) || parsed.affiliations[0];
          const lines = [`\\author{${a.name}}`];
          if (a.email) lines.push(`\\email{${a.email}}`);
          if (af) lines.push(`\\affiliation{${af.formatted}}`);
          return lines.join('\n');
        })
      : ['\\author{Author Name}\n\\affiliation{Institution}'];

    const body = normalizeBibliographySection(
      promoteWideFloatsForTwoColumn(parsed.bodyClean, true),
      tpl.bibstyle || 'apsrev4-2',
    );

    const tex = [
      tpl.docclass || '\\documentclass[aps,prl,reprint,groupedaddress]{revtex4-2}',
      `% manuscript-template-id: ${tpl.id}`,
      legacyRevtexArrayPatch,
      '\\usepackage[utf8]{inputenc}',
      ...pkgLines,
      ...safeCustomDefs,
      '',
      '\\begin{document}',
      `\\title{${parsed.title}}`,
      ...authorLines,
      '',
      '\\begin{abstract}',
      parsed.abstract || 'Abstract text.',
      '\\end{abstract}',
      ...(parsed.keywords.length ? [`\\keywords{${parsed.keywords.join(', ')}}`] : []),
      '\\maketitle',
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  // ── 9. ACS (achemso) ───────────────────────────────────────────────────────
  if (family === 'achemso') {
    meta.columns = 1;
    const dropPkgs = new Set(['geometry', 'inputenc', 'fontenc', 'natbib', 'cite', 'hyperref']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: ['amsmath', 'amssymb', 'graphicx', 'booktabs', 'tabularx', 'array', 'longtable', 'multirow', 'xcolor', 'ragged2e', 'xurl', 'placeins'],
    });
    const authorLines = parsed.authors.length
      ? parsed.authors.map((a) => {
          const af = parsed.affiliations.find((x) => a.affilIndices.includes(x.index)) || parsed.affiliations[0];
          const lines = [`\\author{${a.name}}`];
          if (a.email) lines.push(`\\email{${a.email}}`);
          if (af) lines.push(`\\affiliation{${af.formatted}}`);
          return lines.join('\n');
        })
      : ['\\author{Author Name}\n\\affiliation{Institution}'];

    // achemso sets its own \bibliographystyle internally; allow citations appearing after \bibliography (e.g. SI)
    const body = normalizeBibliographySection(parsed.bodyClean, '', { omitBibStyle: true });
    const tex = [
      tpl.docclass || '\\documentclass[journal=jacsat,manuscript=article]{achemso}',
      `% manuscript-template-id: ${tpl.id}`,
      '\\usepackage[utf8]{inputenc}',
      '\\makeatletter\\@ifundefined{mciteErrorOnUnknownfalse}{}{\\mciteErrorOnUnknownfalse}\\makeatother',
      ...pkgLines,
      ...safeCustomDefs,
      '',
      ...authorLines,
      `\\title{${parsed.title}}`,
      ...(parsed.keywords.length ? [`\\keywords{${parsed.keywords.join(', ')}}`] : []),
      '',
      '\\begin{document}',
      '\\begin{abstract}',
      parsed.abstract || 'Abstract text.',
      '\\end{abstract}',
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  // ── 10. AASTeX (aastex701 / aastex702) ─────────────────────────────────────
  if (family === 'aastex') {
    meta.columns = 1;
    const dropPkgs = new Set(['geometry', 'inputenc', 'fontenc', 'natbib', 'cite', 'hyperref', 'xcolor', 'graphicx', 'longtable']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: ['amsmath', 'amssymb', 'booktabs', 'tabularx', 'array', 'multirow', 'ragged2e', 'xurl', 'placeins'],
    });
    const fallbackEmail = parsed.authors.find((x) => x.email)?.email || 'author@example.org';
    const authorLines = parsed.authors.length
      ? parsed.authors.map((a) => {
          const af = parsed.affiliations.find((x) => a.affilIndices.includes(x.index)) || parsed.affiliations[0];
          const lines = [`\\author{${a.name}}`];
          lines.push(`\\affiliation{${af?.formatted || 'Affiliation not provided'}}`);
          lines.push(`\\email{${a.email || fallbackEmail}}`);
          return lines.join('\n');
        })
      : ['\\author{Author Name}\n\\affiliation{Institution}\n\\email{author@example.org}'];

    const body = normalizeBibliographySection(parsed.bodyClean, tpl.bibstyle || 'aasjournalv7');
    const tex = [
      tpl.docclass || '\\documentclass[linenumbers,trackchanges]{aastex701}',
      `% manuscript-template-id: ${tpl.id}`,
      ...(tpl.id === 'aastex-701' ? [legacyRevtexArrayPatch] : []),
      ...pkgLines,
      ...safeCustomDefs,
      '',
      '\\begin{document}',
      `\\title{${parsed.title}}`,
      ...authorLines,
      '',
      '\\begin{abstract}',
      parsed.abstract || 'Abstract text.',
      '\\end{abstract}',
      ...(parsed.keywords.length ? [`\\keywords{${parsed.keywords.join(' --- ')}}`] : []),
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  // ── 11. Oxford University Press (oup-authoring-template) ───────────────────
  if (family === 'oup') {
    meta.columns = 2;
    const dropPkgs = new Set(['geometry', 'inputenc', 'fontenc', 'natbib', 'cite', 'hyperref', 'xcolor', 'graphicx', 'amsmath', 'amssymb', 'amsthm']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: ['booktabs', 'tabularx', 'array', 'longtable', 'multirow', 'ragged2e', 'xurl', 'placeins'],
    });
    const authorLines = parsed.authors.length
      ? parsed.authors.map((a) => {
          const ref = a.affilIndices.length ? a.affilIndices.join(',') : '1';
          const star = a.isCorresponding ? ',*' : '';
          return `\\author[${ref}${star}]{${a.name}}`;
        })
      : ['\\author[1,*]{Author Name}'];
    const addressLines = parsed.affiliations.length
      ? parsed.affiliations.map((af) => `\\address[${af.index}]{\\orgname{${af.organization || af.formatted}}${af.city ? `, \\state{${af.city}}` : ''}${af.country ? `, \\country{${af.country}}` : ''}}`)
      : ['\\address[1]{\\orgname{Institution}}'];
    const corEmail = parsed.authors.find((a) => a.email)?.email || 'author@example.org';

    const body = normalizeBibliographySection(
      promoteWideFloatsForTwoColumn(parsed.bodyClean, true),
      tpl.bibstyle || 'abbrvnat',
    );
    const tex = [
      tpl.docclass || '\\documentclass[modern,large,namedate]{oup-authoring-template}',
      `% manuscript-template-id: ${tpl.id}`,
      ...pkgLines,
      '\\makeatletter\\@ifundefined{description}{\\newenvironment{description}{\\begin{list}{}{\\labelwidth=0pt\\leftmargin=2em\\renewcommand{\\makelabel}[1]{\\textbf{##1}\\hfil}}}{\\end{list}}}{}\\makeatother',
      ...safeCustomDefs,
      '\\providecommand{\\societylogo}{}',
      '',
      '\\begin{document}',
      '\\journaltitle{Journal Title}',
      '\\DOI{DOI HERE}',
      '\\copyrightyear{2026}',
      '\\pubyear{2026}',
      '\\access{Advance Access Publication Date: Day Month Year}',
      '\\appnotes{Paper}',
      '\\firstpage{1}',
      `\\title[${parsed.title.slice(0, 50)}]{${parsed.title}}`,
      ...authorLines,
      ...addressLines,
      `\\corresp[*]{Corresponding author. \\href{mailto:${corEmail}}{${corEmail}}}`,
      `\\abstract{${(parsed.abstract || 'Abstract text.').replace(/\n\s*\n+/g, ' ')}}`,
      ...(parsed.keywords.length ? [`\\keywords{${parsed.keywords.join(', ')}}`] : []),
      '\\maketitle',
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  // ── 12. Wiley NJD v5 (WileyNJDv5.cls) ──────────────────────────────────────
  if (family === 'wiley') {
    meta.columns = 1;
    const dropPkgs = new Set(['geometry', 'inputenc', 'fontenc', 'natbib', 'cite', 'hyperref', 'xcolor', 'microtype']);
    const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
      drop: dropPkgs,
      ensure: ['amsmath', 'amssymb', 'graphicx', 'booktabs', 'tabularx', 'array', 'longtable', 'multirow', 'ragged2e', 'xurl', 'placeins'],
    });
    const authorLines = parsed.authors.length
      ? parsed.authors.map((a) => `\\author[${a.affilIndices.join(',') || '1'}]{${a.name}}`)
      : ['\\author[1]{Author Name}'];
    const addressLines = parsed.affiliations.length
      ? parsed.affiliations.map((af) => `\\address[${af.index}]{${af.formatted}}`)
      : ['\\address[1]{Institution}'];
    const cor = parsed.authors.find((a) => a.isCorresponding) || parsed.authors[0];

    const body = normalizeBibliographySection(parsed.bodyClean, '', { omitBibStyle: true });
    const tex = [
      tpl.docclass || '\\documentclass[AMA,Times1COL]{WileyNJDv5}',
      `% manuscript-template-id: ${tpl.id}`,
      '\\articletype{Research Article}',
      '\\raggedbottom',
      ...pkgLines,
      ...safeCustomDefs,
      '',
      '\\begin{document}',
      `\\title{${parsed.title}}`,
      ...authorLines,
      ...addressLines,
      `\\corres{${cor ? `${cor.name}${cor.email ? `, \\email{${cor.email}}` : ''}` : 'Corresponding author'}}`,
      `\\abstract[Abstract]{${(parsed.abstract || 'Abstract text.').replace(/\n\s*\n+/g, ' ')}}`,
      ...(parsed.keywords.length ? [`\\keywords{${parsed.keywords.join(', ')}}`] : []),
      '\\maketitle',
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  // ── 13. Conference / PLOS / MedPhys / USENIX / Standard article & scrartcl ─
  const isTwoCol =
    requestedCols === 2 ||
    family === 'usenix' ||
    family === 'acl' ||
    family === 'icml' ||
    family === 'uai';
  meta.columns = isTwoCol ? 2 : 1;

  let docLine = tpl.docclass || '\\documentclass[11pt,a4paper]{article}';
  if (family === 'standard') {
    if (requestedCols === 2 && !/twocolumn/.test(docLine)) {
      docLine = docLine.replace(/onecolumn/g, 'twocolumn');
      if (!/twocolumn/.test(docLine)) docLine = docLine.replace(/\\documentclass(\[[^\]]*\])?/, (_, o) => `\\documentclass[${o ? `${o.slice(1, -1)},` : ''}twocolumn]`);
    } else if (requestedCols === 1 && /twocolumn/.test(docLine)) {
      docLine = docLine.replace(/twocolumn/g, 'onecolumn');
    }
  }

  const dropPkgs = new Set([
    ...(isLuaOrXe ? ['inputenc', 'fontenc'] : []),
    ...(family === 'usenix' || family === 'acl' || family === 'icml' || family === 'uai' || family === 'colt' ? ['geometry'] : []),
    ...(family === 'usenix' || family === 'uai' ? ['microtype'] : []),
    ...(family === 'colt' ? ['tabularx'] : []),
    'cite',
    'natbib',
  ]);

  const extraStyleLines = [];
  if (family === 'usenix') extraStyleLines.push('\\usepackage{usenix2019_v3}');
  if (family === 'acl') extraStyleLines.push('\\usepackage[review]{acl}');
  if (family === 'icml') extraStyleLines.push('\\usepackage{icml2026}');
  if (family === 'medphys' || family === 'plos') extraStyleLines.push('\\usepackage{lineno}');

  const needsNatbib = ['plainnat', 'acl_natbib', 'icml2026', 'plos2025', 'medphy'].includes(tpl.bibstyle || '');
  const pkgLines = buildFilteredPackageLines(parsed.userPackages, {
    drop: dropPkgs,
    ensure: [
      ...(!isLuaOrXe ? [{ name: 'inputenc', opts: 'utf8' }, { name: 'fontenc', opts: 'T1' }] : []),
      ...(family === 'standard' || family === 'plos' || family === 'medphys' ? [{ name: 'geometry', opts: 'a4paper,margin=22mm' }] : []),
      ...(family === 'plos' ? [{ name: 'hyperref', opts: 'hidelinks' }] : []),
      'amsmath',
      'amssymb',
      'graphicx',
      'booktabs',
      ...(family === 'colt' ? [] : ['tabularx']),
      'array',
      'longtable',
      'multirow',
      'xcolor',
      'ragged2e',
      'xurl',
      'placeins',
    ],
  });

  const authorFormatted = parsed.authors.length
    ? parsed.authors
        .map((a) => {
          const af = parsed.affiliations.find((x) => a.affilIndices.includes(x.index));
          return `${a.name}${af ? `\\\\\\small ${af.formatted}` : ''}${a.email ? `\\\\\\small\\texttt{${a.email}}` : ''}`;
        })
        .join('\n\\and\n')
    : 'Author Name';

  let bodyRaw = promoteWideFloatsForTwoColumn(parsed.bodyClean, isTwoCol);
  if (family === 'colt') {
    // jmlr.cls forbids tabularx; strip width arg brace-safely and map column type X to p{0.32\textwidth}
    let idx = 0;
    let outColt = '';
    const token = '\\begin{tabularx}';
    while (idx < bodyRaw.length) {
      const hit = bodyRaw.indexOf(token, idx);
      if (hit === -1) {
        outColt += bodyRaw.slice(idx);
        break;
      }
      outColt += bodyRaw.slice(idx, hit) + '\\begin{tabular}';
      let pos = hit + token.length;
      while (pos < bodyRaw.length && /\s/.test(bodyRaw[pos])) pos++;
      if (bodyRaw[pos] === '{') {
        const endWidth = closeBrace(bodyRaw, pos);
        if (endWidth > pos) pos = endWidth;
      }
      idx = pos;
    }
    bodyRaw = outColt.replace(/\\end\{tabularx\}/g, '\\end{tabular}');
    extraStyleLines.push('\\usepackage{array}', '\\newcolumntype{X}{p{0.32\\textwidth}}');
  }

  const body = normalizeBibliographySection(bodyRaw, tpl.bibstyle || 'plainnat', {
    omitBibStyle: family === 'acl' || family === 'colt',
  });

  if (family === 'icml') {
    const shortTitle = parsed.title.length > 75 ? `${parsed.title.slice(0, 72)}...` : parsed.title;
    const affilDefs = parsed.affiliations.length
      ? parsed.affiliations.map((af) => `\\icmlaffiliation{aff${af.index}}{${af.formatted}}`)
      : ['\\icmlaffiliation{aff1}{Institution}'];
    const icmlAuthors = parsed.authors.length
      ? parsed.authors.map((a) => {
          const keys = a.affilIndices.length ? a.affilIndices.map((i) => `aff${i}`).join(',') : 'aff1';
          return `\\icmlauthor{${a.name}}{${keys}}`;
        })
      : ['\\icmlauthor{Author Name}{aff1}'];
    const cor = parsed.authors.find((a) => a.email) || parsed.authors[0];
    const corLine = cor?.email ? `\\icmlcorrespondingauthor{${cor.name}}{${cor.email}}` : '';
    const kwLine = parsed.keywords.length ? `\\icmlkeywords{${parsed.keywords.join(', ')}}` : '';

    const tex = [
      docLine,
      `% manuscript-template-id: ${tpl.id}`,
      ...extraStyleLines,
      ...pkgLines,
      ...safeCustomDefs,
      '',
      `\\icmltitlerunning{${shortTitle}}`,
      '',
      '\\begin{document}',
      '\\twocolumn[',
      `\\icmltitle{${parsed.title}}`,
      '\\begin{icmlauthorlist}',
      ...icmlAuthors,
      '\\end{icmlauthorlist}',
      ...affilDefs,
      ...(corLine ? [corLine] : []),
      ...(kwLine ? [kwLine] : []),
      '\\vskip 0.3in',
      ']',
      '\\printAffiliationsAndNotice{}',
      '',
      '\\begin{abstract}',
      parsed.abstract || 'Abstract text.',
      '\\end{abstract}',
      '',
      body,
      '\\end{document}',
      '',
    ].join('\n');
    return { tex, meta };
  }

  const tex = [
    docLine,
    `% manuscript-template-id: ${tpl.id || 'standard'}`,
    ...extraStyleLines,
    ...(needsNatbib && family !== 'acl' && family !== 'icml' && family !== 'uai' && family !== 'colt'
      ? ['\\usepackage[numbers,sort&compress]{natbib}']
      : []),
    ...pkgLines,
    ...safeCustomDefs,
    '',
    `\\title{${parsed.title}}`,
    `\\author{${authorFormatted}}`,
    ...(family === 'colt' ? [] : ['\\date{}']),
    '',
    '\\begin{document}',
    ...(family === 'medphys' || family === 'plos' ? ['\\linenumbers'] : []),
    '\\maketitle',
    '',
    '\\begin{abstract}',
    parsed.abstract || 'Abstract text.',
    '\\end{abstract}',
    ...(parsed.keywords.length ? [`\\medskip\\noindent\\textbf{Keywords:} ${parsed.keywords.join('; ')}`] : []),
    '',
    body,
    '\\end{document}',
    '',
  ].join('\n');

  return { tex, meta };
}

// ── Isolated Native Build Execution ──────────────────────────────────────────

function stripDocumentMetadataBlock(tex) {
  const src = String(tex || '');
  const start = src.search(/\\DocumentMetadata\s*\{/);
  if (start < 0) return src;
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        return `${src.slice(0, start)}% DocumentMetadata omitted: this TeX Live kernel does not support the tagging keys in the official ACM sample.\n${src.slice(i + 1)}`;
      }
    }
  }
  return src;
}

function isBundledTexLiveShadow(fileName, srcFull) {
  if (!/\.sty$/i.test(fileName)) return false;
  if (!String(srcFull).includes(`${path.sep}latex-publisher-packages${path.sep}`)) return false;
  const kpse = kpseFind(fileName);
  return Boolean(kpse && /\/texlive\//.test(kpse.replace(/\\/g, '/')));
}

function linkOrCopy(src, dest) {
  if (!fs.existsSync(src) || fs.existsSync(dest)) return;
  try {
    fs.symlinkSync(src, dest);
  } catch {
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
      fs.cpSync(src, dest, { recursive: true });
    } else {
      fs.copyFileSync(src, dest);
    }
  }
}

function collectIncludeGraphics(tex) {
  return [...String(tex || '').matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/g)]
    .map((m) => String(m[1] || '').trim().replace(/\\+/g, '/'))
    .filter((rel) => rel && !rel.includes('..'));
}

function walkFindBasename(dir, basename, depth = 0) {
  if (depth > 6 || !dir || !basename || !fs.existsSync(dir)) return '';
  try {
    const direct = path.join(dir, basename);
    if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
      const hit = walkFindBasename(path.join(dir, ent.name), basename, depth + 1);
      if (hit) return hit;
    }
  } catch {
    return '';
  }
  return '';
}

export function resolveStagedGraphic(sourcePath, relPath) {
  const clean = String(relPath || '').replace(/^\/+/, '').replace(/\\/g, '/');
  if (!clean || clean.includes('..')) return '';
  const projectDir = path.dirname(sourcePath);
  const base = path.basename(clean);
  const roots = [
    projectDir,
    path.join(projectDir, 'Figures'),
    path.join(projectDir, 'figures'),
    path.join(ROOT, 'editing-qa-review'),
    path.join(ROOT, 'editing-qa-review', 'Figures'),
    path.join(ROOT, 'editing-qa-review', 'Figures', 'Vienna_MES_paper'),
  ];
  for (const root of roots) {
    const asRel = path.join(root, clean);
    if (fs.existsSync(asRel) && fs.statSync(asRel).isFile()) return asRel;
    const asBase = path.join(root, base);
    if (fs.existsSync(asBase) && fs.statSync(asBase).isFile()) return asBase;
  }
  for (const root of [projectDir, path.join(ROOT, 'editing-qa-review', 'Figures')]) {
    const walked = walkFindBasename(root, base);
    if (walked) return walked;
  }
  return '';
}

export function stageReferencedGraphics(buildDir, sourcePath, tex) {
  if (!buildDir || !sourcePath) return [];
  const missing = [];
  for (const rel of collectIncludeGraphics(tex)) {
    const dest = path.join(buildDir, rel);
    if (fs.existsSync(dest)) continue;
    const found = resolveStagedGraphic(sourcePath, rel);
    if (!found) {
      missing.push(rel);
      continue;
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (path.resolve(found) !== path.resolve(dest)) linkOrCopy(found, dest);
  }
  return missing;
}

function stageBuildDirectory(buildDir, sourcePath, assetInfo) {
  fs.mkdirSync(buildDir, { recursive: true });
  const projectDir = path.dirname(sourcePath);

  // 1. Stage project assets (Figures/, *.bib, images, custom .cls/.sty/.bst) WITHOUT modifying projectDir
  if (fs.existsSync(projectDir)) {
    for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const srcFull = path.join(projectDir, entry.name);
      const destFull = path.join(buildDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'layout-preview' || entry.name === 'compiled') continue;
        linkOrCopy(srcFull, destFull);
      } else if (/\.(bib|png|jpe?g|pdf|eps|cls|sty|bst|def|clo|cfg|fd|bbx|cbx)$/i.test(entry.name)) {
        if (isBundledTexLiveShadow(entry.name, srcFull)) continue;
        linkOrCopy(srcFull, destFull);
      }
    }
  }

  // 2. Stage publisher package files & required subdirectories (e.g., Definitions/ for MDPI!)
  // Copy whole subdirs (not symlink) so tools like epstopdf can write *-eps-converted-to.pdf
  // safely even when /app/latex-publisher-packages is read-only in container deployments.
  if (assetInfo) {
    for (const subdir of assetInfo.copyWholeSubdirs || []) {
      for (const pDir of assetInfo.packageDirs || []) {
        const cand = path.join(pDir, subdir);
        if (fs.existsSync(cand) && fs.statSync(cand).isDirectory()) {
          const destSub = path.join(buildDir, subdir);
          if (!fs.existsSync(destSub)) {
            fs.cpSync(cand, destSub, { recursive: true });
          }
          break;
        }
      }
    }
    for (const [req, fullPath] of Object.entries(assetInfo.resolvedFiles || {})) {
      if (!fullPath || !fs.existsSync(fullPath)) continue;
      // Only link files from publisher packages/custom templates (TeX Live files are already on kpse path)
      if (fullPath.startsWith('/usr/share/texlive') || fullPath.startsWith('/usr/local/texlive')) continue;
      if (req.includes('/')) {
        const dest = path.join(buildDir, req);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        linkOrCopy(fullPath, dest);
      } else {
        linkOrCopy(fullPath, path.join(buildDir, path.basename(fullPath)));
      }
    }
  }
}

function sanitizeStagedTextFiles(buildDir, engine, skipPath = '') {
  if (engine !== 'pdflatex' || !buildDir || !fs.existsSync(buildDir)) return;
  const skip = skipPath ? path.resolve(skipPath) : '';
  for (const name of fs.readdirSync(buildDir)) {
    if (!/\.(bib|tex)$/i.test(name)) continue;
    const full = path.join(buildDir, name);
    if (skip && path.resolve(full) === skip) continue;
    let stat;
    try {
      stat = fs.lstatSync(full);
    } catch {
      continue;
    }
    if (!stat.isFile() && !stat.isSymbolicLink()) continue;
    let raw;
    try {
      raw = fs.readFileSync(full, 'utf8');
    } catch {
      continue;
    }
    const next = sanitizeTexForEngine(raw, engine);
    if (next === raw) continue;
    if (stat.isSymbolicLink()) fs.unlinkSync(full);
    fs.writeFileSync(full, next, 'utf8');
  }
}

function stageBibliographyCompatibility(buildDir, templateId, assetInfo) {
  const file = {
    'nature-portfolio': 'sn-nature.bst',
    'wiley-njd-v5': 'wileyNJD-AMA.bst',
  }[templateId];
  const original = assetInfo?.resolvedFiles[file];
  if (!original) return;
  const staged = path.join(buildDir, file);
  if (!fs.existsSync(staged) || fs.realpathSync(staged) !== fs.realpathSync(original)) return;

  const source = fs.readFileSync(staged, 'utf8');
  // Keep the publisher files and project overrides intact. Repair only the
  // temporary style used by this preview when optional BibTeX fields are absent.
  const compatible = templateId === 'nature-portfolio'
    ? source.replace(/FUNCTION \{inproceedings\}[\s\S]*?(?=FUNCTION \{conference\})/, (entry) =>
        entry.replace('format.in.ed.booktitle "booktitle" output.check',
          'editor empty$ \'format.booktitle \'format.in.ed.booktitle if$ "booktitle" output.check'))
    : source.replace(/^([ \t]*)(address|organization|howpublished)( (?:add\.[a-z]+\$? )+output(?:\.nonnull)?)\r?$/gm,
        (_line, indent, field, operations) => `${indent}${field} empty$ 'skip$ { ${field}${operations} } if$`);
  if (compatible === source) return;
  fs.unlinkSync(staged);
  fs.writeFileSync(staged, compatible, 'utf8');
}

const TEX_SECRET_ENV_RE =
  /(?:^|_)(API[_-]?KEY|SECRET|TOKEN|PASSWORD|PASSCODE|PRIVATE[_-]?KEY|CREDENTIALS?|ACCESS[_-]?KEY|OPENAI|ANTHROPIC|GEMINI|FIREBASE|AWS)(_|$)/i;
const TEX_SAFE_ENV_RE =
  /^(PATH|PATHEXT|SystemRoot|HOME|USER|LOGNAME|USERNAME|LANG|LC_.*|TMPDIR|TEMP|TMP|OSFONTDIR|FONTCONFIG_.*|DISPLAY)$/i;
const TEX_ENGINE_ENV_RE =
  /^(TEX.*|TFMFONTS|TTFONTS|OPENTYPEFONTS|BIB.*|BST.*|MF.*|MPOST.*|KPSE.*|openin_any|openout_any|shell_escape)$/i;

/** Minimal child env for TeX: no host secrets, paranoid file open, shell-escape off. */
export function buildTexChildEnv(searchPaths) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!value) continue;
    if (TEX_SECRET_ENV_RE.test(key)) continue;
    if (TEX_SAFE_ENV_RE.test(key) || TEX_ENGINE_ENV_RE.test(key)) {
      env[key] = value;
    }
  }
  const paths = String(searchPaths || '');
  env.TEXINPUTS = paths;
  env.BSTINPUTS = paths;
  env.BIBINPUTS = paths;
  // kpathsea: p = paranoid (no absolute / parent paths outside TEXINPUTS tree)
  env.openin_any = 'p';
  env.openout_any = 'p';
  env.shell_escape = 'f';
  return env;
}

function runExec(cmd, args, cwd, env, timeoutMs = 90000, signal = null) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      return resolve({ ok: false, code: 'ABORT_ERR', killed: true, aborted: true, timedOut: false, stdout: '', stderr: '', output: '' });
    }
    const execOpts = { cwd, env, timeout: timeoutMs, maxBuffer: 12 * 1024 * 1024 };
    if (signal) execOpts.signal = signal;
    execFile(cmd, args, execOpts, (err, stdout, stderr) => {
      const aborted = Boolean(signal?.aborted || err?.name === 'AbortError' || err?.code === 'ABORT_ERR');
      const timedOut = Boolean(!aborted && err?.killed);
      resolve({
        ok: !err,
        code: err?.code ?? 0,
        killed: Boolean(err?.killed),
        aborted,
        timedOut,
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
        output: `${stdout || ''}\n${stderr || ''}`.trim(),
      });
    });
  });
}

function parseLoadedClassAndErrors(logText, blgText = '') {
  // pdfTeX wraps file paths at 79 chars in .log files; unwrap those continuations before matching .cls
  const unwrapped = String(logText || '').replace(/([^\r\n]{78,79})\r?\n/g, '$1');
  const loadedClassMatch = /\(([^\s()"]+\.cls)\b/.exec(unwrapped);
  const docClassBanner = /Document Class:\s*([^\s\r\n]+)/.exec(String(logText || ''));
  const loadedClassPath = loadedClassMatch ? loadedClassMatch[1] : (docClassBanner ? `${docClassBanner[1]}.cls` : '');
  const loadedBstMatch = /The style file:\s*([^\r\n]+)/i.exec(blgText);
  const loadedBstPath = loadedBstMatch ? loadedBstMatch[1].trim() : '';

  const errorLines = [];
  const lines = logText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (
      l.startsWith('!') ||
      /Package\s+\S+\s+Error:|LaTeX Error:|Undefined control sequence|Emergency stop|Fatal error/i.test(l) ||
      /\.tex:\d+:\s*(?!\s*==>)/.test(l)
    ) {
      errorLines.push(l);
      if (lines[i + 1] && lines[i + 1].trim().startsWith('l.')) {
        errorLines.push(lines[i + 1].trim());
      }
      if (errorLines.length >= 8) break;
    }
  }

  return {
    loadedClassPath,
    loadedBstPath,
    errorSummary: errorLines[0] || '',
    errorLines,
  };
}

export async function compileNativeTemplatePdf({
  sourcePath,
  sourceText,
  template,
  outPdfPath,
  columns,
  journalOption = '',
  skipAdaptation = false,
  signal = null,
  onPhase = null,
  _retriedAdapted = false,
  _retriedDocumentMetadata = false,
}) {
  const tools = detectNativeTexTools();
  const buildDir = path.dirname(outPdfPath);
  const jobName = path.basename(outPdfPath, path.extname(outPdfPath)) || 'preview';
  const texPath = path.join(buildDir, `${jobName}.tex`);
  const logPath = path.join(buildDir, 'compile.log');

  if (signal?.aborted) {
    return {
      ok: false,
      cancelled: true,
      engine: '',
      texPath,
      logPath,
      pdfPath: '',
      errorSummary: 'Kompilierung durch eine neuere Anfrage abgelöst.',
      log: '',
      loadedClassPath: '',
      loadedBstPath: '',
      journalOption: '',
    };
  }

  // Always remove any pre-existing PDF at outPdfPath so a failed build can NEVER serve a stale PDF!
  if (fs.existsSync(outPdfPath)) {
    try {
      fs.unlinkSync(outPdfPath);
    } catch {
      // ignore
    }
  }

  if (!tools.available) {
    if (outPdfPath && fs.existsSync(outPdfPath)) {
      try { fs.unlinkSync(outPdfPath); } catch {}
    }
    return {
      ok: false,
      engine: '',
      texPath,
      logPath,
      pdfPath: '',
      errorSummary: 'Kein nativer LaTeX-Compiler (pdflatex/xelatex/lualatex) auf dem Server installiert.',
      log: 'Native LaTeX compiler not found in PATH (checked: pdflatex, xelatex, lualatex, tectonic). Install TeX Live, MiKTeX, or TinyTeX to enable native compilation.',
      loadedClassPath: '',
      loadedBstPath: '',
      journalOption: '',
    };
  }

  // Infer built-in publisher spec when compiling raw source directly (e.g. projects created from a template or after applyTemplate)
  const sourceStr = String(sourceText || '');
  const rawDocClass = /\\documentclass(?:\[[^\]]*\])?\s*\{([\w./-]+)\}/.exec(sourceStr)?.[1] || '';
  const rawBibStyle = /\\bibliographystyle\s*\{([\w./-]+)\}/.exec(sourceStr)?.[1] || '';
  const inferredId = (() => {
    const clsLower = rawDocClass.toLowerCase();
    if (clsLower === 'definitions/mdpi' || clsLower === 'mdpi') return 'mdpi';
    if (clsLower === 'wileynjdv5') return 'wiley-njd-v5';
    if (clsLower === 'elsarticle') return rawBibStyle === 'elsarticle-harv' ? 'elsarticle-harv' : 'elsarticle-num';
    if (clsLower === 'cas-sc') return 'cas-sc';
    if (clsLower === 'cas-dc') return 'cas-dc';
    if (clsLower === 'ieeetran') return 'ieee-journal';
    if (clsLower === 'sn-jnl') return rawBibStyle === 'sn-nature' ? 'nature-portfolio' : 'sn-jnl-1col';
    if (clsLower === 'llncs') return 'llncs';
    if (clsLower === 'revtex4-2') return /aipauth4-2|sor4-2/.test(sourceStr) ? 'revtex-sor' : 'revtex-aps';
    if (clsLower === 'achemso') return 'achemso';
    if (clsLower === 'aastex701') return 'aastex-701';
    if (clsLower === 'aastex702') return 'aastex-702';
    if (clsLower === 'oup-authoring-template') return 'oup-authoring';
    if (clsLower === 'uai2026') return 'uai-2026';
    if (clsLower === 'colt2026') return 'colt-2026';
    if (clsLower === 'acmart') return 'acmart-sigconf';
    if (/\\usepackage(?:\[[^\]]*\])?\{icml2026\}/.test(sourceStr)) return 'icml-2026';
    if (/\\usepackage(?:\[[^\]]*\])?\{acl\}/.test(sourceStr)) return 'acl-pdflatex';
    if (/\\usepackage(?:\[[^\]]*\])?\{usenix2019_v3\}/.test(sourceStr)) return 'usenix-2019';
    if (rawBibStyle === 'plos2025') return 'plos-one';
    if (rawBibStyle === 'medphy') return 'medphys-2021';
    return '';
  })();
  const effectiveTemplateId = template?.id || inferredId || '';

  // Resolve preferred engine
  const inferredEngine = effectiveTemplateId === 'wiley-njd-v5' ? 'xelatex' : 'pdflatex';
  const wantedEngine = template?.nativeCompiler || inferredEngine;
  let engine = wantedEngine;
  if (engine === 'xelatex' && !tools.xelatex) engine = tools.pdflatex ? 'pdflatex' : tools.primary;
  else if (engine === 'lualatex' && !tools.lualatex) engine = tools.pdflatex ? 'pdflatex' : tools.primary;
  else if (engine === 'pdflatex' && !tools.pdflatex) engine = tools.primary;

  // Check native publisher package availability BEFORE compiling
  const usePublisherTemplate = template && !template.current && !skipAdaptation;
  let assetInfo;
  if (usePublisherTemplate) {
    assetInfo = findPublisherAssetsForTemplate(template);
  } else if (inferredId && TEMPLATE_ASSET_SPECS[inferredId]) {
    assetInfo = findPublisherAssetsForTemplate({
      id: inferredId,
      docclassName: rawDocClass,
      bibstyle: rawBibStyle,
      filesDir: path.dirname(sourcePath),
    });
  } else {
    // The source can reference bundled publisher files without a template override.
    assetInfo = findPublisherAssetsForTemplate({
      docclassName: rawDocClass && !kpseFind(`${rawDocClass}.cls`) ? rawDocClass : '',
      bibstyle: rawBibStyle && !kpseFind(`${rawBibStyle}.bst`) ? rawBibStyle : '',
      filesDir: path.dirname(sourcePath),
    });
  }
  if (usePublisherTemplate && !assetInfo.available) {
    const missingStr = assetInfo.missingFiles.join(', ');
    const msg = `Fehlende Verlagsvorlagen-Dateien für „${template.label || template.id}“: ${missingStr}.`;
    const diagLog = [
      `[Native LaTeX Pre-Flight Check FAILED]`,
      `Template: ${template.id} (${template.label || ''})`,
      `Required files: ${assetInfo.requiredFiles.join(', ')}`,
      `Missing files: ${missingStr}`,
      `Searched publisher package roots: ${getPublisherPackageRoots().join(', ') || '(keine gefunden)'}`,
      `TeX Live kpsewhich checked: yes`,
    ].join('\n');
    fs.mkdirSync(buildDir, { recursive: true });
    fs.writeFileSync(logPath, diagLog, 'utf8');
    return {
      ok: false,
      engine,
      texPath,
      logPath,
      pdfPath: '',
      missingFiles: assetInfo.missingFiles,
      errorSummary: msg,
      log: diagLog,
      loadedClassPath: '',
      loadedBstPath: '',
      journalOption: '',
    };
  }

  // Stage isolated build directory with project assets + publisher package files
  onPhase?.('Vorbereitung');
  stageBuildDirectory(buildDir, sourcePath, assetInfo);
  stageBibliographyCompatibility(buildDir, effectiveTemplateId, assetInfo);

  // Generate adapted native LaTeX source (or keep as-is when compiling current manuscript directly)
  let finalTex = '';
  let adaptMeta = { family: 'current', journalOption: '', engine, columns: columns || 1 };
  if (skipAdaptation || !template || template.current) {
    finalTex = ensureSafeMicrotype(sanitizeTexForEngine(sourceText, engine));
  } else {
    const adapted = adaptManuscriptForTemplate(sourceText, template, {
      columns,
      journalOption,
      engine,
    });
    finalTex = adapted.tex;
    adaptMeta = adapted.meta;
  }
  if (engine === 'pdflatex') {
    finalTex = injectPdfLatexUnicodeDeclarations(finalTex);
  }

  fs.writeFileSync(texPath, finalTex, 'utf8');
  sanitizeStagedTextFiles(buildDir, engine, texPath);
  stageReferencedGraphics(buildDir, sourcePath, `${sourceText}\n${finalTex}`);

  // Wiley bundles listings.sty without its companion files. Use the complete
  // TeX Live listings package so LaTeX does not mix incompatible versions.
  // The Wiley class calls the pre-2015 allocator even when its bundled etex package omits it.
  if(effectiveTemplateId==='wiley-njd-v5' && engine==='xelatex'){
    const wileyPath=path.join(buildDir,'WileyNJDv5.cls');
    if(fs.existsSync(wileyPath)){
      const cls=fs.readFileSync(wileyPath,'utf8');
      const copy=wileyPath+'.build-tmp';
      fs.writeFileSync(copy,cls.replace(/^\\reserveinserts\{28\}/m,'\\ifdefined\\reserveinserts\\reserveinserts{28}\\fi'),'utf8');
      fs.renameSync(copy,wileyPath);
    }
  }
  const listings = effectiveTemplateId === 'wiley-njd-v5' ? kpseFind('listings.sty') : '';
  const preferredPackageDirs = listings ? [path.dirname(listings)] : [];
  const importedSearch=template?.origin==='imported' && template.filesDir ? [path.dirname(path.join(template.filesDir,template.starterTexFile||'')),template.filesDir+'//'] : [];
  const searchPaths = [buildDir, ...importedSearch, ...preferredPackageDirs, ...(assetInfo?.packageDirs || []), path.dirname(sourcePath), ''].join(path.delimiter);
  const env = buildTexChildEnv(searchPaths);

  const baseEngineFlags = [
    '-interaction=nonstopmode',
    '-halt-on-error',
    '-file-line-error',
    '-no-shell-escape',
    `-jobname=${jobName}`,
  ];
  const engineArgs = [...baseEngineFlags, `${jobName}.tex`];
  // Lossless fast zlib compression (level 1 vs 9) cuts Pass 3 PDF emission ~2x without altering a single glyph or metric
  const hasDocMetadata = /\\DocumentMetadata\s*\{/.test(finalTex);
  let finalEngineArgs = engineArgs;
  if (engine === 'pdflatex' && !hasDocMetadata) {
    finalEngineArgs = [...baseEngineFlags, `\\pdfcompresslevel=1\\input{${jobName}.tex}`];
  } else if (engine === 'xelatex') {
    finalEngineArgs = ['-output-driver=xdvipdfmx -z 1', ...engineArgs];
  }
  // Intermediate passes only need .aux/.toc/.out (skipping throwaway PDF image compression cuts compile time ~3-4x)
  const draftFlag = engine === 'xelatex' ? '-no-pdf' : '-draftmode';
  const draftArgs = [draftFlag, ...engineArgs];

  const logs = [];
  let blgText = '';
  const bibliographyWarnings = [];
  let timedOutStep = '';
  let cancelledBuild = false;
  function recordBibRun(name,run) {
    logs.push('=== '+name+' (exit='+run.code+') ===\n'+run.output);
    if (run.aborted) {
      cancelledBuild = true;
      return;
    }
    if (run.timedOut) {
      timedOutStep = name;
    }
    if(!run.ok){
      const detail=run.output.split(/\r?\n/).find(line=>/error|couldn.t|not found|missing|illegal|I found no/i.test(line));
      bibliographyWarnings.push(name+' (Exit '+run.code+')'+(detail?' · '+detail.trim():''));
    }
  }

  // Pass 1 (fast draft pass to generate .aux/.bcf)
  onPhase?.('Pass 1 (Struktur)');
  const pass1 = await runExec(engine, draftArgs, buildDir, env, 120000, signal);
  logs.push(`=== ${engine} (Pass 1, exit=${pass1.code}) ===\n${pass1.output}`);
  if (pass1.aborted) cancelledBuild = true;
  if (pass1.timedOut) timedOutStep = `${engine} Pass 1`;

  let finalOk = pass1.ok && !cancelledBuild;
  let bibRan = false;

  // Bibliography pass (BibTeX or Biber)
  if (finalOk) {
    const auxPath = path.join(buildDir, `${jobName}.aux`);
    const bcfPath = path.join(buildDir, `${jobName}.bcf`);
    const auxContent = fs.existsSync(auxPath) ? fs.readFileSync(auxPath, 'utf8') : '';
    if (fs.existsSync(bcfPath)) {
      if(!tools.biber) bibliographyWarnings.push('Biber fehlt. Das Literaturverzeichnis ist unvollständig.');
      else {
        onPhase?.('Literaturverzeichnis (Biber)');
        const bibRun = await runExec('biber', [jobName], buildDir, env, 60000, signal);
        recordBibRun('Biber',bibRun);
        bibRan = true;
      }
    } else if (/\\bibdata\{/.test(auxContent) && /\\citation\{/.test(auxContent) && tools.bibtex) {
      onPhase?.('Literaturverzeichnis (BibTeX)');
      // Some classes write spaces after commas in citation lists that BibTeX rejects.
      const bibtexAux = auxContent.replace(/^\\citation\{([^{}\r\n]*)\}/gm, (_line, keys) => {
        return `\\citation{${keys.split(',').map((key) => key.trim()).join(',')}}`;
      });
      if (bibtexAux !== auxContent) fs.writeFileSync(auxPath, bibtexAux, 'utf8');
      const bibRun = await runExec('bibtex', [jobName], buildDir, env, 60000, signal);
      recordBibRun('BibTeX',bibRun);
      bibRan = true;
      const blgPath = path.join(buildDir, `${jobName}.blg`);
      if (fs.existsSync(blgPath)) blgText = fs.readFileSync(blgPath, 'utf8');
      const bblPath = path.join(buildDir, `${jobName}.bbl`);
      if (fs.existsSync(bblPath)) {
        const bblText = fs.readFileSync(bblPath, 'utf8');
        if (/\\begin\{thebibliography\}/.test(bblText) && !/\\bibitem\b/.test(bblText)) {
          fs.unlinkSync(bblPath);
        }
      }
    } else if (/\\bibdata\{/.test(auxContent) && /\\citation\{/.test(auxContent)) {
      bibliographyWarnings.push('BibTeX fehlt. Das Literaturverzeichnis ist unvollständig.');
    }

    if (cancelledBuild) {
      finalOk = false;
    } else {
      const p1LogPath = path.join(buildDir, `${jobName}.log`);
      const p1Log = fs.existsSync(p1LogPath) ? fs.readFileSync(p1LogPath, 'utf8') : pass1.output;
      const needsPass2 = bibRan || /Rerun|Label\(s\) may have changed|undefined references|undefined citations|Table widths have changed|LastPage|Bookmark/i.test(p1Log);

      // Pass 2 (fast draft pass to resolve bibliography citations & cross-refs in .aux)
      if (needsPass2) {
        onPhase?.('Pass 2 (Querverweise)');
        const pass2 = await runExec(engine, draftArgs, buildDir, env, 120000, signal);
        logs.push(`=== ${engine} (Pass 2, exit=${pass2.code}) ===\n${pass2.output}`);
        if (pass2.aborted) cancelledBuild = true;
        if (pass2.timedOut) timedOutStep = `${engine} Pass 2`;
        finalOk = pass2.ok && !cancelledBuild;
      }

      // Pass 3 (full final PDF emission with all figures, citations, LastPage, cross-refs)
      if (finalOk) {
        onPhase?.('Pass 3 (PDF-Ausgabe)');
        const pass3 = await runExec(engine, finalEngineArgs, buildDir, env, 120000, signal);
        logs.push(`=== ${engine} (Pass 3, exit=${pass3.code}) ===\n${pass3.output}`);
        if (pass3.aborted) cancelledBuild = true;
        if (pass3.timedOut) timedOutStep = `${engine} Pass 3`;
        finalOk = pass3.ok && !cancelledBuild;
      }
    }
  }

  if (cancelledBuild || signal?.aborted) {
    return {
      ok: false,
      cancelled: true,
      engine,
      texPath,
      logPath,
      pdfPath: '',
      loadedClassPath: '',
      loadedBstPath: '',
      journalOption: adaptMeta.journalOption || '',
      columns: adaptMeta.columns,
      errorSummary: 'Kompilierung durch eine neuere Anfrage abgelöst.',
      log: '',
    };
  }

  const texLogPath = path.join(buildDir, `${jobName}.log`);
  const texLogContent = fs.existsSync(texLogPath) ? fs.readFileSync(texLogPath, 'utf8') : '';
  const combinedLog = logs.join('\n\n');
  fs.writeFileSync(logPath, combinedLog, 'utf8');

  const unresolved=texLogContent.split(/\r?\n/).filter(line=>/Warning: Citation .*undefined|There were undefined citations/.test(line));
  bibliographyWarnings.push(...new Set(unresolved.slice(0,8)));
  const parsedDiag = parseLoadedClassAndErrors(texLogContent || combinedLog, blgText);
  const generatedPdf = path.join(buildDir, `${jobName}.pdf`);
  const pdfExists = fs.existsSync(generatedPdf) && fs.statSync(generatedPdf).size > 512;

  if (!finalOk || !pdfExists) {
    // Clean up any partial/broken PDF so stale output is impossible
    if (fs.existsSync(generatedPdf)) {
      try {
        fs.unlinkSync(generatedPdf);
      } catch {
        // ignore
      }
    }
    if (timedOutStep) {
      return {
        ok: false,
        timedOut: true,
        engine,
        texPath,
        logPath,
        pdfPath: '',
        loadedClassPath: parsedDiag.loadedClassPath,
        loadedBstPath: parsedDiag.loadedBstPath,
        journalOption: adaptMeta.journalOption || '',
        columns: adaptMeta.columns,
        errorSummary: `Kompilier-Timeout (${timedOutStep}): Der native LaTeX-Lauf hat das Zeitlimit überschritten.`,
        errorLines: parsedDiag.errorLines,
        log: combinedLog.slice(-60000),
      };
    }
    const diagText = `${parsedDiag.errorSummary || ''}\n${combinedLog}`;
    const diagUnwrapped = diagText.replace(/\r?\n/g, '');
    const isTemplateSwitchClash = /Option clash for package|Environment frontmatter undefined|Environment keyword undefined|File `lettersp\.sty' not found|Command \\.+ already defined/i.test(diagUnwrapped);
    if (
      (skipAdaptation || !template || template.current) &&
      inferredId &&
      TEMPLATE_ASSET_SPECS[inferredId] &&
      isTemplateSwitchClash &&
      !_retriedAdapted
    ) {
      return compileNativeTemplatePdf({
        sourcePath,
        sourceText,
        template: { id: inferredId, label: inferredId, nativeCompiler: inferredEngine },
        outPdfPath,
        columns,
        journalOption,
        skipAdaptation: false,
        signal,
        onPhase,
        _retriedAdapted: true,
        _retriedDocumentMetadata,
      });
    }
    if (
      !_retriedDocumentMetadata &&
      /The key 'document\//i.test(diagUnwrapped) &&
      /\\DocumentMetadata\s*\{/.test(sourceText)
    ) {
      const stripped = stripDocumentMetadataBlock(sourceText);
      return compileNativeTemplatePdf({
        sourcePath,
        sourceText: stripped,
        template,
        outPdfPath,
        columns,
        journalOption,
        skipAdaptation,
        signal,
        onPhase,
        _retriedAdapted,
        _retriedDocumentMetadata: true,
      });
    }
    return {
      ok: false,
      engine,
      texPath,
      logPath,
      pdfPath: '',
      loadedClassPath: parsedDiag.loadedClassPath,
      loadedBstPath: parsedDiag.loadedBstPath,
      journalOption: adaptMeta.journalOption || '',
      columns: adaptMeta.columns,
      errorSummary:
        parsedDiag.errorSummary ||
        `Native LaTeX-Kompilierung (${engine}) für „${template?.label || template?.id || 'Manuskript'}“ fehlgeschlagen.`,
      errorLines: parsedDiag.errorLines,
      log: combinedLog.slice(-60000),
    };
  }

  const publisherTpl = template && !template.current;
  if (publisherTpl && !officialClassMatches(template, parsedDiag.loadedClassPath)) {
    try {
      if (fs.existsSync(generatedPdf)) fs.unlinkSync(generatedPdf);
      if (outPdfPath && fs.existsSync(outPdfPath) && path.resolve(generatedPdf) !== path.resolve(outPdfPath)) {
        fs.unlinkSync(outPdfPath);
      }
    } catch {
      // ignore
    }
    return {
      ok: false,
      engine,
      texPath,
      logPath,
      pdfPath: '',
      loadedClassPath: parsedDiag.loadedClassPath,
      loadedBstPath: parsedDiag.loadedBstPath,
      journalOption: adaptMeta.journalOption || '',
      columns: adaptMeta.columns,
      errorSummary: `Geladene Klasse „${parsedDiag.loadedClassPath || 'unbekannt'}“ ist nicht die offizielle Verlagsvorlage „${template.docclassName || template.id}“. Es wird kein PDF ausgegeben.`,
      errorLines: parsedDiag.errorLines,
      log: combinedLog.slice(-60000),
    };
  }

  // Move/copy to outPdfPath if different from generatedPdf
  if (path.resolve(generatedPdf) !== path.resolve(outPdfPath)) {
    fs.copyFileSync(generatedPdf, outPdfPath);
  }

  return {
    ok: true,
    engine,
    texPath,
    logPath,
    pdfPath: outPdfPath,
    bibliographyWarnings,
    loadedClassPath: parsedDiag.loadedClassPath,
    loadedBstPath: parsedDiag.loadedBstPath,
    journalOption: adaptMeta.journalOption || '',
    columns: adaptMeta.columns,
    template: template?.id || '',
    templateLabel: template?.label || '',
    publisher: template?.publisher || '',
    errorSummary: '',
    log: combinedLog.slice(-60000),
  };
}
