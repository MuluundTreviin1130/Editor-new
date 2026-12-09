import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { browserBlocks, decodeLatexAccents } from './projection.js';
import { detectDocumentColumns, findTemplateById, listTemplates, TEMPLATES } from './templates.js';
import { listProjectStyles, buildProjectStylesCss } from './styles.js';

const FRAGMENT_CACHE = new Map();
const PDF_CACHE = new Map();
function cacheSet(map, key, val, limit = 24) {
  if (map.has(key)) map.delete(key);
  map.set(key, val);
  if (map.size > limit) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

function getPlaywrightCandidates() {
  return [
    'playwright',
    'playwright-core',
    '/usr/local/share/bun-global/node_modules/playwright/index.mjs',
    '/usr/local/lib/node_modules/playwright/index.mjs',
  ];
}

var cachedPlaywright = null;
var sharedBrowser = null;
var browserLaunching = null;
var idleCloseTimer = null;
var cachedChromiumPath = undefined;

function scheduleBrowserIdleClose() {
  if (idleCloseTimer) clearTimeout(idleCloseTimer);
  idleCloseTimer = setTimeout(() => {
    closePdfBrowser().catch(() => {});
  }, 90000);
  idleCloseTimer.unref?.();
}

export async function closePdfBrowser() {
  if (idleCloseTimer) {
    clearTimeout(idleCloseTimer);
    idleCloseTimer = null;
  }
  const b = sharedBrowser;
  sharedBrowser = null;
  if (b) {
    await b.close().catch(() => {});
  }
}

function discoverPlaywrightChromium() {
  for (const root of ['/ms-playwright', path.join(os.homedir(), '.cache', 'ms-playwright')]) {
    try {
      if (!fs.existsSync(root)) continue;
      const entries = fs.readdirSync(root).filter((n) => /^chromium/i.test(n)).sort().reverse();
      for (const dir of entries) {
        for (const rel of [
          'chrome-headless-shell-linux64/chrome-headless-shell',
          'chrome-linux/chrome',
          'chrome-linux64/chrome',
        ]) {
          const cand = path.join(root, dir, rel);
          if (fs.existsSync(cand)) return cand;
        }
      }
    } catch {}
  }
  return '';
}

/** Prefer system Chrome/Chromium before Playwright's optional download path. */
export function resolveChromiumExecutable(playwrightMod = null) {
  // Only cache successful lookups. An empty miss before Playwright is loaded must not stick forever.
  if (cachedChromiumPath) return cachedChromiumPath;
  const candidates = [
    process.env.CHROMIUM_PATH,
    '/usr/local/bin/google-chrome',
    '/opt/google/chrome/chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    discoverPlaywrightChromium(),
  ];
  if (playwrightMod?.chromium?.executablePath) {
    try {
      candidates.push(playwrightMod.chromium.executablePath());
    } catch {}
  }
  const found = candidates.find((p) => p && fs.existsSync(p)) || '';
  if (found) cachedChromiumPath = found;
  return found;
}

function hasPlaywrightPackage() {
  if (cachedPlaywright) return true;
  for (const candidate of getPlaywrightCandidates()) {
    if (candidate.startsWith('/') && fs.existsSync(candidate)) return true;
  }
  return ['playwright', 'playwright-core'].some((name) =>
    fs.existsSync(path.join(process.cwd(), 'node_modules', name)),
  );
}

export function hasBuiltinPdfEngine() {
  if (!hasPlaywrightPackage()) return false;
  // Only claim built-in PDF when a real Chromium/Chrome binary is resolvable.
  // Otherwise DETECTED_COMPILER becomes "built-in-pdf", static layout previews are skipped,
  // and compilation fails later at browser launch.
  return Boolean(resolveChromiumExecutable(cachedPlaywright));
}

async function loadPlaywright() {
  if (cachedPlaywright) return cachedPlaywright;
  for (const candidate of getPlaywrightCandidates()) {
    try {
      const spec = candidate.startsWith('/') ? pathToFileURL(candidate).href : candidate;
      const mod = await import(spec);
      if (mod?.chromium) {
        cachedPlaywright = mod;
        return mod;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function getBrowser() {
  if (sharedBrowser && sharedBrowser.isConnected()) {
    scheduleBrowserIdleClose();
    return sharedBrowser;
  }
  if (browserLaunching) return browserLaunching;
  browserLaunching = (async () => {
    const pw = await loadPlaywright();
    if (!pw) {
      throw new Error('Kein PDF-Renderer (Playwright/Chromium) gefunden.');
    }
    const executablePath = resolveChromiumExecutable(pw);
    if (!executablePath) {
      throw new Error(
        'Kein Chromium/Chrome für den PDF-Compiler gefunden. Setze CHROMIUM_PATH oder installiere chromium/google-chrome.',
      );
    }
    const browser = await pw.chromium.launch({
      executablePath,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
    browser.on('disconnected', () => {
      if (sharedBrowser === browser) sharedBrowser = null;
    });
    sharedBrowser = browser;
    scheduleBrowserIdleClose();
    return browser;
  })();
  try {
    return await browserLaunching;
  } finally {
    browserLaunching = null;
  }
}

process.once('SIGTERM', () => closePdfBrowser().catch(() => {}));
process.once('SIGINT', () => closePdfBrowser().catch(() => {}));

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toRoman(num) {
  const map = [
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let n = Math.max(1, Math.floor(Number(num) || 1));
  let out = '';
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function toAlpha(num) {
  const n = Math.max(1, Math.floor(Number(num) || 1));
  return String.fromCharCode(64 + ((n - 1) % 26) + 1);
}

const PUBLISHER_PROFILES = {
  elsevier: {
    family: 'elsevier',
    publisherLabel: 'Elsevier',
    masthead: '',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", "Times New Roman", Times, Georgia, serif',
    headingFont: '"Liberation Serif", "Times New Roman", Times, Georgia, serif',
    sansFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    accent: '#000000',
    citeColor: '#000000',
    titleAlign: 'center',
    titleSize: '17pt',
    titleWeight: 400,
    sectionNumberStyle: 'arabic-dot',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'elsevier-rules',
    margins: { top: '20mm', right: '18mm', bottom: '20mm', left: '18mm' },
    fontSize1: '11pt',
    fontSize2: '9pt',
    lineHeight1: 1.44,
    lineHeight2: 1.28,
    columnGap: '6.5mm',
    headerText: () => '',
    footerStyle: 'center-number',
  },
  ieee: {
    family: 'ieee',
    publisherLabel: 'IEEE',
    masthead: '',
    defaultColumns: 2,
    bodyFont: '"Liberation Serif", "Times New Roman", Times, serif',
    headingFont: '"Liberation Serif", "Times New Roman", Times, serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#111111',
    citeColor: '#111111',
    titleAlign: 'center',
    titleSize: '19pt',
    titleWeight: 400,
    sectionNumberStyle: 'roman',
    sectionUpper: true,
    sectionCenter: true,
    abstractStyle: 'ieee-inline',
    margins: { top: '19mm', right: '14mm', bottom: '20mm', left: '14mm' },
    fontSize1: '10.5pt',
    fontSize2: '9pt',
    lineHeight1: 1.45,
    lineHeight2: 1.28,
    columnGap: '5.5mm',
    headerText: (meta) => (meta.journal && !/applied energy/i.test(meta.journal) ? meta.journal.toUpperCase() : ''),
    footerStyle: 'center-number',
  },
  springer: {
    family: 'springer',
    publisherLabel: 'Springer Nature',
    masthead: 'Springer Nature',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", Georgia, "Times New Roman", serif',
    headingFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    sansFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    accent: '#1b365d',
    citeColor: '#1b4f8a',
    titleAlign: 'left',
    titleSize: '16.5pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'springer-box',
    margins: { top: '20mm', right: '18mm', bottom: '20mm', left: '18mm' },
    fontSize1: '10pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.42,
    lineHeight2: 1.32,
    columnGap: '6.5mm',
    headerText: (meta) => meta.journal || 'Springer Nature',
    footerStyle: 'center-number',
  },
  llncs: {
    family: 'llncs',
    publisherLabel: 'Springer LNCS',
    masthead: 'Lecture Notes in Computer Science',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", "Times New Roman", Georgia, serif',
    headingFont: '"Liberation Serif", "Times New Roman", Georgia, serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#111111',
    citeColor: '#111111',
    titleAlign: 'center',
    titleSize: '14.5pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'article-centered',
    margins: { top: '26mm', right: '28mm', bottom: '26mm', left: '28mm' },
    fontSize1: '10pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.38,
    lineHeight2: 1.3,
    columnGap: '6mm',
    headerText: (meta) => meta.shortTitle || 'Springer LNCS',
    footerStyle: 'center-number',
  },
  nature: {
    family: 'nature',
    publisherLabel: 'Nature Portfolio',
    masthead: 'ARTICLE',
    defaultColumns: 2,
    bodyFont: '"Liberation Serif", Georgia, "Times New Roman", serif',
    headingFont: '"Liberation Sans", "Helvetica Neue", Arial, sans-serif',
    sansFont: '"Liberation Sans", "Helvetica Neue", Arial, sans-serif',
    accent: '#9a1b2f',
    citeColor: '#1d4f8a',
    titleAlign: 'left',
    titleSize: '18pt',
    titleWeight: 700,
    sectionNumberStyle: 'none',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'nature-lead',
    margins: { top: '18mm', right: '15mm', bottom: '19mm', left: '15mm' },
    fontSize1: '10pt',
    fontSize2: '8.7pt',
    lineHeight1: 1.44,
    lineHeight2: 1.34,
    columnGap: '6.5mm',
    headerText: (meta) => `NATURE PORTFOLIO  |  ${(meta.journal || 'ARTICLE').toUpperCase()}`,
    footerStyle: 'nature-footer',
  },
  acm: {
    family: 'acm',
    publisherLabel: 'ACM',
    masthead: 'ACM Reference Format',
    defaultColumns: 2,
    bodyFont: '"Liberation Serif", Georgia, "Times New Roman", serif',
    headingFont: '"Liberation Sans", Arial, sans-serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#111111',
    citeColor: '#1a4c8c',
    titleAlign: 'left',
    titleSize: '16.5pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic',
    sectionUpper: true,
    sectionCenter: false,
    abstractStyle: 'acm-plain',
    margins: { top: '19mm', right: '15mm', bottom: '20mm', left: '15mm' },
    fontSize1: '10pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.42,
    lineHeight2: 1.3,
    columnGap: '6mm',
    headerText: (meta) => meta.shortTitle || 'ACM Proceedings',
    footerStyle: 'center-number',
  },
  mdpi: {
    family: 'mdpi',
    publisherLabel: 'MDPI',
    masthead: 'Article',
    defaultColumns: 1,
    bodyFont: '"Palatino Linotype", "Book Antiqua", Palatino, "Liberation Serif", Georgia, serif',
    headingFont: '"Palatino Linotype", "Book Antiqua", Palatino, "Liberation Serif", Georgia, serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#1f2933',
    citeColor: '#004b87',
    titleAlign: 'left',
    titleSize: '17pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic-dot',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'mdpi-rules',
    margins: { top: '19mm', right: '17mm', bottom: '20mm', left: '22mm' },
    fontSize1: '10pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.42,
    lineHeight2: 1.32,
    columnGap: '6.5mm',
    headerText: (meta) => `${meta.journal || 'MDPI Journal'} ${new Date().getFullYear()}`,
    footerStyle: 'page-of-total',
  },
  wiley: {
    family: 'wiley',
    publisherLabel: 'Wiley',
    masthead: 'RESEARCH ARTICLE',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", Georgia, "Times New Roman", serif',
    headingFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    sansFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    accent: '#0d3b66',
    citeColor: '#0d4f8b',
    titleAlign: 'left',
    titleSize: '16.5pt',
    titleWeight: 700,
    sectionNumberStyle: 'wiley-pipe',
    sectionUpper: true,
    sectionCenter: false,
    abstractStyle: 'wiley-box',
    margins: { top: '19mm', right: '16mm', bottom: '20mm', left: '16mm' },
    fontSize1: '10pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.44,
    lineHeight2: 1.32,
    columnGap: '6.5mm',
    headerText: (meta) => meta.journal || 'Wiley Research Article',
    footerStyle: 'center-number',
  },
  aps: {
    family: 'aps',
    publisherLabel: 'APS (Physical Review)',
    masthead: 'PHYSICAL REVIEW',
    defaultColumns: 2,
    bodyFont: '"Liberation Serif", "Times New Roman", Times, serif',
    headingFont: '"Liberation Serif", "Times New Roman", Times, serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#111111',
    citeColor: '#002e6d',
    titleAlign: 'center',
    titleSize: '15.5pt',
    titleWeight: 700,
    sectionNumberStyle: 'roman',
    sectionUpper: true,
    sectionCenter: true,
    abstractStyle: 'aps-centered',
    margins: { top: '18mm', right: '14mm', bottom: '19mm', left: '14mm' },
    fontSize1: '10.5pt',
    fontSize2: '9pt',
    lineHeight1: 1.42,
    lineHeight2: 1.28,
    columnGap: '5.5mm',
    headerText: (meta) => meta.journal || 'PHYSICAL REVIEW',
    footerStyle: 'center-number',
  },
  acs: {
    family: 'acs',
    publisherLabel: 'ACS Publications',
    masthead: 'ACS PUBLICATIONS  ·  ARTICLE',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", Georgia, "Times New Roman", serif',
    headingFont: '"Liberation Sans", Arial, sans-serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#003b71',
    citeColor: '#004b8d',
    titleAlign: 'left',
    titleSize: '16.5pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic',
    sectionUpper: true,
    sectionCenter: false,
    abstractStyle: 'elsevier-rules',
    margins: { top: '19mm', right: '17mm', bottom: '20mm', left: '17mm' },
    fontSize1: '10pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.44,
    lineHeight2: 1.32,
    columnGap: '6.5mm',
    headerText: (meta) => meta.journal || 'ACS Publications',
    footerStyle: 'center-number',
  },
  taylor: {
    family: 'taylor',
    publisherLabel: 'Taylor & Francis',
    masthead: 'Taylor & Francis',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", "Times New Roman", Georgia, serif',
    headingFont: '"Liberation Serif", "Times New Roman", Georgia, serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#1d3557',
    citeColor: '#1d4e89',
    titleAlign: 'left',
    titleSize: '16pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic-dot',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'elsevier-rules',
    margins: { top: '20mm', right: '19mm', bottom: '20mm', left: '19mm' },
    fontSize1: '10.5pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.45,
    lineHeight2: 1.32,
    columnGap: '6.5mm',
    headerText: (meta) => meta.journal || 'Taylor & Francis',
    footerStyle: 'center-number',
  },
  iop: {
    family: 'iop',
    publisherLabel: 'IOP Publishing',
    masthead: 'IOP Publishing',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", "Times New Roman", Georgia, serif',
    headingFont: '"Liberation Serif", "Times New Roman", Georgia, serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#1a2b3c',
    citeColor: '#004c97',
    titleAlign: 'left',
    titleSize: '16pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic-dot',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'elsevier-rules',
    margins: { top: '20mm', right: '18mm', bottom: '20mm', left: '18mm' },
    fontSize1: '10.5pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.44,
    lineHeight2: 1.32,
    columnGap: '6.5mm',
    headerText: (meta) => meta.journal || 'IOP Publishing',
    footerStyle: 'center-number',
  },
  sage: {
    family: 'sage',
    publisherLabel: 'SAGE',
    masthead: 'SAGE Publications',
    defaultColumns: 2,
    bodyFont: '"Liberation Serif", "Times New Roman", Georgia, serif',
    headingFont: '"Liberation Sans", Arial, sans-serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#222222',
    citeColor: '#1b4f72',
    titleAlign: 'left',
    titleSize: '16.5pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'springer-box',
    margins: { top: '18mm', right: '15mm', bottom: '19mm', left: '15mm' },
    fontSize1: '10pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.42,
    lineHeight2: 1.3,
    columnGap: '6mm',
    headerText: (meta) => meta.journal || 'SAGE Journals',
    footerStyle: 'center-number',
  },
  oxford: {
    family: 'oxford',
    publisherLabel: 'Oxford University Press',
    masthead: 'OXFORD ACADEMIC',
    defaultColumns: 2,
    bodyFont: '"Liberation Serif", Georgia, "Times New Roman", serif',
    headingFont: '"Liberation Serif", Georgia, "Times New Roman", serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#002147',
    citeColor: '#003a70',
    titleAlign: 'left',
    titleSize: '16.5pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic-dot',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'elsevier-rules',
    margins: { top: '19mm', right: '15mm', bottom: '20mm', left: '15mm' },
    fontSize1: '10pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.44,
    lineHeight2: 1.32,
    columnGap: '6.5mm',
    headerText: (meta) => meta.journal || 'Oxford University Press',
    footerStyle: 'center-number',
  },
  cambridge: {
    family: 'cambridge',
    publisherLabel: 'Cambridge University Press',
    masthead: 'CAMBRIDGE UNIVERSITY PRESS',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", Georgia, "Times New Roman", serif',
    headingFont: '"Liberation Serif", Georgia, "Times New Roman", serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#1a1a1a',
    citeColor: '#003d73',
    titleAlign: 'left',
    titleSize: '16pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic-dot',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'elsevier-rules',
    margins: { top: '20mm', right: '19mm', bottom: '20mm', left: '19mm' },
    fontSize1: '10.5pt',
    fontSize2: '8.8pt',
    lineHeight1: 1.44,
    lineHeight2: 1.32,
    columnGap: '6.5mm',
    headerText: (meta) => meta.journal || 'Cambridge University Press',
    footerStyle: 'center-number',
  },
  frontiers: {
    family: 'frontiers',
    publisherLabel: 'Frontiers',
    masthead: 'ORIGINAL RESEARCH  ·  FRONTIERS',
    defaultColumns: 2,
    bodyFont: '"Liberation Serif", Georgia, serif',
    headingFont: '"Liberation Sans", Arial, sans-serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#1c4d7a',
    citeColor: '#1c4d7a',
    titleAlign: 'left',
    titleSize: '17pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'springer-box',
    margins: { top: '18mm', right: '15mm', bottom: '19mm', left: '15mm' },
    fontSize1: '10pt',
    fontSize2: '8.7pt',
    lineHeight1: 1.42,
    lineHeight2: 1.32,
    columnGap: '6.5mm',
    headerText: (meta) => meta.journal || 'Frontiers',
    footerStyle: 'center-number',
  },
  plos: {
    family: 'plos',
    publisherLabel: 'PLOS',
    masthead: 'RESEARCH ARTICLE  ·  PLOS',
    defaultColumns: 1,
    bodyFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    headingFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    sansFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    accent: '#1f2937',
    citeColor: '#1d4ed8',
    titleAlign: 'left',
    titleSize: '17pt',
    titleWeight: 700,
    sectionNumberStyle: 'none',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'mdpi-rules',
    margins: { top: '19mm', right: '18mm', bottom: '20mm', left: '18mm' },
    fontSize1: '10pt',
    fontSize2: '8.6pt',
    lineHeight1: 1.45,
    lineHeight2: 1.34,
    columnGap: '6.5mm',
    headerText: (meta) => meta.journal || 'PLOS ONE',
    footerStyle: 'page-of-total',
  },
  koma: {
    family: 'koma',
    publisherLabel: 'KOMA-Script',
    masthead: '',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", Georgia, "Times New Roman", serif',
    headingFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    sansFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    accent: '#111111',
    citeColor: '#111111',
    titleAlign: 'center',
    titleSize: '17pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'article-centered',
    margins: { top: '24mm', right: '24mm', bottom: '26mm', left: '24mm' },
    fontSize1: '10.5pt',
    fontSize2: '9pt',
    lineHeight1: 1.45,
    lineHeight2: 1.32,
    columnGap: '7mm',
    headerText: () => '',
    footerStyle: 'center-number',
  },
  article: {
    family: 'article',
    publisherLabel: 'Standard LaTeX',
    masthead: '',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", "Computer Modern Serif", Georgia, "Times New Roman", serif',
    headingFont: '"Liberation Serif", "Computer Modern Serif", Georgia, "Times New Roman", serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#111111',
    citeColor: '#111111',
    titleAlign: 'center',
    titleSize: '16.5pt',
    titleWeight: 400,
    sectionNumberStyle: 'arabic',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'article-centered',
    margins: { top: '24mm', right: '24mm', bottom: '26mm', left: '24mm' },
    fontSize1: '10.5pt',
    fontSize2: '9pt',
    lineHeight1: 1.44,
    lineHeight2: 1.32,
    columnGap: '7mm',
    headerText: () => '',
    footerStyle: 'center-number',
  },
  acl: {
    family: 'acl',
    publisherLabel: 'ACL',
    masthead: '',
    defaultColumns: 2,
    bodyFont: '"Liberation Serif", "Times New Roman", Times, serif',
    headingFont: '"Liberation Serif", "Times New Roman", Times, serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#111111',
    citeColor: '#1a4c8c',
    titleAlign: 'center',
    titleSize: '15pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'article-centered',
    margins: { top: '25mm', right: '25mm', bottom: '25mm', left: '25mm' },
    fontSize1: '11pt',
    fontSize2: '10pt',
    lineHeight1: 1.38,
    lineHeight2: 1.26,
    columnGap: '6mm',
    headerText: () => '',
    footerStyle: 'center-number',
  },
  icml: {
    family: 'icml',
    publisherLabel: 'ICML 2026',
    masthead: '',
    defaultColumns: 2,
    bodyFont: '"Liberation Serif", "Times New Roman", Times, serif',
    headingFont: '"Liberation Serif", "Times New Roman", Times, serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#111111',
    citeColor: '#1a4c8c',
    titleAlign: 'center',
    titleSize: '14pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic-dot',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'article-centered',
    margins: { top: '25mm', right: '22mm', bottom: '25mm', left: '22mm' },
    fontSize1: '10pt',
    fontSize2: '9.5pt',
    lineHeight1: 1.36,
    lineHeight2: 1.26,
    columnGap: '6.3mm',
    headerText: (meta) => meta.shortTitle || '',
    footerStyle: 'center-number',
  },
  aastex: {
    family: 'aastex',
    publisherLabel: 'AAS (AASTeX v7)',
    masthead: '',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", "Times New Roman", Georgia, serif',
    headingFont: '"Liberation Serif", "Times New Roman", Georgia, serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#111111',
    citeColor: '#1a4c8c',
    titleAlign: 'center',
    titleSize: '15.5pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic-dot',
    sectionUpper: true,
    sectionCenter: true,
    abstractStyle: 'article-centered',
    margins: { top: '20mm', right: '18mm', bottom: '20mm', left: '18mm' },
    fontSize1: '10.5pt',
    fontSize2: '9pt',
    lineHeight1: 1.44,
    lineHeight2: 1.28,
    columnGap: '6mm',
    headerText: () => '',
    footerStyle: 'center-number',
  },
  medphys: {
    family: 'medphys',
    publisherLabel: 'Medical Physics (AAPM)',
    masthead: '',
    defaultColumns: 1,
    bodyFont: '"Liberation Serif", "Times New Roman", Georgia, serif',
    headingFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    sansFont: '"Liberation Sans", Arial, Helvetica, sans-serif',
    accent: '#111111',
    citeColor: '#1a4c8c',
    titleAlign: 'center',
    titleSize: '16pt',
    titleWeight: 700,
    sectionNumberStyle: 'roman',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'article-centered',
    margins: { top: '22mm', right: '22mm', bottom: '22mm', left: '22mm' },
    fontSize1: '11.5pt',
    fontSize2: '9.5pt',
    lineHeight1: 1.65,
    lineHeight2: 1.35,
    columnGap: '6.5mm',
    headerText: (meta) => meta.shortTitle || '',
    footerStyle: 'center-number',
  },
  usenix: {
    family: 'usenix',
    publisherLabel: 'USENIX',
    masthead: '',
    defaultColumns: 2,
    bodyFont: '"Liberation Serif", "Times New Roman", Times, serif',
    headingFont: '"Liberation Serif", "Times New Roman", Times, serif',
    sansFont: '"Liberation Sans", Arial, sans-serif',
    accent: '#111111',
    citeColor: '#111111',
    titleAlign: 'center',
    titleSize: '15pt',
    titleWeight: 700,
    sectionNumberStyle: 'arabic',
    sectionUpper: false,
    sectionCenter: false,
    abstractStyle: 'article-centered',
    margins: { top: '25mm', right: '19mm', bottom: '25mm', left: '19mm' },
    fontSize1: '10pt',
    fontSize2: '9.5pt',
    lineHeight1: 1.36,
    lineHeight2: 1.24,
    columnGap: '8.4mm',
    headerText: () => '',
    footerStyle: 'center-number',
  },
};

export function resolveTemplateProfile(sourceText, templateId = '', sourcePath = '') {
  const src = String(sourceText || '');
  const markerMatch = /^%\s*manuscript-template-id:\s*([A-Za-z0-9._-]+)\s*$/m.exec(src);
  const effectiveId = String(templateId || markerMatch?.[1] || '').trim();
  const id = effectiveId.toLowerCase();

  let knownTpl = effectiveId && sourcePath ? findTemplateById(sourcePath, effectiveId) : null;
  if (!knownTpl && id) {
    knownTpl = TEMPLATES.find((t) => t.id.toLowerCase() === id) || null;
  }

  const docClassMatch = /\\documentclass(?:\[[^\]]*\])?\s*\{([^{}]+)\}/.exec(src);
  let docClassName = knownTpl?.docclassName || (docClassMatch ? docClassMatch[1].trim() : '');

  // If no explicit template id, match any imported .zip template whose docclass matches this document
  if (!knownTpl && sourcePath && docClassName) {
    try {
      const listed = listTemplates(sourcePath);
      const all = Array.isArray(listed) ? listed : (listed?.templates || []);
      knownTpl = all.find((t) => t.origin === 'imported' && t.docclassName && t.docclassName.toLowerCase() === docClassName.toLowerCase()) || null;
    } catch {
      // ignore
    }
  }

  const mapIdToFamily = (val) => {
    if (!val) return '';
    if (val.startsWith('elsarticle') || val === 'cas-dc' || val === 'cas-sc' || val.includes('elsevier')) return 'elsevier';
    if (val.startsWith('ieee') || val.includes('ieeetran') || val.startsWith('rss-')) return 'ieee';
    if (val === 'llncs' || val.includes('lncs')) return 'llncs';
    if (val.startsWith('nature') || val === 'sn-nature') return 'nature';
    if (val.startsWith('sn-jnl') || val === 'svjour3' || val.includes('springer')) return 'springer';
    if (val.startsWith('acmart') || val.includes('acm') || val === 'pvldb') return 'acm';
    if (val.includes('mdpi')) return 'mdpi';
    if (val.startsWith('wiley')) return 'wiley';
    if (val.startsWith('medphys')) return 'medphys';
    if (val.startsWith('revtex') || val.includes('aps')) return 'aps';
    if (val.includes('achemso') || val === 'acs') return 'acs';
    if (val.startsWith('aastex')) return 'aastex';
    if (val.startsWith('acl-')) return 'acl';
    if (val.startsWith('icml-') || val.startsWith('uai-') || val.startsWith('colt-')) return 'icml';
    if (val.startsWith('usenix')) return 'usenix';
    if (val.includes('interact') || val.includes('taylor')) return 'taylor';
    if (val.includes('iopart') || val === 'iop') return 'iop';
    if (val.includes('sage')) return 'sage';
    if (val.includes('oup') || val.includes('oxford')) return 'oxford';
    if (val.includes('cup') || val.includes('cambridge')) return 'cambridge';
    if (val.includes('frontier')) return 'frontiers';
    if (val.includes('plos')) return 'plos';
    if (val.includes('scrartcl') || val.includes('koma')) return 'koma';
    if (val.startsWith('article')) return 'article';
    return '';
  };

  const lp = knownTpl?.layoutProfile || null;
  let family = lp?.baseFamily || mapIdToFamily(id) || mapIdToFamily(docClassName.toLowerCase());
  if (!family && docClassName.toLowerCase() === 'article') {
    if (/\\bibliographystyle\{(?:naturemag|sn-nature)\}/.test(src)) family = 'nature';
    else if (/\\bibliographystyle\{plos/.test(src)) family = 'plos';
    else if (/\\bibliographystyle\{medphy/.test(src)) family = 'medphys';
    else if (/\\usepackage(?:\[[^\]]*\])?\{acl\}/.test(src)) family = 'acl';
    else if (/\\usepackage(?:\[[^\]]*\])?\{icml2026\}/.test(src)) family = 'icml';
    else if (/\\usepackage(?:\[[^\]]*\])?\{usenix2019_v3\}/.test(src)) family = 'usenix';
  }
  if (docClassName.toLowerCase() === 'sn-jnl' && /sn-nature/i.test(src)) {
    family = 'nature';
  }

  const base = PUBLISHER_PROFILES[family] || PUBLISHER_PROFILES.article;
  const bibMatch = /\\bibliographystyle\s*\{([^{}]+)\}/.exec(src);
  const activeBib = String(knownTpl?.bibstyle || bibMatch?.[1] || '').toLowerCase();
  let citationStyle = knownTpl?.citationStyle || '';
  if (!citationStyle) {
    if (/harv|cas-model2|abbrvnat|aasjournal/.test(activeBib)) citationStyle = 'author-year';
    else if (/acl_natbib|icml|apa|plainnat/.test(activeBib) && (family === 'acl' || family === 'icml')) citationStyle = 'apa';
    else if (/num-names/.test(activeBib)) citationStyle = 'numbered-names';
    else if (/ieee/.test(activeBib) || family === 'ieee') citationStyle = 'ieee';
    else if (/acm/.test(activeBib) || family === 'acm') citationStyle = 'acm';
    else if (/plos/.test(activeBib) || family === 'plos') citationStyle = 'vancouver';
    else if (/achemso|sn-nature|naturemag|medphy/.test(activeBib) || family === 'nature' || family === 'acs' || family === 'medphys') citationStyle = 'superscript';
    else if (/mdpi/.test(activeBib) || family === 'mdpi') citationStyle = 'mdpi';
    else if (/sn-|splncs/.test(activeBib) || family === 'springer' || family === 'llncs') citationStyle = 'springer';
    else if (/wiley/.test(activeBib) || family === 'wiley') citationStyle = 'wiley';
    else if (/aps|aip/.test(activeBib) || family === 'aps') citationStyle = 'aps';
    else citationStyle = 'numbered';
  }

  const merged = {
    ...base,
    id: knownTpl?.id || effectiveId || base.family,
    label: knownTpl?.label || `${base.publisherLabel}${docClassName ? ` (${docClassName})` : ''}`,
    defaultColumns: /-2col$/i.test(id) ? 2 : /-1col$/i.test(id) ? 1 : (lp?.columns || knownTpl?.columns || base.defaultColumns),
    citationStyle,
    bibstyle: knownTpl?.bibstyle || bibMatch?.[1] || '',
    figPrefix: family === 'plos' ? 'Fig' : (family === 'ieee' || family === 'aps' || family === 'llncs') ? 'Fig.' : 'Figure',
    tabPrefix: family === 'ieee' || family === 'aps' ? 'TABLE' : 'Table',
  };

  // Apply full-document layout profile extracted from imported .zip/.cls/.tex templates
  if (lp) {
    if (lp.margins) merged.margins = { ...base.margins, ...lp.margins };
    if (lp.fontSize1) merged.fontSize1 = lp.fontSize1;
    if (lp.fontSize2) merged.fontSize2 = lp.fontSize2;
    if (lp.bodyFont) merged.bodyFont = lp.bodyFont;
    if (lp.headingFont) merged.headingFont = lp.headingFont;
    if (lp.sectionNumberStyle) merged.sectionNumberStyle = lp.sectionNumberStyle;
    if (typeof lp.sectionUpper === 'boolean') merged.sectionUpper = lp.sectionUpper;
    if (typeof lp.sectionCenter === 'boolean') merged.sectionCenter = lp.sectionCenter;
    if (lp.customHeader) {
      const hdr = lp.customHeader;
      merged.headerText = () => hdr;
    }
  }
  return merged;
}

const MATH_SYMBOLS = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ',
  pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ',
  phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ',
  Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  ell: 'ℓ', hbar: 'ℏ', Re: 'ℜ', Im: 'ℑ', wp: '℘', aleph: 'ℵ',
  cdot: '·', times: '×', div: '÷', ast: '∗', star: '⋆', circ: '∘', bullet: '•', oplus: '⊕', otimes: '⊗',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ll: '≪', gg: '≫', pm: '±', mp: '∓', infty: '∞',
  approx: '≈', sim: '∼', simeq: '≃', cong: '≅', ne: '≠', neq: '≠', equiv: '≡', propto: '∝',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
  cup: '∪', cap: '∩', setminus: '∖', emptyset: '∅', varnothing: '∅',
  forall: '∀', exists: '∃', neg: '¬', lnot: '¬', land: '∧', lor: '∨', wedge: '∧', vee: '∨',
  partial: '∂', nabla: '∇', sum: '∑', int: '∫', iint: '∬', iiint: '∭', oint: '∮', prod: '∏', coprod: '∐',
  to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐',
  Leftrightarrow: '⇔', mapsto: '↦',
  dots: '…', ldots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱',
  arg: 'arg', min: 'min', max: 'max', sup: 'sup', inf: 'inf', lim: 'lim',
  log: 'log', ln: 'ln', exp: 'exp', sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot',
  det: 'det', dim: 'dim', deg: 'deg', gcd: 'gcd', ker: 'ker', Pr: 'Pr',
  quad: '\u2001', qquad: '\u2001\u2001', ',': '\u2009', ';': '\u2005', ':': '\u2005', '!': '', ' ': '\u00a0',
  '{': '{', '}': '}', '%': '%', '&': '&', '_': '_', '#': '#', '$': '$',
};

export function renderMathHtml(input) {
  let source = String(input || '').trim();
  const ensure = /^\\ensuremath\{([\s\S]*)\}$/.exec(source);
  if (ensure) source = ensure[1].trim();
  source = source
    .replace(/^\$\$|^\$|^\\\[|^\\\(|\\\]$|\\\)$|\$\$?$/g, '')
    .replace(/\\label\{[^{}]*\}/g, '')
    .replace(/\\(?:nonumber|notag)\b/g, '')
    .replace(/\\tag\*?\{[^{}]*\}/g, '')
    .replace(/(^|[^\\])&/g, '$1 ')
    .trim();

  let i = 0;

  function parseGroup() {
    while (source[i] === ' ' && source[i + 1] === '{') i++;
    if (source[i] !== '{') return parseItem();
    i++;
    let out = '';
    while (i < source.length && source[i] !== '}') {
      out += parseItem();
    }
    if (source[i] === '}') i++;
    return out;
  }

  function parseAtom() {
    if (i >= source.length) return '';
    if (source[i] === '_' || source[i] === '^') return '';
    if (source[i] === '{') return parseGroup();
    if (source[i] === '\\') {
      const cmd = /^\\([A-Za-z]+|.)/.exec(source.slice(i));
      const name = cmd ? cmd[1] : '';
      i += cmd ? cmd[0].length : 1;
      if (/^(?:displaystyle|textstyle|scriptstyle|scriptscriptstyle|limits|nolimits)$/.test(name)) return '';
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const num = parseGroup();
        const den = parseGroup();
        return `<span class="m-frac"><span class="m-num">${num}</span><span class="m-den">${den}</span></span>`;
      }
      if (name === 'sqrt') {
        if (source[i] === '[') {
          const closeB = source.indexOf(']', i + 1);
          if (closeB > i) i = closeB + 1;
        }
        return `<span class="m-sqrt">√<span class="m-rad">${parseGroup()}</span></span>`;
      }
      if (name === 'bar' || name === 'overline') return `<span class="m-bar">${parseGroup()}</span>`;
      if (name === 'hat' || name === 'widehat') return `${parseGroup()}\u0302`;
      if (name === 'tilde' || name === 'widetilde') return `${parseGroup()}\u0303`;
      if (name === 'mathcal' || name === 'mathscr') return `<span class="m-cal">${parseGroup()}</span>`;
      if (name === 'mathbf' || name === 'boldsymbol' || name === 'bm') return `<strong>${parseGroup()}</strong>`;
      if (name === 'mathbb') return `<span class="m-bb">${parseGroup()}</span>`;
      if (/^(?:mathrm|text|textrm|textsf|operatorname)$/.test(name)) return `<span class="m-rm">${parseGroup()}</span>`;
      if (/^(?:mathit|emph|textit|ensuremath)$/.test(name)) return parseGroup();
      if (/^(?:left|right|big|Big|bigg|Bigg|bigl|bigr|Bigl|Bigr)$/.test(name)) {
        while (source[i] === ' ') i++;
        let delim = source[i] || '';
        if (delim === '\\') {
          const next = /^\\([{}.|])/.exec(source.slice(i));
          delim = next ? next[1] : '';
          i += next ? next[0].length : 1;
        } else if (delim) {
          i++;
        }
        return delim === '.' ? '' : escapeHtml(delim);
      }
      if (Object.prototype.hasOwnProperty.call(MATH_SYMBOLS, name)) {
        return escapeHtml(MATH_SYMBOLS[name]);
      }
      return name.length === 1 ? escapeHtml(name) : '';
    }
    const ch = source[i++];
    if (ch === '~') return '\u00a0';
    return escapeHtml(ch);
  }

  function parseItem() {
    let html = parseAtom();
    while (source[i] === '_' || source[i] === '^') {
      const below = source[i++] === '_';
      const script = parseGroup();
      html = `${html}<${below ? 'sub' : 'sup'}>${script}</${below ? 'sub' : 'sup'}>`;
    }
    return html;
  }

  let result = '';
  while (i < source.length) {
    result += parseItem();
  }
  return result;
}

export function validateLatexSource(source) {
  const src = String(source || '');
  const warnings = [];
  if (!/\\begin\{document\}/.test(src)) {
    warnings.push('Kein \\begin{document} gefunden (Dokument wird direkt gerendert).');
  }
  const envStack = [];
  const lines = src.split('\n');
  for (let lineNo = 0; lineNo < lines.length; lineNo++) {
    const clean = lines[lineNo].replace(/(^|[^\\])%.*$/, '$1');
    for (const m of clean.matchAll(/\\(begin|end)\{([^{}]+)\}/g)) {
      const kind = m[1];
      const name = m[2].trim();
      if (kind === 'begin') {
        envStack.push({ name, line: lineNo + 1 });
      } else {
        const last = envStack[envStack.length - 1];
        if (last && last.name === name) {
          envStack.pop();
        } else {
          warnings.push(`Zeile ${lineNo + 1}: \\end{${name}} passt nicht zur offenen Umgebung${last ? ` \\begin{${last.name}}` : ''}.`);
        }
      }
    }
  }
  if (envStack.length) {
    const top = envStack[envStack.length - 1];
    warnings.push(`Zeile ${top.line}: Umgebung \\begin{${top.name}} wurde nicht geschlossen.`);
  }
  return { ok: warnings.length === 0, warnings };
}

export function sanitizeRenderedText(text) {
  return decodeLatexAccents(String(text || ''))
    .replace(/\\DocumentMetadata\{[\s\S]*?\}/g, '')
    .replace(/\\IEEEPARstart\{([^{}]*)\}\{([^{}]*)\}/g, '$1$2')
    .replace(/\\captionv\{[^{}]*\}\{[^{}]*\}\{([^{}]*)\}/g, '$1')
    .replace(/\\uat\{([^{}]*)\}\{[^{}]*\}/g, '$1')
    .replace(/\\(?:printcredits|printAffiliationsAndNotice|linenumbers|nolinenumbers|maketitle|backmatter|frontmatter|vldbtopmatter)\b(?:\{[^{}]*\})?/g, '')
    .replace(/\\(?:begingroup|endgroup|noindent|centering|raggedright|raggedleft|smallskip|medskip|bigskip|newpage|clearpage|pagebreak|protect|relax)\b/g, '')
    .replace(/\\(?:label|index|vspace|hspace|pagestyle|thispagestyle|credit|orcidID)\*?\{[^{}]*\}/g, '')
    .replace(/\\(?:renewcommand|newcommand|providecommand)\*?\{[^{}]*\}(?:\[[^\]]*\])*\{[^{}]*\}/g, '')
    .replace(/\\ensuremath\{([^{}]*)\}/g, '$1')
    .replace(/\\,/g, '\u2009')
    .replace(/\\([;:])/g, '\u2005')
    .replace(/\\!/g, '')
    .replace(/\\([%&_#$~{}])/g, '$1')
    .replace(/~/g, '\u00a0')
    .replace(/---/g, '—')
    .replace(/--/g, '–');
}

function safeCssColor(rawColor, fallback = '#141414') {
  const c = String(rawColor || '').trim();
  if (/^[0-9a-f]{6}$/i.test(c)) return `#${c}`;
  if (/^#[0-9a-f]{3,8}$/i.test(c)) return c;
  if (/^[a-z]{3,20}$/i.test(c)) return c;
  return fallback;
}

function extractFirstSurname(authorStr = '') {
  const clean = sanitizeRenderedText(authorStr).trim();
  if (!clean) return 'Anon.';
  const first = clean.split(/\s+and\s+|;\s*/i)[0].trim();
  if (first.includes(',')) return first.split(',')[0].trim();
  const parts = first.split(/\s+/).filter(Boolean);
  return parts[parts.length - 1] || first;
}

function countAuthors(authorStr = '') {
  const clean = sanitizeRenderedText(authorStr).trim();
  if (!clean) return 0;
  return clean.split(/\s+and\s+|;\s*/i).filter((p) => p.trim()).length;
}

function formatAuthorShortCite(ref, key) {
  if (!ref) return key;
  const surname = extractFirstSurname(ref.author || ref.creator || '');
  const n = countAuthors(ref.author || ref.creator || '');
  const year = sanitizeRenderedText(ref.year || ref.date || '').replace(/[^0-9a-z]/gi, '').slice(0, 5) || 'n.d.';
  if (n > 2) return `${surname} et al., ${year}`;
  if (n === 2) {
    const second = extractFirstSurname((ref.author || ref.creator || '').split(/\s+and\s+|;\s*/i)[1] || '');
    return `${surname} & ${second}, ${year}`;
  }
  return `${surname}, ${year}`;
}

function formatInTextCitation(raw, display, profile, refByKey, numberMap) {
  const cmdM = /^\\([A-Za-z]*cite[A-Za-z]*)\*?(?:\s*\[[^\]]*\])*\s*\{([^{}]+)\}$/.exec(raw);
  if (!cmdM) return `<span class="pdf-cite">${escapeHtml(display)}</span>`;
  const cmd = cmdM[1].toLowerCase();
  const keys = cmdM[2].split(',').map((k) => k.trim()).filter(Boolean);
  const style = profile?.citationStyle || 'numbered';

  if (style === 'superscript') {
    const nums = keys.map((k) => numberMap.get(k) || '?').join(',');
    return `<sup class="pdf-cite pdf-cite-super">${escapeHtml(nums)}</sup>`;
  }
  if (style === 'author-year' || style === 'apa') {
    const isTextual = cmd === 'citet' || cmd === 'textcite';
    const parts = keys.map((k) => {
      const r = refByKey.get(k);
      if (!r) return k;
      const surname = extractFirstSurname(r.author || r.creator || '');
      const n = countAuthors(r.author || r.creator || '');
      const year = sanitizeRenderedText(r.year || r.date || '').replace(/[^0-9a-z]/gi, '').slice(0, 5) || 'n.d.';
      const who = n > 2 ? `${surname} et al.` : n === 2 ? `${surname} & ${extractFirstSurname((r.author || '').split(/\s+and\s+|;\s*/i)[1] || '')}` : surname;
      return isTextual ? `${who} (${year})` : `${who}, ${year}`;
    });
    const txt = isTextual ? parts.join('; ') : `(${parts.join('; ')})`;
    return `<span class="pdf-cite">${escapeHtml(txt)}</span>`;
  }
  if (style === 'numbered-names') {
    const isTextual = cmd === 'citet' || cmd === 'textcite';
    if (isTextual) {
      const parts = keys.map((k) => {
        const r = refByKey.get(k);
        const num = numberMap.get(k) || '?';
        const surname = r ? extractFirstSurname(r.author || r.creator || '') : k;
        const n = r ? countAuthors(r.author || r.creator || '') : 1;
        return `${surname}${n > 2 ? ' et al.' : ''} [${num}]`;
      });
      return `<span class="pdf-cite">${escapeHtml(parts.join(', '))}</span>`;
    }
    const nums = keys.map((k) => numberMap.get(k) || '?').join(', ');
    return `<span class="pdf-cite">[${escapeHtml(nums)}]</span>`;
  }
  const nums = keys.map((k) => numberMap.get(k) || '?').join(', ');
  return `<span class="pdf-cite">[${escapeHtml(nums)}]</span>`;
}

function renderRunHtml(run, ctx = null) {
  const [, raw, display] = run;
  if (!raw && !display) return '';
  if (/^\\(?:[A-Za-z]*cite[A-Za-z]*)\*?(?:\s*\[[^\]]*\])*\s*\{([^{}]+)\}$/.test(raw)) {
    if (ctx) return formatInTextCitation(raw, display, ctx.profile, ctx.refByKey, ctx.numberMap);
    return `<span class="pdf-cite">${escapeHtml(display)}</span>`;
  }
  if (/^\\(?:eq|auto|page|[cC])?ref\*?(?:\[[^\]]*\])?\{/.test(raw)) {
    return `<span class="pdf-ref">${escapeHtml(display)}</span>`;
  }
  if (/^(?:\$|\\\(|\\\[|\\ensuremath\{)/.test(raw)) {
    return `<span class="word-math">${renderMathHtml(raw)}</span>`;
  }
  const hrefMatch = /^\\href\{([^{}]*)\}\{([^{}]*)\}$/.exec(raw);
  if (hrefMatch) {
    const url = hrefMatch[1].trim();
    const safeUrl = /^(?:https?:|mailto:|#)/i.test(url) ? url : '#';
    return `<a class="pdf-link" href="${escapeHtml(safeUrl)}">${escapeHtml(sanitizeRenderedText(display))}</a>`;
  }
  const textColorMatch = /^\\textcolor(?:\[HTML\])?\{([^{}]*)\}\{([^{}]*)\}$/.exec(raw);
  if (textColorMatch) {
    return `<span style="color:${escapeHtml(safeCssColor(textColorMatch[1]))}">${escapeHtml(sanitizeRenderedText(display))}</span>`;
  }
  const colorBoxMatch = /^\\colorbox(?:\[HTML\])?\{([^{}]*)\}\{([^{}]*)\}$/.exec(raw);
  if (colorBoxMatch) {
    return `<mark style="background:${escapeHtml(safeCssColor(colorBoxMatch[1], '#fff380'))};padding:0 1.5pt;border-radius:1pt">${escapeHtml(sanitizeRenderedText(display))}</mark>`;
  }
  const styleMatch = /^\\(textbf|textit|emph|underline|sout|hl|textsubscript|textsuperscript|texttt|textsc)\{([^{}$\\]*)\}$/.exec(raw);
  if (styleMatch) {
    const inner = escapeHtml(sanitizeRenderedText(display));
    const cmd = styleMatch[1];
    if (cmd === 'textbf') return `<strong>${inner}</strong>`;
    if (cmd === 'textit' || cmd === 'emph') return `<em>${inner}</em>`;
    if (cmd === 'underline') return `<u>${inner}</u>`;
    if (cmd === 'sout') return `<s>${inner}</s>`;
    if (cmd === 'hl') return `<mark style="background:#fff380;padding:0 1.5pt">${inner}</mark>`;
    if (cmd === 'textsubscript') return `<sub>${inner}</sub>`;
    if (cmd === 'textsuperscript') return `<sup>${inner}</sup>`;
    if (cmd === 'texttt') return `<code>${inner}</code>`;
    if (cmd === 'textsc') return `<span class="sc">${inner}</span>`;
  }
  return escapeHtml(sanitizeRenderedText(display));
}

function inlineFigureImages(html, sourcePath, resolveFigureFile) {
  if (!resolveFigureFile) return html;
  return html.replace(/src="\/project\/image\?name=([^"]+)"/g, (full, encodedName) => {
    try {
      const name = decodeURIComponent(encodedName);
      const file = resolveFigureFile(sourcePath, name);
      if (!file || !fs.existsSync(file)) return full;
      const ext = path.extname(file).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : '';
      if (!mime) return full;
      const b64 = fs.readFileSync(file).toString('base64');
      return `src="data:${mime};base64,${b64}"`;
    } catch {
      return full;
    }
  });
}

function addNumberedCaption(html, kind, number, profile) {
  const isIeee = profile.family === 'ieee' || profile.family === 'aps';
  const isPlos = profile.family === 'plos';
  const label = kind === 'table'
    ? (isIeee ? `TABLE ${toRoman(number)}. ` : `Table ${number}. `)
    : (isPlos ? `Fig ${number}. ` : isIeee ? `Fig. ${number}. ` : `Figure ${number}. `);
  if (kind === 'table') {
    if (/<caption>/.test(html)) {
      return html.replace(/<caption>/, `<caption><strong>${label}</strong>`);
    }
    return html;
  }
  if (/<figcaption>/.test(html)) {
    return html.replace(/<figcaption>/, `<figcaption><strong>${label}</strong>`);
  }
  return html;
}

function renderDisplayEquationHtml(block, eqNumber) {
  const raw = String(block.sourceText || '');
  const body = raw
    .replace(/^\\begin\{[^}]+\}(?:\[[^\]]*\])?/, '')
    .replace(/\\end\{[^}]+\}$/, '')
    .replace(/\\label\{[^{}]*\}/g, '')
    .replace(/\\(?:nonumber|notag)\b/g, '')
    .trim();
  const lines = body.split(/\\\\(?:\s*\[[^\]]*\])?/).map((l) => l.trim()).filter(Boolean);
  const mathInner = lines.length > 1
    ? lines.map((l) => `<span class="eq-line">${renderMathHtml(l)}</span>`).join('')
    : renderMathHtml(lines[0] || body);
  const numTag = eqNumber ? `<span class="eq-num">(${eqNumber})</span>` : '';
  return `<div class="pdf-equation"><span class="word-math">${mathInner}</span>${numTag}</div>`;
}

function buildCitationIndex(sourceText, references = [], profile = PUBLISHER_PROFILES.article) {
  const refByKey = new Map((Array.isArray(references) ? references : []).map((r) => [String(r.bibkey || '').trim(), r]));
  const orderedKeys = [];
  const seen = new Set();
  for (const m of String(sourceText || '').matchAll(/\\(?:[A-Za-z]*cite[A-Za-z]*)\*?(?:\s*\[[^\]]*\])*\s*\{([^{}]+)\}/g)) {
    for (const k of m[1].split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!seen.has(k) && refByKey.has(k)) {
        seen.add(k);
        orderedKeys.push(k);
      }
    }
  }
  const style = profile?.citationStyle || 'numbered';
  if (style === 'author-year' || style === 'apa' || style === 'acm') {
    orderedKeys.sort((a, b) => {
      const ra = refByKey.get(a);
      const rb = refByKey.get(b);
      const sa = extractFirstSurname(ra?.author || ra?.creator || a).toLowerCase();
      const sb = extractFirstSurname(rb?.author || rb?.creator || b).toLowerCase();
      if (sa !== sb) return sa.localeCompare(sb);
      return String(ra?.year || '').localeCompare(String(rb?.year || ''));
    });
  }
  const numberMap = new Map();
  orderedKeys.forEach((k, idx) => numberMap.set(k, String(idx + 1)));
  return { refByKey, orderedKeys, numberMap };
}

function buildReferencesSectionHtml(sourceText, citations = {}, references = [], profile = PUBLISHER_PROFILES.article, citeIdx = null) {
  if (!Array.isArray(references) || !references.length) return '';
  const { refByKey, orderedKeys, numberMap } = citeIdx || buildCitationIndex(sourceText, references, profile);
  if (!orderedKeys.length) return '';
  const style = profile?.citationStyle || 'numbered';

  const items = orderedKeys.map((key, idx) => {
    const r = refByKey.get(key);
    const num = numberMap.get(key) || citations[key] || String(idx + 1);
    const author = escapeHtml(sanitizeRenderedText(r.author || r.creator || ''));
    const title = escapeHtml(sanitizeRenderedText(r.title || key));
    const venue = escapeHtml(sanitizeRenderedText(r.venue || r.journal || ''));
    const year = escapeHtml(sanitizeRenderedText(r.year || r.date || ''));
    const doiClean = String(r.doi || '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim();
    const doiUrl = doiClean ? ` https://doi.org/${escapeHtml(doiClean)}` : '';

    if (style === 'author-year' || style === 'apa') {
      const parts = [
        author ? `${author}` : '',
        year ? `(${year}).` : '',
        `${title}.`,
        venue ? `<em>${venue}</em>.` : '',
      ].filter(Boolean).join(' ');
      return `<li class="ref-hanging">${parts}${doiUrl}</li>`;
    }
    if (style === 'ieee') {
      const ieeeBody = [
        author ? `${author},` : '',
        `“${title},”`,
        venue ? `<em>${venue}</em>,` : '',
        year ? `${year}.` : '',
        doiClean ? `doi: ${escapeHtml(doiClean)}.` : '',
      ].filter(Boolean).join(' ');
      return `<li><span class="ref-num">[${escapeHtml(num)}]</span> ${ieeeBody}</li>`;
    }
    if (style === 'acm') {
      const acmBody = [
        author ? `${author}.` : '',
        year ? `${year}.` : '',
        `${title}.`,
        venue ? `<em>${venue}</em>.` : '',
      ].filter(Boolean).join(' ');
      return `<li><span class="ref-num">[${escapeHtml(num)}]</span> ${acmBody}${doiUrl}</li>`;
    }
    if (style === 'vancouver') {
      const vanBody = [
        author ? `${author}.` : '',
        `${title}.`,
        venue ? `${venue}.` : '',
        year ? `${year}.` : '',
        doiClean ? `doi:${escapeHtml(doiClean)}` : '',
      ].filter(Boolean).join(' ');
      return `<li><span class="ref-num">${escapeHtml(num)}.</span> ${vanBody}</li>`;
    }
    if (style === 'mdpi') {
      const mdpiBody = [
        author ? `${author}.` : '',
        `${title}.`,
        venue ? `<em>${venue}</em>` : '',
        year ? `<strong>${year}</strong>.` : '',
      ].filter(Boolean).join(' ');
      return `<li><span class="ref-num">${escapeHtml(num)}.</span> ${mdpiBody}${doiUrl}</li>`;
    }
    if (style === 'superscript' || style === 'wiley') {
      const supBody = [
        author ? `${author}.` : '',
        `${title}.`,
        venue ? `<em>${venue}</em>` : '',
        year ? `(${year}).` : '',
      ].filter(Boolean).join(' ');
      return `<li><span class="ref-num">${escapeHtml(num)}.</span> ${supBody}${doiUrl}</li>`;
    }
    if (style === 'springer') {
      const spBody = [
        author ? `${author}:` : '',
        `${title}.`,
        venue ? `<em>${venue}</em>` : '',
        year ? `(${year}).` : '',
      ].filter(Boolean).join(' ');
      return `<li><span class="ref-num">[${escapeHtml(num)}]</span> ${spBody}${doiUrl}</li>`;
    }
    // Elsevier elsarticle-num / numbered-names / APS / standard numbered
    const stdBody = [
      author ? `${author},` : '',
      `${title},`,
      venue ? `<em>${venue}</em>` : '',
      year ? `(${year}).` : '',
    ].filter(Boolean).join(' ');
    return `<li><span class="ref-num">[${escapeHtml(num)}]</span> ${stdBody}${doiUrl}</li>`;
  });
  const heading = profile.sectionUpper ? 'REFERENCES' : 'References';
  return `<section class="pdf-references ref-style-${escapeHtml(style)}"><h2>${heading}</h2><ol>${items.join('')}</ol></section>`;
}

function formatHeadingPrefix(profile, blockKind, counters) {
  const style = profile.sectionNumberStyle;
  if (style === 'none') return '';
  if (style === 'roman') {
    if (blockKind === 'section') return `${toRoman(counters[0])}. `;
    if (blockKind === 'subsection') return `${toAlpha(counters[1])}. `;
    if (blockKind === 'subsubsection') return `${counters[2]}) `;
    return '';
  }
  if (style === 'wiley-pipe') {
    if (blockKind === 'section') return `${counters[0]} | `;
    if (blockKind === 'subsection') return `${counters[0]}.${counters[1]} | `;
    return `${counters[0]}.${counters[1]}.${counters[2]} `;
  }
  if (style === 'arabic-dot') {
    if (blockKind === 'section') return `${counters[0]}. `;
    if (blockKind === 'subsection') return `${counters[0]}.${counters[1]}. `;
    if (blockKind === 'subsubsection') return `${counters[0]}.${counters[1]}.${counters[2]}. `;
    return '';
  }
  // default 'arabic'
  if (blockKind === 'section') return `${counters[0]} `;
  if (blockKind === 'subsection') return `${counters[0]}.${counters[1]} `;
  if (blockKind === 'subsubsection') return `${counters[0]}.${counters[1]}.${counters[2]} `;
  return '';
}

function stripFrontJournalBanner(frontHtml) {
  return String(frontHtml || '').replace(/<div class="fm-journal">[\s\S]*?<\/div>/i, '').trim();
}

function extractJournalName(sourceText) {
  const m = /\\journal\{([^{}]+)\}/.exec(String(sourceText || ''));
  return m ? sanitizeRenderedText(m[1]).trim() : '';
}

export function buildTypesetFragment(sourcePath, sourceText, {
  columns,
  template = '',
  citations = {},
  references = [],
  inlineImages = false,
  interactiveFloats = false,
  resolveFigureFile = null,
} = {}) {
  const profile = resolveTemplateProfile(sourceText, template, sourcePath);
  const cols = Number(columns) === 2
    ? 2
    : Number(columns) === 1
      ? 1
      : (template ? profile.defaultColumns : detectDocumentColumns(sourceText));
  const cacheKey = crypto
    .createHash('sha1')
    .update(`${sourcePath || ''}|${profile.id}|${cols}|${inlineImages ? 1 : 0}|${interactiveFloats ? 1 : 0}|${references.length}|${sourceText || ''}`)
    .digest('hex');
  if (FRAGMENT_CACHE.has(cacheKey)) {
    return FRAGMENT_CACHE.get(cacheKey);
  }
  const citeIdx = buildCitationIndex(sourceText, references, profile);
  const runCtx = { profile, refByKey: citeIdx.refByKey, numberMap: citeIdx.numberMap };
  const renderRun = (r) => renderRunHtml(r, runCtx);
  const blocks = browserBlocks(sourceText, citations);
  const rawJournalName = extractJournalName(sourceText);
  const journalName = profile.family !== 'elsevier' && /^applied energy$/i.test(rawJournalName) ? '' : rawJournalName;

  let titleHtml = '';
  let plainTitle = '';
  let frontHtml = '';
  let abstractParas = [];
  let keywordsText = '';
  let inAbstract = false;
  const bodyParts = [];

  const counters = [0, 0, 0, 0];
  const levelOf = { section: 0, subsection: 1, subsubsection: 2, paragraph: 3 };
  let figNo = 0;
  let tabNo = 0;
  let eqNo = 0;
  let listOpen = '';

  const parseFigureSize = (src = '') => {
    const m = /\\includegraphics(?:\[([^\]]*)\])?/.exec(src);
    const opts = m?.[1] || '';
    const wM = /width\s*=\s*([0-9.]+)\s*\\(?:line|text|column)width/i.exec(opts);
    const hM = /height\s*=\s*([0-9.]+)\s*cm/i.exec(opts);
    return {
      widthPct: wM ? Math.max(15, Math.min(100, Math.round(Number(wM[1]) * 100))) : 100,
      heightCm: hM ? Math.max(2, Math.min(24, Number(hM[1]))) : 0,
    };
  };

  const parseTableSize = (src = '') => {
    const metaM = /%\s*manuscript-table-size:\s*([^\r\n]+)/i.exec(src);
    const meta = metaM?.[1] || '';
    const wMeta = /\bwidth=(\d{2,3})\b/.exec(meta);
    const wResize = /\\resizebox\{([0-9.]+)\\(?:line|text|column)width\}/.exec(src);
    const fontMeta = /\bfont=(normalsize|small|footnotesize|scriptsize)\b/.exec(meta);
    const fontCmd = /\\(normalsize|small|footnotesize|scriptsize)\b/.exec(src);
    const stretchMeta = /\bstretch=([0-9.]+)\b/.exec(meta);
    const stretchCmd = /\\renewcommand\{\\arraystretch\}\{([0-9.]+)\}/.exec(src);
    return {
      widthPct: wMeta ? Math.max(40, Math.min(100, Number(wMeta[1]))) : wResize ? Math.max(40, Math.min(100, Math.round(Number(wResize[1]) * 100))) : 100,
      fontSize: fontMeta?.[1] || fontCmd?.[1] || 'normalsize',
      stretch: stretchMeta ? Number(stretchMeta[1]) : stretchCmd ? Number(stretchCmd[1]) : 1.15,
    };
  };

  const renderFloatBar = (kind, num, isStarred, pos = 't') => {
    if (!interactiveFloats) return '';
    const label = kind === 'table' ? `Tabelle ${num}` : `Abbildung ${num}`;
    const spanControls =
      `<span class="pdf-float-seg" role="group" aria-label="Spaltenbreite">` +
      `<button type="button" data-set-span="1" aria-pressed="${!isStarred}" title="1-spaltig platzieren">1-spaltig</button>` +
      `<button type="button" data-set-span="2" aria-pressed="${isStarred}" title="2-spaltig (volle Breite)">2-spaltig</button>` +
      `</span>`;
    const posControls =
      `<span class="pdf-float-seg" role="group" aria-label="Platzierung">` +
      `<button type="button" data-set-pos="t" aria-pressed="${pos !== 'b'}" title="Oben platzieren ([t])">Oben</button>` +
      `<button type="button" data-set-pos="b" aria-pressed="${pos === 'b'}" title="Unten platzieren ([b])">Unten</button>` +
      `</span>`;
    return `<div class="pdf-float-bar" data-float-kind="${kind}" data-float-num="${num}">` +
      `<span class="pdf-float-label">${label}</span>` +
      `<span class="pdf-float-actions">${spanControls}${posControls}</span>` +
      `</div>`;
  };

  const closeList = () => {
    if (listOpen) {
      bodyParts.push(`</${listOpen}>`);
      listOpen = '';
    }
  };

  for (const block of blocks) {
    if (block.kind !== 'item') closeList();

    if (block.kind === 'title') {
      inAbstract = false;
      plainTitle = (block.runs || []).map((r) => sanitizeRenderedText(r[2] || '')).join('').trim();
      titleHtml = `<h1 class="pdf-title">${(block.runs || []).map(renderRun).join('')}</h1>`;
      continue;
    }
    if (block.kind === 'object' && block.objectType === 'frontmatter') {
      inAbstract = false;
      frontHtml = stripFrontJournalBanner(block.html || '');
      continue;
    }
    if (block.kind === 'label') {
      const lbl = String(block.label || '').trim();
      if (/^abstract$/i.test(lbl)) {
        inAbstract = true;
      } else {
        inAbstract = false;
      }
      continue;
    }
    if (block.kind === 'abstract') {
      const inner = (block.runs || []).map(renderRun).join('').trim();
      if (inner) abstractParas.push(inner);
      continue;
    }
    if (block.kind === 'keyword') {
      inAbstract = false;
      const inner = (block.runs || []).map(renderRun).join('').trim();
      if (inner) keywordsText = inner;
      continue;
    }
    if (block.kind === 'section' || block.kind === 'subsection' || block.kind === 'subsubsection' || block.kind === 'paragraph') {
      inAbstract = false;
      const lvl = levelOf[block.kind];
      let numPrefix = '';
      if (!block.unnumbered) {
        counters[lvl] += 1;
        for (let k = lvl + 1; k < 4; k++) counters[k] = 0;
        numPrefix = formatHeadingPrefix(profile, block.kind, counters);
      }
      const tag = block.kind === 'section' ? 'h2' : block.kind === 'subsection' ? 'h3' : 'h4';
      const inner = (block.runs || []).map(renderRun).join('').trim();
      if (inner) bodyParts.push(`<${tag}>${escapeHtml(numPrefix)}${inner}</${tag}>`);
      continue;
    }
    if (block.kind === 'item') {
      inAbstract = false;
      const listTag = block.list === 'number' || block.list === 'letter' ? 'ol' : 'ul';
      if (listOpen !== listTag) {
        closeList();
        bodyParts.push(`<${listTag} class="pdf-list">`);
        listOpen = listTag;
      }
      const inner = (block.runs || []).map(renderRun).join('').trim();
      if (inner) bodyParts.push(`<li>${inner}</li>`);
      continue;
    }
    if (block.kind === 'object') {
      inAbstract = false;
      const oType = block.objectType || '';
      const floatHead = /\\begin\{(?:table|figure)(\*?)\}(?:\[([^\]]*)\])?/.exec(block.sourceText || '');
      const isStarredFloat = Boolean(floatHead && floatHead[1] === '*');
      const rawPos = String(floatHead?.[2] || '');
      const floatPos = /b/i.test(rawPos) && !/t/i.test(rawPos) ? 'b' : 't';
      const posClass = cols === 2 ? (floatPos === 'b' ? ' float-bottom' : ' float-top') : '';
      if (oType === 'table' && block.html) {
        tabNo += 1;
        const tSize = parseTableSize(block.sourceText || '');
        const fontPtMap = { normalsize: '100%', small: '90%', footnotesize: '82%', scriptsize: '74%' };
        const tCss = `width:${tSize.widthPct}%;margin-left:auto;margin-right:auto;font-size:${fontPtMap[tSize.fontSize] || '100%'};--pdf-tab-pad:${Math.max(2, Math.round((tSize.stretch || 1.15) * 4))}px;`;
        const numbered = addNumberedCaption(block.html, 'table', tabNo, profile);
        const tabResizeHandle = interactiveFloats
          ? `<button type="button" class="pdf-fig-resize-handle" data-float-kind="table" data-float-num="${tabNo}" data-width-pct="${tSize.widthPct}" title="Untere rechte Ecke ziehen, um die Tabellengröße im PDF anzupassen" aria-label="Tabelle ${tabNo} skalieren"></button>`
          : '';
        bodyParts.push(
          `<div class="pdf-table${isStarredFloat ? ' span-all' : ''}${posClass}" data-float-kind="table" data-float-num="${tabNo}" data-float-span="${isStarredFloat ? 2 : 1}" data-float-pos="${floatPos}" style="${tCss}">${renderFloatBar('table', tabNo, isStarredFloat, floatPos)}<div class="pdf-fig-frame pdf-tab-frame">${numbered}${tabResizeHandle}</div></div>`
        );
        continue;
      }
      if (oType === 'figure' && block.html) {
        figNo += 1;
        const fSize = parseFigureSize(block.sourceText || '');
        let figHtml = addNumberedCaption(block.html, 'figure', figNo, profile);
        if (inlineImages) figHtml = inlineFigureImages(figHtml, sourcePath, resolveFigureFile);
        const fStyle = `--pdf-fig-w:${fSize.widthPct}%;${fSize.heightCm ? `--pdf-fig-h:${fSize.heightCm}cm;` : ''}`;
        const resizeHandle = interactiveFloats
          ? `<button type="button" class="pdf-fig-resize-handle" data-float-kind="figure" data-float-num="${figNo}" data-width-pct="${fSize.widthPct}" title="Untere rechte Ecke ziehen, um die Abbildungsgröße im PDF anzupassen" aria-label="Abbildung ${figNo} skalieren"></button>`
          : '';
        bodyParts.push(
          `<div class="pdf-figure${isStarredFloat ? ' span-all' : ''}${posClass}" data-float-kind="figure" data-float-num="${figNo}" data-float-span="${isStarredFloat ? 2 : 1}" data-float-pos="${floatPos}" style="${fStyle}">${renderFloatBar('figure', figNo, isStarredFloat, floatPos)}<div class="pdf-fig-frame">${figHtml}${resizeHandle}</div></div>`
        );
        continue;
      }
      if (/^(?:equation|align|flalign|gather|multline)\*?$/.test(oType)) {
        const starred = /\\begin\{[a-z]+\*\}/.test(block.sourceText || '');
        const num = starred ? 0 : ++eqNo;
        bodyParts.push(renderDisplayEquationHtml(block, num));
        continue;
      }
      if (oType === 'toc' && Array.isArray(block.contents)) {
        const depthMatch = /\\setcounter\{tocdepth\}\{(\d+)\}/.exec(sourceText);
        const tocDepth = Math.min(3, Math.max(1, depthMatch ? Number(depthMatch[1]) : 3));
        const rank = { section: 1, subsection: 2, subsubsection: 3, paragraph: 4 };
        let s = 0; let sub = 0; let subsub = 0;
        const rows = [];
        for (const h of block.contents) {
          if (h.starred || (rank[h.kind] || 3) > tocDepth) continue;
          let num = '';
          if (h.kind === 'section') { s += 1; sub = 0; subsub = 0; num = `${s}.`; }
          else if (h.kind === 'subsection') { sub += 1; subsub = 0; num = `${s}.${sub}`; }
          else if (h.kind === 'subsubsection') { subsub += 1; num = `${s}.${sub}.${subsub}`; }
          const pad = h.kind === 'subsection' ? ' style="padding-left:14px"' : h.kind === 'subsubsection' ? ' style="padding-left:28px"' : '';
          rows.push(`<li${pad}><strong>${escapeHtml(num)}</strong> ${escapeHtml(h.title || '')}</li>`);
        }
        if (rows.length) {
          bodyParts.push(`<div class="pdf-obj pdf-list-section"><h2>Contents</h2><ul class="pdf-list" style="list-style:none;padding-left:0">${rows.join('')}</ul></div>`);
        }
        continue;
      }
      if (oType === 'lof' && Array.isArray(block.listItems)) {
        const rows = block.listItems.map(
          (item) => `<li><strong>${escapeHtml(profile.figPrefix || 'Fig.')} ${item.number}:</strong> ${escapeHtml(item.title || '')}</li>`
        );
        bodyParts.push(
          `<div class="pdf-obj pdf-list-section"><h2>List of Figures</h2>${
            rows.length ? `<ul class="pdf-list" style="list-style:none;padding-left:0">${rows.join('')}</ul>` : '<p><em>No figures in document.</em></p>'
          }</div>`
        );
        continue;
      }
      if (oType === 'lot' && Array.isArray(block.listItems)) {
        const rows = block.listItems.map(
          (item) => `<li><strong>${escapeHtml(profile.tabPrefix || 'Table')} ${item.number}:</strong> ${escapeHtml(item.title || '')}</li>`
        );
        bodyParts.push(
          `<div class="pdf-obj pdf-list-section"><h2>List of Tables</h2>${
            rows.length ? `<ul class="pdf-list" style="list-style:none;padding-left:0">${rows.join('')}</ul>` : '<p><em>No tables in document.</em></p>'
          }</div>`
        );
        continue;
      }
      if (block.html) {
        bodyParts.push(`<div class="pdf-obj">${block.html}</div>`);
      }
      continue;
    }
    if (block.kind === 'prose') {
      const inner = (block.runs || []).map(renderRun).join('').trim();
      if (inner) {
        if (inAbstract) {
          abstractParas.push(inner);
        } else {
          const styles = [];
          if (block.align && ['left', 'center', 'right', 'justify'].includes(block.align)) {
            styles.push(`text-align:${block.align}`);
          }
          if (block.indent > 0) {
            styles.push(`padding-left:${Math.min(6, block.indent) * 14}pt`);
          }
          if (block.shading) {
            styles.push(`background:${safeCssColor(block.shading, 'transparent')};padding:4pt 6pt;border-radius:2pt`);
          }
          if (block.border === 'box' || block.border === 'all') {
            styles.push('border:0.6pt solid #88929a;padding:4pt 6pt');
          } else if (block.border === 'bottom') {
            styles.push('border-bottom:0.8pt solid #555;padding-bottom:3pt');
          } else if (block.border === 'top') {
            styles.push('border-top:0.8pt solid #555;padding-top:3pt');
          } else if (block.border === 'left') {
            styles.push('border-left:2pt solid #4a6b58;padding-left:8pt');
          }
          if (block.lineSpacing) {
            styles.push(`line-height:${block.lineSpacing}`);
          }
          const styleAttr = styles.length ? ` style="${escapeHtml(styles.join(';'))}"` : '';
          const wordStyleAttr = block.wordStyle ? ` data-word-style="${escapeHtml(block.wordStyle)}"` : '';
          bodyParts.push(`<p${wordStyleAttr}${styleAttr}>${inner}</p>`);
        }
      }
    }
  }
  closeList();

  const refsHtml = buildReferencesSectionHtml(sourceText, citations, references, profile, citeIdx);
  if (refsHtml) bodyParts.push(refsHtml);

  // Build publisher-authentic masthead & frontmatter + abstract placement
  let mastheadHtml = '';
  if (profile.family === 'elsevier') {
    // Official elsarticle.cls has NO ScienceDirect banner at the top of Page 1.
    mastheadHtml = '';
  } else if (profile.family === 'nature') {
    mastheadHtml = `<div class="tpl-masthead tpl-masthead-nature"><span class="mh-badge">Article</span><span class="mh-right">${escapeHtml(journalName || 'Nature Portfolio')}</span></div>`;
  } else if (profile.family === 'mdpi') {
    mastheadHtml = `<div class="tpl-masthead tpl-masthead-mdpi"><span class="mh-italic">Article</span><span class="mh-right">${escapeHtml(journalName || 'MDPI')} · ${new Date().getFullYear()}</span></div>`;
  } else if (profile.masthead) {
    mastheadHtml = `<div class="tpl-masthead"><span class="mh-left">${escapeHtml(profile.masthead)}</span>${journalName ? `<span class="mh-right">${escapeHtml(journalName)}</span>` : ''}</div>`;
  }

  let abstractHtml = '';
  let keywordsHtml = '';
  const abstractInner = abstractParas.map((p) => `<p>${p}</p>`).join('');
  if (profile.abstractStyle === 'ieee-inline') {
    if (abstractParas.length) {
      abstractHtml = `<div class="pdf-abstract ieee-abstract"><p><strong><em>Abstract</em>—</strong>${abstractParas.join(' ')}</p></div>`;
    }
    if (keywordsText) {
      keywordsHtml = `<div class="pdf-keywords ieee-keywords"><strong><em>Index Terms</em>—</strong>${keywordsText}</div>`;
    }
  } else if (profile.abstractStyle === 'nature-lead') {
    if (abstractParas.length) {
      abstractHtml = `<div class="pdf-abstract nature-abstract">${abstractInner}</div>`;
    }
    if (keywordsText) {
      keywordsHtml = `<div class="pdf-keywords"><strong>Keywords:</strong> ${keywordsText}</div>`;
    }
  } else if (profile.abstractStyle === 'elsevier-rules') {
    // Authentic elsarticle.cls: single top rule, bold "Abstract", text, italic "Keywords:" + keywords, single bottom rule.
    if (abstractParas.length || keywordsText) {
      const kwInline = keywordsText ? `<div class="pdf-keywords els-keywords"><em>Keywords:</em> ${keywordsText}</div>` : '';
      abstractHtml = `<div class="pdf-abstract els-abstract-box">${abstractParas.length ? `<div class="abs-title">Abstract</div>${abstractInner}` : ''}${kwInline}</div>`;
    }
    keywordsHtml = '';
  } else if (profile.abstractStyle === 'mdpi-rules') {
    if (abstractParas.length) {
      abstractHtml = `<div class="pdf-abstract"><div class="abs-title">Abstract</div>${abstractInner}</div>`;
    }
    if (keywordsText) {
      keywordsHtml = `<div class="pdf-keywords"><strong>Keywords:</strong> ${keywordsText}</div>`;
    }
  } else if (profile.abstractStyle === 'article-centered' || profile.abstractStyle === 'aps-centered') {
    if (abstractParas.length) {
      abstractHtml = `<div class="pdf-abstract centered-abstract"><div class="abs-title">Abstract</div>${abstractInner}</div>`;
    }
    if (keywordsText) {
      keywordsHtml = `<div class="pdf-keywords centered-keywords"><strong>Keywords:</strong> ${keywordsText}</div>`;
    }
  } else {
    if (abstractParas.length) {
      abstractHtml = `<div class="pdf-abstract"><div class="abs-title">${profile.sectionUpper ? 'ABSTRACT' : 'Abstract'}</div>${abstractInner}</div>`;
    }
    if (keywordsText) {
      keywordsHtml = `<div class="pdf-keywords"><strong>${profile.sectionUpper ? 'KEYWORDS:' : 'Keywords:'}</strong> ${keywordsText}</div>`;
    }
  }

  // In classic IEEE 2-column papers, Abstract & Index Terms flow at the top of Column 1!
  const abstractInBody = profile.family === 'ieee' && cols === 2;
  if (abstractInBody) {
    const frontBody = [abstractHtml, keywordsHtml].filter(Boolean);
    if (frontBody.length) bodyParts.unshift(...frontBody);
  }

  const headerParts = [
    `<header class="pdf-head tpl-head-${profile.family}">`,
    mastheadHtml,
    titleHtml,
    frontHtml,
    !abstractInBody ? abstractHtml : '',
    !abstractInBody ? keywordsHtml : '',
    '</header>',
  ].filter(Boolean);

  const bodyHtml = `<div class="pdf-body">${bodyParts.join('\n')}</div>`;
  const shortTitle = plainTitle.length > 68 ? `${plainTitle.slice(0, 65)}…` : plainTitle;
  const result = {
    columns: cols,
    template: profile.id,
    templateFamily: profile.family,
    templateLabel: profile.label,
    publisher: profile.publisherLabel,
    citationStyle: profile.citationStyle,
    meta: { journal: journalName, shortTitle },
    profile,
    html: `<article class="pdf-sheet tpl-${profile.family} cols-${cols}" data-columns="${cols}" data-template="${escapeHtml(profile.id)}">${headerParts.join('\n')}${bodyHtml}</article>`,
  };
  cacheSet(FRAGMENT_CACHE, cacheKey, result, 24);
  return result;
}

