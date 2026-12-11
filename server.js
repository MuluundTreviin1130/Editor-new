import os from 'node:os';
import crypto from 'node:crypto';
import {createTemplateFixture} from './server/template_fixture.js';
import {registerDocumentLayouts,applySelectedWordLayout} from './server/document_layouts.js';
import {
  relatedPublications,
  explainSourceRelation,
  buildGroundedWritingAnswer,
  startLiteratureHarvest,
  getLiteratureHarvestJob,
  cancelLiteratureHarvestJob,
  fetchSemanticScholarEnrichment,
  fetchOpenCitations,
} from './server/services.js';
import {
  getLibrarySnapshot,
  createLibraryFolder,
  renameLibraryFolder,
  deleteLibraryFolder,
  upsertLibraryItems,
  updateLibraryItem,
  deleteLibraryItems,
  attachLibraryPdf,
  createLibraryItemFromPdf,
  getLibraryPdfFile,
  exportLibraryData,
  enrichLibraryItemsFromOpenAlex,
  buildLibraryPdfZip,
  syncLibraryToCloud,
} from './server/library.js';
import {
  getResearchConnectorsStatus,
  testResearchConnector,
  extractPdfWithConnectors,
  extractReferencesFromPdfBuffer,
  searchGreyLiteratureAndWeb,
  crawlUrlCleanMarkdown,
  analyzeLibraryPdf,
  askLibraryPdfs,
  synthesizeReviewCorpus,
  runConsensusEvidence,
  runElicitExtraction,
  derivePrismaCriteriaFromManuscript,
  rankPrismaActiveLearning,
  screenPrismaWithAi,
  generateJenniGroundedDraft,
} from './server/research_ai.js';
import { registerResearchGraphics } from './server/research_graphics.js';
import { registerWorkspace } from './server/project_workspace.js';
import { getDownloadsCatalog, buildDownloadPackageZip } from './server/downloads.js';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  buildOAuthStart,
  handleOAuthCallback,
  testProviderConnection,
  buildConnectionsSummary,
  fetchOpenAiLiveModels,
} from './server/oauth.js';
import {
  runOpenSciencePlagiarismCheck,
  isTurnitinConfigured,
  submitManuscriptToTurnitin,
  getTurnitinSimilarityStatus,
} from './server/plagiarism.js';
import {
  listUploads,
  saveUpload,
  updateUpload,
  deleteUpload,
  getUploadFile,
  getUploadFullText,
  copyUploadToFigures,
  buildUploadTableLatex,
  importUploadToBib,
  buildActiveUploadsContext,
} from './server/uploads.js';
import {
  ROOT,
  DETECTED_COMPILER,
  NATIVE_TEX_COMPILER,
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
  isCompiledPdfStale,
  recordCompiledPreviewMeta,
  getBuildStatus,
  compileProjectPdf,
  waitForActiveBuild,
  listProjectFigures,
  resolveFigureFile,
  saveUploadedFigure,
  saveStudioFigure,
  getStudioFigureConfig,
  renameProjectFigure,
  removeUploadedFigure,
  readReviewData,
  writeReviewData,
  createNewProject,
  uploadProjectBundle,
  exportProjectZip,
  PROJECTS_ROOT,
  setBuildLog,
} from './server/projects.js';
import {
  browserBlocks,
  getParagraphStyles,
  setParagraphStyles,
} from './server/projection.js';
import {
  buildTypesetFragment,
  buildTemplateStyles,
  validateLatexSource,
} from './server/pdf_compiler.js';
import {
  citationKeys,
  citationForms,
  citationMetadata,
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
  findTemplateById,
  officialPublisherPdfPath,
  applyTemplate,
  resetTemplate,
  setDocumentColumns,
  listDocumentFloats,
  setFloatSpan,
  updateFloatSize,
  createTemplatePreview,
  updateTemplatePreviewResult,
  updateTemplatePreviewPhase,
  registerActiveProjectCompile,
  clearActiveProjectCompile,
  cancelActiveProjectCompile,
  getTemplatePreview,
  importTemplateBundle,
  supplementTemplateBundle,
  createProjectFromTemplate,
} from './server/templates.js';
import { listValidMdpiJournals } from './server/native_latex.js';
import {
  getBillingState,
  setBillingPlan,
  addCreditPack,
  setMonthlyBudgetCap,
} from './server/billing.js';
import {
  listProjectStyles,
  saveProjectStyle,
  deleteProjectStyle,
  resetProjectStyles,
  buildProjectStylesCss,
} from './server/styles.js';
import {
  listSnapshots,
  getSnapshotById,
  createSnapshot,
  deleteSnapshot,
} from './server/snapshots.js';
import {
  SUPPORTED_LANGUAGES,
  getLanguagePack,
} from './server/locales.js';
import {
  importJournalGuidelinesZip,
  listJournalGuidelines,
  resolveJournalGuideline,
  getGuidelinesRepoConfig,
  saveGuidelinesRepoConfig,
  syncTemplatesFromGitHubBranch,
  syncGuidelinesFromGitHubBranch,
  listGitHubCodebaseFiles,
  fetchGitHubCodebaseFilesForAudit,
  verifyLiveJournalGuidelines,
} from './server/journal_guidelines.js';
import {
  runFullPreFlightReport,
  runDeterministicCodebaseAudit,
} from './server/preflight.js';
import {
  listReviewRounds,
  freezeSubmissionBaseline,
  parseReviewerEmailLocal,
  createReviewRound,
  updateReviewRound,
  upsertReviewItem,
  deleteReviewRound,
  computeManuscriptDiff,
  getRoundBaselineText,
  buildResponseLetterTex,
  buildResponseLetterDocx,
  buildTrackedChangesHtml,
} from './server/peer_review.js';
import {
  saveSecret,
  getSecret,
  listPeople,
  savePeople,
  listTeam,
  addTeamInvite,
  setTeamMemberName,
  searchJournals,
  searchInstitutions,
  searchOrcid,
  searchSynonymsRemote,
  adaptSynonymToGrammar,
  searchWebMultiEngine,
  searchLiterature,
  resolveOpenAccessPdf,
  fetchSafeRemotePdf,
  getCloudInfo,
  setCloudTarget,
  sendSlackNotification,
  sendWebhookNotification,
  listTodoistProjects,
  listTodoistTasks,
  createTodoistTask,
  closeTodoistTask,
} from './server/services.js';
import {
  getCapabilities,
  generateAuthoring,
  suggestContextSynonyms,
  searchWebWithGoogle,
  calibrateAiPassagesWithLlm,
  suggestOllamaContext,
  translateDraft,
  reviewComment,
  checkLanguageTool,
  transcribeAudioDictation,
  evaluateJournalChecklistAi,
  runPaperCritiqueAi,
  auditCodebaseConsistencyAi,
  parseReviewerEmailAi,
  draftReviewerResponseAi,
  answerHelpGuideQuestion,
  verifyPassageFactCheck,
  generateSubmissionAssetsAi,
  simulateReviewer2Ai,
  generateProactiveAssistantInsights,
  extractManuscriptNotation,
  assistFormulaWithAi,
  reviseTableWithAnnotations,
  translateNaturalLanguageToBoolean,
  auditManuscriptAgainstVerifiedGuidelines,
} from './server/language.js';
import {
  listCitationManagers,
  importCitationManagerLibrary,
  clearCitationManagerLibrary,
  syncCitationManager,
  findMatchingCitations,
  listCitationCollections,
  saveCitationToFolder,
} from './server/citation_managers.js';
import { buildAccessibleManuscriptHtml } from './server/context_engine.js';
import { analyzeAiLikelihoodLocal, enrichWithIdeaLensLoraEndpoint } from './server/ai_detector.js';
import { runManuscriptQualityAudit, extractBibKeys, anchorReviewQuestion } from './server/manuscript_qa.js';
import {
  OFFICIAL_JOURNAL_PROFILES,
  AI_DECLARATION_PRESETS,
  findOfficialProfile,
  evaluateOfficialProfile,
} from './server/official_guidelines_catalog.js';
import {
  buildSubmissionKit,
  exportSubmissionKitZip,
  findSuggestedReviewers,
  simulateReviewer2Local,
  analyzeRebuttalToneLocal,
  extractManuscriptMeta,
} from './server/submission_kit.js';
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
  githubHead,
  pullGitHubBranch,
  confirmGitHubPull,
  listGitHubImages,
  fetchGitHubImage,
  listGitHubRepos,
  selectGitHubRepo,
  listGitHubRepoTemplates,
  fetchGitHubTemplateFile,
  pushToCloudProvider,
  listCloudFiles,
  importCloudDocument,
} from './server/integrations.js';
import {
  getUserDictionary,
  addUserDictionaryWord,
  removeUserDictionaryWord,
} from './server/dictionary.js';
import {
  getZenodoStatus,
  connectZenodo,
  disconnectZenodo,
  listZenodoDepositions,
  buildZenodoMetadata,
  pushManuscriptToZenodo,
} from './server/zenodo.js';
import {
  assertPathWithin,
  sanitizeSlug,
  isPasscodeEnabled,
  isQuickSignInAllowed,
  isAuthRequired,
  isAuthenticatedRequest,
  isSameOriginOrActionHeader,
  getSessionPayload,
  verifyPasscode,
  issueSessionCookie,
  clearSessionCookie,
  requireAuthIfEnabled,
} from './server/security.js';

/** In-memory compile jobs are per process; Cloud Run poll hits another instance. */
function wantBackgroundCompile(req) {
  return Boolean(req.body?.async) && !process.env.K_SERVICE;
}
import {
  getOfflineCapabilitiesStatus,
  installOfflinePackageLocal,
} from './server/offline_packages.js';
import {
  evaluateProjectSync,
  applySyncQueueItems,
} from './server/sync_engine.js';

const PORT = Number(
  process.env.APP_PORT || (process.env.STANDALONE === '1' ? process.env.PORT : 3000) || 3000
);
const HOST = process.env.HOST || '0.0.0.0';

