import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import JSZip from 'jszip';
import { assertPathWithin, sanitizeSlug } from './security.js';
import { compileBuiltInPdf, hasBuiltinPdfEngine } from './pdf_compiler.js';
import { compileNativeTemplatePdf, detectNativeTexTools, officialPublisherPdfPath } from './native_latex.js';

export const ROOT = process.cwd();
export const PROJECTS_ROOT = process.env.MANUSCRIPT_PROJECTS_DIR ? path.resolve(process.env.MANUSCRIPT_PROJECTS_DIR) : path.join(ROOT, 'manuscript_projects');
export const DEFAULT_SOURCE = path.join(ROOT, 'editing-qa-review', 'main.tex');
export const DEFAULT_PROJECT_ID = 'bf2d932438bc2f3d669482ff';
export const FALLBACK_ASSET_PROJECT_ID = 'a6d0af4a85e13920fe506dcd';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.pdf']);
const UPLOAD_ALLOWED_EXTS = new Set(['.tex', '.bib', '.png', '.jpg', '.jpeg', '.pdf', '.docx', '.cls', '.sty']);

// In-memory state for active source selection and transient build logs
let activeSourcePath = fs.existsSync(DEFAULT_SOURCE) ? DEFAULT_SOURCE : '';
const buildLogs = new Map();
const buildRunning = new Set();
const projectNames = new Map();

export const NATIVE_TEX_TOOLS = detectNativeTexTools();
export const NATIVE_TEX_COMPILER = NATIVE_TEX_TOOLS.primary;
export const DETECTED_COMPILER = NATIVE_TEX_COMPILER || (hasBuiltinPdfEngine() ? 'built-in-pdf' : '');
export const HAS_BIBTEX = NATIVE_TEX_TOOLS.bibtex;

export function projectKey(sourcePath) {
  const normalized = path.resolve(sourcePath);
  if (normalized === path.resolve(DEFAULT_SOURCE)) {
    return DEFAULT_PROJECT_ID;
  }
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 24);
}

export function projectDir(sourcePath) {
  return path.join(PROJECTS_ROOT, projectKey(sourcePath));
}

export function projectMetaDir(sourcePathOrKey) {
  const key =
    sourcePathOrKey.includes(path.sep) || sourcePathOrKey.endsWith('.tex')
      ? projectKey(sourcePathOrKey)
      : sourcePathOrKey;
  return path.join(PROJECTS_ROOT, key, '.manuscript');
}

function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

function findFirstFile(dir, targetName) {
  if (!fs.existsSync(dir)) return '';
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const hit = findFirstFile(full, targetName);
        if (hit) return hit;
      } else if (entry.name === targetName) {
        return full;
      }
    }
  } catch {
    return '';
  }
  return '';
}

function findLatestPreviewPdf(dir) {
  if (!fs.existsSync(dir)) return '';
  let latest = '';
  let latestMtime = -1;
  const walk = (d) => {
    try {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === 'preview.pdf') {
          const stat = fs.statSync(full);
          if (stat.mtimeMs > latestMtime) {
            latestMtime = stat.mtimeMs;
            latest = full;
          }
        }
      }
    } catch {
      // ignore
    }
  };
  walk(dir);
  return latest;
}

export function resolveProjectSource(key) {
  if (!key || key === DEFAULT_PROJECT_ID || key === FALLBACK_ASSET_PROJECT_ID) {
    if (fs.existsSync(DEFAULT_SOURCE)) return DEFAULT_SOURCE;
  }
  const dir = path.join(PROJECTS_ROOT, key);
  const srcJson = path.join(dir, 'source.json');
  if (fs.existsSync(srcJson)) {
    const raw = readJsonSafe(srcJson, '');
    if (typeof raw === 'string' && raw) {
      const candidate = path.isAbsolute(raw) ? raw : path.resolve(ROOT, raw);
      if (fs.existsSync(candidate)) return path.resolve(candidate);
      if (raw.includes('editing-qa-review') && fs.existsSync(DEFAULT_SOURCE)) {
        return DEFAULT_SOURCE;
      }
    }
  }
  const customMain = path.join(dir, 'files', 'main.tex');
  if (fs.existsSync(customMain)) return customMain;
  const previewTex = findFirstFile(path.join(dir, 'layout-preview'), 'preview.tex');
  if (previewTex) return previewTex;
  return '';
}

export function getProjectForRequest(req) {
  const docId = String(req.query?.doc || '').trim();
  if (docId) {
    const resolved = resolveProjectSource(docId);
    if (resolved) return resolved;
  }
  if (activeSourcePath && fs.existsSync(activeSourcePath)) {
    return activeSourcePath;
  }
  return DEFAULT_SOURCE;
}

