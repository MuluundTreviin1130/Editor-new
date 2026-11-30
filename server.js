import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  ROOT,
  DETECTED_COMPILER,
  projectKey,
  getProjectForRequest,
  setActiveProject,
  getProjectName,
  setProjectName,
  listProjects,
  readSourceText,
  saveSourceText,
  findBibPath,
  findPreviewPdf,
  getBuildStatus,
  compileProjectPdf,
  listProjectFigures,
  resolveFigureFile,
  saveUploadedFigure,
  removeUploadedFigure,
  readReviewData,
  writeReviewData,
  createNewProject,
  uploadProjectBundle,
  exportProjectZip,
} from './server/projects.js';
import {
  browserBlocks,
  getParagraphStyles,
  setParagraphStyles,
} from './server/projection.js';
import {
  citationKeys,
  citationForms,
  listReferences,
  findLocalReferencePdf,
  searchCitations,
  importDoiToBib,
  importMetadataToBib,
  importRawBibtex,
  saveZoteroWeb,
  hasZoteroWeb,
} from './server/references.js';
import { lookupThesaurus } from './server/thesaurus.js';
import {
  listTemplates,
  applyTemplate,
  resetTemplate,
  setDocumentColumns,
  createTemplatePreview,
  importTemplateBundle,
} from './server/templates.js';
import {
  saveSecret,
  listPeople,
  savePeople,
  listTeam,
  addTeamInvite,
  setTeamMemberName,
  searchJournals,
  searchInstitutions,
  searchOrcid,
  searchSynonymsRemote,
  searchLiterature,
  getCloudInfo,
  setCloudTarget,
  sendSlackNotification,
  sendWebhookNotification,
} from './server/services.js';
import {
  getCapabilities,
  generateAuthoring,
  translateDraft,
  reviewComment,
  checkLanguageTool,
} from './server/language.js';
import {
  exportLatexToDocxBuffer,
  importDocxBufferToLatex,
} from './server/docx_bridge.js';
import {
  subscribeReviewStream,
  broadcastReviewEvent,
  getGitHubStatus,
  connectGitHubPat,
  disconnectGitHub,
  listGitHubBranches,
  previewGitHubBranch,
  pushGitHubBranch,
  listGitHubImages,
  fetchGitHubImage,
} from './server/integrations.js';
import {
  assertPathWithin,
  sanitizeSlug,
  isPasscodeEnabled,
  isAuthenticatedRequest,
  verifyPasscode,
  issueSessionCookie,
  clearSessionCookie,
  requireAuthIfEnabled,
} from './server/security.js';

const PORT = Number(
  process.env.APP_PORT || (process.env.STANDALONE === '1' ? process.env.PORT : 3000) || 3000
);
const HOST = process.env.HOST || '0.0.0.0';

const WRITING_FILES = {
  'grammar_worker.mjs': path.join(ROOT, 'manuscript_grammar.mjs'),
  'style_rules.mjs': path.join(ROOT, 'manuscript_style_rules.mjs'),
  'gdrive.mjs': path.join(ROOT, 'manuscript_gdrive.mjs'),
  'writing_review.mjs': path.join(ROOT, 'manuscript_writing_review.mjs'),
  'authoring.mjs': path.join(ROOT, 'manuscript_authoring.mjs'),
  'word.mjs': path.join(ROOT, 'manuscript_word.mjs'),
  'citations.mjs': path.join(ROOT, 'manuscript_citations.mjs'),
  'shared.mjs': path.join(ROOT, 'manuscript_shared.mjs'),
  'word_tools.mjs': path.join(ROOT, 'manuscript_word_tools.mjs'),
  'comments.mjs': path.join(ROOT, 'manuscript_comments.mjs'),
  'references.mjs': path.join(ROOT, 'manuscript_references.mjs'),
  'shell.mjs': path.join(ROOT, 'manuscript_shell.mjs'),
  'shell_dialogs.mjs': path.join(ROOT, 'manuscript_shell_dialogs.mjs'),
  'shell.css': path.join(ROOT, 'manuscript_shell.css'),
  'latexsource.mjs': path.join(ROOT, 'manuscript_latexsource.mjs'),
  'index.js': path.join(ROOT, 'manuscript_harper', 'index.js'),
  'BinaryModule-DTTQwokQ.js': path.join(ROOT, 'manuscript_harper', 'BinaryModule-DTTQwokQ.js'),
  'slimBinary.js': path.join(ROOT, 'manuscript_harper', 'slimBinary.js'),
  'harper_wasm_slim_bg.wasm': path.join(ROOT, 'node_modules', 'harper.js', 'dist', 'harper_wasm_slim_bg.wasm'),
};