// Prefer a real system Chrome/Chromium when Playwright did not download its own browser.
if (!process.env.CHROMIUM_PATH) {
  for (const candidate of [
    '/usr/local/bin/google-chrome',
    '/opt/google/chrome/chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ]) {
    if (fs.existsSync(candidate)) {
      process.env.CHROMIUM_PATH = candidate;
      break;
    }
  }
}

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
  'layout_import.mjs': path.join(ROOT,'manuscript_layout_import.mjs'),
  'graphics.mjs': path.join(ROOT,'manuscript_graphics.mjs'),
  'bibliometrics_studio.mjs': path.join(ROOT,'manuscript_bibliometrics_studio.mjs'),
  'library.mjs': path.join(ROOT,'manuscript_library.mjs'),
  'figures_manager.mjs': path.join(ROOT,'manuscript_figures_manager.mjs'),
  'review_data.mjs': path.join(ROOT,'manuscript_review_data.mjs'),
  'planning.mjs': path.join(ROOT,'manuscript_planning.mjs'),
  'meaning.mjs': path.join(ROOT,'manuscript_meaning.mjs'),
  'reading_list.mjs': path.join(ROOT, 'manuscript_reading_list.mjs'),
  'shell.mjs': path.join(ROOT, 'manuscript_shell.mjs'),
  'shell_dialogs.mjs': path.join(ROOT, 'manuscript_shell_dialogs.mjs'),
  'workspace.mjs': path.join(ROOT, 'manuscript_workspace.mjs'),
  'i18n.mjs': path.join(ROOT, 'manuscript_i18n.mjs'),
  'firebase_sync.mjs': path.join(ROOT, 'manuscript_firebase.mjs'),
  'review_mode.mjs': path.join(ROOT, 'manuscript_review_mode.mjs'),
  'editorial_suite.mjs': path.join(ROOT, 'manuscript_editorial_suite.mjs'),
  'shell.css': path.join(ROOT, 'manuscript_shell.css'),
  'latexsource.mjs': path.join(ROOT, 'manuscript_latexsource.mjs'),
  'workspace_presets.mjs': path.join(ROOT, 'manuscript_workspace_presets.mjs'),
  'platform_bridge.mjs': path.join(ROOT, 'manuscript_platform_bridge.mjs'),
  'offline.mjs': path.join(ROOT, 'manuscript_offline.mjs'),
  'mobile.mjs': path.join(ROOT, 'manuscript_mobile.mjs'),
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
app.set('trust proxy', 1);
app.use(express.json({ limit: '35mb' }));
registerWorkspace(app);
registerResearchGraphics(app);
registerDocumentLayouts(app);

// Health check for Docker / reverse proxies
function readDeployIdentity() {
  const fromEnv = String(process.env.COMMIT_SHA || process.env.GIT_COMMIT || process.env.GITHUB_SHA || '').trim();
  let fromGit = '';
  if (!fromEnv) {
    try {
      const head = fs.readFileSync(path.join(ROOT, '.git', 'HEAD'), 'utf8').trim();
      if (head.startsWith('ref:')) {
        fromGit = fs.readFileSync(path.join(ROOT, '.git', head.slice(4).trim()), 'utf8').trim();
      } else {
        fromGit = head;
      }
    } catch {
      fromGit = '';
    }
  }
  let compilerStamp = '';
  try {
    const native = fs.readFileSync(path.join(ROOT, 'server', 'native_latex.js'));
    compilerStamp = crypto.createHash('sha256').update(native).digest('hex').slice(0, 12);
  } catch {
    compilerStamp = '';
  }
  return {
    git: (fromEnv || fromGit).slice(0, 40),
    revision: String(process.env.K_REVISION || '').trim(),
    compiler_stamp: compilerStamp,
    unicode_pdflatex: true,
  };
}

app.get('/health', (_req, res) => {
  const deploy = readDeployIdentity();
  res.json({
    ok: true,
    compiler: DETECTED_COMPILER || 'prebuilt',
    native_tex: Boolean(NATIVE_TEX_COMPILER),
    git: deploy.git,
    revision: deploy.revision,
    compiler_stamp: deploy.compiler_stamp,
    unicode_pdflatex: deploy.unicode_pdflatex,
  });
});

// Passcode auth: required by default; pre-launch quick sign-in allowed only when no passcode is configured
app.get('/auth/status', (req, res) => {
  const session = getSessionPayload(req);
  res.json({
    protected: isAuthRequired(),
    passcodeConfigured: isPasscodeEnabled(),
    quickSignInAvailable: isQuickSignInAllowed(),
    authenticated: isAuthenticatedRequest(req),
    user: session?.user || '',
  });
});

app.post('/auth/quick', (req, res) => {
  if (!isAuthRequired()) {
    return res.json({ ok: true, protected: false, authenticated: true });
  }
  if (!isQuickSignInAllowed()) {
    return res.status(401).json({
      ok: false,
      protected: true,
      passcodeConfigured: isPasscodeEnabled(),
      message: 'Für diese Instanz ist ein Zugangscode erforderlich.',
    });
  }
  if (!isSameOriginOrActionHeader(req)) {
    return res.status(403).json({ ok: false, message: 'Ungültige Anfragequelle.' });
  }
  const displayName = String(req.body?.name || '').trim().slice(0, 64);
  const token = issueSessionCookie(res, req, { mode: 'quick', displayName });
  return res.json({ ok: true, protected: true, authenticated: true, mode: 'quick', user: displayName, token });
});

app.post('/auth/login', (req, res) => {
  if (!isAuthRequired()) {
    return res.json({ ok: true, protected: false, authenticated: true });
  }
  if (!isPasscodeEnabled()) {
    return res.status(503).json({
      ok: false,
      protected: true,
      message: 'Geschützter Modus: bitte MANUSCRIPT_ACCESS_PASSCODE setzen.',
    });
  }
  const passcode = String(req.body?.passcode || '');
  if (!verifyPasscode(passcode)) {
    return res.status(401).json({ ok: false, message: 'Ungültiger Zugangscode.' });
  }
  const token = issueSessionCookie(res, req, { mode: 'passcode' });
  return res.json({ ok: true, protected: true, authenticated: true, token });
});

app.post('/auth/logout', (req, res) => {
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

// Static assets (PDF.js, PWA public icons, and strictly separated starting-page/)
const pdfjsRoot = path.join(ROOT, 'node_modules', 'pdfjs-dist');
// Always serve the Safari-compatible legacy PDF.js build (with polyfills for ES2025/2026 Map.getOrInsertComputed etc.)
app.get(['/assets/build/pdf.min.mjs', '/assets/build/pdf.worker.min.mjs'], (req, res) => {
  const fileName = path.basename(req.path);
  const legacyFile = path.join(pdfjsRoot, 'legacy', 'build', fileName);
  const target = fs.existsSync(legacyFile) ? legacyFile : path.join(pdfjsRoot, 'build', fileName);
  res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.sendFile(target);
});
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

const publicDir = path.join(ROOT, 'public');
app.use('/public', express.static(publicDir, { maxAge: '1d' }));

const startingPageDir = path.join(ROOT, 'starting-page');
const startingPageDist = path.join(startingPageDir, 'dist');
app.use('/starting-page', express.static(startingPageDir, { maxAge: 0 }));
app.use('/start', express.static(startingPageDist, { maxAge: 0, index: false, fallthrough: true }));

app.get('/manifest.webmanifest', (_req, res) => {
  const file = path.join(publicDir, 'manifest.webmanifest');
  if (!fs.existsSync(file)) return res.sendStatus(404);
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.sendFile(file);
});

app.get('/sw.js', (_req, res) => {
  const file = path.join(publicDir, 'sw.js');
  if (!fs.existsSync(file)) return res.sendStatus(404);
  res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(file);
});

function getUiAssetVersion() {
  const files = [
    'latex_split.html',
    'manuscript_shell.css',
    'manuscript_shell.mjs',
    'manuscript_reading_list.mjs',
    'manuscript_planning.mjs','manuscript_meaning.mjs','manuscript_graphics.mjs','manuscript_bibliometrics_studio.mjs','manuscript_library.mjs','manuscript_figures_manager.mjs','manuscript_review_data.mjs','manuscript_layout_import.mjs','manuscript_shell_dialogs.mjs',
    'manuscript_references.mjs',
    'manuscript_shared.mjs',
    'manuscript_workspace.mjs',
    'manuscript_review_mode.mjs',
    'manuscript_editorial_suite.mjs',
    'manuscript_writing_review.mjs',
    'manuscript_style_rules.mjs',
    'manuscript_workspace_presets.mjs',
    'manuscript_platform_bridge.mjs',
    'manuscript_offline.mjs',
    'manuscript_mobile.mjs',
  ];
  let maxMtime = 0;
  for (const name of files) {
    try {
      const m = fs.statSync(path.join(ROOT, name)).mtimeMs;
      if (m > maxMtime) maxMtime = m;
    } catch {}
  }
  return String(Math.floor(maxMtime || Date.now()));
}

function renderEditorHtml(req, res) {
  const ver = getUiAssetVersion();
  const rawHtml = fs.readFileSync(path.join(ROOT, 'latex_split.html'), 'utf8');
  let sessionToken = null;
  if (isAuthRequired() && isQuickSignInAllowed()) {
    sessionToken = issueSessionCookie(res, req, { mode: 'quick' });
  }
  const bootstrapScript = [
    `<script>`,
    `window.__ASSET_V__=${JSON.stringify(ver)};`,
    `window.__SESSION_TOKEN__=${JSON.stringify(sessionToken)};`,
    `(function(){`,
    `  const origFetch=window.fetch.bind(window);`,
    `  window.fetch=function(input,init){`,
    `    const urlStr=typeof input==='string'?input:(input&&typeof input.url==='string'?input.url:'');`,
    `    const sameOrigin=urlStr.startsWith('/')||urlStr.startsWith(window.location.origin);`,
    `    if(sameOrigin){`,
    `      const nextInit=Object.assign({},init||{});`,
    `      const headers=new Headers(nextInit.headers||(typeof input!=='string'&&input?.headers?input.headers:undefined));`,
    `      if(window.__SESSION_TOKEN__&&!headers.has('Authorization')){headers.set('Authorization','Bearer '+window.__SESSION_TOKEN__);}`,
    `      if(!headers.has('X-Requested-With')){headers.set('X-Requested-With','4writing-editor');}`,
    `      nextInit.headers=headers;`,
    `      return origFetch(input,nextInit);`,
    `    }`,
    `    return origFetch(input,init);`,
    `  };`,
    `})();`,
    `</script>\n<script type="module">`,
  ].join('');
  return rawHtml
    .replace('<script type="module">', bootstrapScript)
    .replace(/(['"])(\/writing\/[a-zA-Z0-9_.-]+\.mjs)\1/g, `$1$2?v=${ver}$1`);
}

function sendStartingPage(res) {
  const built = path.join(startingPageDist, 'index.html');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  if (fs.existsSync(built)) {
    return res.sendFile(built);
  }
  // Vite-Quell-index.html hat nur leeres #root + /src/main.tsx — das ist eine weiße Seite.
  return res.redirect(302, '/editor');
}

// Startseite (strictly separated in starting-page/) & Editor entry points
app.get(['/start', '/start/'], (_req, res) => sendStartingPage(res));
app.get(/^\/start\/(?!assets\/).*/, (req, res, next) => {
  if (path.extname(req.path) && !req.path.endsWith('.html')) return next();
  return sendStartingPage(res);
});

app.get('/editor', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.type('html').send(renderEditorHtml(req, res));
});

app.get('/', (req, res) => {
  const hasEditorDeepLink = Boolean(
    req.query?.doc ||
      req.query?.ansicht ||
      req.query?.mode ||
      req.query?.profil ||
      req.query?.editor ||
      req.query?.desktop
  );
  if (hasEditorDeepLink) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    return res.type('html').send(renderEditorHtml(req, res));
  }
  return res.redirect(302, '/start');
});

app.get('/word', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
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
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  return res.sendFile(target);
});

// Projects & source
app.get('/projects', requireAuthIfEnabled, (req, res) => {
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
      workProfile: req.body?.workProfile || '',
      subType: req.body?.subType || '',
      language: req.body?.language || '',
      citationStyle: req.body?.citationStyle || '',
    });
    const templateId = String(req.body?.templateId || '').trim();
    if (templateId && templateId !== 'neutral') {
      try {
        const srcPath = getProjectForRequest({ query: { doc: result.project } });
        const curTex = readSourceText(srcPath);
        const applied = applyTemplate(srcPath, curTex, templateId);
        if (applied?.text) saveSourceText(srcPath, applied.text);
      } catch {
        // non-fatal: keep neutral project if template fails
      }
    }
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
      workProfile: req.body?.workProfile || '',
      subType: req.body?.subType || '',
      language: req.body?.language || 'de',
      citationStyle: req.body?.citationStyle || '',
    });
    const templateId = String(req.body?.templateId || '').trim();
    if (templateId && templateId !== 'neutral') {
      try {
        const srcPath = getProjectForRequest({ query: { doc: result.project } });
        const curTex = readSourceText(srcPath);
        const applied = applyTemplate(srcPath, curTex, templateId);
        if (applied?.text) saveSourceText(srcPath, applied.text);
      } catch {
        // non-fatal
      }
    }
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
    const resolved = path.isAbsolute(reqPath) ? path.resolve(reqPath) : path.resolve(ROOT, reqPath);
    const allowedRoots = [PROJECTS_ROOT, path.join(ROOT, 'editing-qa-review')];
    let allowed = false;
    for (const root of allowedRoots) {
      try {
        assertPathWithin(root, resolved);
        allowed = true;
        break;
      } catch {
        // try next root
      }
    }
    if (!allowed) {
      return res.status(403).json({ message: 'Nur Manuskriptdateien im Projektarbeitsbereich sind erlaubt.' });
    }
    if (!/\.tex$/i.test(resolved)) {
      return res.status(403).json({ message: 'Nur LaTeX-Projektdateien (.tex) können aktiv gesetzt werden.' });
    }
    if (!fs.existsSync(resolved)) {
      return res.status(404).json({ message: 'Projektdatei im Arbeitsbereich nicht gefunden.' });
    }
    setActiveProject(resolved);
    return res.json({ ok: true, id: projectKey(resolved), project: projectKey(resolved) });
  } catch (error) {
    return res.status(403).json({ message: error.message });
  }
});