export function setActiveProject(sourcePath) {
  if (sourcePath && fs.existsSync(sourcePath)) {
    activeSourcePath = path.resolve(sourcePath);
  }
  return activeSourcePath;
}

export function getProjectName(sourcePath) {
  const key = projectKey(sourcePath);
  if (projectNames.has(key)) return projectNames.get(key);
  const nameFile = path.join(PROJECTS_ROOT, key, 'name.json');
  const data = readJsonSafe(nameFile, null);
  if (data?.name) return String(data.name);
  if (key === DEFAULT_PROJECT_ID) {
    const viennaName = readJsonSafe(path.join(PROJECTS_ROOT, FALLBACK_ASSET_PROJECT_ID, 'name.json'), null);
    if (viennaName?.name) return String(viennaName.name);
  }
  const dirName = path.basename(path.dirname(sourcePath));
  const baseName = path.basename(sourcePath, path.extname(sourcePath));
  return baseName === 'main' && dirName !== 'editing-qa-review' ? dirName : baseName || 'Manuskript';
}

export function setProjectName(sourcePath, name) {
  const clean = String(name || '').trim().slice(0, 120);
  if (!clean) throw new Error('Bitte einen gültigen Projektnamen eingeben.');
  const key = projectKey(sourcePath);
  projectNames.set(key, clean);
  try {
    writeJsonSafe(path.join(PROJECTS_ROOT, key, 'name.json'), { name: clean });
  } catch {
    // ignore read-only error
  }
  return clean;
}