const wordSessions = new Map();

function buildWordHtml() {
  const mainHtml = fs.readFileSync(path.join(ROOT, 'latex_split.html'), 'utf8');
  const wordHtml = fs.readFileSync(path.join(ROOT, 'manuscript_word.html'), 'utf8');

  const styleMatch = /<style>([\s\S]*?)<\/style>/.exec(mainHtml);
  const sharedStyle = styleMatch ? styleMatch[1] : '';

  const extractDialog = (id) => {
    const re = new RegExp(`<dialog id="${id}"[^>]*>[\\s\\S]*?<\\/dialog>`);
    const m = re.exec(mainHtml);
    return m ? m[0] : '';
  };

  const authoring = extractDialog('authoring-dialog');
  const github = extractDialog('github-dialog');
  const comments = `${extractDialog('note-compose')}\n${extractDialog('note-inbox')}`;

  return wordHtml
    .replace('<!--SHARED_STYLE-->', sharedStyle)
    .replace('<!--AUTHORING-->', authoring)
    .replace('<!--GITHUB-->', github)
    .replace('<!--COMMENTS-->', comments);
}

const app = express();
app.use(express.json({ limit: '35mb' }));

// Health check for Docker / reverse proxies
app.get('/health', (_req, res) => {
  res.json({ ok: true, compiler: DETECTED_COMPILER || 'prebuilt' });
});

// Optional passcode auth endpoints (inactive unless MANUSCRIPT_ACCESS_PASSCODE is set)
app.get('/auth/status', (req, res) => {
  res.json({
    protected: isPasscodeEnabled(),
    authenticated: isAuthenticatedRequest(req),
  });
});

app.post('/auth/login', (req, res) => {
  if (!isPasscodeEnabled()) {
    return res.json({ ok: true, protected: false, authenticated: true });
  }
  const passcode = String(req.body?.passcode || '');
  if (!verifyPasscode(passcode)) {
    return res.status(401).json({ ok: false, message: 'Ungültiger Zugangscode.' });
  }
  issueSessionCookie(res);
  return res.json({ ok: true, protected: true, authenticated: true });
});

app.post('/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// Static assets (PDF.js)
const pdfjsRoot = path.join(ROOT, 'node_modules', 'pdfjs-dist');
app.use(
  '/assets',
  express.static(pdfjsRoot, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('.mjs') || filePath.endsWith('.js')) {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      } else if (filePath.endsWith('.wasm')) {
        res.setHeader('Content-Type', 'application/wasm');
      }
    },
  })
);

// Editor frontend entry points
app.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(ROOT, 'latex_split.html'));
});

app.get('/word', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(buildWordHtml());
});