export function buildTemplateStyles(profile, columns) {
  const isTwo = columns === 2;
  const bodySize = isTwo ? profile.fontSize2 : profile.fontSize1;
  const bodyLh = isTwo ? profile.lineHeight2 : profile.lineHeight1;

  return `
  .pdf-sheet.tpl-${profile.family} {
    color: #141414;
    font-family: ${profile.bodyFont};
    font-size: ${bodySize};
    line-height: ${bodyLh};
  }
  .pdf-sheet.tpl-${profile.family} .tpl-masthead {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10pt;
    font-family: ${profile.sansFont};
    font-size: 7.6pt;
    letter-spacing: 0.05em;
    color: #4a5560;
    padding-bottom: 5pt;
    margin-bottom: 10pt;
    border-bottom: 1pt solid ${profile.accent};
  }
  .pdf-sheet.tpl-${profile.family} .tpl-masthead-elsevier {
    border-top: 1.5pt solid #222;
    border-bottom: 0.6pt solid #666;
    padding: 4pt 0;
    color: #222;
    font-family: ${profile.bodyFont};
    font-size: 8.2pt;
    letter-spacing: 0;
  }
  .pdf-sheet.tpl-${profile.family} .tpl-masthead-elsevier .mh-left { font-weight: 700; font-style: italic; }
  .pdf-sheet.tpl-${profile.family} .tpl-masthead-elsevier .mh-right { font-size: 7.4pt; color: #555; }
  .pdf-sheet.tpl-${profile.family} .tpl-masthead-nature {
    border-top: 2.5pt solid #9a1b2f;
    border-bottom: 0.5pt solid #d4d4d8;
    padding: 5pt 0 4pt;
  }
  .pdf-sheet.tpl-${profile.family} .tpl-masthead-nature .mh-badge {
    font-weight: 700;
    color: #9a1b2f;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .pdf-sheet.tpl-${profile.family} .tpl-masthead-mdpi {
    border-bottom: 1.2pt solid #1f2933;
    padding-bottom: 4pt;
    font-family: ${profile.bodyFont};
    font-size: 8.5pt;
  }
  .pdf-sheet.tpl-${profile.family} .tpl-masthead-mdpi .mh-italic {
    font-style: italic;
    font-weight: 600;
    color: #111;
  }
  .pdf-sheet.tpl-${profile.family} .pdf-head {
    margin-bottom: 13pt;
    padding-bottom: ${profile.family === 'elsevier' ? '0' : '8pt'};
    border-bottom: ${profile.family === 'ieee' || profile.family === 'elsevier' || profile.family === 'article' || profile.family === 'koma' || profile.family === 'llncs' ? 'none' : `0.6pt solid #c9cfd4`};
    text-align: ${profile.titleAlign};
  }
  .pdf-sheet.tpl-${profile.family} .pdf-title {
    font-family: ${profile.headingFont};
    font-size: ${profile.titleSize};
    font-weight: ${profile.titleWeight};
    line-height: 1.24;
    margin: 0 0 10pt;
    color: #000000;
    text-align: ${profile.titleAlign};
  }
  .pdf-sheet.tpl-${profile.family} .fm-authors {
    font-family: ${profile.family === 'nature' || profile.family === 'wiley' || profile.family === 'plos' ? profile.sansFont : profile.bodyFont};
    font-size: ${profile.family === 'ieee' || profile.family === 'elsevier' ? '11pt' : '10pt'};
    font-weight: ${profile.family === 'ieee' || profile.family === 'elsevier' || profile.family === 'article' ? '400' : '600'};
    margin: 0 0 5pt;
    color: #000000;
    text-align: ${profile.titleAlign};
  }
  .pdf-sheet.tpl-${profile.family} .fm-affils,
  .pdf-sheet.tpl-${profile.family} .fm-cor {
    font-size: ${profile.family === 'elsevier' ? '8.5pt' : '8.2pt'};
    font-style: ${profile.family === 'ieee' || profile.family === 'aps' || profile.family === 'elsevier' ? 'italic' : 'normal'};
    color: ${profile.family === 'elsevier' ? '#1a1a1a' : '#3d444b'};
    line-height: 1.38;
    text-align: ${profile.titleAlign};
  }
  .pdf-sheet.tpl-${profile.family} .fm-cor {
    font-style: normal;
    margin-top: 3pt;
    font-size: 7.8pt;
  }
  .pdf-sheet.tpl-${profile.family} .pdf-abstract {
    margin-top: 11pt;
    font-size: ${isTwo ? '8.5pt' : '9.2pt'};
    line-height: 1.38;
    text-align: justify;
    ${profile.abstractStyle === 'elsevier-rules' ? 'padding: 7pt 0; border-top: 0.5pt solid #000; border-bottom: 0.5pt solid #000; text-align: left;' : ''}
    ${profile.abstractStyle === 'mdpi-rules' ? 'padding: 6pt 0; border-top: 0.7pt solid #444; border-bottom: 0.7pt solid #444;' : ''}
    ${profile.abstractStyle === 'springer-box' ? 'padding: 8pt 10pt; background: #f4f6f9; border-left: 2.5pt solid ' + profile.accent + ';' : ''}
    ${profile.abstractStyle === 'wiley-box' ? 'padding: 8pt 10pt; background: #f3f6fa; border-top: 1.2pt solid #0d3b66; border-bottom: 0.6pt solid #c4d0de;' : ''}
    ${profile.abstractStyle === 'nature-lead' ? 'padding: 6pt 0 8pt; font-family: ' + profile.sansFont + '; font-weight: 600; font-size: 9.2pt; line-height: 1.42; color: #1a1a1a; border-bottom: 0.6pt solid #d4d4d8;' : ''}
    ${profile.abstractStyle === 'article-centered' || profile.abstractStyle === 'aps-centered' ? 'max-width: 84%; margin: 10pt auto 4pt; text-align: justify;' : ''}
    ${profile.abstractStyle === 'ieee-inline' ? 'margin: 0 0 6pt; font-weight: 700; font-size: 8.4pt; line-height: 1.32;' : ''}
    ${profile.abstractStyle === 'acm-plain' ? 'padding: 5pt 0; border-top: 0.5pt solid #aaa;' : ''}
  }
  .pdf-sheet.tpl-${profile.family} .pdf-abstract .abs-title {
    font-family: ${profile.headingFont};
    font-size: ${profile.abstractStyle === 'article-centered' || profile.abstractStyle === 'aps-centered' ? '9.5pt' : '8.5pt'};
    font-weight: 700;
    color: ${profile.accent};
    margin-bottom: 3pt;
    text-align: ${profile.abstractStyle === 'article-centered' || profile.abstractStyle === 'aps-centered' ? 'center' : 'left'};
    ${profile.sectionUpper ? 'letter-spacing: 0.04em;' : ''}
  }
  .pdf-sheet.tpl-${profile.family} .pdf-abstract p { margin: 0 0 4pt; text-align: justify; }
  .pdf-sheet.tpl-${profile.family} .pdf-abstract p:last-child { margin-bottom: 0; }
  .pdf-sheet.tpl-${profile.family} .pdf-keywords {
    margin-top: 6pt;
    font-size: 8.2pt;
    color: #30363d;
    text-align: ${profile.abstractStyle === 'article-centered' || profile.abstractStyle === 'aps-centered' ? 'center' : 'left'};
  }
  .pdf-sheet.tpl-${profile.family} .ieee-keywords {
    margin: 0 0 8pt;
    font-weight: 700;
    font-size: 8.2pt;
    line-height: 1.3;
    text-align: justify;
  }
  .pdf-sheet.tpl-${profile.family}.cols-1 .pdf-body { column-count: 1; }
  .pdf-sheet.tpl-${profile.family}.cols-2 .pdf-body {
    column-count: 2;
    column-gap: ${profile.columnGap};
    column-rule: none;
    column-fill: balance;
  }
  .pdf-sheet.tpl-${profile.family} .pdf-link {
    color: ${profile.citeColor};
    text-decoration: underline;
  }
  .pdf-sheet.tpl-${profile.family} .pdf-body h2 {
    font-family: ${profile.headingFont};
    font-size: ${profile.family === 'ieee' || profile.family === 'aps' ? '9.5pt' : isTwo ? '10.5pt' : '12pt'};
    font-weight: ${profile.family === 'ieee' ? '400' : '700'};
    text-transform: ${profile.sectionUpper ? 'uppercase' : 'none'};
    text-align: ${profile.sectionCenter ? 'center' : 'left'};
    letter-spacing: ${profile.sectionUpper ? '0.03em' : '0'};
    margin: 11pt 0 4pt;
    color: ${profile.accent};
    break-after: avoid;
    page-break-after: avoid;
  }
  .pdf-sheet.tpl-${profile.family} .pdf-body h3 {
    font-family: ${profile.headingFont};
    font-size: ${isTwo ? '9.5pt' : '10.5pt'};
    font-style: ${profile.family === 'ieee' || profile.family === 'elsevier' ? 'italic' : 'normal'};
    font-weight: ${profile.family === 'ieee' ? '400' : '700'};
    margin: 8pt 0 3pt;
    color: #1a1a1a;
    break-after: avoid;
    page-break-after: avoid;
  }
  .pdf-sheet.tpl-${profile.family} .pdf-body h4 {
    font-family: ${profile.headingFont};
    font-size: ${isTwo ? '9pt' : '9.8pt'};
    font-style: italic;
    font-weight: 600;
    margin: 6pt 0 2pt;
    color: #222;
    break-after: avoid;
  }
  .pdf-sheet.tpl-${profile.family} .pdf-body p {
    margin: 0 0 5.5pt;
    text-align: justify;
    hyphens: auto;
    orphans: 3;
    widows: 3;
  }
  .pdf-sheet.tpl-${profile.family} .pdf-cite { color: ${profile.citeColor}; }
  .pdf-sheet.tpl-${profile.family} .pdf-references .ref-num { font-weight: 700; color: ${profile.citeColor}; }
  `;
}

export function buildStandalonePdfHtml(sourcePath, sourceText, options = {}) {
  const built = buildTypesetFragment(sourcePath, sourceText, { ...options, inlineImages: true, interactiveFloats: false });
  const { columns, html, profile } = built;
  const tplCss = buildTemplateStyles(profile, columns);
  const projectStylesCss = sourcePath ? buildProjectStylesCss(listProjectStyles(sourcePath), '.pdf-body') : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(built.meta.shortTitle || 'Manuscript Preview')}</title>
<style>
  @page {
    size: A4;
    margin: ${profile.margins.top} ${profile.margins.right} ${profile.margins.bottom} ${profile.margins.left};
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    color: #141414;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  ${tplCss}
  .pdf-figure img { width: var(--pdf-fig-w, 100%); max-height: var(--pdf-fig-h, none); height: auto; object-fit: contain; display: block; margin: 0 auto; }
  .pdf-table table { width: 100%; }
  .pdf-table td, .pdf-table th { padding-top: var(--pdf-tab-pad, 4px); padding-bottom: var(--pdf-tab-pad, 4px); }
  ${projectStylesCss}
  .pdf-list {
    margin: 4pt 0 7pt;
    padding-left: 15pt;
  }
  .pdf-list li { margin-bottom: 2.5pt; }
  .pdf-equation {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 7pt 0;
    padding: 4pt 26pt 4pt 8pt;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .pdf-equation .eq-num {
    position: absolute;
    right: 2pt;
    font-size: 9pt;
    color: #2a2a2a;
  }
  .pdf-equation .eq-line { display: block; text-align: center; line-height: 1.5; }
  .word-math { font-family: "Liberation Serif", Georgia, serif; }
  .word-math .m-frac {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    vertical-align: middle;
    font-size: 0.86em;
    margin: 0 2px;
    line-height: 1.1;
  }
  .word-math .m-num { border-bottom: 0.7pt solid currentColor; padding: 0 2px 1px; }
  .word-math .m-den { padding: 1px 2px 0; }
  .word-math .m-bar { text-decoration: overline; }
  .word-math .m-cal { font-style: italic; font-family: cursive, Georgia, serif; }
  .word-math .m-rm { font-style: normal; }
  .word-math .m-bb { font-weight: 700; }
  .pdf-table {
    margin: 9pt 0;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .pdf-table.span-all, .pdf-figure.span-all { column-span: all; }
  .pdf-table table {
    width: 100%;
    border-collapse: collapse;
    font-size: ${columns === 2 ? '7.6pt' : '8.5pt'};
    line-height: 1.28;
    border-top: 1.1pt solid #141414;
    border-bottom: 1.1pt solid #141414;
  }
  .pdf-table caption {
    caption-side: top;
    text-align: ${profile.family === 'ieee' || profile.family === 'aps' ? 'center' : 'left'};
    font-size: 8.3pt;
    margin-bottom: 4pt;
    color: #1a1a1a;
  }
  .pdf-table th {
    font-weight: 700;
    text-align: left;
    padding: 3.5pt 4pt;
    border-bottom: 0.6pt solid #444;
    vertical-align: bottom;
  }
  .pdf-table td {
    padding: 3pt 4pt;
    vertical-align: top;
    border-bottom: 0.3pt solid #e2e4e6;
  }
  .pdf-figure {
    margin: 9pt 0;
    text-align: center;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .pdf-figure figure { margin: 0; }
  .pdf-figure img {
    max-width: 100%;
    max-height: 112mm;
    height: auto;
    display: block;
    margin: 0 auto 4pt;
  }
  .pdf-figure figcaption {
    text-align: left;
    font-size: 8.2pt;
    color: #222;
    line-height: 1.35;
  }
  .pdf-references {
    margin-top: 12pt;
    padding-top: 8pt;
    border-top: 0.6pt solid #c8cdd0;
  }
  .pdf-references ol {
    list-style: none;
    padding: 0;
    margin: 4pt 0 0;
    font-size: 7.9pt;
    line-height: 1.34;
  }
  .pdf-references li { margin-bottom: 3pt; text-align: left; }
  .pdf-references li.ref-hanging { padding-left: 14pt; text-indent: -14pt; }
  .pdf-cite-super { font-size: 0.72em; line-height: 0; vertical-align: super; margin-left: 0.5pt; }
  .sc { font-variant: small-caps; }
</style>
</head>
<body>${html}</body>
</html>`;
}