// IMPORTANT: latex_split.html loadProjectRail() expects an Array of
// { key, name, path, group, default, kind, modified, active }
export function listProjects(currentSource) {
  const items = [];
  const seen = new Set();
  const paths = new Set();

  const addProject = (srcPath, forcedId, group = 'Projekte', isDefault = false) => {
    if (!srcPath || !fs.existsSync(srcPath)) return;
    const key = forcedId || projectKey(srcPath);
    const canonical = fs.realpathSync(srcPath);
    if (seen.has(key) || paths.has(canonical)) return;
    seen.add(key);
    paths.add(canonical);
    const stat = fs.statSync(srcPath);
    items.push({
      key,
      id: key,
      name: getProjectName(srcPath),
      path: path.relative(ROOT, srcPath) || srcPath,
      group,
      default: isDefault,
      kind: srcPath.endsWith('.docx') ? 'word' : 'tex',
      modified: Math.floor(stat.mtimeMs),
      active: path.resolve(srcPath) === path.resolve(currentSource),
    });
  };

  if (fs.existsSync(DEFAULT_SOURCE)) {
    addProject(DEFAULT_SOURCE, DEFAULT_PROJECT_ID, 'Aktuelle Manuskripte', true);
  }

  if (fs.existsSync(PROJECTS_ROOT)) {
    for (const entry of fs.readdirSync(PROJECTS_ROOT, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const key = entry.name;
      if (seen.has(key) || key === FALLBACK_ASSET_PROJECT_ID) continue;
      const resolved = resolveProjectSource(key);
      if (resolved && fs.existsSync(resolved) && !resolved.includes(`${path.sep}layout-preview${path.sep}`)) {
        const isUploaded = resolved.includes(path.join(PROJECTS_ROOT, key, 'files'));
        addProject(resolved, projectKey(resolved), isUploaded ? 'Eigene Projekte' : 'Projekte', false);
      }
    }
  }

  return items;
}

export function readSourceText(sourcePath) {
  return fs.readFileSync(sourcePath, 'utf8');
}

export function saveSourceText(sourcePath, text) {
  const content = String(text ?? '');
  fs.writeFileSync(sourcePath, content, 'utf8');
  try {
    const revDir = path.join(projectDir(sourcePath), 'revisions');
    fs.mkdirSync(revDir, { recursive: true });
    const revHash = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
    fs.writeFileSync(path.join(revDir, revHash), content, 'utf8');
  } catch {
    // non-fatal
  }
  return { ok: true, saved: true, mtime: Date.now() };
}

export function findBibPath(sourcePath) {
  const dir = path.dirname(sourcePath);
  try {
    const text = readSourceText(sourcePath);
    const match = text.match(/\\(?:bibliography|addbibresource)\{([^}]+)\}/);
    if (match) {
      const first = match[1].split(',')[0].trim();
      const candidate = path.join(dir, first.endsWith('.bib') ? first : `${first}.bib`);
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch {
    // ignore
  }
  const defaultBib = path.join(dir, 'references.bib');
  if (fs.existsSync(defaultBib)) return defaultBib;
  if (path.resolve(sourcePath) === path.resolve(DEFAULT_SOURCE)) {
    const fallbackBib = path.join(ROOT, 'editing-qa-review', 'references.bib');
    return fs.existsSync(fallbackBib) ? fallbackBib : '';
  }
  return '';
}

export function ensureBibPath(sourcePath) {
  const existing = findBibPath(sourcePath);
  if (existing) return existing;
  const bibFile = path.join(path.dirname(sourcePath), 'references.bib');
  fs.writeFileSync(bibFile, '', 'utf8');
  return bibFile;
}

export function findPreviewPdf(sourcePath) {
  const key = projectKey(sourcePath);
  const compiled = path.join(PROJECTS_ROOT, key, 'compiled', 'preview.pdf');
  if (fs.existsSync(compiled)) return compiled;

  const dir = path.dirname(sourcePath);
  const direct = path.join(dir, `${path.basename(sourcePath, path.extname(sourcePath))}.pdf`);
  if (fs.existsSync(direct)) return direct;

  // Only fall back to pre-existing static layout-preview PDFs when no PDF compiler is available
  if (!hasBuiltinPdfEngine() && !NATIVE_TEX_COMPILER) {
    const p1 = findLatestPreviewPdf(path.join(PROJECTS_ROOT, key, 'layout-preview'));
    if (p1) return p1;

    if (key === DEFAULT_PROJECT_ID) {
      const p2 = findLatestPreviewPdf(path.join(PROJECTS_ROOT, FALLBACK_ASSET_PROJECT_ID, 'layout-preview'));
      if (p2) return p2;
    }
  }

  return '';
}

export function isCompiledPdfStale(sourcePath) {
  const pdf = findPreviewPdf(sourcePath);
  if (!pdf || !fs.existsSync(pdf)) return true;
  try {
    const pdfMtime = fs.statSync(pdf).mtimeMs;
    const srcMtime = fs.statSync(sourcePath).mtimeMs;
    return srcMtime > pdfMtime;
  } catch {
    return true;
  }
}

export function getReferencePdfDirs(sourcePath) {
  const dirs = [];
  const pDir = projectDir(sourcePath);
  const d1 = path.join(pDir, 'reference-pdfs');
  if (fs.existsSync(d1)) dirs.push(d1);
  if (projectKey(sourcePath) === DEFAULT_PROJECT_ID) {
    const d2 = path.join(PROJECTS_ROOT, FALLBACK_ASSET_PROJECT_ID, 'reference-pdfs');
    if (fs.existsSync(d2) && !dirs.includes(d2)) dirs.push(d2);
  }
  return dirs;
}

export function getZoteroMapPath(sourcePath) {
  const p1 = path.join(projectDir(sourcePath), 'zotero-references.json');
  if (fs.existsSync(p1)) return p1;
  if (projectKey(sourcePath) === DEFAULT_PROJECT_ID) {
    const p2 = path.join(PROJECTS_ROOT, FALLBACK_ASSET_PROJECT_ID, 'zotero-references.json');
    if (fs.existsSync(p2)) return p2;
  }
  return p1;
}

function execCompiler(cmd, args, cwd, timeoutMs = 45000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        code: err?.code ?? 0,
        output: `${stdout || ''}\n${stderr || ''}`.trim(),
      });
    });
  });
}