app.get('/writing/:file', (req, res) => {
  const target = WRITING_FILES[req.params.file];
  if (!target || !fs.existsSync(target)) {
    return res.status(404).json({ message: 'Ressource nicht gefunden.' });
  }
  if (target.endsWith('.css')) {
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
  } else if (target.endsWith('.wasm')) {
    res.setHeader('Content-Type', 'application/wasm');
  } else {
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(target);
});

// Projects & source
app.get('/projects', (req, res) => {
  const current = getProjectForRequest(req);
  res.json(listProjects(current));
});

app.post('/projects/name', requireAuthIfEnabled, (req, res) => {
  try {
    const reqKey = String(req.body?.key || '').trim();
    const sourcePath = reqKey
      ? getProjectForRequest({ query: { doc: reqKey } })
      : getProjectForRequest(req);
    const name = setProjectName(sourcePath, req.body?.name);
    res.json({ ok: true, id: projectKey(sourcePath), key: projectKey(sourcePath), name });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/project/new', requireAuthIfEnabled, (req, res) => {
  try {
    const result = createNewProject({
      name: req.body?.name || 'Neues Manuskript',
      tex: req.body?.tex,
      bib: req.body?.bib,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/project/upload', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await uploadProjectBundle({
      name: req.body?.name,
      files: req.body?.files,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/project/file', requireAuthIfEnabled, (req, res) => {
  const reqPath = String(req.body?.path || '').trim();
  if (!reqPath) {
    return res.status(400).json({
      message: 'Nutze im Browser das Hochladen- oder Neu-anlegen-Fenster.',
    });
  }
  try {
    const resolved = path.isAbsolute(reqPath) ? reqPath : path.resolve(ROOT, reqPath);
    assertPathWithin(ROOT, resolved);
    if (!fs.existsSync(resolved)) {
      return res.status(404).json({ message: 'Projektdatei im Arbeitsbereich nicht gefunden.' });
    }
    setActiveProject(resolved);
    return res.json({ ok: true, id: projectKey(resolved), project: projectKey(resolved) });
  } catch (error) {
    return res.status(403).json({ message: error.message });
  }
});

app.get('/project/export-zip', async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const { filename, buffer } = await exportProjectZip(sourcePath);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/project/export-zip', async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const { filename, buffer } = await exportProjectZip(sourcePath, req.body?.text);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/project/export-docx', async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const buf = await exportLatexToDocxBuffer(sourcePath, readSourceText(sourcePath));
    const filename = `${sanitizeSlug(getProjectName(sourcePath), 'manuskript')}.docx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buf);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/project/export-docx', async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const buf = await exportLatexToDocxBuffer(sourcePath, text);
    const filename = `${sanitizeSlug(getProjectName(sourcePath), 'manuskript')}.docx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buf);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/source', (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = readSourceText(sourcePath);
    const status = getBuildStatus(sourcePath);
    const bibPath = findBibPath(sourcePath);
    res.json({
      id: projectKey(sourcePath),
      name: getProjectName(sourcePath),
      path: path.relative(ROOT, sourcePath) || sourcePath,
      bib_path: bibPath ? path.relative(ROOT, bibPath) : '',
      text,
      citation_keys: citationKeys(sourcePath),
      ...status,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/save', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const saved = saveSourceText(sourcePath, req.body?.text);
    const status = getBuildStatus(sourcePath);
    res.json({ ...saved, ...status, citation_keys: citationKeys(sourcePath) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/update', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    if (typeof req.body?.text === 'string') {
      saveSourceText(sourcePath, req.body.text);
    }
    if (DETECTED_COMPILER) {
      const compiled = await compileProjectPdf(sourcePath);
      return res.json({ ...compiled, citation_keys: citationKeys(sourcePath) });
    }
    const status = getBuildStatus(sourcePath);
    return res.json({
      ...status,
      message: status.pdf_ready ? 'PDF aktuell (vorberechnete Vorschau)' : status.message,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.get('/status', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(getBuildStatus(sourcePath));
});

app.get('/build-log', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json({ log: getBuildStatus(sourcePath).log });
});

app.get('/preview.pdf', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const pdf = findPreviewPdf(sourcePath);
  if (!pdf || !fs.existsSync(pdf)) {
    return res.status(404).json({ message: 'Keine PDF-Vorschau vorhanden.' });
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(pdf);
});

app.get('/inverse', (_req, res) => {
  res.json({ ok: false, message: 'SyncTeX ist ohne lokalen TeX-Compiler nicht verfügbar.' });
});

// Word-mode projection & styles & figures
app.post('/project/layout', (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const citations = citationForms(sourcePath);
    const blocks = browserBlocks(text, citations);
    const styles = getParagraphStyles(projectKey(sourcePath));
    res.json({ blocks, styles, citations });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/project/paragraph-styles', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const styles = setParagraphStyles(projectKey(sourcePath), req.body?.styles || req.body);
  res.json({ ok: true, styles });
});

app.get('/project/figures', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(listProjectFigures(sourcePath));
});

app.get('/project/image', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const file = resolveFigureFile(sourcePath, req.query?.name);
  if (!file) return res.status(404).json({ message: 'Abbildung nicht gefunden.' });
  return res.sendFile(file);
});

app.post('/project/figure', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(saveUploadedFigure(sourcePath, req.body?.data));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/project/figure-remove', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(removeUploadedFigure(sourcePath, req.body?.name));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/project/refresh-bibliography', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json({ ok: true, citation_keys: citationKeys(sourcePath) });
});

app.post('/project/template-preview', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const data = createTemplatePreview(sourcePath, req.body?.text, req.body?.template);
  res.json(data);
});

app.get('/project/template.pdf', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const pdf = findPreviewPdf(sourcePath);
  if (!pdf) return res.status(404).json({ message: 'Keine Layoutvorschau gefunden.' });
  res.setHeader('Content-Type', 'application/pdf');
  return res.sendFile(pdf);
});

app.post('/project/export', (_req, res) => {
  res.status(503).json({
    message: 'Lokaler Ordner-Export erfordert Desktop-Zugriff. Nutze „Als ZIP herunterladen“ oder „Als Word (.docx) herunterladen“.',
  });
});

app.post('/project/word', (_req, res) => {
  res.status(503).json({
    message: 'Microsoft Word ist nur lokal unter Windows verfügbar. Nutze den Browser-Tab „Word“ oder lade das Manuskript als .docx herunter.',
  });
});

app.post('/project/import', (_req, res) => {
  res.json({ ok: true, imported: false });
});

app.post('/project/native-preview', (_req, res) => {
  res.status(503).json({ message: 'Desktop-Word-Vorschau ist hier nicht verfügbar.' });
});

// References & Citations & DOI & Zotero Web
app.get('/references', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const rawCite = req.query?.cite;
  const filterKeys = Array.isArray(rawCite)
    ? rawCite.map(String)
    : rawCite
      ? [String(rawCite)]
      : [];
  res.json(listReferences(sourcePath, filterKeys));
});

app.post('/references/doi', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const doi = String(req.body?.doi || req.body?.query || '').trim();
    const result = await importDoiToBib(sourcePath, doi);
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/references/add', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    if (req.body?.doi) {
      try {
        const result = await importDoiToBib(sourcePath, req.body.doi);
        return res.json(result);
      } catch {
        // fallback to provided metadata
      }
    }
    const saved = importMetadataToBib(sourcePath, req.body || {});
    return res.json(saved);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.post('/references/bibtex', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = importRawBibtex(sourcePath, req.body?.bibtex || '');
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.get('/references/attachments', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const key = String(req.query?.key || '').trim();
  const refs = listReferences(sourcePath);
  const match = refs.find((r) => r.zotero?.key === key || r.bibkey === key);
  if (match && match.local_pdf) {
    return res.json([{ key: match.bibkey, title: `${match.bibkey}.pdf` }]);
  }
  return res.json([]);
});

app.get('/references/pdf', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const citeOrKey = String(req.query?.cite || req.query?.key || '').trim();
  const pdf = findLocalReferencePdf(sourcePath, citeOrKey);
  if (!pdf) {
    return res.status(404).json({ message: 'Kein lokales Quellen-PDF gefunden.' });
  }
  res.setHeader('Content-Type', 'application/pdf');
  return res.sendFile(pdf);
});

app.post('/references/import', (_req, res) => {
  res.status(503).json({
    message: 'Zotero-Desktop (127.0.0.1:23119) läuft hier nicht. Nutze stattdessen den DOI-Import oder die Zotero Web API.',
  });
});

app.get('/citations', async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(await searchCitations(sourcePath, req.query?.q));
});

