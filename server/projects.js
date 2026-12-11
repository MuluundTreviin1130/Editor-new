import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import JSZip from 'jszip';
import { assertPathWithin, sanitizeSlug } from './security.js';
import { compileBuiltInPdf, hasBuiltinPdfEngine } from './pdf_compiler.js';
import { compileNativeTemplatePdf, detectNativeTexTools, officialClassMatches } from './native_latex.js';

function unlinkPdfIfExists(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore
  }
}

export const ROOT = process.cwd();
export const PROJECTS_ROOT = process.env.MANUSCRIPT_PROJECTS_DIR ? path.resolve(process.env.MANUSCRIPT_PROJECTS_DIR) : path.join(ROOT, 'manuscript_projects');
export const DEFAULT_SOURCE = path.join(ROOT, 'editing-qa-review', 'main.tex');
export const DEFAULT_PROJECT_ID = 'bf2d932438bc2f3d669482ff';
export const FALLBACK_ASSET_PROJECT_ID = 'a6d0af4a85e13920fe506dcd';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.pdf', '.svg', '.webp']);
const UPLOAD_ALLOWED_EXTS = new Set(['.tex', '.bib', '.png', '.jpg', '.jpeg', '.pdf', '.svg', '.webp', '.docx', '.cls', '.sty']);

// In-memory state for active source selection and transient build logs
let activeSourcePath = fs.existsSync(DEFAULT_SOURCE) ? DEFAULT_SOURCE : '';
const buildLogs = new Map();
const buildRunning = new Set();
const buildPromises = new Map();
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
  if (!key || key === DEFAULT_PROJECT_ID) {
    if (fs.existsSync(DEFAULT_SOURCE)) return DEFAULT_SOURCE;
  }
  if (key === FALLBACK_ASSET_PROJECT_ID && fs.existsSync(DEFAULT_SOURCE)) {
    return DEFAULT_SOURCE;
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

  // Only fall back to pre-existing static layout-preview PDFs of THIS EXACT project when no PDF compiler is available
  if (!hasBuiltinPdfEngine() && !NATIVE_TEX_COMPILER) {
    const p1 = findLatestPreviewPdf(path.join(PROJECTS_ROOT, key, 'layout-preview'));
    if (p1) return p1;
  }

  return '';
}

function previewMetaPath(sourcePath) {
  return path.join(PROJECTS_ROOT, projectKey(sourcePath), 'compiled', 'preview-meta.json');
}

function sourceContentHash(text) {
  return crypto.createHash('sha1').update(String(text || ''), 'utf8').digest('hex');
}

export function recordCompiledPreviewMeta(sourcePath, { sourceText, template = '', isTemplateOverride = false } = {}) {
  try {
    const text = typeof sourceText === 'string' ? sourceText : readSourceText(sourcePath);
    const metaPath = previewMetaPath(sourcePath);
    fs.mkdirSync(path.dirname(metaPath), { recursive: true });
    fs.writeFileSync(
      metaPath,
      JSON.stringify({
        sourceHash: sourceContentHash(text),
        template: String(template || ''),
        isTemplateOverride: Boolean(isTemplateOverride),
        updatedAt: Date.now(),
      }),
      'utf8',
    );
  } catch {
    // best-effort metadata
  }
}