app.get('/project/export-zip', requireAuthIfEnabled, async (req, res) => {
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

app.post('/project/export-zip', requireAuthIfEnabled, async (req, res) => {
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

app.get('/project/export-docx', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const buf = await applySelectedWordLayout(sourcePath,await exportLatexToDocxBuffer(sourcePath, readSourceText(sourcePath)));
    const filename = `${sanitizeSlug(getProjectName(sourcePath), 'manuskript')}.docx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buf);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/project/export-docx', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const buf = await applySelectedWordLayout(sourcePath,await exportLatexToDocxBuffer(sourcePath, text));
    const filename = `${sanitizeSlug(getProjectName(sourcePath), 'manuskript')}.docx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buf);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/source', requireAuthIfEnabled, (req, res) => {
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
    const sourceText = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const template = typeof req.body?.template === 'string' ? req.body.template.trim() : '';
    const columns = req.body?.columns ? Number(req.body.columns) : undefined;
    const journalOption = String(req.body?.journalOption || req.body?.journal || '').trim();
    const runAsync = wantBackgroundCompile(req);
    const templateObj = template ? findTemplateById(sourcePath, template) : null;
    if (DETECTED_COMPILER || template) {
      if (runAsync) {
        const entry = createTemplatePreview(sourcePath, sourceText, template, columns, journalOption);
        const controller = registerActiveProjectCompile(sourcePath, entry.token);
        const isStrict = Boolean(template && !template.startsWith('current:') && !templateObj?.current);
        void (async () => {
          try {
            const compiled = await compileProjectPdf(sourcePath, {
              sourceText,
              template,
              templateObj,
              columns,
              journalOption,
              outPdfPath: entry.pdfPath,
              strictNative: isStrict,
              citations: citationForms(sourcePath),
              references: listReferences(sourcePath),
              signal: controller.signal,
              onPhase: (phase) => updateTemplatePreviewPhase(entry.token, phase),
            });
            if (compiled.cancelled || controller.signal.aborted) {
              updateTemplatePreviewResult(entry.token, { ok: false, cancelled: true });
              return;
            }
            if (compiled.ok && entry.pdfPath && fs.existsSync(entry.pdfPath)) {
              try {
                const compiledDir = path.join(PROJECTS_ROOT, projectKey(sourcePath), 'compiled');
                fs.mkdirSync(compiledDir, { recursive: true });
                fs.copyFileSync(entry.pdfPath, path.join(compiledDir, 'preview.pdf'));
                recordCompiledPreviewMeta(sourcePath, {
                  sourceText,
                  template: template || '',
                  isTemplateOverride: isStrict,
                });
              } catch {
                // best-effort sync to preview.pdf
              }
            }
            if (compiled.log) setBuildLog(sourcePath, compiled.log);
            const st = getBuildStatus(sourcePath);
            updateTemplatePreviewResult(entry.token, {
              ...compiled,
              revision: st.revision || String(Date.now()),
            });
          } catch (err) {
            const msg = err?.message || 'PDF-Kompilierung fehlgeschlagen.';
            updateTemplatePreviewResult(entry.token, { ok: false, errorSummary: msg, message: msg, log: msg });
          } finally {
            clearActiveProjectCompile(sourcePath, entry.token);
          }
        })();
        return res.status(202).json({
          ok: true,
          pending: true,
          status: 'pending',
          token: entry.token,
          title: entry.title,
          template: entry.template,
          columns: entry.columns,
          citation_keys: citationKeys(sourcePath),
        });
      }
      cancelActiveProjectCompile(sourcePath);
      const compiled = await compileProjectPdf(sourcePath, {
        sourceText,
        template,
        templateObj,
        columns,
        journalOption,
        strictNative: Boolean(template && !template.startsWith('current:') && !templateObj?.current),
        citations: citationForms(sourcePath),
        references: listReferences(sourcePath),
      });
      if (!compiled.ok) {
        return res.status(422).json({ ...compiled, citation_keys: citationKeys(sourcePath) });
      }
      return res.json({ ...compiled, citation_keys: citationKeys(sourcePath) });
    }
    const status = getBuildStatus(sourcePath);
    return res.json({
      ...status,
      prebuilt: true,
      message: status.pdf_ready ? 'Gespeichert · Live-Vorschau aktiv' : status.message,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.get('/status', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(getBuildStatus(sourcePath));
});

app.get('/build-log', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json({ log: getBuildStatus(sourcePath).log });
});

app.get('/preview.pdf', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const template = typeof req.query?.template === 'string' ? req.query.template.trim() : '';
    const columns = req.query?.columns ? Number(req.query.columns) : undefined;
    await waitForActiveBuild(sourcePath);
    let pdf = findPreviewPdf(sourcePath);
    const allowStale = req.query?.sync !== '1' && Boolean(pdf && fs.existsSync(pdf)) && !template && !columns;
    if (DETECTED_COMPILER && (template || columns || !pdf || !fs.existsSync(pdf) || (!allowStale && isCompiledPdfStale(sourcePath)))) {
      await compileProjectPdf(sourcePath, {
        template,
        columns,
        citations: citationForms(sourcePath),
        references: listReferences(sourcePath),
      });
      pdf = findPreviewPdf(sourcePath);
    }
    if (!pdf || !fs.existsSync(pdf)) {
      return res.status(404).json({ message: 'Keine PDF-Vorschau vorhanden.' });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    if (req.query?.download === '1') {
      const fname = `${getProjectName(sourcePath).replace(/[^A-Za-z0-9._-]+/g, '_') || 'manuskript'}.pdf`;
      res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
    }
    return res.sendFile(pdf);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.get('/inverse', requireAuthIfEnabled, (_req, res) => {
  res.json({ ok: false, message: 'SyncTeX ist ohne lokalen TeX-Compiler nicht verfügbar.' });
});

// Word-mode projection & zero-leak PDF live preview HTML
app.post('/project/layout', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const citations = citationForms(sourcePath);
    const citationMeta = citationMetadata(sourcePath);
    const blocks = browserBlocks(text, citations);
    const styles = getParagraphStyles(projectKey(sourcePath));
    res.json({ blocks, styles, citations, citationMeta });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/project/preview-html', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const template = typeof req.body?.template === 'string' ? req.body.template.trim() : '';
    let columns = req.body?.columns ? Number(req.body.columns) : undefined;
    if (!columns && template) {
      const tpl = findTemplateById(sourcePath, template);
      if (tpl?.columns) columns = tpl.columns;
    }
    const citations = citationForms(sourcePath);
    const references = listReferences(sourcePath);
    const built = buildTypesetFragment(sourcePath, text, {
      columns,
      template,
      citations,
      references,
      inlineImages: false,
      interactiveFloats: true,
    });
    const projectStylesCss = buildProjectStylesCss(listProjectStyles(sourcePath), '.pdf-body');
    const floatSizeCss =
      '.pdf-figure img{width:var(--pdf-fig-w,100%);max-height:var(--pdf-fig-h,none);height:auto;object-fit:contain;display:block;margin:0 auto;}' +
      '.pdf-table table{width:100%;}' +
      '.pdf-table td,.pdf-table th{padding-top:var(--pdf-tab-pad,4px);padding-bottom:var(--pdf-tab-pad,4px);}';
    const templateCss = `${buildTemplateStyles(built.profile, built.columns)}\n${floatSizeCss}\n${projectStylesCss}`;
    const validation = validateLatexSource(text);
    const floats = listDocumentFloats(text);
    res.json({
      ok: true,
      html: built.html,
      columns: built.columns,
      template: built.template,
      templateFamily: built.templateFamily,
      templateLabel: built.templateLabel,
      publisher: built.publisher,
      templateCss,
      floats,
      validation,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/project/accessible-html', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const citations = citationForms(sourcePath);
    const language = String(req.body?.language || 'de').slice(0, 5);
    const built = buildAccessibleManuscriptHtml(text, {
      title: getProjectName(sourcePath),
      language,
      citations,
    });
    res.json({ ok: true, ...built });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

app.post('/project/paragraph-styles', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const styles = setParagraphStyles(projectKey(sourcePath), req.body?.styles || req.body);
  res.json({ ok: true, styles });
});

app.get('/project/figures', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(listProjectFigures(sourcePath));
});

app.get('/project/image', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const file = resolveFigureFile(sourcePath, req.query?.name);
  if (!file) return res.status(404).json({ message: 'Abbildung nicht gefunden.' });
  return res.sendFile(file);
});

app.post('/project/figure', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(saveUploadedFigure(sourcePath, req.body?.data, req.body?.filename || ''));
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

app.post('/project/refresh-bibliography', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json({ ok: true, citation_keys: citationKeys(sourcePath) });
});

const templateTestJobs = new Map();

app.post('/project/template-test', requireAuthIfEnabled, async (req, res) => {
  const template = findTemplateById(getProjectForRequest(req), String(req.body?.template || ''));
  if (!template) return res.status(404).json({ message: 'Vorlage nicht gefunden.' });
  const runAsync = wantBackgroundCompile(req);

  const runTest = async (onPhase = null) => {
    let root;
    try {
      root = fs.mkdtempSync(path.join(os.tmpdir(), 'template-test-'));
      const fixtureDir = path.join(root, 'fixture');
      const buildDir = path.join(root, 'build');
      fs.mkdirSync(fixtureDir);
      fs.mkdirSync(buildDir);
      const { source, text } = await createTemplateFixture(fixtureDir);
      const result = await compileProjectPdf(source, {
        sourceText: text,
        template: template.id,
        templateObj: template,
        outPdfPath: path.join(buildDir, 'proof.pdf'),
        citations: citationForms(source),
        references: listReferences(source),
        onPhase,
      });
      if (!result.ok) {
        return {
          httpStatus: 422,
          payload: {
            ok: false,
            message: result.errorSummary || result.message,
            missing: result.missingFiles || [],
            engine: result.engine || '',
            log: result.log || '',
          },
        };
      }
      const pdfPath = path.join(buildDir, 'proof.pdf');
      if (!fs.existsSync(pdfPath)) {
        return {
          httpStatus: 422,
          payload: {
            ok: false,
            message: 'PDF-Test erzeugte keine Ausgabedatei.',
            engine: result.engine || '',
            log: result.log || '',
          },
        };
      }
      const bytes = fs.readFileSync(pdfPath);
      const { PDFDocument } = await import('pdf-lib');
      const pdf = await PDFDocument.load(bytes);
      return {
        httpStatus: 200,
        payload: {
          ok: true,
          engine: result.engine,
          nativeFallback: Boolean(result.nativeFallback),
          loadedClass: result.loadedClassPath,
          bibliography: result.loadedBstPath,
          pages: pdf.getPageCount(),
          warnings: result.bibliographyWarnings,
          pdf: bytes.toString('base64'),
        },
      };
    } catch (error) {
      return { httpStatus: 422, payload: { ok: false, message: error.message } };
    } finally {
      if (root) fs.rmSync(root, { recursive: true, force: true });
    }
  };

  if (runAsync) {
    const token = `test-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const job = { token, status: 'pending', phase: 'Vorbereitung', startedAt: Date.now(), httpStatus: 202, payload: null };
    templateTestJobs.set(token, job);
    if (templateTestJobs.size > 16) {
      const oldest = templateTestJobs.keys().next().value;
      if (oldest) templateTestJobs.delete(oldest);
    }
    void runTest((p) => { job.phase = p; }).then((done) => {
      job.status = done.httpStatus === 200 ? 'ready' : 'error';
      job.httpStatus = done.httpStatus;
      job.payload = done.payload;
    });
    return res.status(202).json({ ok: true, pending: true, status: 'pending', token, title: template.label || template.id });
  }

  const done = await runTest();
  return res.status(done.httpStatus).json(done.payload);
});

app.get('/project/template-test-status', requireAuthIfEnabled, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const token = String(req.query?.v || '').trim();
  const job = templateTestJobs.get(token);
  if (!token || !job) {
    return res.status(404).json({ ok: false, status: 'missing', message: 'Testauftrag nicht gefunden.' });
  }
  if (job.status === 'pending') {
    return res.json({
      ok: true,
      pending: true,
      status: 'pending',
      phase: job.phase || 'Kompilierung',
      elapsedMs: Date.now() - job.startedAt,
    });
  }
  templateTestJobs.delete(token);
  return res.status(job.httpStatus).json(job.payload);
});

app.post('/project/template-preview', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const templateId = String(req.body?.template || '').trim();
    const columnsOverride = req.body?.columns ? Number(req.body.columns) : undefined;
    const journalOption = String(req.body?.journalOption || req.body?.journal || '').trim();
    const persistPreview = Boolean(req.body?.persistPreview);
    const runAsync = wantBackgroundCompile(req);
    const entry = createTemplatePreview(sourcePath, text, templateId, columnsOverride, journalOption);
    const controller = registerActiveProjectCompile(sourcePath, entry.token);
    const isStrictPublisher = Boolean(entry.template && !String(entry.template).startsWith('current:') && !entry.templateObj?.current);

    const runBuild = async () => {
      try {
        const compiled = await compileProjectPdf(sourcePath, {
          sourceText: text,
          template: entry.template,
          templateObj: entry.templateObj,
          columns: entry.columns,
          journalOption: entry.journalOption,
          outPdfPath: entry.pdfPath,
          strictNative: isStrictPublisher,
          citations: citationForms(sourcePath),
          references: listReferences(sourcePath),
          signal: controller.signal,
          onPhase: (phase) => updateTemplatePreviewPhase(entry.token, phase),
        });

        if (compiled.cancelled || controller.signal.aborted) {
          updateTemplatePreviewResult(entry.token, { ok: false, cancelled: true });
          return {
            httpStatus: 200,
            payload: { ok: false, cancelled: true, pending: false, status: 'cancelled', token: entry.token },
          };
        }

        updateTemplatePreviewResult(entry.token, compiled);

        if (!compiled.ok || !entry.pdfPath || !fs.existsSync(entry.pdfPath)) {
          if (compiled.log) setBuildLog(sourcePath, compiled.log);
          return {
            httpStatus: 422,
            payload: {
              ok: false,
              pending: false,
              status: 'error',
              token: entry.token,
              title: entry.title,
              template: entry.template,
              publisher: entry.publisher,
              engine: compiled.engine || '',
              loadedClassPath: compiled.loadedClassPath || '',
              journalOption: compiled.journalOption || entry.journalOption || '',
              missingFiles: compiled.missingFiles || [],
              errorSummary: compiled.errorSummary || compiled.message || 'Native LaTeX-Kompilierung fehlgeschlagen.',
              message: compiled.message || compiled.errorSummary || 'Native LaTeX-Kompilierung fehlgeschlagen.',
              log: compiled.log || '',
            },
          };
        }

        const tStart = entry.startedAt || Date.now();
        console.log(
          `[compile] template-preview ok tpl=${entry.template || 'current'} engine=${compiled.engine || '-'} ms=${Date.now() - tStart} token=${entry.token}`,
        );
        const srcDocClass = /\\documentclass(?:\[[^\]]*\])?\s*\{([\w./-]+)\}/.exec(text)?.[1]?.trim() || '';
        const tplDocClass = String(entry.templateObj?.docclassName || '').trim();
        const matchesSourceClass = !isStrictPublisher || (tplDocClass && srcDocClass && tplDocClass.toLowerCase() === srcDocClass.toLowerCase());
        if (persistPreview && matchesSourceClass && entry.pdfPath && fs.existsSync(entry.pdfPath)) {
          try {
            const compiledDir = path.join(PROJECTS_ROOT, projectKey(sourcePath), 'compiled');
            fs.mkdirSync(compiledDir, { recursive: true });
            fs.copyFileSync(entry.pdfPath, path.join(compiledDir, 'preview.pdf'));
            recordCompiledPreviewMeta(sourcePath, {
              sourceText: text,
              template: entry.template || '',
              isTemplateOverride: false,
            });
          } catch {
            // best-effort sync to preview.pdf
          }
        }

        return {
          httpStatus: 200,
          payload: {
            ok: true,
            pending: false,
            status: 'ready',
            token: entry.token,
            title: entry.title,
            template: entry.template,
            columns: compiled.columns || entry.columns,
            publisher: entry.publisher,
            engine: compiled.engine || '',
            loadedClassPath: compiled.loadedClassPath || '',
            loadedBstPath: compiled.loadedBstPath || '',
            bibliographyWarnings: compiled.bibliographyWarnings || [],
            journalOption: compiled.journalOption || entry.journalOption || '',
          },
        };
      } catch (err) {
        const msg = err?.message || 'Native LaTeX-Kompilierung fehlgeschlagen.';
        updateTemplatePreviewResult(entry.token, { ok: false, errorSummary: msg, message: msg, log: msg });
        return {
          httpStatus: 500,
          payload: { ok: false, pending: false, status: 'error', token: entry.token, message: msg, errorSummary: msg, log: msg },
        };
      } finally {
        clearActiveProjectCompile(sourcePath, entry.token);
      }
    };

    if (runAsync) {
      // Launch compile in background and return immediately so reverse proxies (30s timeout) never abort long TeX runs
      void runBuild();
      return res.status(202).json({
        ok: true,
        pending: true,
        status: 'pending',
        phase: entry.phase || 'Vorbereitung',
        token: entry.token,
        title: entry.title,
        template: entry.template,
        columns: entry.columns,
        publisher: entry.publisher,
        journalOption: entry.journalOption || '',
      });
    }

    const done = await runBuild();
    return res.status(done.httpStatus).json(done.payload);
  } catch (error) {
    return res.status(500).json({ ok: false, message: error.message });
  }
});

app.get('/project/template-status', requireAuthIfEnabled, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const token = String(req.query?.v || '').trim();
  const entry = getTemplatePreview(token);
  if (!token || !entry) {
    return res.status(404).json({ ok: false, status: 'missing', message: 'Kompilierauftrag nicht gefunden.' });
  }
  if (entry.status === 'cancelled') {
    return res.json({
      ok: false,
      cancelled: true,
      pending: false,
      status: 'cancelled',
      token: entry.token,
      message: entry.errorSummary || 'Kompilierung durch eine neuere Anfrage abgelöst.',
    });
  }
  if (entry.status === 'pending') {
    return res.json({
      ok: true,
      pending: true,
      status: 'pending',
      phase: entry.phase || 'Kompilierung',
      token: entry.token,
      title: entry.title,
      template: entry.template,
      elapsedMs: Date.now() - (entry.startedAt || Date.now()),
    });
  }
  if (!entry.ok || !entry.pdfPath || !fs.existsSync(entry.pdfPath)) {
    return res.status(422).json({
      ok: false,
      pending: false,
      status: 'error',
      token: entry.token,
      title: entry.title,
      template: entry.template,
      publisher: entry.publisher,
      engine: entry.engine || '',
      loadedClassPath: entry.loadedClassPath || '',
      journalOption: entry.journalOption || '',
      missingFiles: entry.missingFiles || [],
      errorSummary: entry.errorSummary || 'Native LaTeX-Kompilierung fehlgeschlagen.',
      message: entry.errorSummary || 'Native LaTeX-Kompilierung fehlgeschlagen.',
      log: entry.log || '',
    });
  }
  return res.json({
    ok: true,
    pending: false,
    status: 'ready',
    token: entry.token,
    title: entry.title,
    template: entry.template,
    templateLabel: entry.title,
    columns: entry.columns,
    publisher: entry.publisher,
    engine: entry.engine || '',
    loadedClassPath: entry.loadedClassPath || '',
    loadedBstPath: entry.loadedBstPath || '',
    bibliographyWarnings: entry.bibliographyWarnings || [],
    journalOption: entry.journalOption || '',
    revision: entry.revision || '',
    message: entry.message || 'PDF aktuell',
  });
});

app.get('/project/publisher-sample.pdf', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const templateId = String(req.query?.template || '').trim();
  const tpl = findTemplateById(sourcePath, templateId);
  const sample = tpl ? officialPublisherPdfPath(tpl) : '';
  if (!sample) {
    return res.status(404).json({
      ok: false,
      message: 'Für diese Vorlage liegt auf GitHub keine offizielle Verlags-PDF neben der .tex.',
    });
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Publisher-Sample', '1');
  return res.sendFile(sample);
});

app.get('/project/template.pdf', requireAuthIfEnabled, (req, res) => {
  const token = String(req.query?.v || '').trim();
  const sourcePath = getProjectForRequest(req);
  if (token.startsWith('sample:')) {
    const tpl = findTemplateById(sourcePath, token.slice('sample:'.length));
    const sample = tpl ? officialPublisherPdfPath(tpl) : '';
    if (!sample) {
      return res.status(404).json({ ok: false, message: 'Keine offizielle Verlags-PDF für diese Vorlage.' });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Publisher-Sample', '1');
    return res.sendFile(sample);
  }
  const entry = getTemplatePreview(token);
  if (!token || !entry) {
    return res.status(404).json({ ok: false, message: 'Keine gültige Layoutvorschau für dieses Token gefunden.' });
  }
  if (!entry.ok || !entry.pdfPath || !fs.existsSync(entry.pdfPath)) {
    return res.status(422).json({
      ok: false,
      message: entry.errorSummary || 'Die ausgewählte Verlagsvorlage konnte nicht nativ kompiliert werden.',
      log: entry.log || '',
    });
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'no-store');
  if (req.query?.download === '1') {
    const base = getProjectName(sourcePath).replace(/[^A-Za-z0-9._-]+/g, '_') || 'manuskript';
    const suffix = entry?.template ? `_${entry.template.replace(/[^A-Za-z0-9._-]+/g, '_')}` : '';
    res.setHeader('Content-Disposition', `attachment; filename="${base}${suffix}.pdf"`);
  }
  return res.sendFile(entry.pdfPath);
});

app.get('/project/template-log', requireAuthIfEnabled, (req, res) => {
  const token = String(req.query?.v || '').trim();
  const entry = getTemplatePreview(token);
  if (!entry) return res.status(404).json({ ok: false, message: 'Kein Kompilierprotokoll gefunden.' });
  return res.json({
    ok: entry.ok,
    token: entry.token,
    template: entry.template,
    title: entry.title,
    engine: entry.engine,
    loadedClassPath: entry.loadedClassPath,
    loadedBstPath: entry.loadedBstPath,
    journalOption: entry.journalOption,
    errorSummary: entry.errorSummary,
    log: entry.log,
  });
});

app.get('/templates/mdpi-journals', (_req, res) => {
  const map = listValidMdpiJournals();
  const popular = ['journal', 'energies', 'sustainability', 'applsci', 'smartcities', 'cleanstechnol', 'sensors', 'electronics', 'materials', 'algorithms', 'processes', 'climate', 'buildings', 'environments'];
  const items = [...map.values()].sort((a, b) => a.id.localeCompare(b.id));
  res.json({ ok: true, popular: popular.filter((id) => map.has(id)), journals: items });
});

app.post('/project/export', requireAuthIfEnabled, (_req, res) => {
  res.status(503).json({
    message: 'Lokaler Ordner-Export erfordert Desktop-Zugriff. Nutze „Als ZIP herunterladen“ oder „Als Word (.docx) herunterladen“.',
  });
});

app.post('/project/word', requireAuthIfEnabled, (_req, res) => {
  res.status(503).json({
    message: 'Microsoft Word ist nur lokal unter Windows verfügbar. Nutze den Browser-Tab „Word“ oder lade das Manuskript als .docx herunter.',
  });
});

app.post('/project/import', requireAuthIfEnabled, (_req, res) => {
  res.json({ ok: true, imported: false });
});

app.post('/project/native-preview', requireAuthIfEnabled, (_req, res) => {
  res.status(503).json({ message: 'Desktop-Word-Vorschau ist hier nicht verfügbar.' });
});

// References & Citations & DOI & Zotero Web
app.get('/references', requireAuthIfEnabled, (req, res) => {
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

app.get('/references/attachments', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const key = String(req.query?.key || '').trim();
  const refs = listReferences(sourcePath);
  const match = refs.find((r) => r.zotero?.key === key || r.bibkey === key);
  if (match && match.local_pdf) {
    return res.json([{ key: match.bibkey, title: `${match.bibkey}.pdf` }]);
  }
  return res.json([]);
});

app.get('/references/pdf', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const citeOrKey = String(req.query?.cite || req.query?.key || '').trim();
  const pdf = findLocalReferencePdf(sourcePath, citeOrKey);
  if (!pdf) {
    return res.status(404).json({ message: 'Kein lokales Quellen-PDF gefunden.' });
  }
  res.setHeader('Content-Type', 'application/pdf');
  return res.sendFile(pdf);
});

app.post('/references/import', requireAuthIfEnabled, (_req, res) => {
  res.status(503).json({
    message: 'Zotero-Desktop (127.0.0.1:23119) läuft hier nicht. Nutze stattdessen den DOI-Import oder die Zotero Web API.',
  });
});

app.get('/citations', requireAuthIfEnabled, async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(await searchCitations(sourcePath, req.query?.q));
});

app.get('/zotero', requireAuthIfEnabled, async (req, res) => {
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

app.get('/zotero/attachments', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const key = String(req.query?.key || '').trim();
  const refs = listReferences(sourcePath);
  const match = refs.find((r) => r.zotero?.key === key || r.bibkey === key);
  if (match && match.local_pdf) {
    return res.json([{ key: match.bibkey, title: `${match.bibkey}.pdf` }]);
  }
  return res.json([]);
});

app.get('/zotero/file', requireAuthIfEnabled, (req, res) => {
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

app.post('/zotero/cite', requireAuthIfEnabled, (req, res) => {
  const key = String(req.body?.key || '').trim();
  if (!key) return res.status(400).json({ message: 'Kein Zitatschlüssel angegeben.' });
  return res.json({ key });
});

app.post('/zotero/open', requireAuthIfEnabled, (_req, res) => {
  res.status(503).json({ message: 'Zotero-Desktop ist lokal nicht verbunden. Zotero Web API lässt sich über ZOTERO_API_KEY nutzen.' });
});

app.post('/zotero/start', requireAuthIfEnabled, (_req, res) => {
  res.status(503).json({ message: 'Zotero-Desktop kann nur lokal gestartet werden. Trage API-Key & User-ID für Zotero Web ein.' });
});

// Thesaurus & Language & Authoring
app.post('/thesaurus', requireAuthIfEnabled, (req, res) => {
  res.json(lookupThesaurus(req.body || {}));
});

app.get('/svc/synonyms', requireAuthIfEnabled, async (req, res) => {
  const word = String(req.query?.word || '').trim();
  const lang = String(req.query?.lang || 'en').trim();
  const before = String(req.query?.before || '').trim();
  const after = String(req.query?.after || '').trim();
  const sentence = String(req.query?.sentence || '').trim();
  const model = String(req.query?.model || '').trim();
  if (!word) return res.json({ synonyms: [], words: [], source: 'empty' });

  // 1. Try AI-assisted context synonyms when a model is configured and sentence context is present
  if (sentence || before || after) {
    const aiRes = await suggestContextSynonyms({ word, before, after, sentence, lang, model }).catch(() => null);
    if (aiRes?.synonyms?.length) {
      return res.json({
        synonyms: aiRes.synonyms,
        words: aiRes.synonyms.map((s) => s.word),
        source: 'ai',
        model: aiRes.model,
      });
    }
  }

  // 2. Contextual remote thesaurus (Datamuse with left/right context or OpenThesaurus for German)
  const remote = await searchSynonymsRemote(word, lang, { before, after });
  const local = lang === 'en'
    ? lookupThesaurus({ word, before, after })
        .map((item) => ({
          ...item,
          word: adaptSynonymToGrammar(item.word, word, 'en', { before, after }),
        }))
        .filter((item) => item.word)
    : [];
  const merged = [];
  const seen = new Set([word.toLowerCase()]);
  for (const list of [remote, local]) {
    for (const item of list) {
      const w = String(item?.word || '').trim();
      if (!w || seen.has(w.toLowerCase())) continue;
      seen.add(w.toLowerCase());
      merged.push(item);
    }
  }
  return res.json({
    synonyms: merged.slice(0, 12),
    words: merged.slice(0, 12).map((r) => r.word),
    source: remote.length ? 'context-thesaurus' : 'local',
  });
});

app.post('/svc/web-search', requireAuthIfEnabled, async (req, res) => {
  try {
    const { query = '', engines = ['google', 'duckduckgo', 'wikipedia'], language = 'de' } = req.body || {};
    const result = await searchWebMultiEngine({
      query,
      engines,
      language,
      googleSearchFn: searchWebWithGoogle,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Web-Suche fehlgeschlagen.' });
  }
});

app.post('/svc/ai-detect', requireAuthIfEnabled, async (req, res) => {
  try {
    const { text = '', useLlm = true, model = '', fprThreshold = 1, format = 'academic', noStore = true } = req.body || {};
    let report = analyzeAiLikelihoodLocal(String(text || ''), { fprThreshold, format });
    report.privacyNoStore = Boolean(noStore);
    const loraUrl = getSecret('idealens_lora_url') || process.env.IDEALENS_LORA_URL || '';
    const loraKey = getSecret('idealens_lora_key') || process.env.IDEALENS_LORA_KEY || '';
    if (loraUrl) {
      report = await enrichWithIdeaLensLoraEndpoint(report, String(text || ''), { endpointUrl: loraUrl, apiKey: loraKey });
    }
    if (useLlm && report.flagged.length) {
      const calib = await calibrateAiPassagesWithLlm({ passages: report.flagged, model }).catch(() => null);
      if (calib?.assessments?.length) {
        for (const item of calib.assessments) {
          const idx = Number(item?.index);
          const llmConf = Number(item?.confidence);
          if (Number.isInteger(idx) && report.flagged[idx] && Number.isFinite(llmConf)) {
            const p = report.flagged[idx];
            p.confidence = Math.max(5, Math.min(96, Math.round(p.confidence * 0.55 + llmConf * 0.45)));
            p.level = p.confidence >= 65 ? 'high' : p.confidence >= 45 ? 'medium' : 'low';
            if (item.reason) p.reasons = [String(item.reason).trim(), ...p.reasons].slice(0, 4);
          }
        }
        report.flagged.sort((a, b) => b.confidence - a.confidence);
        report.method = `${report.method} + KI-Kalibrierung (${calib.model})`;
      }
    }
    res.json(report);
  } catch (error) {
    res.status(400).json({ message: error.message || 'AI-Detection-Prüfung fehlgeschlagen.' });
  }
});

app.get('/authoring/capabilities', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await getCapabilities());
});

app.get('/api/openai/models', requireAuthIfEnabled, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const force = req.query.force === '1' || req.query.force === 'true';
    const data = await fetchOpenAiLiveModels({ force });
    res.json(data);
  } catch (error) {
    res.status(500).json({ message: error?.message || 'OpenAI-Modelle konnten nicht geladen werden.' });
  }
});

app.post('/authoring/generate', requireAuthIfEnabled, async (req, res) => {
  try {
    const body = { ...(req.body || {}) };
    const sourcePath = getProjectForRequest(req);
    if (!body.projectId) body.projectId = projectKey(sourcePath);
    if (!body.projectName) body.projectName = getProjectName(sourcePath);
    // Hydrate cross-project documents safely when extraProjectIds is provided
    if (Array.isArray(body.extraProjectIds) && body.extraProjectIds.length) {
      const allProjects = listProjects(sourcePath)?.projects || [];
      const extraProjects = [];
      for (const pid of body.extraProjectIds.slice(0, 8)) {
        const cleanId = String(pid || '').trim();
        if (!cleanId || cleanId === body.projectId) continue;
        const proj = allProjects.find((p) => p.id === cleanId || p.key === cleanId);
        if (!proj?.path) continue;
        try {
          const absPath = path.isAbsolute(proj.path) ? proj.path : path.resolve(ROOT, proj.path);
          assertPathWithin(ROOT, absPath);
          if (fs.existsSync(absPath)) {
            extraProjects.push({
              id: proj.id || cleanId,
              name: proj.name || cleanId,
              sourceText: readSourceText(absPath),
            });
          }
        } catch {
          // ignore unreadable extra project
        }
      }
      body.extraProjects = extraProjects;
    }
    const activeUploads = buildActiveUploadsContext(sourcePath);
    const extraBlocks = [];
    if (typeof body.attachmentsText === 'string' && body.attachmentsText.trim()) {
      extraBlocks.push(body.attachmentsText.trim());
    }
    if (body.reviewSummary && typeof body.reviewSummary === 'object' && body.feature === 'chat') {
      const rs = body.reviewSummary;
      const parts = [];
      if (Number(rs.total) > 0) parts.push(`Schreibprüfung gesamt: ${Number(rs.total)} Hinweise`);
      if (Number(rs.spelling) > 0) parts.push(`Rechtschreibung: ${Number(rs.spelling)}`);
      if (Number(rs.grammar) > 0) parts.push(`Grammatik: ${Number(rs.grammar)}`);
      if (Number(rs.style) > 0) parts.push(`Stil: ${Number(rs.style)}`);
      if (Array.isArray(rs.topIssues) && rs.topIssues.length) {
        parts.push(`Beispiele: ${rs.topIssues.slice(0, 4).join(' | ')}`);
      }
      if (parts.length) {
        extraBlocks.push(`[Live-Status aus den Editor-Werkzeugen]\n${parts.join(' · ')}`);
      }
    }
    if (activeUploads.text) {
      extraBlocks.push(activeUploads.text);
    }
    if (extraBlocks.length) {
      body.includeAttachments = true;
      body.attachmentsText = extraBlocks.join('\n\n');
    }
    const result = await generateAuthoring(body);
    if (!result || typeof result !== 'object') {
      return res.status(502).json({ message: 'Das KI-Modell hat eine leere Antwort zurückgegeben. Bitte ein anderes Modell im oberen Modellwähler probieren.' });
    }
    if (activeUploads.names.length) {
      result.usedUploads = activeUploads.names;
    }
    res.json(result);
  } catch (error) {
    res.status(503).json({ message: error.message });
  }
});

app.post('/authoring/table-revise', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await reviseTableWithAnnotations({
      table: req.body?.table,
      excerpt: String(req.body?.excerpt || ''),
      comment: String(req.body?.comment || ''),
      annotatedImage: typeof req.body?.annotatedImage === 'string' ? req.body.annotatedImage : '',
      model: String(req.body?.model || '').trim(),
    });
    res.json(result);
  } catch (error) {
    res.status(503).json({ message: error?.message || 'Tabelle konnte nicht überarbeitet werden.' });
  }
});

app.post('/api/formula/notation', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const sourceText =
      typeof req.body?.sourceText === 'string' && req.body.sourceText.trim()
        ? req.body.sourceText
        : readSourceText(sourcePath);
    res.json({ ok: true, ...extractManuscriptNotation(sourceText) });
  } catch (error) {
    res.status(400).json({ message: error?.message || 'Manuskript-Notation konnte nicht gelesen werden.' });
  }
});

app.post('/api/formula/assist', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const sourceText =
      typeof req.body?.sourceText === 'string' && req.body.sourceText.trim()
        ? req.body.sourceText
        : readSourceText(sourcePath);
    const result = await assistFormulaWithAi({
      prompt: String(req.body?.prompt || ''),
      currentLatex: String(req.body?.currentLatex || ''),
      sourceText,
      mode: String(req.body?.mode || 'create'),
      model: String(req.body?.model || '').trim(),
    });
    res.json(result);
  } catch (error) {
    res.status(503).json({ message: error?.message || 'Formel-Assistent konnte keine Formel erzeugen.' });
  }
});

app.post('/api/assistant/proactive', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const sourceText = typeof req.body?.sourceText === 'string' ? req.body.sourceText : readSourceText(sourcePath);
    const { bibText, siLatex } = readProjectSupportFiles(sourcePath);
    const activeUploads = buildActiveUploadsContext(sourcePath, 6000);
    const result = await generateProactiveAssistantInsights({
      sourceText,
      bibText,
      audit: runManuscriptQualityAudit({ latex: sourceText, bibText, siLatex }),
      reviewSummary: req.body?.reviewSummary || null,
      activeUploads: activeUploads.names || [],
      model: String(req.body?.model || '').trim(),
      useAi: Boolean(req.body?.useAi),
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, insights: [], message: error.message || 'Proaktive Analyse fehlgeschlagen.' });
  }
});

app.post('/api/authoring/fact-check', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const sourceText = typeof req.body?.sourceText === 'string' ? req.body.sourceText : readSourceText(sourcePath);
    const { bibText } = readProjectSupportFiles(sourcePath);
    const activeUploads = buildActiveUploadsContext(sourcePath, 6000);
    const enrichedBib = activeUploads.text
      ? `${bibText || ''}\n\n% --- Aktivierte Projekt-Uploads (KI-Kontext) ---\n${activeUploads.text}`
      : bibText;
    const result = await verifyPassageFactCheck({
      passage: req.body?.passage || req.body?.text || '',
      bibText: enrichedBib,
      sourceText,
      model: req.body?.model || '',
      engine: req.body?.engine || '',
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Quellen- und Faktenprüfung fehlgeschlagen.' });
  }
});

app.post('/authoring/ollama-context', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await suggestOllamaContext(req.body || {}));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/authoring/languagetool', requireAuthIfEnabled, async (req, res) => {
  res.json(await checkLanguageTool(req.body || {}));
});

app.get('/api/dictionary', requireAuthIfEnabled, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, words: getUserDictionary() });
});

app.post('/api/dictionary', requireAuthIfEnabled, (req, res) => {
  try {
    const words = addUserDictionaryWord(req.body?.word || '');
    res.json({ ok: true, words });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.delete('/api/dictionary/:word', requireAuthIfEnabled, (req, res) => {
  try {
    const words = removeUserDictionaryWord(decodeURIComponent(req.params.word || ''));
    res.json({ ok: true, words });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/authoring/translate', requireAuthIfEnabled, async (req, res) => {
  try {
    const body = { ...(req.body || {}) };
    if (!body.sourceText && !body.manuscriptText) {
      const sourcePath = getProjectForRequest(req);
      body.sourceText = readSourceText(sourcePath);
    }
    res.json(await translateDraft(body));
  } catch (error) {
    res.status(503).json({ message: error.message });
  }
});

app.post('/svc/help-guide', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await answerHelpGuideQuestion({
      question: req.body?.question || '',
      model: req.body?.model || '',
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/svc/citation-managers', requireAuthIfEnabled, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, managers: listCitationManagers() });
});

app.post('/svc/citation-managers/import', requireAuthIfEnabled, (req, res) => {
  try {
    const result = importCitationManagerLibrary({
      manager: req.body?.manager,
      format: req.body?.format,
      content: req.body?.content,
      label: req.body?.label,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/svc/citation-managers/sync', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await syncCitationManager(req.body?.manager);
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.delete('/svc/citation-managers/:manager', requireAuthIfEnabled, (req, res) => {
  res.json(clearCitationManagerLibrary(req.params.manager));
});

app.post('/svc/citations/match', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = await findMatchingCitations({
      sentence: req.body?.sentence || req.body?.text || '',
      sourcePath,
      includeExternal: req.body?.includeExternal !== false,
      limit: Number(req.body?.limit) || 12,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/comments', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await reviewComment(req.body || {}));
  } catch (error) {
    res.status(503).json({ message: error.message });
  }
});

// External academic lookups & team & services
app.get('/svc/journals', requireAuthIfEnabled, async (req, res) => {
  const journals = await searchJournals(req.query?.q);
  res.json({ journals, titles: journals.map((j) => j.title).filter(Boolean) });
});

app.get('/journals', requireAuthIfEnabled, async (req, res) => {
  const journals = await searchJournals(req.query?.q);
  res.json({ journals, titles: journals.map((j) => j.title).filter(Boolean) });
});

app.get('/literature/related',requireAuthIfEnabled, async(req,res)=>{
  try{res.json(await relatedPublications(req.query.doi,{title:req.query.title}));}
  catch(e){res.status(e.status||422).json({message:'Zitationsdaten nicht verfügbar · '+e.message});}
});
app.post('/literature/explain-relation',requireAuthIfEnabled, (req,res)=>{
  try{
    const {sourceA,sourceB}=req.body||{};
    res.json(explainSourceRelation(sourceA,sourceB));
  }catch(e){res.status(422).json({message:e.message||'Quellenbeziehung konnte nicht erklärt werden.'});}
});
app.post('/literature/grounded-answer',requireAuthIfEnabled, (req,res)=>{
  try{
    const {question,passage,sources}=req.body||{};
    res.json(buildGroundedWritingAnswer({question,passage,sources}));
  }catch(e){res.status(422).json({message:e.message||'Belegte Antwort konnte nicht erstellt werden.'});}
});
app.get('/svc/institutions', requireAuthIfEnabled, async (req, res) => {
  res.json({ institutions: await searchInstitutions(req.query?.q) });
});

app.get('/svc/orcid', requireAuthIfEnabled, async (req, res) => {
  res.json({ people: await searchOrcid(req.query?.q) });
});

app.get('/orcid', requireAuthIfEnabled, async (req, res) => {
  res.json({ people: await searchOrcid(req.query?.q) });
});

app.get('/svc/people', requireAuthIfEnabled, (req, res) => {
  res.json({ people: listPeople(req.query?.q) });
});

app.post('/svc/people', requireAuthIfEnabled, (req, res) => {
  const people = savePeople(req.body?.people);
  res.json({ ok: true, count: people.length });
});

app.post('/literature/search', requireAuthIfEnabled, async (req, res) => {
  const result = await searchLiterature(req.body?.query || req.body?.q, {
    page: req.body?.page,
    perPage: req.body?.perPage,
    yearFrom: req.body?.yearFrom,
    yearTo: req.body?.yearTo,
    sort: req.body?.sort,
    publisherFilter: req.body?.publisherFilter,
    quartileFilter: req.body?.quartileFilter,
    docTypeFilter: req.body?.docTypeFilter,
    advancedMode: req.body?.advancedMode,
    clauses: req.body?.clauses,
    commandQuery: req.body?.commandQuery,
    citation: req.body?.citation,
  });
  res.json({ ...result, zoteroConnected: hasZoteroWeb(), citationManagers: listCitationManagers() });
});

app.get('/literature/resolve-pdf', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await resolveOpenAccessPdf({
      doi: req.query?.doi || '',
      url: req.query?.url || '',
      title: req.query?.title || '',
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, pdfUrl: '', message: error.message });
  }
});

app.post('/api/literature/nl-to-boolean', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await translateNaturalLanguageToBoolean({
      text: String(req.body?.text || ''),
      model: String(req.body?.model || '').trim(),
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: error?.message || 'Boolean-Übersetzung fehlgeschlagen.' });
  }
});

app.get('/api/citations/collections', requireAuthIfEnabled, async (_req, res) => {
  try {
    res.json(await listCitationCollections());
  } catch (error) {
    res.status(500).json({ message: error?.message || 'Ordner konnten nicht geladen werden.' });
  }
});

app.post('/api/citations/save-to-folder', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await saveCitationToFolder({
      manager: String(req.body?.manager || 'zotero'),
      folderId: String(req.body?.folderId || ''),
      item: req.body?.item || {},
    });
    res.json(result);
  } catch (error) {
    res.status(503).json({ message: error?.message || 'Speichern im Literaturordner fehlgeschlagen.' });
  }
});

app.post('/api/guidelines/verify-live', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await verifyLiveJournalGuidelines({
      url: String(req.body?.url || ''),
      journalName: String(req.body?.journalName || ''),
    });
    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error?.message || 'Live-Abruf fehlgeschlagen.' });
  }
});

app.post('/api/guidelines/ai-verify-check', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const manuscriptText =
      typeof req.body?.text === 'string' && req.body.text.trim()
        ? req.body.text
        : readSourceText(sourcePath);
    const result = await auditManuscriptAgainstVerifiedGuidelines({
      manuscriptText,
      verifiedText: String(req.body?.verifiedText || ''),
      sourceUrl: String(req.body?.sourceUrl || ''),
      journalName: String(req.body?.journalName || ''),
      model: String(req.body?.model || '').trim(),
    });
    res.json(result);
  } catch (error) {
    res.status(503).json({ message: error?.message || 'KI-Richtlinien-Abgleich fehlgeschlagen.' });
  }
});

app.get('/literature/pdf-proxy', requireAuthIfEnabled, async (req, res) => {
  try {
    const rawUrl = String(req.query?.url || '').trim();
    if (!rawUrl) return res.status(400).json({ message: 'PDF-URL fehlt.' });
    const { buffer } = await fetchSafeRemotePdf(rawUrl);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="paper.pdf"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(buffer);
  } catch (error) {
    return res.status(502).json({ ok: false, message: error.message || 'PDF konnte nicht geladen werden.' });
  }
});

app.get('/svc/google-drive-config', requireAuthIfEnabled, (_req, res) => {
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

app.get('/svc/cloud', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(getCloudInfo(projectKey(sourcePath)));
});

app.post('/svc/sync', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(setCloudTarget(projectKey(sourcePath), req.body));
});

app.post('/svc/sync-now', requireAuthIfEnabled, (_req, res) => {
  res.status(503).json({
    message: 'Lokaler Ordnerabgleich ist nur auf dem Desktop verfügbar. Nutze ZIP-Export oder GitHub.',
  });
});

app.post('/svc/pick-folder', requireAuthIfEnabled, (_req, res) => {
  res.status(503).json({
    message: 'Lokaler Ordnerdialog steht im Browser nicht zur Verfügung.',
  });
});

app.get('/svc/templates', (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(listTemplates(sourcePath, readSourceText(sourcePath)));
});

app.post('/svc/template-apply', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    createSnapshot(sourcePath, text, { reason: 'template', label: 'Vor Vorlagenwechsel' });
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

app.post('/svc/floats', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    res.json({ ok: true, floats: listDocumentFloats(text) });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/svc/float-span', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const result = setFloatSpan(text, {
      kind: req.body?.kind,
      number: req.body?.number,
      span: req.body?.span,
      position: req.body?.position,
    });
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/svc/float-size', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const result = updateFloatSize(text, {
      kind: req.body?.kind,
      number: req.body?.number,
      width: req.body?.width,
      height: req.body?.height,
      fontSize: req.body?.fontSize,
      arraystretch: req.body?.arraystretch,
      span: req.body?.span,
      position: req.body?.position,
    });
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/svc/template-pick', requireAuthIfEnabled, (_req, res) => {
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
      mainFile:req.body?.mainFile||'',engine:req.body?.engine||'',
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/svc/template-supplement', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = await supplementTemplateBundle(sourcePath, req.body?.template, req.body?.files || []);
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/svc/template-create-project', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = createProjectFromTemplate(sourcePath, req.body?.template, req.body?.title);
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

// Todoist REST API v2 integration
app.get('/svc/todoist/projects', requireAuthIfEnabled, async (_req, res) => {
  try {
    const projects = await listTodoistProjects();
    res.json({ ok: true, projects });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message, projects: [] });
  }
});

app.get('/svc/todoist/tasks', requireAuthIfEnabled, async (req, res) => {
  try {
    const tasks = await listTodoistTasks(req.query?.projectId || '');
    res.json({ ok: true, tasks });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message, tasks: [] });
  }
});

app.post('/svc/todoist/tasks', requireAuthIfEnabled, async (req, res) => {
  try {
    const created = await createTodoistTask({
      content: req.body?.content,
      description: req.body?.description,
      projectId: req.body?.projectId,
      dueString: req.body?.dueString,
    });
    res.json(created);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/svc/todoist/tasks/:id/close', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await closeTodoistTask(req.params.id);
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/svc/review', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(readReviewData(sourcePath));
});

app.get('/svc/review/stream', requireAuthIfEnabled, (req, res) => {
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
app.get('/team', requireAuthIfEnabled, (req, res) => {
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

// GitHub REST API v3 (OAuth & PAT over HTTPS)
app.get('/github/who', requireAuthIfEnabled, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const sourcePath = getProjectForRequest(req);
  res.json(await getGitHubStatus(sourcePath));
});

app.get('/github/repos', requireAuthIfEnabled, async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    res.json(await listGitHubRepos());
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message, repos: [] });
  }
});

app.post('/github/select-repo', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = await selectGitHubRepo(sourcePath, req.body?.repository);
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/github/repo-templates', requireAuthIfEnabled, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const repo = String(req.query?.repo || '').trim();
    res.json(await listGitHubRepoTemplates(repo));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message, files: [] });
  }
});

app.post('/github/import-templates', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const repo = String(req.body?.repository || '').trim();
    const items = Array.isArray(req.body?.files) ? req.body.files : [];
    if (!repo) return res.status(400).json({ ok: false, message: 'Repository fehlt.' });
    let targets = items;
    if (!targets.length) {
      const listed = await listGitHubRepoTemplates(repo);
      targets = (listed.files || []).filter((f) => f.ext === '.zip');
      if (!targets.length) targets = (listed.files || []).slice(0, 10);
    }
    if (!targets.length) {
      return res.status(404).json({ ok: false, message: `Im Repository „${repo}“ wurden keine .zip-, .cls- oder .tex-Vorlagen gefunden.` });
    }
    const imported = [];
    const errors = [];
    for (const item of targets.slice(0, 20)) {
      const filePath = typeof item === 'string' ? item : String(item?.path || '');
      const sha = typeof item === 'object' ? String(item?.sha || '') : '';
      if (!filePath) continue;
      try {
        const fetched = await fetchGitHubTemplateFile(repo, filePath, sha);
        const done = await importTemplateBundle(sourcePath, {
          filename: fetched.filename,
          base64: fetched.base64,
          sourceRepo: repo,
        });
        imported.push(done);
      } catch (err) {
        errors.push(`${path.basename(filePath)}: ${err.message}`);
      }
    }
    res.json({
      ok: imported.length > 0,
      repository: repo,
      imported,
      errors,
      message: imported.length
        ? `${imported.length} Vorlage(n) aus „${repo}“ für das gesamte Dokument importiert.`
        : (errors[0] || 'Keine gültige Vorlage importiert.'),
    });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/cloud/files', requireAuthIfEnabled, async (req, res) => {
  try {
    const data = await listCloudFiles(req.query.provider, req.query.folder || '');
    res.json(data);
  } catch (error) {
    res.status(400).json({ ok: false, error: error.message, message: error.message });
  }
});

app.post('/cloud/import', requireAuthIfEnabled, async (req, res) => {
  try {
    const data = await importCloudDocument(req.body?.provider, {
      filePath: req.body?.path || '',
      fileId: req.body?.id || '',
      name: req.body?.name || '',
      syncGithub: Boolean(req.body?.syncGithub),
      branch: req.body?.branch || '',
      message: req.body?.message || '',
    });
    res.json(data);
  } catch (error) {
    res.status(400).json({ ok: false, error: error.message, message: error.message });
  }
});

app.post('/cloud/push', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const provider = String(req.body?.provider || '').trim();
    const result = await pushToCloudProvider(sourcePath, provider, {
      text: typeof req.body?.text === 'string' ? req.body.text : undefined,
      folder: req.body?.folder,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/github/branches', requireAuthIfEnabled, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(await listGitHubBranches(sourcePath, req.query?.refresh === '1'));
  } catch (error) {
    res.status(503).json({ message: error.message, branches: [] });
  }
});

app.get('/github', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(await previewGitHubBranch(sourcePath, req.query?.branch));
  } catch (error) {
    res.status(503).json({ message: error.message, files: [] });
  }
});

app.get('/github/login', requireAuthIfEnabled, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const sourcePath = getProjectForRequest(req);
  const st = await getGitHubStatus(sourcePath);
  res.json({ running: false, ...st });
});

app.get('/github/login-log', requireAuthIfEnabled, async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const st = await getGitHubStatus(sourcePath);
  res.json({ log: st.message || '', ...st });
});

const handleGithubConnect = async (req, res) => {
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
};
app.post('/github/login', requireAuthIfEnabled, handleGithubConnect);
app.post('/github/connect', requireAuthIfEnabled, handleGithubConnect);

app.post('/github/disconnect', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(disconnectGitHub(sourcePath));
});

app.get('/github/head', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await githubHead(getProjectForRequest(req)));
  } catch (error) {
    res.status(503).json({ message: error.message, connected: false });
  }
});

app.post('/github/pull', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await pullGitHubBranch(getProjectForRequest(req)));
  } catch (error) {
    res.status(503).json({ message: error.message });
  }
});

app.post('/github/pull/confirm', requireAuthIfEnabled, (req, res) => {
  try {
    res.json(confirmGitHubPull(getProjectForRequest(req), req.body?.token));
  } catch (error) {
    res.status(409).json({ message: error.message });
  }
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

app.post('/github/invite', requireAuthIfEnabled, (_req, res) => {
  res.status(503).json({
    message: 'Nutze „Team einladen“ in der Projekt-Seitenleiste, um direkt einen Einladungslink zu erstellen.',
  });
});

app.get('/github/images', requireAuthIfEnabled, async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(await listGitHubImages(sourcePath));
});

app.get('/github/image', requireAuthIfEnabled, async (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const img = await fetchGitHubImage(sourcePath, req.query?.path);
  if (!img) return res.status(404).json({ message: 'GitHub-Bild nicht verfügbar.' });
  res.setHeader('Content-Type', img.mime);
  return res.send(img.buffer);
});

// Cross-platform pure-JS Word (.docx) web bridge + graceful COM fallback
app.get('/word/preview.pdf', requireAuthIfEnabled, (req, res) => {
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

app.post('/word/export', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const pdf = findPreviewPdf(sourcePath);
  const mtime = pdf && fs.existsSync(pdf) ? Math.floor(fs.statSync(pdf).mtimeMs) : Date.now();
  res.json({ ok: true, revision: String(mtime) });
});

app.post('/word/tex-project', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json({ ok: true, project: projectKey(sourcePath) });
});

app.post('/word/git-branches', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(await listGitHubBranches(sourcePath, Boolean(req.body?.refresh)));
  } catch (error) {
    res.status(503).json({ message: error.message, branches: [] });
  }
});

app.post('/word/git-preview', requireAuthIfEnabled, async (req, res) => {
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

app.post('/word/:action', requireAuthIfEnabled, (_req, res) => {
  res.status(503).json({
    message: 'Microsoft-Word-Desktop-Steuerung (COM) ist nur unter Windows verfügbar. Nutze den Browser-Tab „Word“ oder den .docx-Import/-Export.',
  });
});

// ---------------- Central Connections Hub & OAuth 2.0 / PKCE Flows ----------------
app.get('/api/connections', requireAuthIfEnabled, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sourcePath = getProjectForRequest(req);
    const caps = await getCapabilities();
    const origin = String(req.query?.origin || req.headers.origin || '').trim();
    const summary = await buildConnectionsSummary(sourcePath, caps, origin);
    res.json({ ok: true, ...summary, models: caps.models || [] });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

app.post('/api/connections/test', requireAuthIfEnabled, async (req, res) => {
  try {
    const provider = String(req.body?.provider || '').trim();
    if (!provider) return res.status(400).json({ ok: false, message: 'Anbieter fehlt.' });
    const result = await testProviderConnection(provider);
    res.json(result);
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

app.get('/api/oauth/:provider/url', requireAuthIfEnabled, (req, res) => {
  try {
    const origin = String(req.query?.origin || req.headers.origin || '').trim();
    const started = buildOAuthStart(req.params.provider, { origin });
    if (started?.ready && started?.state) {
      const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https' || /^https:/i.test(String(started.callbackUrl || ''));
      const cookieParts = [
        `oauth_state=${encodeURIComponent(started.state)}`,
        'Path=/',
        'Max-Age=600',
        'HttpOnly',
        ...(isHttps ? ['Secure', 'SameSite=None'] : ['SameSite=Lax']),
      ];
      res.setHeader('Set-Cookie', cookieParts.join('; '));
    }
    const { state: _hiddenState, ...publicStarted } = started || {};
    res.json({ ok: true, ...publicStarted });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

const oauthCallbackHandler = async (req, res) => {
  const cookieHeader = String(req.headers.cookie || '');
  const match = cookieHeader.match(/(?:^|;\s*)oauth_state=([^;]+)/);
  const cookieState = match ? decodeURIComponent(match[1]) : '';
  const queryState = String(req.query?.state || '').trim();
  if (cookieState && queryState && cookieState !== queryState) {
    res.status(403).setHeader('Content-Type', 'text/html; charset=utf-8').send(
      '<!doctype html><html lang="de"><head><meta charset="utf-8"><title>OAuth Sicherheitsprüfung</title></head><body style="font:14px system-ui;padding:32px;text-align:center"><h2>Sitzungsprüfung fehlgeschlagen</h2><p>Der OAuth-Status stimmt nicht mit diesem Browser überein. Bitte Verbindung erneut starten.</p></body></html>'
    );
    return;
  }
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', `oauth_state=; Path=/; Max-Age=0; HttpOnly; ${isHttps ? 'Secure; SameSite=None' : 'SameSite=Lax'}`);
  const result = await handleOAuthCallback(req.params.provider, req.query || {});
  res.status(result.status || 200).setHeader('Content-Type', 'text/html; charset=utf-8').send(result.html);
};
app.get('/auth/callback/:provider', oauthCallbackHandler);
app.get('/auth/callback/:provider/', oauthCallbackHandler);

// ---------------- Notion Workspace Ideas Bridge ----------------
app.post('/api/notion/ideas', requireAuthIfEnabled, async (req, res) => {
  try {
    const token = getSecret('notion');
    if (!token) {
      return res.status(400).json({
        ok: false,
        needsConnection: true,
        message: 'Notion ist noch nicht verbunden. Bitte unter „Verbindungen → Apps & Wissen“ per OAuth oder Token verbinden.',
      });
    }
    const query = String(req.body?.query || '').trim();
    const limit = Math.min(25, Math.max(1, Number(req.body?.limit || 12)));
    const searchRes = await fetch('https://api.notion.com/v1/search', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...(query ? { query } : {}),
        filter: { value: 'page', property: 'object' },
        page_size: limit,
      }),
    });
    const data = await searchRes.json().catch(() => ({}));
    if (!searchRes.ok) {
      return res.status(searchRes.status).json({
        ok: false,
        message: data?.message || `Notion meldet HTTP ${searchRes.status}.`,
      });
    }
    const pages = Array.isArray(data.results) ? data.results : [];
    const extractPageTitle = (page) => {
      const props = page?.properties || {};
      for (const prop of Object.values(props)) {
        if (prop?.type === 'title' && Array.isArray(prop.title)) {
          const t = prop.title.map((r) => r.plain_text || '').join('').trim();
          if (t) return t;
        }
      }
      return 'Notion-Seite';
    };
    const ideas = [];
    for (const page of pages.slice(0, limit)) {
      const title = extractPageTitle(page);
      let excerpt = '';
      try {
        const blkRes = await fetch(`https://api.notion.com/v1/blocks/${encodeURIComponent(page.id)}/children?page_size=12`, {
          headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28' },
        });
        if (blkRes.ok) {
          const blkData = await blkRes.json().catch(() => ({}));
          const lines = (Array.isArray(blkData.results) ? blkData.results : [])
            .map((b) => {
              const rich = b?.[b?.type]?.rich_text;
              return Array.isArray(rich) ? rich.map((r) => r.plain_text || '').join('') : '';
            })
            .filter(Boolean);
          excerpt = lines.join('\n').slice(0, 1200);
        }
      } catch {
        // non-blocking excerpt fetch
      }
      ideas.push({
        id: page.id,
        title,
        text: excerpt || (page.url ? `Quelle: ${page.url}` : ''),
        url: page.url || '',
        lastEdited: page.last_edited_time || '',
      });
    }
    res.json({ ok: true, ideas });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message || 'Notion-Abruf fehlgeschlagen.' });
  }
});