app.get('/zotero', async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(await searchCitations(sourcePath, req.query?.q));
});

app.post('/zotero/connect', requireAuthIfEnabled, (req, res) => {
  try {
    saveSecret('zotero_user', req.body?.userId || '');
    saveSecret('zotero_key', req.body?.apiKey || '');
    res.json({ ok: true, connected: hasZoteroWeb() });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.get('/zotero/attachments', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const key = String(req.query?.key || '').trim();
  const refs = listReferences(sourcePath);
  const match = refs.find((r) => r.zotero?.key === key || r.bibkey === key);
  if (match && match.local_pdf) {
    return res.json([{ key: match.bibkey, title: `${match.bibkey}.pdf` }]);
  }
  return res.json([]);
});

app.get('/zotero/file', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const key = String(req.query?.key || '').trim();
  const pdf = findLocalReferencePdf(sourcePath, key);
  if (!pdf) return res.status(404).json({ message: 'Kein PDF gefunden.' });
  res.setHeader('Content-Type', 'application/pdf');
  return res.sendFile(pdf);
});

app.post('/zotero/save', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = await saveZoteroWeb(sourcePath, req.body?.items || []);
    res.json(result);
  } catch (error) {
    res.status(503).json({ message: error.message });
  }
});

app.post('/zotero/cite', (req, res) => {
  const key = String(req.body?.key || '').trim();
  if (!key) return res.status(400).json({ message: 'Kein Zitatschlüssel angegeben.' });
  return res.json({ key });
});