export async function compileProjectPdf(sourcePath, options = {}) {
  const key = projectKey(sourcePath);
  if (buildRunning.has(key) && !options.outPdfPath) {
    return { ...getBuildStatus(sourcePath), building: true, queued: true };
  }
  if (!options.outPdfPath) buildRunning.add(key);

  const logs = [];
  let ok = false;
  let builtMeta = null;
  let nativeRes = null;
  let nativeTried = false;

  const isPublisherTemplate = Boolean(
    options.template &&
      !String(options.template).startsWith('current:') &&
      !options.templateObj?.current,
  );
  const requireNativeOnly = Boolean(options.requireNativeOnly);
  const strictNative = Boolean(options.strictNative || isPublisherTemplate);
  const text = typeof options.sourceText === 'string' ? options.sourceText : readSourceText(sourcePath);
  const outPdf = options.outPdfPath || path.join(PROJECTS_ROOT, key, 'compiled', 'preview.pdf');
  let usedBuiltinFallback = false;
  let officialSample = '';

  try {
    if (options.preferOfficialSample) {
      officialSample = officialPublisherPdfPath(options.templateObj);
      if (officialSample) {
        fs.mkdirSync(path.dirname(outPdf), { recursive: true });
        fs.copyFileSync(officialSample, outPdf);
        const sha = crypto.createHash('sha256').update(fs.readFileSync(outPdf)).digest('hex');
        logs.push(`Offizielle Verlags-PDF aus latex-publisher-packages (GitHub): ${officialSample}`);
        logs.push(`SHA-256: ${sha}`);
        ok = true;
      }
    }
    const tools = officialSample ? { available: false } : detectNativeTexTools();
    const canBuiltin = hasBuiltinPdfEngine();
    const runBuiltin = async (asFallback) => {
      usedBuiltinFallback = Boolean(asFallback);
      builtMeta = await compileBuiltInPdf(sourcePath, text, outPdf, {
        template: options.template || '',
        columns: options.columns,
        citations: options.citations || {},
        references: options.references || [],
        resolveFigureFile,
      });
      if (builtMeta.log) logs.push(builtMeta.log);
      ok = builtMeta.ok;
    };

    if (officialSample) {
      ok = true;
    } else if (tools.available || requireNativeOnly) {
      nativeTried = true;
      try {
        nativeRes = await compileNativeTemplatePdf({
          sourcePath,
          sourceText: text,
          template: options.templateObj || (isPublisherTemplate ? { id: options.template, label: options.template } : null),
          outPdfPath: outPdf,
          columns: options.columns,
          journalOption: options.journalOption || '',
          skipAdaptation: !isPublisherTemplate,
        });
        if (nativeRes.log) logs.push(nativeRes.log);
        ok = Boolean(nativeRes.ok);
      } catch (nativeErr) {
        logs.push(`Nativer Compiler-Fehler: ${nativeErr?.message || String(nativeErr)}`);
        ok = false;
      }
      // If TinyTeX/TeX Live fails or throws, still serve a usable A4 preview.
      if (!ok && !requireNativeOnly && canBuiltin) {
        await runBuiltin(true);
      }
    } else if (canBuiltin) {
      // Cloud/preview fallback when no native TeX binary (TeX Live / TinyTeX) is installed on the host
      await runBuiltin(Boolean(strictNative));
    } else if (strictNative) {
      nativeTried = true;
      nativeRes = await compileNativeTemplatePdf({
        sourcePath,
        sourceText: text,
        template: options.templateObj || (isPublisherTemplate ? { id: options.template, label: options.template } : null),
        outPdfPath: outPdf,
        columns: options.columns,
        journalOption: options.journalOption || '',
        skipAdaptation: !isPublisherTemplate,
      });
      if (nativeRes.log) logs.push(nativeRes.log);
      ok = Boolean(nativeRes.ok);
    } else {
      logs.push(
        'Kein PDF-Compiler verfügbar: weder nativer LaTeX (pdflatex/xelatex/lualatex) noch Chromium für den integrierten Renderer.',
      );
      ok = false;
    }
  } catch (err) {
    logs.push(`Compiler-Fehler: ${err?.message || String(err)}`);
    ok = false;
    if (!requireNativeOnly && hasBuiltinPdfEngine() && !builtMeta) {
      try {
        usedBuiltinFallback = true;
        builtMeta = await compileBuiltInPdf(sourcePath, text, outPdf, {
          template: options.template || '',
          columns: options.columns,
          citations: options.citations || {},
          references: options.references || [],
          resolveFigureFile,
        });
        if (builtMeta.log) logs.push(builtMeta.log);
        ok = builtMeta.ok;
      } catch (fallbackErr) {
        logs.push(`Built-in-Fallback fehlgeschlagen: ${fallbackErr?.message || String(fallbackErr)}`);
      }
    }
  } finally {
    if (!options.outPdfPath) buildRunning.delete(key);
  }

  const combinedLog = logs.filter(Boolean).join('\n\n').slice(-60000);
  if (combinedLog) {
    buildLogs.set(key, combinedLog);
  }
  const status = getBuildStatus(sourcePath);
  if (!ok) {
    const bang =
      nativeRes?.errorSummary ||
      combinedLog.split(/\r?\n/).find((l) => l.trim().startsWith('!')) ||
      '';
    return {
      ...status,
      ok: false,
      queued: true,
      engine: nativeRes?.engine || NATIVE_TEX_COMPILER || '',
      loadedClassPath: nativeRes?.loadedClassPath || '',
      loadedBstPath: nativeRes?.loadedBstPath || '',
      texPath: nativeRes?.texPath || '',
      logPath: nativeRes?.logPath || '',
      journalOption: nativeRes?.journalOption || options.journalOption || '',
      missingFiles: nativeRes?.missingFiles || [],
      errorSummary: bang || 'Native LaTeX-Kompilierung fehlgeschlagen.',
      message: bang
        ? `PDF-Erstellung fehlgeschlagen · ${bang.trim()}`
        : 'PDF-Erstellung fehlgeschlagen',
      log: combinedLog,
    };
  }
  const tplLabel = officialSample
    ? (options.templateObj?.label || '')
    : ((usedBuiltinFallback ? builtMeta?.templateLabel : null) || nativeRes?.templateLabel || builtMeta?.templateLabel || '');
  const tplInfo = tplLabel ? ` (${tplLabel})` : '';
  const officialSha = officialSample
    ? crypto.createHash('sha256').update(fs.readFileSync(outPdf)).digest('hex')
    : '';
  const engineName = officialSample
    ? 'publisher-pdf'
    : (usedBuiltinFallback || builtMeta?.ok
      ? 'built-in-pdf'
      : (nativeRes?.engine || DETECTED_COMPILER || ''));
  const builtinFallbackReason = nativeTried
    ? ' (natives LaTeX fehlgeschlagen)'
    : ' (kein lokales LaTeX auf diesem Server)';
  return {
    ...status,
    ok: true,
    queued: true,
    engine: engineName,
    byteExact: Boolean(officialSample),
    sha256: officialSha,
    nativeFallback: usedBuiltinFallback,
    loadedClassPath: officialSample || (usedBuiltinFallback ? '' : (nativeRes?.loadedClassPath || '')),
    loadedBstPath: usedBuiltinFallback ? '' : (nativeRes?.loadedBstPath || ''),
    texPath: usedBuiltinFallback ? '' : (nativeRes?.texPath || ''),
    logPath: usedBuiltinFallback ? '' : (nativeRes?.logPath || ''),
    journalOption: nativeRes?.journalOption || options.journalOption || '',
    columns: (usedBuiltinFallback ? builtMeta?.columns : null) || nativeRes?.columns || builtMeta?.columns || options.columns,
    template: (usedBuiltinFallback ? builtMeta?.template : null) || nativeRes?.template || builtMeta?.template || options.template || '',
    templateLabel: tplLabel,
    publisher: (usedBuiltinFallback ? builtMeta?.publisher : null) || nativeRes?.publisher || builtMeta?.publisher || '',
    bibliographyWarnings: usedBuiltinFallback ? [] : (nativeRes?.bibliographyWarnings || []),
    message: officialSample
      ? `Offizielle Verlags-PDF aus dem GitHub-Paket${tplInfo}, Byte für Byte (SHA-256 ${officialSha.slice(0, 12)}). Das ist die Musterdatei des Verlags.`
      : (usedBuiltinFallback
        ? `Vorschau-PDF aktuell${tplInfo} · integrierter Renderer${builtinFallbackReason}`
        : 'PDF aktuell' + tplInfo + (nativeRes?.bibliographyWarnings?.length ? ' · Literaturverzeichnis prüfen: ' + nativeRes.bibliographyWarnings[0] : '')),
    log: combinedLog,
  };
}