// ---------------- Gemini Audio Dictation ----------------
app.post('/api/ai/transcribe', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await transcribeAudioDictation({
      base64Audio: req.body?.audio,
      mimeType: req.body?.mimeType,
      language: req.body?.language,
    });
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(503).json({ ok: false, message: error.message });
  }
});

// ---------------- Academic Word Formatvorlagen ----------------
app.get('/project/styles', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const styles = listProjectStyles(sourcePath);
  res.json({ ok: true, styles, css: buildProjectStylesCss(styles, '#word-prose') });
});

app.post('/project/styles', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = saveProjectStyle(sourcePath, req.body?.style || req.body);
    res.json({ ok: true, ...result, css: buildProjectStylesCss(result.styles, '#word-prose') });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.delete('/project/styles/:id', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = deleteProjectStyle(sourcePath, req.params.id);
    res.json({ ok: true, ...result, css: buildProjectStylesCss(result.styles, '#word-prose') });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/project/styles/reset', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const styles = resetProjectStyles(sourcePath);
  res.json({ ok: true, styles, css: buildProjectStylesCss(styles, '#word-prose') });
});

// ---------------- Automatic Local Snapshots & Pre-Flight Check ----------------
app.get('/project/snapshots', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json({ ok: true, snapshots: listSnapshots(sourcePath) });
});