app.post('/zotero/open', (_req, res) => {
  res.status(503).json({ message: 'Zotero-Desktop ist lokal nicht verbunden. Zotero Web API lässt sich über ZOTERO_API_KEY nutzen.' });
});

app.post('/zotero/start', (_req, res) => {
  res.status(503).json({ message: 'Zotero-Desktop kann nur lokal gestartet werden. Trage API-Key & User-ID für Zotero Web ein.' });
});

// Thesaurus & Language & Authoring
app.post('/thesaurus', (req, res) => {
  res.json(lookupThesaurus(req.body || {}));
});

app.get('/svc/synonyms', async (req, res) => {
  const word = String(req.query?.word || '').trim();
  const lang = String(req.query?.lang || 'en').trim();
  const local = lang === 'en' ? lookupThesaurus({ word }) : [];
  if (local.length) {
    return res.json({ synonyms: local, words: local.map((l) => l.word) });
  }
  const remote = await searchSynonymsRemote(word, lang);
  return res.json({ synonyms: remote, words: remote.map((r) => r.word) });
});

app.get('/authoring/capabilities', async (_req, res) => {
  res.json(await getCapabilities());
});

app.post('/authoring/generate', async (req, res) => {
  try {
    const result = await generateAuthoring(req.body || {});
    res.json(result);
  } catch (error) {
    res.status(503).json({ message: error.message });
  }
});

app.post('/authoring/languagetool', async (req, res) => {
  res.json(await checkLanguageTool(req.body || {}));
});

app.post('/authoring/translate', async (req, res) => {
  try {
    res.json(await translateDraft(req.body || {}));
  } catch (error) {
    res.status(503).json({ message: error.message });
  }
});

app.post('/comments', async (req, res) => {
  try {
    res.json(await reviewComment(req.body || {}));
  } catch (error) {
    res.status(503).json({ message: error.message });
  }
});

// External academic lookups & team & services
app.get('/svc/journals', async (req, res) => {
  const journals = await searchJournals(req.query?.q);
  res.json({ journals, titles: journals.map((j) => j.title).filter(Boolean) });
});

app.get('/journals', async (req, res) => {
  const journals = await searchJournals(req.query?.q);
  res.json({ journals, titles: journals.map((j) => j.title).filter(Boolean) });
});

app.get('/svc/institutions', async (req, res) => {
  res.json({ institutions: await searchInstitutions(req.query?.q) });
});

app.get('/svc/orcid', async (req, res) => {
  res.json({ people: await searchOrcid(req.query?.q) });
});