export function isCompiledPdfStale(sourcePath) {
  const pdf = findPreviewPdf(sourcePath);
  if (!pdf || !fs.existsSync(pdf)) return true;
  try {
    const pdfMtime = fs.statSync(pdf).mtimeMs;
    const srcMtime = fs.statSync(sourcePath).mtimeMs;
    if (srcMtime > pdfMtime) return true;
    const metaPath = previewMetaPath(sourcePath);
    if (fs.existsSync(metaPath)) {
      const meta = readJsonSafe(metaPath, null);
      if (meta?.isTemplateOverride) return true;
      if (meta?.sourceHash) {
        const curHash = sourceContentHash(readSourceText(sourcePath));
        if (curHash !== meta.sourceHash) return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

export function getReferencePdfDirs(sourcePath) {
  const dirs = [];
  const pDir = projectDir(sourcePath);
  const d1 = path.join(pDir, 'reference-pdfs');
  if (fs.existsSync(d1)) dirs.push(d1);
  if (path.resolve(sourcePath) === path.resolve(DEFAULT_SOURCE)) {
    const d2 = path.join(PROJECTS_ROOT, FALLBACK_ASSET_PROJECT_ID, 'reference-pdfs');
    if (fs.existsSync(d2) && !dirs.includes(d2)) dirs.push(d2);
  }
  return dirs;
}

export function getZoteroMapPath(sourcePath) {
  const p1 = path.join(projectDir(sourcePath), 'zotero-references.json');
  if (fs.existsSync(p1)) return p1;
  if (path.resolve(sourcePath) === path.resolve(DEFAULT_SOURCE)) {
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

export async function waitForActiveBuild(sourcePath) {
  const key = projectKey(sourcePath);
  const existing = buildPromises.get(key);
  if (existing) {
    try {
      await existing;
    } catch {
      // ignore
    }
  }
}

export async function compileProjectPdf(sourcePath, options = {}) {
  const key = projectKey(sourcePath);
  if (buildRunning.has(key) && !options.outPdfPath) {
    const existing = buildPromises.get(key);
    if (existing) {
      try {
        await existing;
      } catch {
        // proceed to fresh build with latest text
      }
    }
  }
  let resolveBuildPromise = null;
  if (!options.outPdfPath) {
    buildRunning.add(key);
    buildPromises.set(key, new Promise((r) => { resolveBuildPromise = r; }));
  }

  const logs = [];
  let ok = false;
  let builtMeta = null;
  let nativeRes = null;
  let nativeTried = false;

  const text = typeof options.sourceText === 'string' ? options.sourceText : readSourceText(sourcePath);
  const sourceDocClass = /\\documentclass(?:\[[^\]]*\])?\s*\{([\w./-]+)\}/.exec(text)?.[1]?.trim() || '';
  const sourceHasPublisherClass = Boolean(
    sourceDocClass &&
      !/^(?:article|report|book|letter|minimal|scrartcl|scrreprt|scrbook|memoir)$/i.test(sourceDocClass),
  );
  const isPublisherTemplate = Boolean(
    options.template &&
      !String(options.template).startsWith('current:') &&
      !options.templateObj?.current,
  );
  const forbidInventedPdf = Boolean(
    options.requireNativeOnly ||
      options.strictNative ||
      isPublisherTemplate ||
      sourceHasPublisherClass ||
      options.templateObj?.origin === 'publisher',
  );
  const requireNativeOnly = Boolean(options.requireNativeOnly || forbidInventedPdf);
  const outPdf = options.outPdfPath || path.join(PROJECTS_ROOT, key, 'compiled', 'preview.pdf');
  let usedBuiltinFallback = false;
  const templateForNative = options.templateObj || (isPublisherTemplate ? { id: options.template, label: options.template } : null);
  const classCheckTemplate = templateForNative || (sourceHasPublisherClass ? { docclassName: sourceDocClass } : null);

  try {
    const tools = detectNativeTexTools();
    const canBuiltin = hasBuiltinPdfEngine() && !forbidInventedPdf;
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

    if (tools.available || requireNativeOnly) {
      nativeTried = true;
      try {
        nativeRes = await compileNativeTemplatePdf({
          sourcePath,
          sourceText: text,
          template: templateForNative,
          outPdfPath: outPdf,
          columns: options.columns,
          journalOption: options.journalOption || '',
          skipAdaptation: !isPublisherTemplate,
          signal: options.signal || null,
          onPhase: options.onPhase || null,
        });
        if (nativeRes.cancelled) {
          return {
            ...getBuildStatus(sourcePath),
            ok: false,
            cancelled: true,
            engine: nativeRes.engine || NATIVE_TEX_COMPILER || '',
            errorSummary: nativeRes.errorSummary || 'Kompilierung durch eine neuere Anfrage abgelöst.',
            message: nativeRes.errorSummary || 'Kompilierung durch eine neuere Anfrage abgelöst.',
            log: '',
          };
        }
        if (nativeRes.log) logs.push(nativeRes.log);
        ok = Boolean(nativeRes.ok);
        if (ok && forbidInventedPdf && !officialClassMatches(classCheckTemplate, nativeRes.loadedClassPath)) {
          ok = false;
          unlinkPdfIfExists(outPdf);
          nativeRes = {
            ...nativeRes,
            ok: false,
            pdfPath: '',
            errorSummary: `Geladene Klasse „${nativeRes.loadedClassPath || 'unbekannt'}“ ist nicht die offizielle Verlagsvorlage. Es wird kein PDF ausgegeben.`,
          };
          logs.push(nativeRes.errorSummary);
        }
      } catch (nativeErr) {
        logs.push(`Nativer Compiler-Fehler: ${nativeErr?.message || String(nativeErr)}`);
        ok = false;
      }
      if (!ok) unlinkPdfIfExists(outPdf);
      if (!ok && !forbidInventedPdf && canBuiltin) {
        await runBuiltin(true);
      }
    } else if (canBuiltin) {
      await runBuiltin(false);
    } else if (forbidInventedPdf) {
      nativeTried = true;
      logs.push(
        'Verlagsvorlage: ohne natives LaTeX (pdflatex/xelatex/lualatex) wird kein PDF gebaut. Ein Chromium-Nachbau der Vorlage ist deaktiviert.',
      );
      ok = false;
      unlinkPdfIfExists(outPdf);
    } else {
      logs.push(
        'Kein PDF-Compiler verfügbar: weder nativer LaTeX (pdflatex/xelatex/lualatex) noch Chromium für den integrierten Renderer.',
      );
      ok = false;
    }
  } catch (err) {
    logs.push(`Compiler-Fehler: ${err?.message || String(err)}`);
    ok = false;
    unlinkPdfIfExists(outPdf);
    if (!forbidInventedPdf && hasBuiltinPdfEngine() && !builtMeta) {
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
        unlinkPdfIfExists(outPdf);
      }
    }
  } finally {
    if (!options.outPdfPath) {
      buildRunning.delete(key);
      buildPromises.delete(key);
      if (resolveBuildPromise) resolveBuildPromise();
    }
  }

  const combinedLog = logs.filter(Boolean).join('\n\n').slice(-60000);
  if (combinedLog) {
    buildLogs.set(key, combinedLog);
  }
  if (ok && !options.outPdfPath) {
    recordCompiledPreviewMeta(sourcePath, {
      sourceText: text,
      template: options.template || '',
      isTemplateOverride: isPublisherTemplate,
    });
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
      nativeFallback: false,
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
  const tplLabel = (usedBuiltinFallback ? builtMeta?.templateLabel : null) || nativeRes?.templateLabel || builtMeta?.templateLabel || '';
  const tplInfo = tplLabel ? ` (${tplLabel})` : '';
  const engineName = usedBuiltinFallback || builtMeta?.ok
    ? 'built-in-pdf'
    : (nativeRes?.engine || DETECTED_COMPILER || '');
  const builtinFallbackReason = nativeTried
    ? ' (natives LaTeX fehlgeschlagen)'
    : ' (kein lokales LaTeX auf diesem Server)';
  return {
    ...status,
    ok: true,
    queued: true,
    engine: engineName,
    nativeFallback: usedBuiltinFallback,
    loadedClassPath: usedBuiltinFallback ? '' : (nativeRes?.loadedClassPath || ''),
    loadedBstPath: usedBuiltinFallback ? '' : (nativeRes?.loadedBstPath || ''),
    texPath: usedBuiltinFallback ? '' : (nativeRes?.texPath || ''),
    logPath: usedBuiltinFallback ? '' : (nativeRes?.logPath || ''),
    journalOption: nativeRes?.journalOption || options.journalOption || '',
    columns: (usedBuiltinFallback ? builtMeta?.columns : null) || nativeRes?.columns || builtMeta?.columns || options.columns,
    template: (usedBuiltinFallback ? builtMeta?.template : null) || nativeRes?.template || builtMeta?.template || options.template || '',
    templateLabel: tplLabel,
    publisher: (usedBuiltinFallback ? builtMeta?.publisher : null) || nativeRes?.publisher || builtMeta?.publisher || '',
    bibliographyWarnings: usedBuiltinFallback ? [] : (nativeRes?.bibliographyWarnings || []),
    message: usedBuiltinFallback
      ? `Vorschau-PDF aktuell${tplInfo} · integrierter Renderer${builtinFallbackReason}`
      : 'PDF aktuell' + tplInfo + (nativeRes?.bibliographyWarnings?.length ? ' · Literaturverzeichnis prüfen: ' + nativeRes.bibliographyWarnings[0] : ''),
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
    stale: stat ? isCompiledPdfStale(sourcePath) : true,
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

function escapeLatexTextForImport(str) {
  return String(str || '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([%&_#$])/g, '\\$1')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}');
}

async function extractPdfTextFromBuffer(buf) {
  const tmpFile = path.join(os.tmpdir(), `4w-pdf-import-${crypto.randomBytes(6).toString('hex')}.pdf`);
  try {
    fs.writeFileSync(tmpFile, buf);
    const out = execFileSync('pdftotext', ['-enc', 'UTF-8', '-nopgbrk', tmpFile, '-'], {
      timeout: 25000,
      maxBuffer: 16 * 1024 * 1024,
      encoding: 'utf8',
    });
    if (out && out.trim().length > 20) return out;
  } catch {
    // Fallback to pdfjs-dist below
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true }).promise;
    const pages = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      let lastY = null;
      let pageStr = '';
      for (const item of tc.items || []) {
        const str = String(item?.str || '');
        if (!str) continue;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
          pageStr += Math.abs(y - lastY) > 18 ? '\n\n' : '\n';
        } else if (pageStr && !pageStr.endsWith(' ') && !pageStr.endsWith('\n')) {
          pageStr += ' ';
        }
        pageStr += str;
        if (y !== null) lastY = y;
      }
      pages.push(pageStr.trim());
    }
    return pages.join('\n\n');
  } catch (err) {
    throw new Error(`PDF konnte nicht eingelesen werden: ${err?.message || 'Unbekannter Fehler'}`);
  }
}

export async function importPdfBufferToLatex(buf, fallbackTitle = 'Importiertes Dokument', language = 'de') {
  const rawText = await extractPdfTextFromBuffer(buf);
  const normalized = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/-\n([a-zäöüß])/g, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) {
    throw new Error('Das PDF enthält keinen extrahierbaren Text (möglicherweise ein reiner Bild-Scan).');
  }

  const rawBlocks = normalized.split(/\n{2,}/).map((b) => b.replace(/\n+/g, ' ').replace(/\s{2,}/g, ' ').trim()).filter(Boolean);
  let docTitle = String(fallbackTitle || 'Importiertes Dokument').trim();
  const bodyLines = [];
  let abstractText = '';
  let idx = 0;

  if (rawBlocks.length > 1 && rawBlocks[0].length >= 4 && rawBlocks[0].length <= 160 && !/[.!?]$/.test(rawBlocks[0])) {
    docTitle = rawBlocks[0];
    idx = 1;
  }

  for (; idx < rawBlocks.length; idx++) {
    const blk = rawBlocks[idx];
    if (/^(?:abstract|zusammenfassung)[:.\s]*$/i.test(blk) && idx + 1 < rawBlocks.length) {
      abstractText = rawBlocks[++idx];
      continue;
    }
    const absInline = /^(?:abstract|zusammenfassung)[:.\s]+([\s\S]+)$/i.exec(blk);
    if (absInline && !abstractText && idx < 4) {
      abstractText = absInline[1].trim();
      continue;
    }
    const subSubM = /^(\d+\.\d+\.\d+)\.?\s+([^\n]{2,110})$/.exec(blk);
    if (subSubM && !/[.!?]$/.test(subSubM[2])) {
      bodyLines.push(`\\subsubsection{${escapeLatexTextForImport(subSubM[2])}}`);
      continue;
    }
    const subM = /^(\d+\.\d+)\.?\s+([^\n]{2,110})$/.exec(blk);
    if (subM && !/[.!?]$/.test(subM[2])) {
      bodyLines.push(`\\subsection{${escapeLatexTextForImport(subM[2])}}`);
      continue;
    }
    const secM = /^(\d+)\.?\s+([A-ZÄÖÜ][^\n]{2,100})$/.exec(blk);
    if (secM && !/[.!?]$/.test(secM[2])) {
      bodyLines.push(`\\section{${escapeLatexTextForImport(secM[2])}}`);
      continue;
    }
    if (
      blk.length >= 3 &&
      blk.length <= 72 &&
      /^(?:Introduction|Einleitung|Background|Grundlagen|Methods?|Methodik|Methodology|Materials and Methods|Results?|Ergebnisse|Discussion|Diskussion|Conclusions?|Fazit|Schlussfolgerung|References|Literatur|Acknowledgements?|Danksagung)$/i.test(blk)
    ) {
      bodyLines.push(`\\section{${escapeLatexTextForImport(blk)}}`);
      continue;
    }
    bodyLines.push(escapeLatexTextForImport(blk));
  }

  const babelOpt = language === 'en' ? 'english' : 'ngerman';
  const texParts = [
    '\\documentclass[11pt,a4paper]{article}',
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage[T1]{fontenc}',
    `\\usepackage[${babelOpt}]{babel}`,
    '\\usepackage{graphicx}',
    '\\usepackage{booktabs}',
    '\\usepackage{amsmath,amssymb}',
    '\\usepackage{hyperref}',
    `\\title{${escapeLatexTextForImport(docTitle)}}`,
    '\\date{}',
    '\\begin{document}',
    '\\maketitle',
    '',
  ];
  if (abstractText) {
    texParts.push('\\begin{abstract}', escapeLatexTextForImport(abstractText), '\\end{abstract}', '');
  }
  if (!bodyLines.some((l) => l.startsWith('\\section{'))) {
    texParts.push(language === 'en' ? '\\section{Overview}' : '\\section{Inhalt}', '');
  }
  texParts.push(bodyLines.join('\n\n'), '', '\\end{document}', '');
  return { latex: texParts.join('\n'), title: docTitle };
}

export function createNewProject({ name, tex, bib = '', workProfile = '', subType = '', language = '', citationStyle = '' }) {
  const slug = sanitizeSlug(name, 'manuskript');
  const suffix = crypto.randomBytes(4).toString('hex');
  const folder = path.join(PROJECTS_ROOT, `custom-${slug}-${suffix}`, 'files');
  fs.mkdirSync(folder, { recursive: true });
  const texPath = path.join(folder, 'main.tex');
  const babelOpt = String(language || 'de').toLowerCase().startsWith('en') ? 'english' : 'ngerman';
  const defaultTex =
    String(tex || '').trim() ||
    [
      '\\documentclass[11pt,a4paper]{article}',
      '\\usepackage[utf8]{inputenc}',
      '\\usepackage[T1]{fontenc}',
      `\\usepackage[${babelOpt}]{babel}`,
      '\\usepackage{graphicx}',
      '\\usepackage{booktabs}',
      '\\usepackage{amsmath,amssymb}',
      `\\title{${String(name || 'Neues Manuskript').replace(/[{}]/g, '')}}`,
      '\\date{}',
      '\\begin{document}',
      '\\maketitle',
      '',
      '\\begin{abstract}',
      babelOpt === 'english' ? 'Brief summary of the document.' : 'Kurze Zusammenfassung des Dokuments.',
      '\\end{abstract}',
      '',
      babelOpt === 'english' ? '\\section{Introduction}' : '\\section{Einleitung}',
      babelOpt === 'english' ? 'Start writing your main text here.' : 'Hier beginnt der Haupttext.',
      '',
      '\\bibliographystyle{plain}',
      '\\bibliography{references}',
      '\\end{document}',
      '',
    ].join('\n');

  fs.writeFileSync(texPath, defaultTex, 'utf8');
  fs.writeFileSync(path.join(folder, 'references.bib'), String(bib || ''), 'utf8');
  try {
    attachReferencedFigures(texPath, defaultTex);
  } catch {
    // graphics fallback is best-effort
  }

  const key = projectKey(texPath);
  const pDir = path.join(PROJECTS_ROOT, key);
  writeJsonSafe(path.join(pDir, 'source.json'), texPath);
  writeJsonSafe(path.join(pDir, 'name.json'), { name: String(name || 'Neues Manuskript').trim().slice(0, 120) });
  if (workProfile || subType || language || citationStyle) {
    const profileValue = {
      workProfile: String(workProfile || 'custom').slice(0, 48),
      subType: String(subType || '').slice(0, 80),
      kind: String(subType || workProfile || 'Dokument').slice(0, 80),
      language: String(language || 'de').slice(0, 16),
      citationStyle: String(citationStyle || '').slice(0, 32),
      templateMode: 'neutral',
      createdFromOnboarding: true,
      uiPresetVersion: 2,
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

export async function uploadProjectBundle({ name, files = [], workProfile = '', subType = '', language = 'de', citationStyle = '' }) {
  if (!Array.isArray(files) || !files.length) {
    throw new Error('Keine Dateien zum Hochladen ausgewählt.');
  }
  const slug = sanitizeSlug(name || files[0]?.name?.replace(/\.[^.]+$/, ''), 'projekt');
  const suffix = crypto.randomBytes(4).toString('hex');
  const baseFolder = path.join(PROJECTS_ROOT, `custom-${slug}-${suffix}`, 'files');
  fs.mkdirSync(baseFolder, { recursive: true });

  let primaryTex = '';
  let hasBib = false;
  const uploadedPdfCandidates = [];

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

    if (ext === '.pdf') {
      uploadedPdfCandidates.push({ rawName, buf });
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

  if (!primaryTex && uploadedPdfCandidates.length) {
    const firstPdf = uploadedPdfCandidates[0];
    const converted = await importPdfBufferToLatex(
      firstPdf.buf,
      name || path.basename(firstPdf.rawName, '.pdf'),
      language || 'de'
    );
    const dest = assertPathWithin(baseFolder, path.join(baseFolder, 'main.tex'));
    fs.writeFileSync(dest, converted.latex, 'utf8');
    primaryTex = dest;
  }

  if (!primaryTex) {
    throw new Error('Im Upload wurde keine .tex-, .docx- oder .pdf-Hauptdatei gefunden.');
  }
  if (!hasBib) {
    const bibDest = path.join(path.dirname(primaryTex), 'references.bib');
    if (!fs.existsSync(bibDest)) fs.writeFileSync(bibDest, '', 'utf8');
  }

  try {
    attachReferencedFigures(primaryTex);
  } catch {
    // graphics fallback is best-effort; compile still reports missing files
  }

  const key = projectKey(primaryTex);
  const pDir = path.join(PROJECTS_ROOT, key);
  const displayName = String(name || path.basename(primaryTex, '.tex')).trim().slice(0, 120);
  writeJsonSafe(path.join(pDir, 'source.json'), primaryTex);
  writeJsonSafe(path.join(pDir, 'name.json'), { name: displayName });
  if (workProfile || subType || language || citationStyle) {
    writeJsonSafe(path.join(pDir, 'profile.json'), {
      version: crypto.randomUUID(),
      value: {
        workProfile: String(workProfile || 'custom').slice(0, 48),
        subType: String(subType || '').slice(0, 80),
        kind: String(subType || workProfile || 'Dokument').slice(0, 80),
        language: String(language || 'de').slice(0, 16),
        citationStyle: String(citationStyle || '').slice(0, 32),
        templateMode: 'neutral',
        createdFromOnboarding: true,
        uiPresetVersion: 2,
      },
    });
  }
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
  if (path.resolve(sourcePath) === path.resolve(DEFAULT_SOURCE)) {
    const vienna = path.join(base, 'Figures', 'Vienna_MES_paper');
    if (fs.existsSync(vienna)) return vienna;
  }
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

  // Track exact figure numbers (Abb. 1, Abb. 2, ...) and captions in manuscript order
  const inTextMap = new Map();
  let figNum = 0;
  for (const m of text.matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/g)) {
    figNum += 1;
    const rawPath = m[1].trim();
    const after = text.slice(m.index, m.index + 700);
    const capMatch = after.match(/\\caption(?:\[[^\]]*\])?\{([^}]*)\}/);
    const baseName = path.basename(rawPath);
    const entry = {
      caption: capMatch ? capMatch[1].trim() : '',
      figNumbers: [],
    };
    const prev = inTextMap.get(rawPath) || inTextMap.get(baseName) || entry;
    prev.figNumbers.push(figNum);
    if (entry.caption && !prev.caption) prev.caption = entry.caption;
    inTextMap.set(rawPath, prev);
    inTextMap.set(baseName, prev);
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
        // Skip SVG companion when a matching PNG already exists (we attach svgPath to the PNG card)
        const baseNoExt = entry.name.slice(0, entry.name.length - ext.length);
        if (ext === '.svg' && fs.existsSync(path.join(dir, `${baseNoExt}.png`))) continue;
        const rel = path.relative(base, full).replace(/\\/g, '/');
        if (seen.has(rel)) continue;
        seen.add(rel);
        const usage = inTextMap.get(rel) || inTextMap.get(entry.name) || null;
        const inText = Boolean(usage);
        let stat = null;
        try { stat = fs.statSync(full); } catch { stat = null; }
        const studioJsonPath = path.join(dir, `${baseNoExt}.studio.json`);
        const hasStudioConfig = fs.existsSync(studioJsonPath);
        const svgCompanion = path.join(dir, `${baseNoExt}.svg`);
        const svgRel = ext !== '.svg' && fs.existsSync(svgCompanion)
          ? path.relative(base, svgCompanion).replace(/\\/g, '/')
          : (ext === '.svg' ? rel : '');
        let studioTitle = '';
        if (hasStudioConfig) {
          try {
            const cfg = JSON.parse(fs.readFileSync(studioJsonPath, 'utf8'));
            studioTitle = String(cfg?.title || cfg?.caption || '').trim();
          } catch { /* ignore */ }
        }
        images.push({
          name: rel,
          displayName: entry.name,
          path: rel,
          ext: ext.replace('.', '').toUpperCase(),
          size: Number(stat?.size || 0),
          updatedAt: stat?.mtime ? stat.mtime.toISOString() : '',
          caption: usage?.caption || studioTitle || '',
          in_text: inText,
          usageCount: usage ? usage.figNumbers.length : 0,
          figureNumbers: usage ? usage.figNumbers : [],
          hasStudioConfig,
          svgPath: svgRel,
          sourceKind: hasStudioConfig ? 'studio' : (rel.startsWith('figures/') ? 'upload' : 'project'),
          uploaded: !inText || rel.startsWith('figures/'),
        });
      }
    }
  };

  walk(path.join(base, 'Figures'));
  walk(path.join(base, 'figures'));
  images.sort((a, b) => (Number(b.in_text) - Number(a.in_text)) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

  return {
    project: getProjectName(sourcePath),
    projectKey: projectKey(sourcePath),
    folder: path.relative(ROOT, folder) || folder,
    inTextCount: images.filter((i) => i.in_text).length,
    unusedCount: images.filter((i) => !i.in_text).length,
    studioCount: images.filter((i) => i.hasStudioConfig).length,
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
    path.join(ROOT, 'editing-qa-review', clean),
    path.join(ROOT, 'editing-qa-review', 'Figures', path.basename(clean)),
    path.join(ROOT, 'editing-qa-review', 'Figures', 'Vienna_MES_paper', path.basename(clean)),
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

function listIncludeGraphicsPaths(text) {
  return [...String(text || '').matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/g)]
    .map((m) => String(m[1] || '').trim().replace(/\\+/g, '/'))
    .filter((rel) => rel && !rel.includes('..'));
}

function walkFindImageByBasename(dir, basename, depth = 0) {
  if (depth > 6 || !dir || !basename || !fs.existsSync(dir)) return '';
  try {
    const direct = path.join(dir, basename);
    if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
      const hit = walkFindImageByBasename(path.join(dir, ent.name), basename, depth + 1);
      if (hit) return hit;
    }
  } catch {
    return '';
  }
  return '';
}

/** Copy referenced images into the project at the path \\includegraphics expects. */
export function attachReferencedFigures(sourcePath, text = '') {
  const src = String(text || (fs.existsSync(sourcePath) ? fs.readFileSync(sourcePath, 'utf8') : ''));
  const projectDir = path.dirname(sourcePath);
  const attached = [];
  for (const rel of listIncludeGraphicsPaths(src)) {
    const dest = path.join(projectDir, rel);
    if (fs.existsSync(dest)) continue;
    const found =
      resolveFigureFile(sourcePath, rel) ||
      walkFindImageByBasename(projectDir, path.basename(rel)) ||
      walkFindImageByBasename(path.join(ROOT, 'editing-qa-review', 'Figures'), path.basename(rel));
    if (!found || path.resolve(found) === path.resolve(dest)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(found, dest);
    attached.push(rel);
  }
  return attached;
}

export function saveUploadedFigure(sourcePath, base64Data, customName = '') {
  const raw = String(base64Data || '').trim();
  const isSvgData = /^data:image\/svg\+xml/i.test(raw) || raw.startsWith('<svg');
  const folder = figuresFolder(sourcePath);
  fs.mkdirSync(folder, { recursive: true });

  if (isSvgData) {
    const svgText = raw.startsWith('<svg')
      ? raw
      : Buffer.from(raw.replace(/^data:image\/svg\+xml;base64,/, ''), 'base64').toString('utf8');
    if (!svgText.includes('<svg') || svgText.length > 6_000_000) {
      throw new Error('Ungültige oder zu große SVG-Datei.');
    }
    const slug = sanitizeSlug(customName || 'grafik', 'grafik');
    const hash = crypto.createHash('sha256').update(svgText).digest('hex').slice(0, 8);
    const fileName = `${slug}-${hash}.svg`;
    const fullPath = path.resolve(folder, fileName);
    assertPathWithin(folder, fullPath);
    fs.writeFileSync(fullPath, svgText, 'utf8');
    const rel = path.relative(path.dirname(sourcePath), fullPath).replace(/\\/g, '/');
    return { figure: rel, name: rel };
  }

  const clean = raw.replace(/^data:image\/[^;]+;base64,/, '');
  const buf = Buffer.from(clean, 'base64');
  if (!buf.length || buf.length > 14_000_000) {
    throw new Error('Ungültige oder zu große Bilddatei (max. 14 MB).');
  }
  const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
  const isWebp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  if (!isPng && !isJpg && !isWebp) {
    throw new Error('Bitte nur PNG-, JPEG-, WEBP- oder SVG-Bilder hochladen.');
  }
  const ext = isPng ? '.png' : isWebp ? '.webp' : '.jpg';
  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
  const slug = customName ? sanitizeSlug(path.basename(customName, path.extname(customName)), 'fig') : 'fig';
  const fileName = `${slug}-${hash}${ext}`;
  const fullPath = path.resolve(folder, fileName);
  assertPathWithin(folder, fullPath);
  fs.writeFileSync(fullPath, buf);
  const rel = path.relative(path.dirname(sourcePath), fullPath).replace(/\\/g, '/');
  return { figure: rel, name: rel };
}

export function saveStudioFigure(sourcePath, { filename = 'bibliometrie-panel', pngBase64 = '', svgText = '', studioConfig = null, caption = '' } = {}) {
  const folder = figuresFolder(sourcePath);
  fs.mkdirSync(folder, { recursive: true });
  const baseSlug = sanitizeSlug(path.basename(String(filename || 'bibliometrie-panel'), path.extname(String(filename || ''))), 'bibliometrie-panel');
  const stamp = crypto.randomBytes(3).toString('hex');
  const stem = `${baseSlug}-${stamp}`;

  let primaryRel = '';
  let svgRel = '';

  if (pngBase64) {
    const clean = String(pngBase64).replace(/^data:image\/[^;]+;base64,/, '');
    const buf = Buffer.from(clean, 'base64');
    if (!buf.length || buf.length > 14_000_000) {
      throw new Error('Ungültige PNG-Daten (max. 14 MB).');
    }
    const pngPath = path.resolve(folder, `${stem}.png`);
    assertPathWithin(folder, pngPath);
    fs.writeFileSync(pngPath, buf);
    primaryRel = path.relative(path.dirname(sourcePath), pngPath).replace(/\\/g, '/');
  }

  if (svgText && String(svgText).includes('<svg')) {
    const svgPath = path.resolve(folder, `${stem}.svg`);
    assertPathWithin(folder, svgPath);
    fs.writeFileSync(svgPath, String(svgText), 'utf8');
    svgRel = path.relative(path.dirname(sourcePath), svgPath).replace(/\\/g, '/');
    if (!primaryRel) primaryRel = svgRel;
  }

  if (!primaryRel) {
    throw new Error('Weder PNG noch SVG für das Grafik-Panel übergeben.');
  }

  if (studioConfig && typeof studioConfig === 'object') {
    const cfgPath = path.resolve(folder, `${stem}.studio.json`);
    assertPathWithin(folder, cfgPath);
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({ ...studioConfig, caption: caption || studioConfig.caption || '', savedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  }

  const labelKey = `fig:${baseSlug.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}`;
  const cleanCaption = String(caption || baseSlug.replace(/[-_]+/g, ' ')).replace(/[{}]/g, '').trim();
  const latexSnippet = [
    '\\begin{figure}[t]',
    '  \\centering',
    `  \\includegraphics[width=\\linewidth]{${primaryRel}}`,
    `  \\caption{${cleanCaption}.}`,
    `  \\label{${labelKey}}`,
    '\\end{figure}',
  ].join('\n');

  return {
    ok: true,
    figure: primaryRel,
    relPath: primaryRel,
    svgPath: svgRel,
    labelKey,
    latexSnippet,
  };
}

export function getStudioFigureConfig(sourcePath, name) {
  const file = resolveFigureFile(sourcePath, name);
  if (!file) throw new Error('Abbildung nicht gefunden.');
  assertPathWithin(path.dirname(sourcePath), file);
  const ext = path.extname(file);
  const cfgPath = `${file.slice(0, file.length - ext.length)}.studio.json`;
  assertPathWithin(path.dirname(sourcePath), cfgPath);
  if (!fs.existsSync(cfgPath)) throw new Error('Für diese Abbildung liegt keine Grafik-Studio-Konfiguration vor.');
  return { ok: true, name, config: JSON.parse(fs.readFileSync(cfgPath, 'utf8')) };
}

export function renameProjectFigure(sourcePath, oldName, newBaseName, { updateManuscript = true } = {}) {
  const file = resolveFigureFile(sourcePath, oldName);
  if (!file) throw new Error('Abbildung nicht gefunden.');
  const projBase = path.dirname(sourcePath);
  assertPathWithin(projBase, file);
  const dir = path.dirname(file);
  const ext = path.extname(file);
  const oldStem = path.basename(file, ext);
  const newStem = sanitizeSlug(path.basename(String(newBaseName || ''), path.extname(String(newBaseName || ''))), '');
  if (!newStem) throw new Error('Bitte einen gültigen neuen Dateinamen angeben.');

  const nextFile = path.resolve(dir, `${newStem}${ext}`);
  assertPathWithin(dir, nextFile);
  if (nextFile !== file && fs.existsSync(nextFile)) {
    throw new Error(`Eine Abbildung namens „${newStem}${ext}“ existiert bereits in diesem Projekt.`);
  }
  const oldRel = path.relative(projBase, file).replace(/\\/g, '/');
  const newRel = path.relative(projBase, nextFile).replace(/\\/g, '/');
  if (nextFile !== file) {
    fs.renameSync(file, nextFile);
    // Rename companion .svg and .studio.json if present
    for (const sideExt of ['.svg', '.studio.json']) {
      if (sideExt === ext) continue;
      const sOld = path.resolve(dir, `${oldStem}${sideExt}`);
      const sNew = path.resolve(dir, `${newStem}${sideExt}`);
      if (fs.existsSync(sOld) && !fs.existsSync(sNew)) {
        fs.renameSync(sOld, sNew);
      }
    }
    if (updateManuscript && oldRel !== newRel) {
      try {
        const tex = readSourceText(sourcePath);
        const updated = tex
          .replaceAll(`{${oldRel}}`, `{${newRel}}`)
          .replaceAll(`{${path.basename(oldRel)}}`, `{${path.basename(newRel)}}`);
        if (updated !== tex) saveSourceText(sourcePath, updated);
      } catch { /* ignore */ }
    }
  }
  return { ok: true, oldName: oldRel, newName: newRel };
}

export function removeUploadedFigure(sourcePath, name) {
  const file = resolveFigureFile(sourcePath, name);
  if (!file) throw new Error('Abbildung nicht gefunden.');
  assertPathWithin(path.dirname(sourcePath), file);
  const dir = path.dirname(file);
  const ext = path.extname(file);
  const stem = path.basename(file, ext);
  fs.unlinkSync(file);
  // Clean companion .studio.json and .svg if deleting primary PNG
  for (const sideExt of ['.studio.json', '.svg']) {
    if (sideExt === ext) continue;
    try {
      const side = path.resolve(dir, `${stem}${sideExt}`);
      assertPathWithin(dir, side);
      if (fs.existsSync(side)) fs.unlinkSync(side);
    } catch { /* ignore */ }
  }
  return { ok: true };
}

export function readReviewData(sourcePath) {
  const reviewFile = `${sourcePath}.review.json`;
  const data = readJsonSafe(reviewFile, null) || { notes: [], tasks: [], talk: [], changes: [] };
  if (!data.notes?.length && path.resolve(sourcePath) === path.resolve(DEFAULT_SOURCE)) {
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