app.post('/project/snapshots', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const result = createSnapshot(sourcePath, text, {
      label: req.body?.label,
      reason: req.body?.reason || 'manual',
    });
    res.json({ ok: true, ...result, snapshots: listSnapshots(sourcePath) });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/project/snapshots/:id', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  const snap = getSnapshotById(sourcePath, req.params.id);
  if (!snap) return res.status(404).json({ ok: false, message: 'Snapshot nicht gefunden.' });
  res.json({ ok: true, snapshot: snap });
});

app.delete('/project/snapshots/:id', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json(deleteSnapshot(sourcePath, req.params.id));
});

app.post('/project/preflight', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const bib = citationKeys(sourcePath);
    const figData = listProjectFigures(sourcePath);
    const figs = (Array.isArray(figData?.images) ? figData.images : [])
      .map((f) => (typeof f === 'string' ? f : f?.name || f?.path || ''))
      .filter(Boolean);
    const reviewData = readReviewData(sourcePath);
    const docM = /\\documentclass(?:\[[^\]]*\])?\{([^{}]+)\}/.exec(text);
    const docclassName = docM ? docM[1].trim() : '';
    const report = runFullPreFlightReport({
      sourceText: text,
      bibKeys: bib,
      figureFiles: figs,
      reviewData,
      templateId: String(req.body?.templateId || ''),
      journalId: String(req.body?.journalId || ''),
      officialProfileId: String(req.body?.officialProfileId || ''),
      publisher: String(req.body?.publisher || ''),
      docclassName,
      customGuidelines: String(req.body?.customGuidelines || ''),
    });
    res.json({ ok: true, report });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/project/preflight/ai-checklist', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const docM = /\\documentclass(?:\[[^\]]*\])?\{([^{}]+)\}/.exec(text);
    const guideline = resolveJournalGuideline({
      journalId: String(req.body?.journalId || ''),
      templateId: String(req.body?.templateId || ''),
      docclassName: docM ? docM[1].trim() : '',
    });
    const customLines = String(req.body?.customGuidelines || '')
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter((l) => l.length >= 8);
    const checklistItems = [...(guideline?.checklist || []), ...customLines].slice(0, 35);
    const result = await evaluateJournalChecklistAi({
      manuscriptText: text,
      journalName: guideline?.journal || 'Scientific Journal',
      guidelinesText: `${guideline?.rawText || ''}\n\n${req.body?.customGuidelines || ''}`.trim(),
      checklistItems,
      language: String(req.body?.language || 'de'),
      model: String(req.body?.model || ''),
    });
    res.json({ ok: true, ...result, journal: guideline?.journal || '' });
  } catch (error) {
    res.status(503).json({ ok: false, message: error.message });
  }
});