app.get('/orcid', async (req, res) => {
  res.json({ people: await searchOrcid(req.query?.q) });
});

app.get('/svc/people', (req, res) => {
  res.json({ people: listPeople(req.query?.q) });
});

app.post('/svc/people', requireAuthIfEnabled, (req, res) => {
  const people = savePeople(req.body?.people);
  res.json({ ok: true, count: people.length });
});

app.post('/literature/search', async (req, res) => {
  const result = await searchLiterature(req.body?.query || req.body?.q);
  res.json(result);
});

app.get('/svc/google-drive-config', (_req, res) => {
  const configPath = path.join(ROOT, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return res.json({ configured: false, reason: 'Keine firebase-applet-config.json gefunden.' });
  }
  try {
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (!cfg?.apiKey || !cfg?.authDomain) {
      return res.json({ configured: false, reason: 'Firebase-Konfiguration unvollständig.' });
    }
    return res.json({
      configured: true,
      config: {
        apiKey: cfg.apiKey,
        authDomain: cfg.authDomain,
        projectId: cfg.projectId,
        appId: cfg.appId,
      },
    });
  } catch {
    return res.json({ configured: false, reason: 'Firebase-Konfiguration nicht lesbar.' });
  }
});

app.get('/svc/cloud', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(getCloudInfo(projectKey(sourcePath)));
});

app.post('/svc/sync', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(setCloudTarget(projectKey(sourcePath), req.body));
});

app.post('/svc/sync-now', (_req, res) => {
  res.status(503).json({
    message: 'Lokaler Ordnerabgleich ist nur auf dem Desktop verfügbar. Nutze ZIP-Export oder GitHub.',
  });
});

app.post('/svc/pick-folder', (_req, res) => {
  res.status(503).json({
    message: 'Lokaler Ordnerdialog steht im Browser nicht zur Verfügung.',
  });
});

app.get('/svc/templates', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(listTemplates(sourcePath));
});

app.post('/svc/template-apply', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    res.json(applyTemplate(sourcePath, text, req.body?.template));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/svc/template-reset', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(resetTemplate(sourcePath));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/svc/template-columns', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    res.json(setDocumentColumns(text, req.body?.columns));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/svc/template-pick', (_req, res) => {
  res.status(503).json({
    message: 'Bitte eine .zip-, .cls- oder .tex-Vorlage direkt über den Dateiwähler hochladen.',
  });
});

app.post('/svc/template-import', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = await importTemplateBundle(sourcePath, {
      filename: req.body?.filename,
      base64: req.body?.base64,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/svc/key', requireAuthIfEnabled, (req, res) => {
  try {
    res.json(saveSecret(req.body?.provider || req.body?.name, req.body?.value || req.body?.key));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/svc/slack', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await sendSlackNotification(req.body?.text));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/svc/webhook', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await sendWebhookNotification(req.body?.text, req.body));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/svc/review', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(readReviewData(sourcePath));
});

app.get('/svc/review/stream', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  subscribeReviewStream(req, res, projectKey(sourcePath));
});

app.post('/svc/review', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const next = writeReviewData(sourcePath, req.body);
  broadcastReviewEvent(projectKey(sourcePath), next);
  res.json(next);
});

// Team routes (file-backed per project)
app.get('/team', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const people = listTeam(sourcePath);
  res.json({ people, members: people, key: projectKey(sourcePath), url: '' });
});

app.post('/team/mail', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const result = addTeamInvite(sourcePath, req.body || {});
  res.json(result);
});

app.post('/team/name', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(setTeamMemberName(sourcePath, req.body || {}));
});

// GitHub REST API v3 (PAT over HTTPS)
app.get('/github/who', async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(await getGitHubStatus(sourcePath));
});

app.get('/github/branches', async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(await listGitHubBranches(sourcePath, req.query?.refresh === '1'));
  } catch (error) {
    res.status(503).json({ message: error.message, branches: [] });
  }
});

app.get('/github', async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(await previewGitHubBranch(sourcePath, req.query?.branch));
  } catch (error) {
    res.status(503).json({ message: error.message, files: [] });
  }
});