export function getBuildStatus(sourcePath) {
  const pdfPath = findPreviewPdf(sourcePath);
  const stat = pdfPath && fs.existsSync(pdfPath) ? fs.statSync(pdfPath) : null;
  const key = projectKey(sourcePath);
  const building = buildRunning.has(key);
  let srcMtime = 0;
  try {
    srcMtime = Math.floor(fs.statSync(sourcePath).mtimeMs);
  } catch {
    srcMtime = 0;
  }
  const compilerLabel = NATIVE_TEX_COMPILER
    ? `Lokaler LaTeX-Compiler aktiv: ${NATIVE_TEX_COMPILER}.`
    : DETECTED_COMPILER === 'built-in-pdf'
      ? 'Integrierter A4-PDF-Compiler (Chromium) aktiv: erstellt jederzeit saubere 1- oder 2-spaltige PDFs ohne LaTeX-Artefakte.'
      : 'Live-Vorschau aktiv.';
  const logText = buildLogs.get(key) || compilerLabel;
  return {
    building,
    queued: Boolean(DETECTED_COMPILER),
    prebuilt: !DETECTED_COMPILER,
    native_tex: Boolean(NATIVE_TEX_COMPILER),
    ok: Boolean(stat) || Boolean(DETECTED_COMPILER),
    pdf_ready: Boolean(stat),
    message: building
      ? 'PDF wird erstellt'
      : DETECTED_COMPILER
        ? stat
          ? 'PDF aktuell'
          : 'Bereit zum Erstellen'
        : stat
          ? 'Live-Vorschau aktiv'
          : 'Word-Ansicht aktiv',
    revision: stat ? String(Math.floor(stat.mtimeMs)) : '0',
    source_revision: String(srcMtime),
    mtime: stat ? Math.floor(stat.mtimeMs) : 0,
    compiler: DETECTED_COMPILER || 'prebuilt',
    log: logText,
  };
}