app.post('/project/preflight/ai-critique', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const bib = citationKeys(sourcePath);
    const critique = await runPaperCritiqueAi({
      manuscriptText: text,
      bibKeys: bib,
      journalName: String(req.body?.journalName || ''),
      language: String(req.body?.language || 'de'),
      model: String(req.body?.model || ''),
    });
    res.json({ ok: true, critique });
  } catch (error) {
    res.status(503).json({ ok: false, message: error.message });
  }
});

app.post('/project/preflight/code-audit', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const repository = String(req.body?.repository || '').trim();
    const branch = String(req.body?.branch || '').trim();
    const selectedPaths = Array.isArray(req.body?.paths) ? req.body.paths : [];
    const useAi = req.body?.useAi !== false;
    const fetched = await fetchGitHubCodebaseFilesForAudit(repository, branch, selectedPaths);
    if (!fetched.files.length) {
      throw new Error('Keine passenden Code- oder Ergebnisdateien im gewählten Repository/Branch gefunden.');
    }
    const deterministic = runDeterministicCodebaseAudit(text, fetched.files);
    if (!useAi) {
      return res.json({ ok: true, mode: 'deterministic', repository: fetched.repository, branch: fetched.branch, files: fetched.files.map((f) => f.path), audit: deterministic });
    }
    try {
      const aiAudit = await auditCodebaseConsistencyAi({
        manuscriptText: text,
        repoFiles: fetched.files,
        language: String(req.body?.language || 'de'),
        model: String(req.body?.model || ''),
      });
      return res.json({ ok: true, mode: 'ai', repository: fetched.repository, branch: fetched.branch, files: fetched.files.map((f) => f.path), audit: aiAudit, deterministic });
    } catch (aiErr) {
      return res.json({
        ok: true,
        mode: 'deterministic',
        fallbackReason: aiErr.message,
        repository: fetched.repository,
        branch: fetched.branch,
        files: fetched.files.map((f) => f.path),
        audit: deterministic,
      });
    }
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

// ---------------- Plagiarism & Similarity Checker (Open-Science + Optional Turnitin Core API) ----------------
app.post('/project/plagiarism/check', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const referenceText = typeof req.body?.referenceText === 'string' ? req.body.referenceText.slice(0, 120000) : '';
    const checkOpenScience = req.body?.checkOpenScience !== false;
    const checkSelfOverlap = req.body?.checkSelfOverlap !== false;
    const report = await runOpenSciencePlagiarismCheck({
      sourceText: text,
      activeSourcePath: sourcePath,
      referenceText,
      checkOpenScience,
      checkSelfOverlap,
    });
    res.json({ ok: true, report });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/project/plagiarism/turnitin/config', requireAuthIfEnabled, (_req, res) => {
  res.json({ ok: true, connected: isTurnitinConfigured() });
});