app.get('/github/login', async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const st = await getGitHubStatus(sourcePath);
  res.json({ running: false, ...st });
});

app.get('/github/login-log', async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const st = await getGitHubStatus(sourcePath);
  res.json({ log: st.message || '', ...st });
});

app.post('/github/login', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = await connectGitHubPat(sourcePath, {
      token: req.body?.token,
      repository: req.body?.repository,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/github/disconnect', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(disconnectGitHub(sourcePath));
});

app.post('/github/push', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = await pushGitHubBranch(sourcePath, req.body || {});
    res.json(result);
  } catch (error) {
    res.status(503).json({ message: error.message });
  }
});

app.post('/github/invite', (_req, res) => {
  res.status(503).json({
    message: 'Nutze „Team einladen“ in der Projekt-Seitenleiste, um direkt einen Einladungslink zu erstellen.',
  });
});

app.get('/github/images', async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(await listGitHubImages(sourcePath));
});

app.get('/github/image', async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const img = await fetchGitHubImage(sourcePath, req.query?.path);
  if (!img) return res.status(404).json({ message: 'GitHub-Bild nicht verfügbar.' });
  res.setHeader('Content-Type', img.mime);
  return res.send(img.buffer);
});

// Cross-platform pure-JS Word (.docx) web bridge + graceful COM fallback
app.get('/word/preview.pdf', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const pdf = findPreviewPdf(sourcePath);
  if (!pdf || !fs.existsSync(pdf)) {
    return res.status(404).json({ message: 'Keine PDF-Vorschau vorhanden.' });
  }
  res.setHeader('Content-Type', 'application/pdf');
  return res.sendFile(pdf);
});

app.post('/word/connect', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const id = `web-${projectKey(sourcePath)}`;
  wordSessions.set(id, { sourcePath, name: getProjectName(sourcePath) });
  res.json({
    session: id,
    name: getProjectName(sourcePath),
    path: path.relative(ROOT, sourcePath),
    pureJs: true,
  });
});

app.post('/word/upload', requireAuthIfEnabled, async (req, res) => {
  try {
    const filename = String(req.body?.filename || 'dokument.docx');
    const base64 = String(req.body?.base64 || '').replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(base64, 'base64');
    const converted = await importDocxBufferToLatex(buf, path.basename(filename, '.docx'));
    const created = createNewProject({
      name: path.basename(filename, '.docx'),
      tex: converted.latex,
    });
    const session = `web-${created.project}`;
    wordSessions.set(session, { sourcePath: getProjectForRequest({ query: { doc: created.project } }), name: created.name });
    res.json({ ok: true, session, ...created, wordCount: converted.wordCount });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/word/export', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const pdf = findPreviewPdf(sourcePath);
  const mtime = pdf && fs.existsSync(pdf) ? Math.floor(fs.statSync(pdf).mtimeMs) : Date.now();
  res.json({ ok: true, revision: String(mtime) });
});

app.post('/word/tex-project', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json({ ok: true, project: projectKey(sourcePath) });
});

app.post('/word/git-branches', async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(await listGitHubBranches(sourcePath, Boolean(req.body?.refresh)));
  } catch (error) {
    res.status(503).json({ message: error.message, branches: [] });
  }
});

app.post('/word/git-preview', async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(await previewGitHubBranch(sourcePath, req.body?.branch));
  } catch (error) {
    res.status(503).json({ message: error.message, files: [] });
  }
});

app.post('/word/git-push', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(await pushGitHubBranch(sourcePath, req.body || {}));
  } catch (error) {
    res.status(503).json({ message: error.message });
  }
});

app.post('/word/:action', (_req, res) => {
  res.status(503).json({
    message: 'Microsoft-Word-Desktop-Steuerung (COM) ist nur unter Windows verfügbar. Nutze den Browser-Tab „Word“ oder den .docx-Import/-Export.',
  });
});

app.listen(PORT, HOST, () => {
  console.log(`Manuskript Editor listening on http://${HOST}:${PORT}`);
});