export function setBuildLog(sourcePath, text) {
  buildLogs.set(projectKey(sourcePath), text);
}

export function createNewProject({ name, tex, bib = '', workProfile = '', subType = '', language = '' }) {
  const slug = sanitizeSlug(name, 'manuskript');
  const suffix = crypto.randomBytes(4).toString('hex');
  const folder = path.join(PROJECTS_ROOT, `custom-${slug}-${suffix}`, 'files');
  fs.mkdirSync(folder, { recursive: true });
  const texPath = path.join(folder, 'main.tex');
  const defaultTex =
    String(tex || '').trim() ||
    [
      '\\documentclass[11pt,a4paper]{article}',
      '\\usepackage[utf8]{inputenc}',
      '\\usepackage[T1]{fontenc}',
      '\\usepackage{graphicx}',
      '\\usepackage{booktabs}',
      `\\title{${String(name || 'Neues Manuskript').replace(/[{}]/g, '')}}`,
      '\\begin{document}',
      '\\maketitle',
      '',
      '\\begin{abstract}',
      'Kurze Zusammenfassung des Manuskripts.',
      '\\end{abstract}',
      '',
      '\\section{Einleitung}',
      'Hier beginnt der Haupttext.',
      '',
      '\\bibliographystyle{plain}',
      '\\bibliography{references}',
      '\\end{document}',
      '',
    ].join('\n');

  fs.writeFileSync(texPath, defaultTex, 'utf8');
  fs.writeFileSync(path.join(folder, 'references.bib'), String(bib || ''), 'utf8');

  const key = projectKey(texPath);
  const pDir = path.join(PROJECTS_ROOT, key);
  writeJsonSafe(path.join(pDir, 'source.json'), texPath);
  writeJsonSafe(path.join(pDir, 'name.json'), { name: String(name || 'Neues Manuskript').trim().slice(0, 120) });
  if (workProfile || subType) {
    const profileValue = {
      workProfile: String(workProfile || 'custom').slice(0, 48),
      subType: String(subType || '').slice(0, 80),
      kind: String(subType || workProfile || 'Fachartikel').slice(0, 80),
      language: String(language || 'de').slice(0, 16),
      createdFromOnboarding: true,
      uiPresetVersion: 1,
    };
    writeJsonSafe(path.join(pDir, 'profile.json'), {
      version: crypto.randomUUID(),
      value: profileValue,
    });
  }
  setActiveProject(texPath);
  return {
    ok: true,
    project: key,
    name: getProjectName(texPath),
    path: path.relative(ROOT, texPath),
    workProfile: String(workProfile || ''),
    subType: String(subType || ''),
  };
}