app.post('/project/plagiarism/turnitin/submit', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const title = String(req.body?.title || getProjectName(sourcePath) || 'Manuscript').trim();
    const ownerName = String(req.body?.ownerName || 'Author').trim();
    const ownerEmail = String(req.body?.ownerEmail || '').trim();
    const addToIndex = Boolean(req.body?.addToIndex);
    const result = await submitManuscriptToTurnitin({
      sourceText: text,
      title,
      ownerName,
      ownerEmail,
      addToIndex,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/project/plagiarism/turnitin/status/:submissionId', requireAuthIfEnabled, async (req, res) => {
  try {
    const locale = String(req.query?.locale || 'de-DE');
    const result = await getTurnitinSimilarityStatus({
      submissionId: req.params.submissionId,
      locale,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

// ---------------- Authentic GitHub Templates & Journal Guidelines ZIP Sync ----------------
app.get('/project/guidelines', requireAuthIfEnabled, (_req, res) => {
  res.json({ ok: true, ...listJournalGuidelines() });
});

app.post('/project/guidelines/import-zip', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await importJournalGuidelinesZip({
      filename: req.body?.filename || 'journal-guidelines.zip',
      base64: req.body?.base64 || '',
      sourceRepo: req.body?.sourceRepo || '',
      branch: req.body?.branch || '',
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/github/sync-templates', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = await syncTemplatesFromGitHubBranch(sourcePath, {
      repository: req.body?.repository,
      branch: req.body?.branch || 'main',
      verifyPdf: req.body?.verifyPdf !== false,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/github/sync-guidelines', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await syncGuidelinesFromGitHubBranch({
      repository: req.body?.repository,
      branch: req.body?.branch || 'main',
      zipPath: req.body?.zipPath || '',
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/github/codebase-files', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await listGitHubCodebaseFiles(req.body?.repository, req.body?.branch || '');
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

// ---------------- Submission Freeze & Peer-Review Revision Studio ----------------
app.post('/project/snapshots/freeze', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const result = freezeSubmissionBaseline(sourcePath, text, {
      label: req.body?.label,
      cloudRevId: req.body?.cloudRevId || '',
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/project/review-rounds', requireAuthIfEnabled, (req, res) => {
  const sourcePath = getProjectForRequest(req);
  res.json({ ok: true, ...listReviewRounds(sourcePath) });
});

app.post('/project/review-rounds', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const result = createReviewRound(sourcePath, req.body || {});
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.put('/project/review-rounds/:id', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(updateReviewRound(sourcePath, req.params.id, req.body || {}));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.delete('/project/review-rounds/:id', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(deleteReviewRound(sourcePath, req.params.id));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/project/review-rounds/:id/items', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(upsertReviewItem(sourcePath, req.params.id, req.body || {}));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/project/review-rounds/parse', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const rawEmail = String(req.body?.rawEmail || '');
    const useAi = req.body?.useAi !== false;
    const text = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const outline = (text.match(/\\(?:sub)*section\*?\{([^{}]+)\}/g) || []).join('\n');
    if (useAi) {
      try {
        const aiRes = await parseReviewerEmailAi({ rawEmail, manuscriptOutline: outline, model: req.body?.model || '' });
        if (Array.isArray(aiRes.items) && aiRes.items.length) {
          return res.json({ ok: true, mode: 'ai', ...aiRes });
        }
      } catch {
        // graceful fallback to deterministic email splitter
      }
    }
    const items = parseReviewerEmailLocal(rawEmail);
    res.json({ ok: true, mode: 'local', roundSummary: `${items.length} Reviewer-Punkte erkannt.`, items });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/project/review-rounds/draft-response', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const manuscriptText = typeof req.body?.manuscriptText === 'string' && req.body.manuscriptText
      ? req.body.manuscriptText
      : readSourceText(sourcePath);
    const result = await draftReviewerResponseAi({
      item: req.body?.item || {},
      manuscriptText,
      manuscriptExcerpt: req.body?.manuscriptExcerpt || '',
      changedExcerpt: req.body?.changedExcerpt || '',
      tone: req.body?.tone || 'polite_academic',
      language: req.body?.language || 'en',
      model: req.body?.model || '',
    });
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(503).json({ ok: false, message: error.message });
  }
});

app.post('/project/review-rounds/:id/diff', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const store = listReviewRounds(sourcePath);
    const round = (store.rounds || []).find((r) => r.id === req.params.id);
    if (!round) return res.status(404).json({ ok: false, message: 'Review-Runde nicht gefunden.' });
    const baseline = typeof req.body?.baselineText === 'string' && req.body.baselineText
      ? { text: req.body.baselineText, label: 'Cloud-Revision (Eingereicht)', createdAt: '' }
      : getRoundBaselineText(sourcePath, round);
    const currentText = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const diff = computeManuscriptDiff(baseline.text, currentText);
    res.json({ ok: true, baselineLabel: baseline.label, hasBaseline: Boolean(baseline.text), diff });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/project/review-rounds/:id/export', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const store = listReviewRounds(sourcePath);
    const round = (store.rounds || []).find((r) => r.id === req.params.id);
    if (!round) return res.status(404).json({ ok: false, message: 'Review-Runde nicht gefunden.' });
    const format = String(req.body?.format || 'docx').toLowerCase();
    const manuscriptTitle = String(req.body?.title || getProjectName(sourcePath) || 'Manuscript');
    const authors = String(req.body?.authors || '');
    if (format === 'tex') {
      const tex = buildResponseLetterTex(round, { manuscriptTitle, authors });
      res.setHeader('Content-Type', 'application/x-tex; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="response_letter.tex"');
      return res.send(tex);
    }
    if (format === 'tracked-html' || format === 'diff') {
      const baseline = typeof req.body?.baselineText === 'string' && req.body.baselineText
        ? { text: req.body.baselineText }
        : getRoundBaselineText(sourcePath, round);
      const currentText = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
      const html = buildTrackedChangesHtml(round, baseline.text, currentText, { manuscriptTitle });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="tracked_changes.html"');
      return res.send(html);
    }
    const buf = await buildResponseLetterDocx(round, { manuscriptTitle, authors });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', 'attachment; filename="response_letter.docx"');
    return res.send(buf);
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// ---------------- 36 World Languages i18n API ----------------
app.get('/api/i18n/languages', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json({ ok: true, languages: SUPPORTED_LANGUAGES });
});

app.get('/api/i18n/:lang', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json({ ok: true, ...getLanguagePack(req.params.lang) });
});

// ---------------- Transparent Hybrid & Pay-as-you-go Pricing / Credits ----------------
app.get('/api/billing', requireAuthIfEnabled, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, ...getBillingState() });
});

app.post('/api/billing/plan', requireAuthIfEnabled, (req, res) => {
  try {
    res.json({ ok: true, ...setBillingPlan(req.body?.planId, req.body?.billingCycle) });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/billing/credits', requireAuthIfEnabled, (req, res) => {
  try {
    res.json({ ok: true, ...addCreditPack(req.body?.packId) });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/billing/budget', requireAuthIfEnabled, (req, res) => {
  try {
    res.json({ ok: true, ...setMonthlyBudgetCap(req.body?.monthlyCapCredits) });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

// ---------------- Public Firebase Client Config (Auth, Firestore, Google Docs & Calendar) ----------------
const sendFirebaseConfig = (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const cfgPath = path.join(ROOT, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return res.json({ ok: false, configured: false });
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    res.json({
      ok: true,
      configured: Boolean(raw?.apiKey && raw?.projectId),
      firebaseConfig: {
        apiKey: raw.apiKey,
        authDomain: raw.authDomain,
        projectId: raw.projectId,
        firestoreDatabaseId: raw.firestoreDatabaseId || '(default)',
        storageBucket: raw.storageBucket,
        messagingSenderId: raw.messagingSenderId,
        appId: raw.appId,
      },
      scopes: [
        'https://www.googleapis.com/auth/documents',
        'https://www.googleapis.com/auth/calendar.events',
      ],
    });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
};
app.get('/api/google/config', sendFirebaseConfig);
app.get('/api/firebase/config', sendFirebaseConfig);

// ---------------- Scientific QA Suite & Whole-Manuscript AI Deep Review ----------------
function readProjectSupportFiles(sourcePath) {
  const dir = path.dirname(sourcePath);
  let bibText = '';
  try {
    const bibPath = findBibPath(sourcePath);
    if (bibPath && fs.existsSync(bibPath)) bibText = fs.readFileSync(bibPath, 'utf8');
  } catch {}
  let siLatex = '';
  const siPath = path.join(dir, 'supplementary.tex');
  try {
    if (fs.existsSync(siPath)) siLatex = fs.readFileSync(siPath, 'utf8');
  } catch {}
  return { bibText, siLatex, siPath };
}

app.post('/api/qa/manuscript-audit', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const latex = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const strictness = ['standard', 'strict', 'top_journal'].includes(req.body?.strictness) ? req.body.strictness : 'strict';
    const { bibText, siLatex } = readProjectSupportFiles(sourcePath);
    const audit = runManuscriptQualityAudit({ latex, bibText, siLatex, project: sourcePath, strictness, profileKind: req.body?.profileKind });
    res.json({ ok: true, ...audit });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Qualitätsprüfung fehlgeschlagen.' });
  }
});

app.post('/api/qa/deep-review', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const latex = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const strictness = 'strict';
    const requestedModel = String(req.body?.model || '').trim();
    const { bibText, siLatex } = readProjectSupportFiles(sourcePath);
    const audit = runManuscriptQualityAudit({ latex, bibText, siLatex, project: sourcePath, strictness, profileKind: req.body?.profileKind });

    const cleanQa = (v) => String(v || '').replace(/\bnullnull\b/gi, '').replace(/^(?:null|undefined)$/i, '').trim();
    const findings = [];
    for (const r of (audit.rigorFindings || []).slice(0, 6)) {
      findings.push({
        category: cleanQa(r.category) || 'Methodik & Aussagekraft',
        title: cleanQa(r.title),
        detail: cleanQa(r.message),
        quote: cleanQa(r.quote || r.excerpt || ''),
        start: Number(r.start) || 0,
        end: Number(r.end) || 0,
        recommendation: 'Vor Einreichung gezielt belegen, quantifizieren oder methodisch ergänzen.',
      });
    }
    if (audit.citations.missingBibKeys.length) {
      const first = audit.citations.missingBibKeys[0];
      findings.push({
        category: 'Konsistenz & Zitation',
        title: `${audit.citations.missingBibKeys.length} Zitierschlüssel fehlen in der .bib-Datei`,
        detail: audit.citations.missingBibKeys.slice(0, 6).map((m) => m.key).join(', '),
        quote: first?.key || '',
        start: first?.start || 0,
        end: first?.end || 0,
        recommendation: 'Fehlende Quellen über Literatursuche oder Zotero nachimportieren.',
      });
    }
    if (audit.claims.length) {
      const first = audit.claims[0];
      findings.push({
        category: 'Beleg-Audit',
        title: `${audit.claims.length} starke empirische oder kausale Aussagen ohne Zitat/Querverweis`,
        detail: cleanQa(first.excerpt),
        quote: cleanQa(first.excerpt),
        start: first.start || 0,
        end: first.end || 0,
        recommendation: 'Über den Reiter „Beleg-Audit“ direkt passende Literatur suchen und einfügen.',
      });
    }
    if (audit.numbers.conflicts.length) {
      const first = audit.numbers.conflicts[0];
      findings.push({
        category: 'Zahlen-Konsistenz',
        title: `${audit.numbers.conflicts.length} potenzielle Kennzahlen-Abweichungen zwischen Abschnitten`,
        detail: cleanQa(first.message),
        quote: cleanQa(first.first?.display || ''),
        start: first.first?.start || 0,
        end: first.first?.end,
        recommendation: 'Kennzahlen in Abstract, Ergebnissen und Fazit exakt abgleichen.',
      });
    }
    const openQuestion = audit.redThread.items.find(item => !item.complete);
    if (openQuestion) {
      findings.push({
        category: 'Roter Faden',
        title: 'Verbindung zur Forschungsfrage prüfen',
        detail: cleanQa(openQuestion.text),
        quote: cleanQa(openQuestion.text),
        start: openQuestion.start,
        end: openQuestion.start + 1,
        recommendation: 'In Methode, Ergebnissen und Fazit jeweils deutlich machen, welchen Teil der Frage der Abschnitt beantwortet.',
      });
    }

    let aiNotes = 'Verbinde ein KI-Modell, um die lokale Prüfung um ein KI-Gutachten zu ergänzen.';
    let usedModel = '';
    try {
      const caps = await getCapabilities();
      const chosen = requestedModel || (caps.models || []).find((m) => m.ready)?.id || '';
      if (chosen) {
        const critique = await runPaperCritiqueAi({
          manuscriptText: latex,
          bibKeys: extractBibKeys(bibText),
          language: 'de',
          model: chosen,
          reviewFocus: 'Prüfe Ergebnisse gegen Abstract und Fazit. Suche nach Unterschieden in Zahlen, Einheit, Bezugsgröße oder Szenario. Prüfe, ob Forschungsfragen beantwortet, Methoden nachvollziehbar und Behauptungen belegt sind. Nenne für jeden Befund ein wörtliches Zitat und eine umsetzbare Überarbeitung. Die lokale Vorprüfung fand ' +
            `${audit.summary.unsupportedClaims} Aussagen ohne direkten Verweis und ${audit.summary.numberConflicts} mögliche Zahlenabweichungen. Prüfe diese Kategorien unabhängig.`,
        });
        usedModel = critique.model || chosen;
        const candidates = (critique.findings || []).slice(0, 10);
        const aiFindings = candidates.map(f => anchorReviewQuestion(latex, {
          category: cleanQa(f.dimension) || 'KI-Tiefenprüfung', title: cleanQa(f.title),
          detail: cleanQa(f.detail), quote: f.quote, question: cleanQa(f.question),
          recommendation: cleanQa(f.recommendation), source: 'ai',
        })).filter(Boolean);
        findings.unshift(...aiFindings);
        const omitted = candidates.length - aiFindings.length;
        aiNotes = omitted ? omitted + ' Modellhinweise ohne eindeutiges Originalzitat oder konkrete Prüffrage ausgelassen.'
          : aiFindings.length ? '' : 'Das Modell hat keine konkreten Prüfbefunde zurückgegeben.';
      }
    } catch (error) {
      aiNotes = 'Die KI-Prüfung konnte nicht abgeschlossen werden: ' + cleanQa(error.message);
    }

    res.json({
      ok: true,
      strictness,
      model: usedModel,
      notes: aiNotes,
      findings: findings.flatMap(f => {
        if(f.source==='ai')return [f];
        const from=Number(f.start), to=Number(f.end);
        if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<=from)return [];
        const quote=latex.slice(from,to);
        if(!quote.trim()||quote.length<2)return [];
        return [{...f,quote,source:'local'}];
      }),
      audit: audit.summary,
    });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'KI-Tiefenprüfung fehlgeschlagen.' });
  }
});

// ---------------- Official 28-Profile Authors' Guidelines & Full-Sync API ----------------
app.get('/api/guidelines/catalog', requireAuthIfEnabled, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    count: OFFICIAL_JOURNAL_PROFILES.length,
    profiles: OFFICIAL_JOURNAL_PROFILES,
    repoConfig: getGuidelinesRepoConfig(),
    aiDeclarationPresets: AI_DECLARATION_PRESETS.map(({ id, publisher, title }) => ({ id, publisher, title })),
  });
});

app.get('/api/guidelines/repo-config', requireAuthIfEnabled, (_req, res) => {
  res.json({ ok: true, config: getGuidelinesRepoConfig(), catalog: listJournalGuidelines() });
});

app.post('/api/guidelines/repo-config', requireAuthIfEnabled, (req, res) => {
  try {
    const config = saveGuidelinesRepoConfig({
      repository: String(req.body?.repository || '').trim(),
      branch: String(req.body?.branch || 'main').trim() || 'main',
    });
    res.json({ ok: true, config });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Konfiguration konnte nicht gespeichert werden.' });
  }
});

app.post('/api/guidelines/evaluate', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const latex = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const { bibText } = readProjectSupportFiles(sourcePath);
    const profile = findOfficialProfile(req.body?.profileId || '') || OFFICIAL_JOURNAL_PROFILES[0];
    const phase = ['initial', 'revision', 'final'].includes(req.body?.phase) ? req.body.phase : 'initial';
    const manualConfirmed = req.body?.manualConfirmed && typeof req.body.manualConfirmed === 'object' ? req.body.manualConfirmed : {};
    const evaluation = evaluateOfficialProfile(profile, latex, {
      phase,
      bibKeys: extractBibKeys(bibText),
      manualConfirmed,
    });
    res.json({ ok: true, ...evaluation });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Richtlinienprüfung fehlgeschlagen.' });
  }
});

app.post('/api/guidelines/ai-declaration', requireAuthIfEnabled, (req, res) => {
  const { presetId = 'elsevier', tools = '', purpose = 'language editing and readability improvement' } = req.body || {};
  const preset = AI_DECLARATION_PRESETS.find((p) => p.id === presetId) || AI_DECLARATION_PRESETS[0];
  const latex = tools.trim() ? preset.template(tools.trim(), purpose.trim() || 'language polishing') : AI_DECLARATION_PRESETS.find((p) => p.id === 'none').template();
  res.json({ ok: true, presetId: preset.id, publisher: preset.publisher, title: preset.title, latex });
});

// ---------------- Supplementary Information (SI) Workspace API ----------------
const DEFAULT_SI_TEMPLATE = `\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{graphicx,booktabs,amsmath,hyperref}

% Automatic S-numbering for Supplementary Information
\\renewcommand{\\thesection}{S\\arabic{section}}
\\renewcommand{\\thefigure}{S\\arabic{figure}}
\\renewcommand{\\thetable}{S\\arabic{table}}
\\renewcommand{\\theequation}{S\\arabic{equation}}

\\title{Supplementary Information}
\\date{}

\\begin{document}
\\maketitle

\\section{Supplementary Methods}
\\label{sec:s1-methods}
Additional experimental details, model parameters, and robustness checks supporting the main manuscript.

\\begin{table}[h]
\\centering
\\caption{Extended sensitivity parameters.}
\\label{tab:s1-params}
\\begin{tabular}{lll}
\\toprule
Parameter & Value & Unit \\\\
\\midrule
Discount rate & 4.0 & \\% \\\\
\\bottomrule
\\end{tabular}
\\end{table}

\\end{document}
`;

app.get('/api/project/si', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const { siLatex, siPath } = readProjectSupportFiles(sourcePath);
    const exists = fs.existsSync(siPath);
    const text = exists ? siLatex : DEFAULT_SI_TEMPLATE;
    const labels = [...text.matchAll(/\\label\{([^}]+)\}/g)].map((m) => m[1].trim());
    res.json({ ok: true, exists, text, labels, fileName: 'supplementary.tex' });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/project/si', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const dir = path.dirname(sourcePath);
    const siPath = path.join(dir, 'supplementary.tex');
    assertPathWithin(ROOT, siPath);
    const text = String(req.body?.text ?? DEFAULT_SI_TEMPLATE);
    fs.writeFileSync(siPath, text, 'utf8');
    const labels = [...text.matchAll(/\\label\{([^}]+)\}/g)].map((m) => m[1].trim());
    res.json({ ok: true, saved: true, labels, fileName: 'supplementary.tex' });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

// ---------------- First-Class Zenodo Integration API ----------------
app.get('/api/zenodo/status', requireAuthIfEnabled, (_req, res) => {
  res.json({ ok: true, ...getZenodoStatus() });
});