export function scanHtmlForLatexLeaks(html) {
  const plain = String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
  const leakRe = /\\(?:[A-Za-z]+|,|%|&|_)|>\{\\raggedright|arraybackslash|cmidrule|multirow|multicolumn|\\label\{|\\ensuremath|\[(?:tab|fig|sec|eq):/;
  const m = leakRe.exec(plain);
  return m ? { clean: false, match: m[0], snippet: plain.slice(Math.max(0, m.index - 30), m.index + 50) } : { clean: true };
}

function parseCustomHeaderFooter(sourceText = '') {
  const src = String(sourceText || '');
  const cleanCmd = (s) => sanitizeRenderedText(String(s || '').replace(/\\thepage\b/g, '')).trim();
  const hMatch = /\\(?:fancyhead|lhead|chead|rhead)(?:\[[^\]]*\])?\{([^{}]*)\}/.exec(src);
  const fMatch = /\\(?:fancyfoot|lfoot|cfoot|rfoot)(?:\[[^\]]*\])?\{([^{}]*)\}/.exec(src);
  const pnMatch = /^%\s*manuscript-pagenum:\s*(top-left|top-center|top-right|bottom-left|bottom-center|bottom-right|none)\s*$/m.exec(src);
  const emptyStyle = /\\pagestyle\{empty\}/.test(src);
  return {
    customHeader: hMatch ? cleanCmd(hMatch[1]) : '',
    customFooter: fMatch ? cleanCmd(fMatch[1]) : '',
    pageNumPos: pnMatch ? pnMatch[1] : (emptyStyle ? 'none' : ''),
  };
}

function buildPageHeaderFooter(profile, meta, sourceText = '') {
  const custom = parseCustomHeaderFooter(sourceText);
  const defaultHeader = profile.headerText ? profile.headerText(meta) : '';
  const headerLabel = escapeHtml(custom.customHeader || defaultHeader);
  const isEls = profile.family === 'elsevier' && !custom.customHeader;
  const pageNumSpan = '<span class="pageNumber"></span>';
  const showTopNum = custom.pageNumPos.startsWith('top-');
  const showBottomNum = !custom.pageNumPos || custom.pageNumPos.startsWith('bottom-');

  let headerTemplate = '<span></span>';
  if (custom.customHeader || showTopNum || (!isEls && headerLabel)) {
    const leftH = custom.pageNumPos === 'top-left' ? pageNumSpan : headerLabel;
    const midH = custom.pageNumPos === 'top-center' ? pageNumSpan : '';
    const rightH = custom.pageNumPos === 'top-right' ? pageNumSpan : (custom.customHeader ? '' : escapeHtml(meta.shortTitle || ''));
    headerTemplate = `<div style="width:100%;padding:0 ${profile.margins.right} 0 ${profile.margins.left};display:flex;justify-content:space-between;align-items:baseline;font-size:7.5px;color:#555;font-family:${profile.sansFont};border-bottom:0.4px solid #ddd;padding-bottom:3px;margin-bottom:4px;"><span>${leftH}</span><span>${midH}</span><span>${rightH}</span></div>`;
  }

  let footerTemplate = '<span></span>';
  if (custom.customFooter || custom.pageNumPos) {
    if (custom.pageNumPos === 'none' && !custom.customFooter) {
      footerTemplate = '<span></span>';
    } else {
      const fText = escapeHtml(custom.customFooter);
      const leftF = custom.pageNumPos === 'bottom-left' ? pageNumSpan : (custom.pageNumPos === 'bottom-center' ? fText : (custom.pageNumPos === 'bottom-right' ? fText : ''));
      const midF = custom.pageNumPos === 'bottom-center' ? pageNumSpan : (!custom.pageNumPos && !fText ? pageNumSpan : (custom.pageNumPos === 'bottom-left' || custom.pageNumPos === 'bottom-right' ? '' : fText));
      const rightF = custom.pageNumPos === 'bottom-right' ? pageNumSpan : (custom.pageNumPos === 'bottom-left' ? fText : '');
      footerTemplate = `<div style="width:100%;padding:0 ${profile.margins.right} 0 ${profile.margins.left};display:flex;justify-content:space-between;align-items:baseline;font-size:8.2px;color:#222;font-family:${profile.bodyFont};"><span>${leftF}</span><span>${midF}</span><span>${rightF}</span></div>`;
    }
  } else if (showBottomNum) {
    footerTemplate = `<div style="width:100%;text-align:center;font-size:8.5px;color:#222;font-family:${profile.bodyFont};">${pageNumSpan}</div>`;
    if (profile.footerStyle === 'elsevier-preprint') {
      const todayStr = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
      const leftText = meta.journal ? `Preprint submitted to ${escapeHtml(meta.journal)}` : 'Preprint submitted to Elsevier';
      footerTemplate = `<div style="width:100%;padding:0 ${profile.margins.right} 0 ${profile.margins.left};display:flex;justify-content:space-between;align-items:baseline;font-size:8px;color:#222;font-family:${profile.bodyFont};"><span style="font-style:italic;">${leftText}</span><span>${pageNumSpan}</span><span style="font-style:italic;">${todayStr}</span></div>`;
    } else if (profile.footerStyle === 'page-of-total') {
      footerTemplate = `<div style="width:100%;padding:0 ${profile.margins.right} 0 ${profile.margins.left};display:flex;justify-content:space-between;font-size:8px;color:#444;font-family:${profile.bodyFont};"><span>${headerLabel}</span><span>Page ${pageNumSpan} of <span class="totalPages"></span></span></div>`;
    } else if (profile.footerStyle === 'nature-footer') {
      footerTemplate = `<div style="width:100%;padding:0 ${profile.margins.right} 0 ${profile.margins.left};display:flex;justify-content:space-between;font-size:7.5px;color:#555;font-family:${profile.sansFont};"><span>${headerLabel}</span><span>${pageNumSpan}</span></div>`;
    }
  }
  return { headerTemplate, footerTemplate };
}

function mmToPx(val, fallbackMm = 20) {
  const m = /([0-9.]+)\s*(mm|cm|in|pt)?/i.exec(String(val || ''));
  if (!m) return fallbackMm * 3.7795;
  const num = Number(m[1]);
  const unit = (m[2] || 'mm').toLowerCase();
  if (unit === 'cm') return num * 37.795;
  if (unit === 'in') return num * 96;
  if (unit === 'pt') return num * 1.3333;
  return num * 3.7795;
}

export async function compileBuiltInPdf(sourcePath, sourceText, outPdfPath, options = {}) {
  const validation = validateLatexSource(sourceText);
  const built = buildTypesetFragment(sourcePath, sourceText, { ...options, inlineImages: true, interactiveFloats: false });
  const fullHtml = buildStandalonePdfHtml(sourcePath, sourceText, options);
  const leakCheck = scanHtmlForLatexLeaks(fullHtml);
  const { headerTemplate, footerTemplate } = buildPageHeaderFooter(built.profile, built.meta, sourceText);

  const pdfKey = crypto.createHash('sha1').update(`${fullHtml}|${headerTemplate}|${footerTemplate}|${built.columns}`).digest('hex');
  const cachedBuf = PDF_CACHE.get(pdfKey);
  if (cachedBuf) {
    fs.mkdirSync(path.dirname(outPdfPath), { recursive: true });
    fs.writeFileSync(outPdfPath, cachedBuf);
    return {
      ok: true,
      cached: true,
      pdfPath: outPdfPath,
      columns: built.columns,
      template: built.template,
      templateLabel: built.templateLabel,
      publisher: built.publisher,
      clean: leakCheck.clean,
      warnings: validation.warnings,
      log: `Integrierter A4-PDF-Compiler (${built.templateLabel} · ${built.columns}-spaltig · Cache) erfolgreich abgeschlossen.`,
    };
  }

  let browser = await getBrowser();
  let page;
  try {
    page = await browser.newPage();
  } catch {
    await closePdfBrowser();
    browser = await getBrowser();
    page = await browser.newPage();
  }
  try {
    const contentWidthPx = Math.round(210 * 3.7795 - mmToPx(built.profile.margins.left, 18) - mmToPx(built.profile.margins.right, 18));
    const contentHeightPx = Math.round(297 * 3.7795 - mmToPx(built.profile.margins.top, 20) - mmToPx(built.profile.margins.bottom, 20));
    await page.setViewportSize({ width: Math.max(600, contentWidthPx), height: Math.max(800, contentHeightPx) });
    await page.setContent(fullHtml, { waitUntil: 'domcontentloaded', timeout: 25000 });

    // Smooth float flow in 2-column mode: NEVER force hard page/column breaks that create giant whitespace gaps.
    // Instead, relocate following prose paragraphs ahead of 2-column wide floats so columns balance tightly and prose flows continuously!
    if (built.columns === 2) {
      await page.evaluate((pageH) => {
        const body = document.querySelector('.pdf-body');
        if (!body) return;
        const sheetTop = document.querySelector('.pdf-sheet')?.getBoundingClientRect().top || 0;

        // Pass 1: Never leave a heading stranded right before a float — pull 1-2 prose paragraphs above the float.
        const allFloats = [...body.querySelectorAll('.pdf-table, .pdf-figure')];
        for (const fl of allFloats) {
          fl.style.marginTop = '7pt';
          fl.style.marginBottom = '7pt';
          const prev = fl.previousElementSibling;
          if (prev && /^H[2-4]$/i.test(prev.tagName)) {
            let cursor = fl.nextElementSibling;
            let moved = 0;
            while (cursor && moved < 2 && (cursor.tagName === 'P' || cursor.tagName === 'UL' || cursor.tagName === 'OL')) {
              const next = cursor.nextElementSibling;
              body.insertBefore(cursor, fl);
              cursor = next;
              moved += 1;
            }
          }
        }

        // Pass 2: Geometry-aware packing for wide 2-column (.span-all) floats.
        // If a wide float would spill onto the next page and leave a large empty gap on the current page,
        // or if a bottom-requested ([b]) wide float sits near the top of a page, pull following prose paragraphs
        // ahead of the wide float so text fills the page smoothly without white gaps.
        const wideFloats = [...body.querySelectorAll('.pdf-table.span-all, .pdf-figure.span-all')];
        for (const fl of wideFloats) {
          const pos = fl.getAttribute('data-float-pos') === 'b' ? 'b' : 't';
          for (let guard = 0; guard < 12; guard++) {
            const rect = fl.getBoundingClientRect();
            const relTop = Math.max(0, rect.top - sheetTop);
            const yInPage = relTop % pageH;
            const remaining = pageH - yInPage;
            const flH = rect.height || 0;

            const wouldLeaveBigGap = remaining < flH + 16 && remaining > pageH * 0.14;
            const bottomFloatTooHigh = pos === 'b' && yInPage < pageH * 0.45 && remaining > flH + pageH * 0.16;

            if (!wouldLeaveBigGap && !bottomFloatTooHigh) break;

            // Find next prose paragraph (not crossing another wide float or references section)
            let nextProse = fl.nextElementSibling;
            while (nextProse && nextProse.tagName !== 'P') {
              if (nextProse.classList.contains('span-all') || nextProse.classList.contains('pdf-references')) {
                nextProse = null;
                break;
              }
              nextProse = nextProse.nextElementSibling;
            }
            if (!nextProse) break;
            body.insertBefore(nextProse, fl);
          }
        }
      }, contentHeightPx);
    }
    fs.mkdirSync(path.dirname(outPdfPath), { recursive: true });
    const pdfBuffer = await page.pdf({
      path: outPdfPath,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate,
      footerTemplate,
      margin: built.profile.margins,
    });
    if (pdfBuffer && pdfBuffer.length) {
      cacheSet(PDF_CACHE, pdfKey, Buffer.from(pdfBuffer), 16);
    }
  } finally {
    await page.close().catch(() => {});
  }

  const logLines = [
    `Integrierter A4-PDF-Compiler (${built.templateLabel} · ${built.columns}-spaltig) erfolgreich abgeschlossen.`,
    `Ausgabe: ${path.basename(outPdfPath)} (${fs.statSync(outPdfPath).size} Bytes)`,
    leakCheck.clean
      ? 'Artefakt-Prüfung: bestanden (0 LaTeX-Artefakte im Ausgabedokument).'
      : `Artefakt-Warnung: möglicher LaTeX-Rest erkannt (${leakCheck.match}).`,
    ...validation.warnings.map((w) => `Hinweis: ${w}`),
  ];
  return {
    ok: true,
    pdfPath: outPdfPath,
    columns: built.columns,
    template: built.template,
    templateLabel: built.templateLabel,
    publisher: built.publisher,
    clean: leakCheck.clean,
    warnings: validation.warnings,
    log: logLines.join('\n'),
  };
}