export async function uploadProjectBundle({ name, files = [] }) {
  if (!Array.isArray(files) || !files.length) {
    throw new Error('Keine Dateien zum Hochladen ausgewählt.');
  }
  const slug = sanitizeSlug(name || files[0]?.name?.replace(/\.[^.]+$/, ''), 'projekt');
  const suffix = crypto.randomBytes(4).toString('hex');
  const baseFolder = path.join(PROJECTS_ROOT, `custom-${slug}-${suffix}`, 'files');
  fs.mkdirSync(baseFolder, { recursive: true });

  let primaryTex = '';
  let hasBib = false;

  for (const item of files) {
    const rawName = String(item?.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rawName || rawName.includes('..')) continue;
    const ext = path.extname(rawName).toLowerCase();
    const buf = item.base64
      ? Buffer.from(String(item.base64).replace(/^data:[^;]+;base64,/, ''), 'base64')
      : Buffer.from(String(item.text || ''), 'utf8');
    if (buf.length > 25 * 1024 * 1024) {
      throw new Error(`Datei ${rawName} ist größer als 25 MB.`);
    }

    if (ext === '.zip') {
      const zip = await JSZip.loadAsync(buf);
      for (const [entryName, entry] of Object.entries(zip.files)) {
        if (entry.dir) continue;
        const cleanEntry = entryName.replace(/\\/g, '/').replace(/^\/+/, '');
        if (!cleanEntry || cleanEntry.includes('..')) continue;
        const entryExt = path.extname(cleanEntry).toLowerCase();
        if (!UPLOAD_ALLOWED_EXTS.has(entryExt)) continue;
        const dest = assertPathWithin(baseFolder, path.join(baseFolder, cleanEntry));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        const content = await entry.async('nodebuffer');
        fs.writeFileSync(dest, content);
        if (entryExt === '.tex' && (!primaryTex || cleanEntry.endsWith('main.tex'))) {
          primaryTex = dest;
        }
        if (entryExt === '.bib') hasBib = true;
      }
      continue;
    }

    if (ext === '.docx') {
      const { importDocxBufferToLatex } = await import('./docx_bridge.js');
      const converted = await importDocxBufferToLatex(buf, path.basename(rawName, '.docx'));
      const dest = assertPathWithin(baseFolder, path.join(baseFolder, 'main.tex'));
      fs.writeFileSync(dest, converted.latex, 'utf8');
      primaryTex = dest;
      continue;
    }

    if (!UPLOAD_ALLOWED_EXTS.has(ext)) {
      throw new Error(`Dateityp ${ext || '(unbekannt)'} wird nicht unterstützt.`);
    }

    const safeName = ['.png', '.jpg', '.jpeg'].includes(ext) && !rawName.includes('/')
      ? path.join('figures', path.basename(rawName))
      : rawName;
    const dest = assertPathWithin(baseFolder, path.join(baseFolder, safeName));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
    if (ext === '.tex' && (!primaryTex || path.basename(dest) === 'main.tex')) {
      primaryTex = dest;
    }
    if (ext === '.bib') hasBib = true;
  }

  if (!primaryTex) {
    throw new Error('Im Upload wurde keine .tex- oder .docx-Hauptdatei gefunden.');
  }
  if (!hasBib) {
    const bibDest = path.join(path.dirname(primaryTex), 'references.bib');
    if (!fs.existsSync(bibDest)) fs.writeFileSync(bibDest, '', 'utf8');
  }

  const key = projectKey(primaryTex);
  const pDir = path.join(PROJECTS_ROOT, key);
  const displayName = String(name || path.basename(primaryTex, '.tex')).trim().slice(0, 120);
  writeJsonSafe(path.join(pDir, 'source.json'), primaryTex);
  writeJsonSafe(path.join(pDir, 'name.json'), { name: displayName });
  setActiveProject(primaryTex);
  return { ok: true, project: key, name: displayName, path: path.relative(ROOT, primaryTex) };
}

export async function exportProjectZip(sourcePath, overrideText) {
  const zip = new JSZip();
  const baseName = sanitizeSlug(getProjectName(sourcePath), 'manuskript');
  const texText = typeof overrideText === 'string' ? overrideText : readSourceText(sourcePath);

  zip.file(`${path.basename(sourcePath)}`, texText);

  const bibPath = findBibPath(sourcePath);
  if (bibPath && fs.existsSync(bibPath)) {
    zip.file(path.basename(bibPath), fs.readFileSync(bibPath));
  }

  const pdfPath = findPreviewPdf(sourcePath);
  if (pdfPath && fs.existsSync(pdfPath)) {
    zip.file(`${baseName}.pdf`, fs.readFileSync(pdfPath));
  }

  const { images } = listProjectFigures(sourcePath);
  for (const img of images) {
    const full = resolveFigureFile(sourcePath, img.path);
    if (full && fs.existsSync(full)) {
      zip.file(img.path, fs.readFileSync(full));
    }
  }

  const reviewFile = `${sourcePath}.review.json`;
  if (fs.existsSync(reviewFile)) {
    zip.file(`${path.basename(sourcePath)}.review.json`, fs.readFileSync(reviewFile));
  }

  try {
    const { exportLatexToDocxBuffer } = await import('./docx_bridge.js');
    const docxBuf = await exportLatexToDocxBuffer(sourcePath, texText);
    zip.file(`${baseName}.docx`, docxBuf);
  } catch {
    // non-fatal if docx conversion encounters malformed macro
  }

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return {
    filename: `${baseName}.zip`,
    buffer,
  };
}

export function figuresFolder(sourcePath) {
  const base = path.dirname(sourcePath);
  const vienna = path.join(base, 'Figures', 'Vienna_MES_paper');
  if (fs.existsSync(vienna)) return vienna;
  const figs = path.join(base, 'Figures');
  if (fs.existsSync(figs)) return figs;
  const lower = path.join(base, 'figures');
  fs.mkdirSync(lower, { recursive: true });
  return lower;
}