app.post('/api/zenodo/connect', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await connectZenodo({
      token: req.body?.token,
      sandbox: Boolean(req.body?.sandbox),
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/zenodo/disconnect', requireAuthIfEnabled, (_req, res) => {
  res.json(disconnectZenodo());
});

app.get('/api/zenodo/depositions', requireAuthIfEnabled, async (req, res) => {
  try {
    const depositions = await listZenodoDepositions(Number(req.query?.limit) || 10);
    res.json({ ok: true, depositions });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/zenodo/metadata', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const latex = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const meta = buildZenodoMetadata({ latex, overrides: req.body?.overrides || {} });
    res.json({ ok: true, ...meta });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/zenodo/push', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const latex = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const { bibText, siLatex } = readProjectSupportFiles(sourcePath);
    const result = await pushManuscriptToZenodo({
      sourcePath,
      latex,
      bibText,
      siLatex,
      title: req.body?.title || '',
      description: req.body?.description || '',
      uploadType: req.body?.uploadType || 'publication',
      depositionId: req.body?.depositionId || '',
      sandbox: req.body?.sandbox,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Zenodo-Upload fehlgeschlagen.' });
  }
});

// ---------------- Complete Submission Kit & Suggested Reviewers API ----------------
app.post('/api/submission/kit', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const latex = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const { siLatex } = readProjectSupportFiles(sourcePath);
    const kit = buildSubmissionKit({
      latex,
      siLatex,
      profileId: req.body?.profileId || 'elsevier-cas',
      templateId: String(req.body?.templateId || ''),
      aiTools: req.body?.aiTools || '',
      aiPurpose: req.body?.aiPurpose || 'language editing and clarity improvement',
      suggestedReviewers: Array.isArray(req.body?.suggestedReviewers) ? req.body.suggestedReviewers : [],
      customHighlights: Array.isArray(req.body?.highlights) ? req.body.highlights : null,
      overrides: req.body?.overrides && typeof req.body.overrides === 'object' ? req.body.overrides : {},
    });
    res.json({ ok: true, kit });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Einreichungspaket konnte nicht erstellt werden.' });
  }
});

app.post('/api/submission/kit-zip', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const latex = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const { bibText, siLatex } = readProjectSupportFiles(sourcePath);
    const templateId = String(req.body?.templateId || '');
    const kit = buildSubmissionKit({
      latex,
      siLatex,
      profileId: req.body?.profileId || 'elsevier-cas',
      templateId,
      aiTools: req.body?.aiTools || '',
      aiPurpose: req.body?.aiPurpose || 'language editing and clarity improvement',
      suggestedReviewers: Array.isArray(req.body?.suggestedReviewers) ? req.body.suggestedReviewers : [],
      customHighlights: Array.isArray(req.body?.highlights) ? req.body.highlights : null,
      overrides: req.body?.overrides && typeof req.body.overrides === 'object' ? req.body.overrides : {},
    });
    const zipBuf = await exportSubmissionKitZip(kit, { latex, siLatex, bibText, templateId });
    const slug = sanitizeSlug(kit.profile.id || 'submission-kit');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="4writing-submission-kit-${slug}.zip"`);
    res.send(zipBuf);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'ZIP-Export fehlgeschlagen.' });
  }
});

app.post('/api/submission/reviewers', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const latex = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const meta = extractManuscriptMeta(latex);
    const out = await findSuggestedReviewers({
      title: req.body?.title || meta.title,
      abstract: req.body?.abstract || meta.abstractText,
      keywords: Array.isArray(req.body?.keywords) && req.body.keywords.length ? req.body.keywords : meta.keywords,
      manuscriptAuthors: Array.isArray(req.body?.authors) && req.body.authors.length ? req.body.authors : meta.authors,
      limit: Number(req.body?.limit) || 7,
    });
    res.json({ ok: true, ...out });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Reviewer-Suche fehlgeschlagen.' });
  }
});

app.post('/api/submission/generate-ai', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const latex = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const profile = findOfficialProfile(req.body?.profileId || '') || null;
    const out = await generateSubmissionAssetsAi({
      kind: String(req.body?.kind || 'highlights'),
      latex,
      profile,
      language: String(req.body?.language || 'en'),
      model: String(req.body?.model || ''),
      variation: Number(req.body?.variation || 0),
      previous: Array.isArray(req.body?.previous) ? req.body.previous : [],
    });
    res.json(out);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'KI-Generierung fehlgeschlagen.' });
  }
});

// ---------------- Reviewer #2 Simulator & Rebuttal Tone Check API ----------------
app.post('/api/review/simulate-reviewer2', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const latex = typeof req.body?.text === 'string' ? req.body.text : readSourceText(sourcePath);
    const profile = findOfficialProfile(req.body?.profileId || '') || null;
    const sim = simulateReviewer2Local(latex, profile);
    let aiPerspective = '';
    let aiModel = '';
    let aiComments = [];
    let aiError = '';
    if (req.body?.useAi !== false) {
      try {
        const aiSim = await simulateReviewer2Ai({
          latex,
          profile,
          model: String(req.body?.model || ''),
        });
        aiPerspective = aiSim.aiPerspective || '';
        aiModel = aiSim.model || '';
        aiComments = Array.isArray(aiSim.aiComments) ? aiSim.aiComments : [];
      } catch (err) {
        aiError = err?.message || '';
      }
    }
    const mergedComments = [...aiComments, ...(sim.comments || [])];
    res.json({ ok: true, ...sim, comments: mergedComments, aiPerspective, aiModel, aiError });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Reviewer-#2-Simulation fehlgeschlagen.' });
  }
});

app.post('/api/review/rebuttal-tone', requireAuthIfEnabled, async (req, res) => {
  try {
    const draft = String(req.body?.draft || req.body?.text || '').trim();
    const local = analyzeRebuttalToneLocal(draft);
    let aiSuggestion = '';
    if (draft.length >= 20 && req.body?.useAi !== false) {
      try {
        const ai = await generateAuthoring({
          feature: 'chat',
          model: String(req.body?.model || ''),
          contextMode: 'chat_only',
          text: `Formuliere diese Peer-Review-Rebuttal-Antwort besonders diplomatisch, wertschätzend, präzise und wissenschaftlich (in derselben Sprache wie das Original, ohne neue Fakten zu erfinden):\n\n${draft}`,
        });
        aiSuggestion = String(ai?.answer || '').trim();
      } catch {}
    }
    res.json({ ok: true, ...local, suggestion: aiSuggestion || local.suggestion, usedAi: Boolean(aiSuggestion) });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Rebuttal-Tonprüfung fehlgeschlagen.' });
  }
});

// ---------------- Project Material Uploads Hub API ----------------
app.get('/api/uploads', requireAuthIfEnabled, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sourcePath = getProjectForRequest(req);
    res.json({ ok: true, items: listUploads(sourcePath) });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Dateiliste konnte nicht geladen werden.' });
  }
});

app.post('/api/uploads', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const item = await saveUpload(sourcePath, {
      filename: req.body?.filename,
      base64: req.body?.base64,
      aiContext: Boolean(req.body?.aiContext),
    });
    res.json({ ok: true, item, items: listUploads(sourcePath) });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Datei konnte nicht hochgeladen werden.' });
  }
});

app.patch('/api/uploads/:id', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const item = updateUpload(sourcePath, req.params.id, {
      aiContext: typeof req.body?.aiContext === 'boolean' ? req.body.aiContext : undefined,
    });
    res.json({ ok: true, item, items: listUploads(sourcePath) });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Einstellung konnte nicht gespeichert werden.' });
  }
});

app.delete('/api/uploads/:id', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    deleteUpload(sourcePath, req.params.id);
    res.json({ ok: true, items: listUploads(sourcePath) });
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Datei konnte nicht gelöscht werden.' });
  }
});

app.get('/api/uploads/:id/preview', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const info = getUploadFile(sourcePath, req.params.id);
    if (info.kind !== 'image') {
      return res.status(400).json({ ok: false, message: 'Vorschau nur für Bilddateien verfügbar.' });
    }
    res.setHeader('Content-Type', info.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(info.filePath);
  } catch (error) {
    res.status(404).json({ ok: false, message: error.message || 'Vorschau nicht verfügbar.' });
  }
});

app.get('/api/uploads/:id/text', requireAuthIfEnabled, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sourcePath = getProjectForRequest(req);
    const data = getUploadFullText(sourcePath, req.params.id);
    res.json({ ok: true, ...data });
  } catch (error) {
    res.status(404).json({ ok: false, message: error.message || 'Text konnte nicht gelesen werden.' });
  }
});

app.post('/api/uploads/:id/to-figure', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const out = copyUploadToFigures(sourcePath, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Abbildung konnte nicht übernommen werden.' });
  }
});

app.post('/api/uploads/:id/to-table', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const out = buildUploadTableLatex(sourcePath, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Tabelle konnte nicht erstellt werden.' });
  }
});

app.post('/api/uploads/:id/to-bib', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const out = importUploadToBib(sourcePath, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'BibTeX-Import fehlgeschlagen.' });
  }
});

// Offline Package Manager & BYO-Cloud / Pro-Cloud Sync APIs
app.get('/api/offline/status', requireAuthIfEnabled, async (_req, res) => {
  try {
    const data = await getOfflineCapabilitiesStatus();
    res.setHeader('Cache-Control', 'no-store');
    res.json(data);
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message || 'Offline-Status konnte nicht geprüft werden.' });
  }
});

app.post('/api/offline/packages/install', requireAuthIfEnabled, (req, res) => {
  try {
    const packageId = String(req.body?.packageId || '').trim();
    const out = installOfflinePackageLocal(packageId);
    res.json(out);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Offline-Paket konnte nicht eingerichtet werden.' });
  }
});

app.get('/api/sync/status', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const out = evaluateProjectSync(sourcePath, { provider: String(req.query?.provider || '') });
    res.setHeader('Cache-Control', 'no-store');
    res.json(out);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Sync-Status konnte nicht geladen werden.' });
  }
});

app.post('/api/sync/flush', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const out = applySyncQueueItems(sourcePath, {
      items: req.body?.items || [],
      resolution: String(req.body?.resolution || 'detect'),
      deviceId: String(req.body?.deviceId || 'web'),
    });
    res.json(out);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Sync-Warteschlange konnte nicht verarbeitet werden.' });
  }
});

// ---------------- Desktop & Mobile Download Catalog & Starter Packages (Public) ----------------
app.get('/api/downloads/catalog', async (_req, res) => {
  try {
    const catalog = await getDownloadsCatalog();
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json(catalog);
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message || 'Download-Katalog konnte nicht geladen werden.' });
  }
});

app.get('/api/downloads/package/:platform', async (req, res) => {
  try {
    const { filename, buffer } = await buildDownloadPackageZip(req.params.platform);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message || 'Installationspaket konnte nicht erstellt werden.' });
  }
});

// ---------------- Project Figures Studio & Folder Management ----------------
app.post('/api/project/figures/save-studio', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(saveStudioFigure(sourcePath, req.body || {}));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/api/project/figures/studio-config', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(getStudioFigureConfig(sourcePath, String(req.query?.name || '')));
  } catch (error) {
    res.status(404).json({ ok: false, message: error.message });
  }
});

app.post('/api/project/figures/rename', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(renameProjectFigure(sourcePath, req.body?.oldName, req.body?.newName, {
      updateManuscript: req.body?.updateManuscript !== false,
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

// ---------------- Local Literature Manager ("Meine Bibliothek") ----------------
app.get('/api/library', requireAuthIfEnabled, (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getLibrarySnapshot({
      folderId: String(req.query?.folderId || ''),
      projectKey: String(req.query?.projectKey || ''),
      tag: String(req.query?.tag || ''),
      readStatus: String(req.query?.readStatus || ''),
      query: String(req.query?.query || ''),
      onlyWithPdf: req.query?.onlyWithPdf === '1' || req.query?.onlyWithPdf === 'true',
    }));
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/folders', requireAuthIfEnabled, (req, res) => {
  try {
    res.json(createLibraryFolder(req.body || {}));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/folders/:id/rename', requireAuthIfEnabled, (req, res) => {
  try {
    res.json(renameLibraryFolder(req.params.id, req.body?.name));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/folders/:id/delete', requireAuthIfEnabled, (req, res) => {
  try {
    res.json(deleteLibraryFolder(req.params.id));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/items', requireAuthIfEnabled, (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const items = Array.isArray(req.body?.items) ? req.body.items : req.body?.item ? [req.body.item] : [];
    res.json(upsertLibraryItems(items, {
      folderId: String(req.body?.folderId || ''),
      projectKey: String(req.body?.projectKey || (sourcePath ? projectKey(sourcePath) : '')),
      tags: Array.isArray(req.body?.tags) ? req.body.tags : [],
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/items/delete', requireAuthIfEnabled, (req, res) => {
  try {
    res.json(deleteLibraryItems(req.body?.ids || []));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/items/:id', requireAuthIfEnabled, (req, res) => {
  try {
    res.json(updateLibraryItem(req.params.id, req.body || {}));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/api/library/items/:id/pdf', requireAuthIfEnabled, (req, res) => {
  try {
    const info = getLibraryPdfFile(req.params.id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${info.filename}"`);
    res.sendFile(info.filePath);
  } catch (error) {
    res.status(404).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/items/:id/pdf', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await attachLibraryPdf(req.params.id, {
      filename: String(req.body?.filename || 'paper.pdf'),
      base64: String(req.body?.base64 || ''),
      extractorFn: extractPdfWithConnectors,
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/upload-pdf', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(await createLibraryItemFromPdf({
      filename: String(req.body?.filename || 'paper.pdf'),
      base64: String(req.body?.base64 || ''),
      folderId: String(req.body?.folderId || ''),
      projectKey: String(req.body?.projectKey || (sourcePath ? projectKey(sourcePath) : '')),
      extractorFn: extractPdfWithConnectors,
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/items/:id/extract-references', requireAuthIfEnabled, async (req, res) => {
  try {
    const info = getLibraryPdfFile(req.params.id);
    const buf = fs.readFileSync(info.filePath);
    res.json(await extractReferencesFromPdfBuffer(buf));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/export', requireAuthIfEnabled, (req, res) => {
  try {
    res.json(exportLibraryData({
      ids: req.body?.ids || [],
      folderId: String(req.body?.folderId || ''),
      projectKey: String(req.body?.projectKey || ''),
      format: String(req.body?.format || 'bibtex'),
      itemsOverride: Array.isArray(req.body?.items) ? req.body.items : null,
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/export-pdf-zip', requireAuthIfEnabled, async (req, res) => {
  try {
    const result = await buildLibraryPdfZip({
      ids: req.body?.ids || [],
      folderId: String(req.body?.folderId || ''),
      projectKey: String(req.body?.projectKey || ''),
      itemsOverride: Array.isArray(req.body?.items) ? req.body.items : null,
      fetchMissingOa: req.body?.fetchMissingOa !== false,
      maxOaFetch: Math.min(80, Math.max(1, Number(req.body?.maxOaFetch || 30))),
    });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('Content-Length', String(result.buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.send(result.buffer);
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/enrich', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await enrichLibraryItemsFromOpenAlex(req.body?.ids || []));
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

app.post('/api/library/sync-cloud', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await syncLibraryToCloud(req.body?.provider, { folder: req.body?.folder || '4writing-Bibliothek' }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

// ---------------- High-Volume Cursor-Paginated Literature Harvest (up to 10,000+) ----------------
app.post('/api/literature/harvest/start', requireAuthIfEnabled, (req, res) => {
  try {
    res.json(startLiteratureHarvest(req.body || {}));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/api/literature/harvest/:jobId', requireAuthIfEnabled, (req, res) => {
  try {
    const includeHits = req.query?.includeHits === '1' || req.query?.includeHits === 'true';
    res.setHeader('Cache-Control', 'no-store');
    res.json(getLiteratureHarvestJob(req.params.jobId, { includeHits }));
  } catch (error) {
    res.status(404).json({ ok: false, message: error.message });
  }
});

app.post('/api/literature/harvest/:jobId/cancel', requireAuthIfEnabled, (req, res) => {
  res.json(cancelLiteratureHarvestJob(req.params.jobId));
});

// ---------------- AI Research Suite, Review Synthesis, Active-Learning PRISMA & Open-Source Connectors ----------------
app.get('/api/research/connectors', requireAuthIfEnabled, async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await getResearchConnectorsStatus());
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/connectors/test', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await testResearchConnector(req.body?.provider));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.get('/api/research/docker-compose', requireAuthIfEnabled, (_req, res) => {
  const file = path.join(ROOT, 'docker-compose.research.yml');
  if (!fs.existsSync(file)) return res.status(404).json({ ok: false, message: 'docker-compose.research.yml nicht gefunden.' });
  res.setHeader('Content-Type', 'application/x-yaml; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="docker-compose.research.yml"');
  res.sendFile(file);
});

app.get('/api/research/semantic-scholar', requireAuthIfEnabled, async (req, res) => {
  res.json(await fetchSemanticScholarEnrichment(String(req.query?.doi || req.query?.id || '')));
});

app.get('/api/research/opencitations', requireAuthIfEnabled, async (req, res) => {
  res.json(await fetchOpenCitations(String(req.query?.doi || '')));
});

app.post('/api/research/grey-search', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await searchGreyLiteratureAndWeb(req.body || {}));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/crawl', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await crawlUrlCleanMarkdown(req.body?.url));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/analyze-pdf', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const manuscriptText = typeof req.body?.manuscriptText === 'string' && req.body.manuscriptText.trim()
      ? req.body.manuscriptText
      : (sourcePath ? readSourceText(sourcePath) : '');
    res.json(await analyzeLibraryPdf({
      itemId: String(req.body?.itemId || ''),
      manuscriptText,
      model: String(req.body?.model || ''),
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/ask-pdfs', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const manuscriptText = typeof req.body?.manuscriptText === 'string' && req.body.manuscriptText.trim()
      ? req.body.manuscriptText
      : (sourcePath ? readSourceText(sourcePath) : '');
    res.json(await askLibraryPdfs({
      itemIds: req.body?.itemIds || [],
      question: String(req.body?.question || ''),
      manuscriptText,
      model: String(req.body?.model || ''),
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/review-synthesis', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await synthesizeReviewCorpus({
      items: Array.isArray(req.body?.items) ? req.body.items : [],
      researchFocus: String(req.body?.researchFocus || ''),
      model: String(req.body?.model || ''),
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/consensus', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await runConsensusEvidence({
      question: String(req.body?.question || ''),
      items: Array.isArray(req.body?.items) ? req.body.items : [],
      model: String(req.body?.model || ''),
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/elicit', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await runElicitExtraction({
      items: Array.isArray(req.body?.items) ? req.body.items : [],
      columns: Array.isArray(req.body?.columns) ? req.body.columns : undefined,
      persistToLibrary: req.body?.persistToLibrary !== false,
      model: String(req.body?.model || ''),
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/prisma/criteria', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    const manuscriptText = typeof req.body?.manuscriptText === 'string' && req.body.manuscriptText.trim()
      ? req.body.manuscriptText
      : (sourcePath ? readSourceText(sourcePath) : '');
    res.json(await derivePrismaCriteriaFromManuscript({
      manuscriptText,
      model: String(req.body?.model || ''),
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/prisma/active-rank', requireAuthIfEnabled, (req, res) => {
  try {
    res.json(rankPrismaActiveLearning(req.body || {}));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/prisma/screen', requireAuthIfEnabled, async (req, res) => {
  try {
    res.json(await screenPrismaWithAi({
      items: Array.isArray(req.body?.items) ? req.body.items : [],
      researchQuestion: String(req.body?.researchQuestion || ''),
      inclusionCriteria: Array.isArray(req.body?.inclusionCriteria) ? req.body.inclusionCriteria : [],
      exclusionCriteria: Array.isArray(req.body?.exclusionCriteria) ? req.body.exclusionCriteria : [],
      model: String(req.body?.model || ''),
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/api/research/jenni-draft', requireAuthIfEnabled, async (req, res) => {
  try {
    const sourcePath = getProjectForRequest(req);
    res.json(await generateJenniGroundedDraft({
      prompt: String(req.body?.prompt || ''),
      manuscriptExcerpt: String(req.body?.manuscriptExcerpt || ''),
      projectKey: String(req.body?.projectKey || (sourcePath ? projectKey(sourcePath) : '')),
      model: String(req.body?.model || ''),
    }));
  } catch (error) {
    res.status(400).json({ ok: false, message: error.message });
  }
});

// Global JSON error handler so API requests never receive HTML error pages
app.use((err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const status = Number(err?.status || err?.statusCode) || (err?.type === 'entity.parse.failed' ? 400 : 500);
  const message =
    err?.type === 'entity.parse.failed'
      ? 'Ungültige JSON-Anfrage.'
      : err?.message || 'Interner Serverfehler.';
  return res.status(status).json({ ok: false, message });
});

const httpServer = app.listen(PORT, HOST, () => {
  console.log(`Manuskript Editor listening on http://${HOST}:${PORT}`);
});
httpServer.requestTimeout = 300000;
httpServer.headersTimeout = 65000;
httpServer.keepAliveTimeout = 60000;