export function listProjectFigures(sourcePath) {
  const base = path.dirname(sourcePath);
  const folder = figuresFolder(sourcePath);
  let text = '';
  try {
    text = readSourceText(sourcePath);
  } catch {
    text = '';
  }

  const inTextMap = new Map();
  for (const m of text.matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/g)) {
    const rawPath = m[1].trim();
    const after = text.slice(m.index, m.index + 600);
    const capMatch = after.match(/\\caption\{([^}]*)\}/);
    inTextMap.set(rawPath, capMatch ? capMatch[1].trim() : '');
  }

  const images = [];
  const seen = new Set();

  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (!IMAGE_EXTS.has(ext)) continue;
        const rel = path.relative(base, full).replace(/\\/g, '/');
        if (seen.has(rel)) continue;
        seen.add(rel);
        const inText = inTextMap.has(rel) || inTextMap.has(entry.name);
        images.push({
          name: rel,
          path: rel,
          caption: inTextMap.get(rel) || inTextMap.get(entry.name) || '',
          in_text: inText,
          uploaded: !inText || rel.startsWith('figures/'),
        });
      }
    }
  };

  walk(path.join(base, 'Figures'));
  walk(path.join(base, 'figures'));

  return {
    folder: path.relative(ROOT, folder) || folder,
    images,
  };
}

export function resolveFigureFile(sourcePath, name) {
  const clean = String(name || '').replace(/^\/+/, '');
  if (!clean || clean.includes('..')) return '';
  const base = path.dirname(sourcePath);
  const candidates = [
    path.join(base, clean),
    path.join(figuresFolder(sourcePath), clean),
    path.join(base, 'Figures', clean),
    path.join(base, 'figures', clean),
    ...(projectKey(sourcePath) === DEFAULT_PROJECT_ID
      ? [
          path.join(ROOT, 'editing-qa-review', clean),
          path.join(ROOT, 'editing-qa-review', 'Figures', 'Vienna_MES_paper', path.basename(clean)),
        ]
      : []),
  ];
  for (const candidate of candidates) {
    try {
      const resolved = path.resolve(candidate);
      if (resolved.startsWith(path.resolve(ROOT)) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return resolved;
      }
    } catch {
      // ignore
    }
  }
  return '';
}

export function saveUploadedFigure(sourcePath, base64Data) {
  const clean = String(base64Data || '').replace(/^data:image\/[^;]+;base64,/, '');
  const buf = Buffer.from(clean, 'base64');
  if (!buf.length || buf.length > 14_000_000) {
    throw new Error('Ungültige oder zu große Bilddatei (max. 14 MB).');
  }
  const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
  if (!isPng && !isJpg) {
    throw new Error('Bitte nur PNG- oder JPEG-Bilder hochladen.');
  }
  const ext = isPng ? '.png' : '.jpg';
  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
  const folder = figuresFolder(sourcePath);
  fs.mkdirSync(folder, { recursive: true });
  const fileName = `fig-${hash}${ext}`;
  const fullPath = path.join(folder, fileName);
  fs.writeFileSync(fullPath, buf);
  const rel = path.relative(path.dirname(sourcePath), fullPath).replace(/\\/g, '/');
  return { figure: rel, name: rel };
}

export function removeUploadedFigure(sourcePath, name) {
  const file = resolveFigureFile(sourcePath, name);
  if (!file) throw new Error('Abbildung nicht gefunden.');
  assertPathWithin(path.dirname(sourcePath), file);
  fs.unlinkSync(file);
  return { ok: true };
}

export function readReviewData(sourcePath) {
  const reviewFile = `${sourcePath}.review.json`;
  const data = readJsonSafe(reviewFile, null) || { notes: [], tasks: [], talk: [], changes: [] };
  if (!data.notes?.length && projectKey(sourcePath) === DEFAULT_PROJECT_ID) {
    const inboxDir = path.join(ROOT, 'manuscript_review_inbox');
    if (fs.existsSync(inboxDir)) {
      const inboxNotes = [];
      for (const file of fs.readdirSync(inboxDir)) {
        if (!file.endsWith('.json')) continue;
        const item = readJsonSafe(path.join(inboxDir, file), null);
        if (item && (item.quote || item.comment)) inboxNotes.push(item);
      }
      if (inboxNotes.length) data.notes = inboxNotes;
    }
  }
  return data;
}

export function writeReviewData(sourcePath, payload) {
  const reviewFile = `${sourcePath}.review.json`;
  const current = readReviewData(sourcePath);
  const next = {
    notes: Array.isArray(payload?.notes) ? payload.notes : current.notes || [],
    tasks: Array.isArray(payload?.tasks) ? payload.tasks : current.tasks || [],
    talk: Array.isArray(payload?.talk) ? payload.talk : current.talk || [],
    changes: Array.isArray(payload?.changes) ? payload.changes : current.changes || [],
    updatedAt: new Date().toISOString(),
  };
  writeJsonSafe(reviewFile, next);
  return next;
}
