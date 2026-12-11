import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import JSZip from 'jszip';

import {
  extractDoi,
  buildBibKey,
  formatBibtexEntry,
  parseBibEntries,
  parseBibEntriesText,
  importMetadataToBib,
  importRawBibtex,
  citationForms,
  listReferences,
  decodeLatexAccents,
  formatInTextCitation,
} from '../server/references.js';
import {
  buildStandalonePdfHtml,
  resolveTemplateProfile,
  scanHtmlForLatexLeaks,
  validateLatexSource,
  compileBuiltInPdf,
  closePdfBrowser,
  hasBuiltinPdfEngine,
  resolveChromiumExecutable,
} from '../server/pdf_compiler.js';
import {
  buildLiteratureLinks,
  buildWebEngineLinks,
  adaptSynonymToGrammar,
  sendWebhookNotification,
  loadDotEnv,
  getSecret,
  saveSecret,
  reloadEncryptedSecretsForTest,
  parseArxivAtom,
  PUBLISHER_FILTERS,
  classifyJournalQuartile,
  compileAdvancedLiteratureQuery,
} from '../server/services.js';
import {
  resolveManuscriptContext,
  parseManuscriptStructure,
  latexMathToMathML,
  buildAccessibleManuscriptHtml,
} from '../server/context_engine.js';
import {
  parseRisEntries,
  parseEnwEntries,
  parseEndnoteXmlEntries,
  importCitationManagerLibrary,
  clearCitationManagerLibrary,
  findMatchingCitations,
} from '../server/citation_managers.js';
import { analyzeAiLikelihoodLocal, humanizePassageLocal } from '../server/ai_detector.js';
import {
  protectLatexTokens,
  restoreLatexTokens,
  chunkForTranslation,
  extractJson,
  getCapabilities,
  suggestOllamaContext,
  generateAuthoring,
  suggestContextSynonyms,
  callOpenAiCompatible,
  runPaperCritiqueAi,
  answerHelpGuideQuestion,
  sanitizeModelOutputText,
} from '../server/language.js';
import {
  buildOAuthStart,
  handleOAuthCallback,
  resolvePublicAppUrl,
  buildConnectionsSummary,
  ensureFreshCloudToken,
  OPENROUTER_MODELS,
  CURATED_OPENAI_MODELS,
  fetchOpenAiLiveModels,
} from '../server/oauth.js';
import {
  runOpenSciencePlagiarismCheck,
  validateTurnitinTenantUrl,
  testTurnitinConnection,
  submitManuscriptToTurnitin,
  getTurnitinSimilarityStatus,
} from '../server/plagiarism.js';

// Isolate tests from the user's real .manuscript-secrets.enc vault
const TEST_SECRETS_VAULT = path.join(os.tmpdir(), `manuskript-test-secrets-${process.pid}.enc`);
process.env.MANUSCRIPT_SECRETS_FILE = TEST_SECRETS_VAULT;
reloadEncryptedSecretsForTest();
process.on('exit', () => {
  try {
    if (fs.existsSync(TEST_SECRETS_VAULT)) fs.unlinkSync(TEST_SECRETS_VAULT);
  } catch {}
});
import {
  TEMPLATES,
  detectDocumentColumns,
  setDocumentColumns,
  listDocumentFloats,
  setFloatSpan,
  updateFloatSize,
  applyTemplate,
  detectActiveTemplateId,
  listTemplates,
  importTemplateBundle,
  createProjectFromTemplate,
  buildTemplateSubmissionBundle,
} from '../server/templates.js';
import {
  DEFAULT_ACADEMIC_STYLES,
  listProjectStyles,
  saveProjectStyle,
  deleteProjectStyle,
  buildProjectStylesCss,
} from '../server/styles.js';
import {
  createSnapshot,
  listSnapshots,
  getSnapshotById,
  runPreFlightCheck,
} from '../server/snapshots.js';
import {
  PRICING_PLANS,
  CREDIT_PACKS,
  getBillingState,
  setBillingPlan,
  addCreditPack,
  setMonthlyBudgetCap,
  recordAiUsage,
} from '../server/billing.js';
import {
  parseQuickTaskInput,
  computeWordDiff,
} from '../manuscript_workspace.mjs';
import {
  applyRuleSet,
  deduplicateIssues,
  findLongSentences,
  findHardSentences,
  splitSentenceGrammatically,
  buildLocalStyleVariants,
  sanitizeStyleVariantText,
} from '../manuscript_style_rules.mjs';
import {
  browserBlocks,
  renderTableHtml,
  soften,
  extractHeadings,
} from '../server/projection.js';
import {
  exportLatexToDocxBuffer,
  htmlToLatexDocument,
  importDocxBufferToLatex,
} from '../server/docx_bridge.js';
import {
  assertPathWithin,
  isAuthRequired,
  isBlockedIpAddress,
  sanitizeSlug,
  validateServiceUrl,
  verifyPasscode,
} from '../server/security.js';
import {
  exportProjectZip,
  DEFAULT_SOURCE,
  PROJECTS_ROOT,
  ROOT,
  projectDir,
  projectKey,
} from '../server/projects.js';
import {
  SUPPORTED_LANGUAGES,
  getLanguagePack,
  UI_PHRASES_EN,
  UI_PHRASES_ZH_CN,
} from '../server/locales.js';
import {
  importJournalGuidelinesZip,
  listJournalGuidelines,
  resolveJournalGuideline,
  GUIDELINES_DIR,
} from '../server/journal_guidelines.js';
import {
  runFullPreFlightReport,
  runDoubleBlindCheck,
  runDeterministicCodebaseAudit,
  runMandatorySectionsAndLimits,
} from '../server/preflight.js';
import {
  parseReviewerEmailLocal,
  computeManuscriptDiff,
  buildResponseLetterTex,
  buildResponseLetterDocx,
  buildTrackedChangesHtml,
} from '../server/peer_review.js';
import { getGitHubStatus, assertSafeCloudPath, parseWebDavListing, listCloudFiles, importCloudDocument, dropboxApiArg, safeCloudFileName, githubFilePayload, githubPreviewDecision, manuscriptRemoteText, fileFingerprint, stagePendingGitHubPull, confirmGitHubPull } from '../server/integrations.js';
import { buildZenodoMetadata } from '../server/zenodo.js';
import {
  OFFICIAL_JOURNAL_PROFILES,
  AI_DECLARATION_PRESETS,
  evaluateOfficialProfile,
} from '../server/official_guidelines_catalog.js';
import { runManuscriptQualityAudit } from '../server/manuscript_qa.js';
import {
  buildSubmissionKit,
  exportSubmissionKitZip,
  filterConflictedReviewers,
  simulateReviewer2Local,
  analyzeRebuttalToneLocal,
} from '../server/submission_kit.js';
import {
  CLARITY_RULES,
  CONSISTENCY_RULES,
  findConsistencyIssuesInSource,
  convertEnglishDialect,
} from '../manuscript_style_rules.mjs';

test('security: assertPathWithin prevents directory traversal', () => {
  const base = '/tmp/sandbox/proj';
  assert.equal(assertPathWithin(base, path.join(base, 'sub/file.tex')), path.resolve(base, 'sub/file.tex'));
  assert.throws(() => assertPathWithin(base, path.join(base, '../etc/passwd')), /Projektverzeichnisses/);
  assert.throws(() => assertPathWithin(base, '/etc/passwd'), /Projektverzeichnisses/);
});

test('security: sanitizeSlug produces clean portable lowercase slugs', () => {
  assert.equal(sanitizeSlug('Vienna MES Paper 2040!'), 'vienna-mes-paper-2040');
  assert.equal(sanitizeSlug('   ***   ', 'fallback'), 'fallback');
});

test('security: validateServiceUrl blocks metadata IPs and enforces Slack webhook origin', () => {
  assert.throws(() => validateServiceUrl('http://169.254.169.254/latest/meta-data/'), /blockiert/);
  assert.throws(() => validateServiceUrl('http://127.0.0.1:11434', { allowLoopback: false }), /nicht zulässig/);
  assert.equal(validateServiceUrl('http://127.0.0.1:11434/', { allowLoopback: true }), 'http://127.0.0.1:11434');
  assert.throws(() => validateServiceUrl('https://evil.example/hook', { slackOnly: true }), /hooks\.slack\.com/);
  assert.equal(
    validateServiceUrl('https://hooks.slack.com/services/T00/B00/XXX', { slackOnly: true }),
    'https://hooks.slack.com/services/T00/B00/XXX'
  );
  assert.throws(() => validateServiceUrl('http://[::1]/', { allowLoopback: false }), /nicht zulässig/);
  assert.throws(() => validateServiceUrl('http://0.0.0.0/'), /nicht zulässig|blockiert/);
  assert.throws(() => validateServiceUrl('https://user:pass@example.com/x'), /Benutzername|Passwort/);
});

test('security: isBlockedIpAddress covers private, link-local and mapped ranges', () => {
  assert.equal(isBlockedIpAddress('8.8.8.8'), false);
  assert.equal(isBlockedIpAddress('10.0.0.1'), true);
  assert.equal(isBlockedIpAddress('192.168.1.1'), true);
  assert.equal(isBlockedIpAddress('127.0.0.1'), true);
  assert.equal(isBlockedIpAddress('127.0.0.1', { allowLoopback: true }), false);
  assert.equal(isBlockedIpAddress('169.254.169.254'), true);
  assert.equal(isBlockedIpAddress('100.64.1.2'), true);
  assert.equal(isBlockedIpAddress('::1'), true);
  assert.equal(isBlockedIpAddress('fc00::1'), true);
  assert.equal(isBlockedIpAddress('fe80::1'), true);
  assert.equal(isBlockedIpAddress('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIpAddress('2001:4860:4860::8888'), false);
});

test('security: verifyPasscode returns false when unset and validates configured passcode', () => {
  const prev = process.env.MANUSCRIPT_ACCESS_PASSCODE;
  delete process.env.MANUSCRIPT_ACCESS_PASSCODE;
  assert.equal(verifyPasscode('secret'), false);
  process.env.MANUSCRIPT_ACCESS_PASSCODE = 'alpha-1234';
  assert.equal(verifyPasscode('alpha-1234'), true);
  assert.equal(verifyPasscode('wrong'), false);
  if (prev === undefined) delete process.env.MANUSCRIPT_ACCESS_PASSCODE;
  else process.env.MANUSCRIPT_ACCESS_PASSCODE = prev;
});

test('security: auth is required unless MANUSCRIPT_ALLOW_INSECURE=1', () => {
  const prevInsecure = process.env.MANUSCRIPT_ALLOW_INSECURE;
  const prevPass = process.env.MANUSCRIPT_ACCESS_PASSCODE;
  delete process.env.MANUSCRIPT_ALLOW_INSECURE;
  delete process.env.MANUSCRIPT_ACCESS_PASSCODE;
  assert.equal(isAuthRequired(), true);
  process.env.MANUSCRIPT_ALLOW_INSECURE = '1';
  assert.equal(isAuthRequired(), false);
  if (prevInsecure === undefined) delete process.env.MANUSCRIPT_ALLOW_INSECURE;
  else process.env.MANUSCRIPT_ALLOW_INSECURE = prevInsecure;
  if (prevPass === undefined) delete process.env.MANUSCRIPT_ACCESS_PASSCODE;
  else process.env.MANUSCRIPT_ACCESS_PASSCODE = prevPass;
});

test('references: extractDoi parses bare DOIs, dx URLs, and arXiv IDs', () => {
  assert.deepEqual(extractDoi('https://doi.org/10.1016/j.energy.2024.130123'), {
    kind: 'doi',
    id: '10.1016/j.energy.2024.130123',
  });
  assert.deepEqual(extractDoi('DOI: 10.1038/s41586-021-03819-2.'), {
    kind: 'doi',
    id: '10.1038/s41586-021-03819-2',
  });
  assert.deepEqual(extractDoi('https://arxiv.org/abs/2401.12345'), {
    kind: 'arxiv',
    id: '2401.12345',
  });
  assert.deepEqual(extractDoi('arXiv:2305.00123v2'), {
    kind: 'arxiv',
    id: '2305.00123v2',
  });
});

test('references: buildBibKey, formatBibtexEntry and importMetadataToBib write and parse .bib', () => {
  const existing = new Set(['mueller2024energy']);
  const k1 = buildBibKey({ author: 'Anna Mueller and Max Mustermann', year: '2024', title: 'Energy Systems' }, existing);
  assert.equal(k1, 'mueller2024energyb');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuscript-bib-'));
  const texPath = path.join(tmpDir, 'main.tex');
  fs.writeFileSync(texPath, '\\documentclass{article}\n\\begin{document}\nHello\\end{document}\n', 'utf8');

  const res = importMetadataToBib(texPath, {
    type: 'article',
    author: 'Müller, Hans',
    year: '2025',
    title: 'District Heating Flexibility',
    journal: 'Applied Energy',
    doi: '10.1016/j.apenergy.2025.0001',
  });
  assert.ok(res.key.includes('2025'));
  const parsed = parseBibEntries(path.join(tmpDir, 'references.bib'));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].doi, '10.1016/j.apenergy.2025.0001');
  const formatted = formatBibtexEntry({ title: 'Test Paper', year: '2026', author: 'Jane Doe' });
  assert.match(formatted.entry, /^@article\{/);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('references: parseBibEntriesText and importRawBibtex import and deduplicate general BibTeX entries', () => {
  const raw = `@article{doe2025grid,
  author = {Doe, Jane},
  title = {Smart Thermal Grids},
  journal = {Energy Policy},
  year = {2025}
}
@misc{pat2024valve,
  author = {Smith, John},
  title = {Control Valve Assembly},
  year = {2024},
  note = {US Patent 11999999}
}`;
  const parsed = parseBibEntriesText(raw);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1].bibkey, 'pat2024valve');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuscript-rawbib-'));
  const texPath = path.join(tmpDir, 'main.tex');
  fs.writeFileSync(texPath, '\\documentclass{article}\n\\begin{document}\nHi\\end{document}\n', 'utf8');

  const first = importRawBibtex(texPath, raw);
  assert.deepEqual(first.keys, ['doe2025grid', 'pat2024valve']);
  assert.equal(first.duplicates, 0);

  // Re-importing the exact same bibkey skips duplicate while adding a new key
  const second = importRawBibtex(
    texPath,
    raw + '\n@inproceedings{new2026conf, author={K. Lee}, title={Optimization}, year={2026}}'
  );
  assert.deepEqual(second.keys, ['new2026conf']);
  assert.equal(second.duplicates, 2);

  const all = parseBibEntries(path.join(tmpDir, 'references.bib'));
  assert.equal(all.length, 3);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('services: buildLiteratureLinks generates Google Scholar, publisher, eBook, and OpenAlex URLs without Patents', () => {
  const links = buildLiteratureLinks('district heating storage');
  const byId = Object.fromEntries(links.map((l) => [l.id, l]));
  assert.equal(links.length, 8);
  assert.equal(byId.patents, undefined);
  assert.equal(byId.scholar.label, 'Google Scholar');
  assert.match(byId.scholar.url, /scholar\.google\.com\/scholar\?q=district%20heating%20storage/);
  assert.match(byId.ieee_web.url, /ieeexplore\.ieee\.org/);
  assert.match(byId.sciencedirect_web.url, /sciencedirect\.com/);
  assert.match(byId.springer_web.url, /link\.springer\.com/);
  assert.match(byId.wiley_web.url, /onlinelibrary\.wiley\.com/);
  assert.match(byId.doab_web.url, /doabooks\.org/);
  assert.match(byId.books.url, /google\.com\/search\?tbm=bks&q=district%20heating%20storage/);
  assert.match(byId.openalex_web.url, /openalex\.org\/works\?search=district%20heating%20storage/);
});

test('language: protectLatexTokens, restoreLatexTokens, and chunkForTranslation preserve LaTeX anchors', () => {
  const input = 'Das Modell \\cite{doe2025grid} erreicht $E = mc^2$ in \\ref{fig:one}.';
  const { masked, tokens } = protectLatexTokens(input);
  assert.equal(tokens.length, 3);
  assert.ok(!masked.includes('\\cite{'));
  assert.ok(!masked.includes('$E = mc^2$'));
  assert.ok(!masked.includes('\\ref{'));
  const restored = restoreLatexTokens(masked.replace('Das Modell', 'The model'), tokens);
  assert.equal(restored, 'The model \\cite{doe2025grid} erreicht $E = mc^2$ in \\ref{fig:one}.');

  const longText = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1} explains thermal inertia.`).join(' ');
  const chunks = chunkForTranslation(longText, 140);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((c) => c.length <= 140));
  assert.equal(chunks.join(' '), longText);
});

test('style_rules: applyRuleSet, findLongSentences, and buildLocalStyleVariants improve academic prose offline', () => {
  const sample =
    'It should be noted that due to the fact that the weather-dependent demand has an impact on cost, we make use of a very significant methodolocial framework.';
  const issues = applyRuleSet(sample);
  assert.ok(issues.some((i) => i.type === 'spelling' && i.replacements[0] === 'methodological'));
  assert.ok(issues.some((i) => i.type === 'style' && i.replacements.includes('because')));
  assert.ok(issues.some((i) => i.type === 'style' && i.replacements.includes('affects')));

  const longSentence =
    'The simulation framework evaluates hourly sector coupling across district heating networks and industrial heat pumps, while battery dispatch mitigates peak residual load during cold winter weeks across all modeled urban districts in Austria.';
  const longHits = findLongSentences(longSentence, 25);
  assert.equal(longHits.length, 1);
  assert.match(longHits[0].replacements[0], /\. Meanwhile, /);

  const variants = buildLocalStyleVariants(
    'Due to the fact that storage has an impact on grid stability, we make use of daily balancing.'
  );
  assert.ok(variants.concise);
  assert.match(variants.concise, /\bbecause\b/i);
  assert.match(variants.concise, /\baffects\b/i);
  assert.match(variants.concise, /\buse\b/i);
});

test('projection: soften, extractHeadings, renderTableHtml, and browserBlocks handle structured LaTeX', () => {
  assert.equal(soften('\\textbf{Wien}'), 'Wien');
  assert.equal(soften('--'), '–');
  const tex = [
    '\\documentclass{article}',
    '\\begin{document}',
    '\\title{Portable Manuscript Test}',
    '\\begin{abstract}',
    'Short abstract text.',
    '\\end{abstract}',
    '\\section{Introduction}',
    'This is \\textbf{bold} prose with a citation \\cite{smith2020}.',
    '\\subsection{Methods}',
    'Method details.',
    '\\end{document}',
  ].join('\n');

  const headings = extractHeadings(tex);
  assert.equal(headings.length, 2);
  assert.equal(headings[0].title, 'Introduction');

  const blocks = browserBlocks(tex, { smith2020: { short: '[1]', full: '(Smith, 2020)' } });
  const kinds = blocks.map((b) => b.kind);
  assert.ok(kinds.includes('title'));
  assert.ok(kinds.includes('section'));
  assert.ok(kinds.includes('subsection'));
  assert.ok(kinds.includes('prose'));

  const tableHtml = renderTableHtml(
    '\\begin{table}\\caption{Results}\\begin{tabular}{ll}\\toprule\\textbf{Case} & Value \\\\\\midrule Base & 42 \\\\\\bottomrule\\end{tabular}\\end{table}'
  );
  assert.match(tableHtml, /<table>/);
  assert.match(tableHtml, /<strong>Case<\/strong>/);
  assert.match(tableHtml, /Results/);
});

test('docx_bridge: htmlToLatexDocument escapes and converts semantic HTML cleanly', () => {
  const latex = htmlToLatexDocument(
    '<h1>Sample Paper Title</h1><h2>Background</h2><p>Energy &amp; Cost with <strong>bold</strong> and <em>italic</em>.</p><ul><li>First point</li><li>Second point</li></ul>'
  );
  assert.match(latex, /\\title\{Sample Paper Title\}/);
  assert.match(latex, /\\section\{Background\}/);
  assert.match(latex, /Energy \\& Cost with \\textbf\{bold\} and \\emph\{italic\}\./);
  assert.match(latex, /\\begin\{itemize\}/);
});

test('docx_bridge: round-trip LaTeX -> .docx Buffer -> mammoth LaTeX preserves headings and text', async () => {
  const sampleTex = [
    '\\documentclass{article}',
    '\\title{Vienna Energy Model}',
    '\\begin{document}',
    '\\section{Overview}',
    'Hydrogen storage provides seasonal balancing across multi-energy districts.',
    '\\end{document}',
  ].join('\n');
  const buf = await exportLatexToDocxBuffer(null, sampleTex);
  assert.ok(Buffer.isBuffer(buf) && buf.length > 1000);

  const zip = await JSZip.loadAsync(buf);
  assert.ok(zip.file('word/document.xml'), 'Generated .docx must contain word/document.xml');

  const imported = await importDocxBufferToLatex(buf, 'Fallback');
  assert.ok(imported.wordCount >= 8);
  assert.match(imported.latex, /Overview/);
  assert.match(imported.latex, /Hydrogen storage provides seasonal balancing/);
});

test('projects: exportProjectZip builds a portable ZIP with .tex, .bib, and .docx', async () => {
  const { buffer, filename } = await exportProjectZip(DEFAULT_SOURCE);
  assert.match(filename, /\.zip$/);
  const zip = await JSZip.loadAsync(buffer);
  const names = Object.keys(zip.files);
  assert.ok(names.includes('main.tex'));
  assert.ok(names.includes('references.bib'));
  assert.ok(names.some((n) => n.endsWith('.docx')));
});

test('templates: detectDocumentColumns and setDocumentColumns toggle 1- and 2-column layouts cleanly', () => {
  const article1 = '\\documentclass[11pt,a4paper]{article}\n\\begin{document}\nHi\n\\end{document}';
  assert.equal(detectDocumentColumns(article1), 1);
  const article2 = setDocumentColumns(article1, 2);
  assert.equal(article2.columns, 2);
  assert.match(article2.text, /\\documentclass\[[^\]]*twocolumn[^\]]*\]\{article\}/);
  const back1 = setDocumentColumns(article2.text, 1);
  assert.equal(back1.columns, 1);
  assert.match(back1.text, /\\documentclass\[[^\]]*onecolumn[^\]]*\]\{article\}/);

  const els1 = '\\documentclass[preprint,12pt,times,numbers]{elsarticle}\n\\begin{document}\nHi\n\\end{document}';
  assert.equal(detectDocumentColumns(els1), 1);
  const els2 = setDocumentColumns(els1, 2);
  assert.equal(els2.columns, 2);
  assert.match(els2.text, /\\documentclass\[final,5p,twocolumn,12pt,times,numbers\]\{elsarticle\}/);
  assert.equal(detectDocumentColumns(els2.text), 2);
  const elsBack = setDocumentColumns(els2.text, 1);
  assert.equal(elsBack.columns, 1);
  assert.match(elsBack.text, /\\documentclass\[preprint,12pt,times,numbers\]\{elsarticle\}/);

  const ieee = '\\documentclass[journal]{IEEEtran}\n\\begin{document}\nHi\n\\end{document}';
  assert.equal(detectDocumentColumns(ieee), 2);
  assert.equal(setDocumentColumns(ieee, 1).columns, 1);
});

test('language: extractJson strips thinking blocks and markdown fences reliably', () => {
  const withThinking = '<think>Analyzing passage...</think>\n```json\n{"concise":"Short text","plain":"Clear text","academic":"Formal text"}\n```';
  assert.deepEqual(extractJson(withThinking), {
    concise: 'Short text',
    plain: 'Clear text',
    academic: 'Formal text',
  });
  const proseWrapped = 'Here is the JSON result:\n{"concise":"A","plain":"B","academic":"C"}\nHope that helps.';
  assert.equal(extractJson(proseWrapped).academic, 'C');
});

test('style_rules: buildLocalStyleVariants always provides variants for real prose and preserves LaTeX tokens', () => {
  const en = 'The thermal network balances variable generation across urban buildings \\cite{smith2020} at $T = 65\\,^\\circ\\text{C}$.';
  const enVariants = buildLocalStyleVariants(en);
  assert.ok(Object.keys(enVariants).length >= 1, 'Expected at least one rewrite variant for English sentence');
  for (const val of Object.values(enVariants)) {
    assert.ok(val.includes('\\cite{smith2020}'), 'Must preserve citation');
    assert.ok(val.includes('$T = 65\\,^\\circ\\text{C}$'), 'Must preserve inline math');
  }

  const de = 'Das Modell berechnet den täglichen Wärmebedarf anhand der gemessenen Außentemperaturen im Netz.';
  const deVariants = buildLocalStyleVariants(de);
  assert.ok(Object.keys(deVariants).length >= 1, 'Expected at least one rewrite variant for German sentence');
});

test('security & services: webhook URLs require HTTPS and sendWebhookNotification skips safely when unconfigured', async () => {
  assert.throws(() => validateServiceUrl('http://example.com/webhook', { httpsOnly: true }), /https/i);
  assert.equal(validateServiceUrl('https://chat.example.org/hook/abc', { httpsOnly: true }), 'https://chat.example.org/hook/abc');
  assert.deepEqual(await sendWebhookNotification('Test message'), { ok: false, skipped: true });
});

test('services & language: loadDotEnv resolves OLLAMA_MODEL / OLLAMA_HOST and suggestOllamaContext returns revision & extension', async () => {
  const prevEnv = {
    OLLAMA_MODEL: process.env.OLLAMA_MODEL,
    MANUSCRIPT_OLLAMA_MODEL: process.env.MANUSCRIPT_OLLAMA_MODEL,
    OLLAMA_HOST: process.env.OLLAMA_HOST,
  };
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuscript-dotenv-'));
  const envFile = path.join(tmpDir, '.env');
  let requestedModel = '';

  const server = http.createServer((req, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'qwen2.5:7b' }] }));
      return;
    }
    if (req.url === '/api/chat' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        const parsed = JSON.parse(body || '{}');
        requestedModel = parsed.model || '';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                revision: 'Das Modell \\cite{doe2025grid} senkt die Spitzenlast um $12\\%$.',
                extension: 'Dadurch reduziert sich der Bedarf an fossiler Reservekapazität im Winter deutlich.',
              }),
            },
          })
        );
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const mockHost = `http://127.0.0.1:${port}`;

  try {
    fs.writeFileSync(
      envFile,
      `# Local Ollama setup\nOLLAMA_HOST="${mockHost}"\nOLLAMA_MODEL=llama3.2:latest # selected in .env\n`,
      'utf8'
    );
    delete process.env.MANUSCRIPT_OLLAMA_MODEL;
    delete process.env.OLLAMA_MODEL;
    delete process.env.OLLAMA_HOST;

    const loaded = loadDotEnv(envFile, { override: true });
    assert.equal(loaded.OLLAMA_MODEL, 'llama3.2:latest');
    assert.equal(getSecret('ollama_model'), 'llama3.2:latest');
    assert.equal(getSecret('ollama_host'), mockHost);

    const caps = await getCapabilities();
    assert.equal(caps.ollama, true);
    assert.equal(caps.ollamaConfiguredModel, 'llama3.2:latest');
    assert.equal(caps.ollamaHost, mockHost);

    const result = await suggestOllamaContext({
      text: 'Das Modell \\cite{doe2025grid} reduziert die Spitzenlast um $12\\%$.',
      before: 'Die Analyse betrachtet städtische Wärmenetze.',
      after: 'Weitere Sensitivitäten folgen im nächsten Abschnitt.',
    });
    assert.equal(result.ok, true);
    assert.equal(requestedModel, 'llama3.2:latest');
    assert.equal(result.model, 'llama3.2:latest');
    assert.match(result.revision, /\\cite\{doe2025grid\}/);
    assert.match(result.extension, /Reservekapazität/);

    // Offline / unreachable host returns ok:false gracefully instead of throwing
    process.env.OLLAMA_HOST = 'http://127.0.0.1:1';
    const offline = await suggestOllamaContext({
      text: 'This sentence checks offline handling when the local daemon is down.',
    });
    assert.equal(offline.ok, false);
    assert.equal(offline.source, 'offline');
    assert.equal(offline.model, 'llama3.2:latest');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('projection: frontmatter renders clean structured card without LaTeX artifacts and softens font/size wrappers', () => {
  assert.equal(soften('{\\fontsize{14pt}{17pt}\\selectfont Vienna Energy}'), 'Vienna Energy');
  assert.equal(soften('{\\fontfamily{phv}\\selectfont Sans Text}'), 'Sans Text');
  assert.equal(soften('{\\large Bigger} and Jos\\\'e M\\"uller'), 'Bigger and José Müller');

  const els = [
    '\\documentclass[preprint,12pt]{elsarticle}',
    '\\journal{Applied Energy}',
    '\\begin{document}',
    '\\begin{frontmatter}',
    '\\title{Urban Heat Networks 2040}',
    '\\author[label1]{Jos\\\'e Garc\\\'ia\\corref{cor1}}',
    '\\ead{jose@example.org}',
    '\\cortext[cor1]{Corresponding author}',
    '\\affiliation[label1]{organization={TU Wien}, addressline={Karlsplatz 13}, city={Vienna}, country={Austria}}',
    '\\begin{abstract}',
    'This study analyzes district heating flexibility.',
    '\\end{abstract}',
    '\\begin{keyword}',
    'District heating \\sep Flexibility',
    '\\end{keyword}',
    '\\end{frontmatter}',
    '\\section{Introduction}',
    'Body paragraph.',
    '\\end{document}',
  ].join('\n');

  const blocks = browserBlocks(els, {});
  const fm = blocks.find((b) => b.objectType === 'frontmatter');
  assert.ok(fm, 'Expected structured frontmatter block');
  assert.match(fm.html, /José García/);
  assert.match(fm.html, /TU Wien/);
  assert.match(fm.html, /Applied Energy/);
  assert.doesNotMatch(fm.html, /\\author|\\affiliation|\\ead|\\cortext|addressline=/);

  const allText = blocks.map((b) => `${b.text || ''} ${b.html || ''}`).join('\n');
  assert.doesNotMatch(allText, /\\begin\{frontmatter\}|addressline=|\\cortext/);
});

test('style_rules: findHardSentences flags convoluted prose and unbalanced parens as sentenceLevel', () => {
  const hardText =
    'The system was analyzed and was evaluated and was validated, which shows that although the demand fluctuates, while costs rise, because storage is limited, when tariffs change, reliability drops.';
  const hardIssues = findHardSentences(hardText);
  assert.ok(hardIssues.length >= 1, 'Expected convoluted sentence to be flagged');
  assert.equal(hardIssues[0].sentenceLevel, true);

  const unbalanced = 'The optimization model (see Appendix A demonstrates strong convergence across scenarios.';
  const unbalIssues = findHardSentences(unbalanced);
  assert.ok(unbalIssues.some((i) => /Klammern/i.test(i.message)));
});

test('services: parseArxivAtom parses arXiv entries cleanly with database badge metadata', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <id>http://arxiv.org/abs/2501.01234v1</id>
      <published>2025-01-14T10:00:00Z</published>
      <title>Multi-Energy District Optimization</title>
      <author><name>Anna Weber</name></author>
      <author><name>Lukas Huber</name></author>
    </entry>
  </feed>`;
  const hits = parseArxivAtom(xml);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].title, 'Multi-Energy District Optimization');
  assert.equal(hits[0].year, '2025');
  assert.equal(hits[0].database, 'arxiv');
  assert.equal(hits[0].databaseLabel, 'arXiv');
  assert.equal(hits[0].openAccess, true);
  assert.equal(hits[0].type, 'preprint');
  assert.match(hits[0].pdfUrl, /https:\/\/arxiv\.org\/pdf\/2501\.01234v1\.pdf/);
  assert.match(hits[0].authors, /Anna Weber/);
});

test('language: draft generation and context synonyms work via OpenAI-compatible mock without silent fallback', async () => {
  const prevEnv = {
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_MODEL: process.env.LLM_MODEL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  };
  const server = http.createServer((req, res) => {
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const parsed = JSON.parse(body || '{}');
        const userMsg = parsed.messages?.find((m) => m.role === 'user')?.content || '';
        const content = /synonym/i.test(userMsg)
          ? JSON.stringify({ synonyms: ['demonstrate', 'illustrate', 'confirm', 'indicate', 'reveal'] })
          : 'Sector coupling significantly reduces winter peak loads in urban energy networks by coordinating heat pumps and thermal storage.';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content } }] }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    process.env.LLM_BASE_URL = `http://127.0.0.1:${port}/v1`;
    process.env.LLM_MODEL = 'mock-gpt';
    process.env.LLM_API_KEY = 'test-key';
    delete process.env.OPENAI_API_KEY;

    // Explicit unconfigured provider must throw clearly instead of silently switching providers
    await assert.rejects(
      () => generateAuthoring({ feature: 'chat', model: 'openai', text: 'Hallo' }),
      /nicht verbunden|Schlüssel/i
    );

    const draft = await generateAuthoring({
      feature: 'draft',
      model: 'custom',
      topic: 'Sector coupling in Vienna 2040',
      words: 120,
      argumentation: '1. Peak demand\n2. Heat pumps\n3. Thermal storage',
      language: 'en',
    });
    assert.match(draft.answer, /Sector coupling/);

    const syn = await suggestContextSynonyms({
      word: 'show',
      sentence: 'The simulation results show significant peak reductions.',
      before: 'The simulation results ',
      after: ' significant peak reductions.',
      lang: 'en',
      model: 'custom',
    });
    assert.equal(syn.source, 'ai');
    assert.ok(syn.words.includes('demonstrate'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('projection: complex tabularx, cmidrule, multirow, display equations, and cross-references render with zero LaTeX leaks', () => {
  const tableSrc = [
    '\\begin{table*}[t]',
    '\\caption{Comparison of cost ($0.13\\,bn\\,EUR/a$) and $\\rho$ with \\ensuremath{\\varepsilon}--bound.}',
    '\\label{tab:perf}',
    '\\begin{tabularx}{\\linewidth}{@{}>{\\raggedright\\arraybackslash}X C{3.2cm} r r@{}}',
    '\\toprule',
    '\\multirow{2}{*}{Scenario} & \\multicolumn{2}{c}{Metrics} & Delta \\\\',
    '\\cmidrule(lr){2-3}',
    '& Cost & ENS & \\% \\\\',
    '\\midrule',
    'Base~case & $0.13\\,bn\\,EUR/a$ & 5--95\\,\\% & $\\rho = 0.9$ \\\\',
    '\\bottomrule',
    '\\end{tabularx}',
    '\\end{table*}',
  ].join('\n');

  const html = renderTableHtml(tableSrc, {}, { 'tab:perf': '1' });
  assert.match(html, /<table>/);
  assert.match(html, /Scenario/);
  assert.match(html, /colspan="2"/);
  assert.match(html, /rowspan="2"/);
  assert.match(html, /ρ = 0\.9/);
  assert.match(html, /ε–bound/);
  assert.doesNotMatch(html, /raggedright|arraybackslash|cmidrule|multirow|multicolumn|ensuremath|\\\\|\\,|~/);

  const doc = [
    '\\documentclass{elsarticle}',
    '\\begin{document}',
    '\\section{Model}\\label{sec:model}',
    'As shown in Table~\\ref{tab:perf} and Eq.~\\eqref{eq:cap}, cost is 0.24\\,bn\\,EUR/a.',
    tableSrc,
    '\\begin{equation}',
    '\\sum_{g \\in \\mathcal{G}_n} P_g = D_n \\label{eq:cap}',
    '\\end{equation}',
    '\\end{document}',
  ].join('\n');

  const blocks = browserBlocks(doc, {});
  const prose = blocks.find((b) => b.kind === 'prose');
  assert.ok(prose, 'Expected prose block');
  const proseDisplay = prose.runs.map((r) => r[2]).join('');
  assert.match(proseDisplay, /Table\u00a01/);
  assert.match(proseDisplay, /Eq\.\u00a0\(1\)/);
  assert.match(proseDisplay, /0\.24\u2009bn\u2009EUR\/a/);
  assert.doesNotMatch(proseDisplay, /\[tab:perf\]|\[eq:cap\]|\\,/);

  const eqBlock = blocks.find((b) => b.objectType === 'equation');
  assert.ok(eqBlock, 'Expected equation block');
  assert.equal(eqBlock.html, '', 'Display equations must leave html empty for client math rendering');
});

test('templates: all major scientific publisher templates, float span controls, and custom imports work cleanly', async () => {
  assert.ok(TEMPLATES.length >= 20, `Expected full scientific publisher catalog, got ${TEMPLATES.length}`);
  const publishers = new Set(TEMPLATES.map((t) => t.publisher));
  for (const pub of ['Elsevier', 'IEEE', 'Springer Nature', 'Nature Portfolio', 'ACM', 'MDPI', 'Wiley', 'APS / AIP (REVTeX 4.2)', 'ACS (Chemistry)', 'AAPM · Medical Physics']) {
    assert.ok(publishers.has(pub), `Expected publisher template for ${pub}`);
  }

  const listed = listTemplates(DEFAULT_SOURCE);
  assert.ok(listed.templates.length >= TEMPLATES.length);

  // Float span inspection and toggling (1-column vs 2-column full width)
  const floatDoc = [
    '\\documentclass[twocolumn]{article}',
    '\\begin{document}',
    '\\begin{figure}[t]\\caption{First Figure}\\end{figure}',
    '\\begin{figure*}[t]\\caption{Second Wide Figure}\\end{figure*}',
    '\\begin{table}[h]\\caption{Compact Table}\\end{table}',
    '\\end{document}',
  ].join('\n');
  const floats = listDocumentFloats(floatDoc);
  assert.equal(floats.length, 3);
  assert.equal(floats[0].kind, 'figure');
  assert.equal(floats[0].span, 1);
  assert.equal(floats[1].kind, 'figure');
  assert.equal(floats[1].span, 2);
  assert.equal(floats[2].kind, 'table');
  assert.equal(floats[2].span, 1);

  const widened = setFloatSpan(floatDoc, { kind: 'table', number: 1, span: 2 });
  assert.equal(widened.changed, true);
  assert.match(widened.text, /\\begin\{table\*\}\[h\]\\caption\{Compact Table\}\\end\{table\*\}/);

  const allFigures1 = setFloatSpan(widened.text, { kind: 'figure', number: 'all', span: 1 });
  assert.equal(allFigures1.changed, true);
  assert.doesNotMatch(allFigures1.text, /\\begin\{figure\*\}/);

  const zip = new JSZip();
  zip.file('realjournal.cls', '\\NeedsTeXFormat{LaTeX2e}\n\\ProvidesClass{realjournal}\n\\LoadClass{article}\n');
  zip.file(
    'sample.tex',
    '\\documentclass{realjournal}\n\\title{Real Template Starter}\n\\begin{document}\n\\maketitle\n\\section{Intro}\nReady to write in Word.\n\\end{document}\n'
  );
  const base64 = (await zip.generateAsync({ type: 'nodebuffer' })).toString('base64');

  const imported = await importTemplateBundle(DEFAULT_SOURCE, { filename: 'real-journal-kit.zip', base64 });
  assert.equal(imported.ok, true);
  assert.equal(imported.hasStarterDoc, true);
  assert.match(imported.docclass, /realjournal/);

  const created = createProjectFromTemplate(DEFAULT_SOURCE, imported.id, 'Unit Test Template Paper');
  assert.equal(created.ok, true);
  assert.ok(created.key);
  const createdMain = path.resolve(ROOT, created.path);
  assert.ok(fs.existsSync(createdMain), 'Starter main.tex must be created');
  assert.ok(fs.existsSync(path.join(path.dirname(createdMain), 'realjournal.cls')), 'Template .cls must be copied');

  // Cleanup test template and project artifacts
  const tplDir = path.join(ROOT, '.manuscript-templates', imported.id);
  const projectTplDir = path.join(PROJECTS_ROOT, projectKey(DEFAULT_SOURCE), '.manuscript', 'templates', imported.id);
  fs.rmSync(tplDir, { recursive: true, force: true });
  fs.rmSync(projectTplDir, { recursive: true, force: true });
  fs.rmSync(path.dirname(path.dirname(createdMain)), { recursive: true, force: true });
  fs.rmSync(path.join(PROJECTS_ROOT, created.key), { recursive: true, force: true });
});

test('pdf_compiler: full manuscript HTML has zero LaTeX leaks and built-in compiler produces a valid A4 PDF', async () => {
  const sourceText = fs.readFileSync(DEFAULT_SOURCE, 'utf8');
  const val = validateLatexSource(sourceText);
  assert.equal(val.ok, true, 'Default manuscript should validate cleanly');
  const badVal = validateLatexSource('\\begin{document}\n\\begin{table}\nUnclosed\n\\end{document}');
  assert.equal(badVal.ok, false, 'Unclosed environment must produce a validation warning');

  const citations = citationForms(DEFAULT_SOURCE);
  const references = listReferences(DEFAULT_SOURCE);
  const html2 = buildStandalonePdfHtml(DEFAULT_SOURCE, sourceText, { columns: 2, citations, references });
  const leak = scanHtmlForLatexLeaks(html2);
  assert.equal(leak.clean, true, `Unexpected LaTeX leak in PDF HTML: ${leak.match} -> ${leak.snippet}`);
  assert.match(html2, /class="pdf-sheet tpl-elsevier cols-2"/);
  assert.match(html2, /els-abstract-box/);
  assert.doesNotMatch(html2, /ScienceDirect/i, 'Official elsarticle.cls must not have an invented ScienceDirect banner');
  assert.match(html2, /pdf-equation/);
  assert.match(html2, /pdf-table/);
  assert.match(html2, /pdf-references/);
  assert.doesNotMatch(html2, /pdf-float-bar/, 'Standalone compiled PDF must never include interactive float buttons');

  // Verify publisher templates render distinct title blocks, section numbering, and mastheads
  const ieeeHtml = buildStandalonePdfHtml(DEFAULT_SOURCE, sourceText, { template: 'ieee-journal', citations, references });
  assert.match(ieeeHtml, /class="pdf-sheet tpl-ieee cols-2"/);
  assert.match(ieeeHtml, /<h2>I\. /);
  assert.doesNotMatch(ieeeHtml, /IEEE TRANSACTIONS/, 'IEEE template must not inject an invented IEEE TRANSACTIONS journal name');
  assert.match(ieeeHtml, /<em>Abstract<\/em>—/);

  const natureHtml = buildStandalonePdfHtml(DEFAULT_SOURCE, sourceText, { template: 'nature-2col', citations, references });
  assert.match(natureHtml, /class="pdf-sheet tpl-nature cols-2"/);
  assert.match(natureHtml, /tpl-masthead-nature/);
  assert.match(natureHtml, /#9a1b2f/);

  assert.equal(resolveTemplateProfile(sourceText, 'mdpi').family, 'mdpi');
  assert.equal(resolveTemplateProfile(sourceText, 'revtex-reprint').sectionNumberStyle, 'roman');

  assert.equal(hasBuiltinPdfEngine(), true, 'Chromium/Chrome muss für den integrierten PDF-Compiler gefunden werden');
  assert.ok(resolveChromiumExecutable(), 'resolveChromiumExecutable sollte einen Browserpfad liefern');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuscript-pdf-'));
  const outPdf = path.join(tmpDir, 'compiled.pdf');
  try {
    const res = await compileBuiltInPdf(DEFAULT_SOURCE, '\\documentclass{article}\n\\begin{document}\n\\title{Quick PDF Test}\n\\section{One}\nText with $E = mc^2$.\n\\end{document}\n', outPdf, { columns: 2, template: 'ieee-journal' });
    assert.equal(res.ok, true);
    assert.equal(res.clean, true);
    assert.equal(res.template, 'ieee-journal');
    const bytes = fs.readFileSync(outPdf);
    assert.ok(bytes.length > 5000);
    assert.equal(bytes.subarray(0, 5).toString('utf8'), '%PDF-');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await closePdfBrowser();
  }
});

test('services: adaptSynonymToGrammar inflects DE/EN candidates and blocks case/gender mismatches', () => {
  // German adjective declension
  assert.equal(
    adaptSynonymToGrammar('erheblich', 'signifikanten', 'de', {
      before: 'Die Analyse zeigt einen ',
      after: ' Rückgang der Spitzenlast.',
    }),
    'erheblichen'
  );
  // German mid-sentence lowercase word must not receive an uppercase noun
  assert.equal(
    adaptSynonymToGrammar('Ergebnis', 'zeigt', 'de', {
      before: 'Die Simulation ',
      after: ' deutliche Vorteile.',
    }),
    ''
  );
  // German feminine noun behind "die" must reject masculine noun if gender clashes
  assert.equal(
    adaptSynonymToGrammar('Anstieg', 'Erhöhung', 'de', {
      before: 'Die ',
      after: ' der Effizienz ist messbar.',
    }),
    ''
  );
  // English plural/3rd-person -s and a/an compatibility
  assert.equal(
    adaptSynonymToGrammar('demonstrate', 'shows', 'en', {
      before: 'The model ',
      after: ' robust performance.',
    }),
    'demonstrates'
  );
  assert.equal(
    adaptSynonymToGrammar('important', 'significant', 'en', {
      before: 'This represents a ',
      after: ' milestone.',
    }),
    ''
  );
});

test('ai_detector: flags cliché-heavy uniform text with calibrated confidence and exact source offsets', () => {
  const aiLike = [
    '\\section{Discussion}',
    'In conclusion, furthermore, it is important to note that this comprehensive framework plays a crucial role in modern optimization. Moreover, delve into a seamless tapestry of robust scalability and leverage cutting-edge paradigms across diverse domains. Additionally, it is worth noting that the holistic methodology fosters unprecedented resilience and underscores transformative potential.',
  ].join('\n\n');
  const report = analyzeAiLikelihoodLocal(aiLike);
  assert.ok(report.overallConfidence >= 45, `Expected elevated confidence for cliché AI text, got ${report.overallConfidence}`);
  assert.ok(report.flagged.length >= 1, 'Expected at least one flagged passage');
  const p = report.flagged[0];
  assert.ok(p.start >= 0 && p.end > p.start && p.end <= aiLike.length);
  assert.ok(Array.isArray(p.reasons) && p.reasons.length >= 1);
  assert.ok(aiLike.slice(p.start, p.end).length >= 20);
});

test('services: buildWebEngineLinks provides major web search engines and omits Google Scholar (literature-only)', () => {
  const links = buildWebEngineLinks('district heating vienna', 'de');
  const ids = links.map((l) => l.id);
  for (const id of ['google', 'duckduckgo', 'bing', 'brave', 'ecosia', 'startpage', 'wikipedia']) {
    assert.ok(ids.includes(id), `Expected search engine link for ${id}`);
  }
  assert.ok(!ids.includes('scholar'), 'Google Scholar must stay exclusively in Literature Search, not Webrecherche');
  const google = links.find((l) => l.id === 'google');
  assert.match(google.url, /^https:\/\/www\.google\.com\/search\?q=district%20heating%20vienna/);
});

test('oauth: OpenRouter PKCE URL generation, unconfigured provider hint, and callback state validation', async () => {
  const origin = 'https://ais-dev-example.europe-west1.run.app';
  const prevAppUrl = process.env.APP_URL;
  delete process.env.APP_URL;
  try {
    assert.equal(resolvePublicAppUrl(origin), origin);
    assert.match(resolvePublicAppUrl('https://evil.example.com'), /^http:\/\/127\.0\.0\.1:/);
  } finally {
    if (prevAppUrl !== undefined) process.env.APP_URL = prevAppUrl;
  }

  const orStart = buildOAuthStart('openrouter', { origin });
  assert.equal(orStart.ready, true);
  assert.equal(orStart.oauthMode, 'pkce');
  assert.match(orStart.url, /^https:\/\/openrouter\.ai\/auth\?/);
  assert.match(orStart.url, /code_challenge_method=S256/);
  assert.match(orStart.url, /code_challenge=[A-Za-z0-9_-]{30,}/);

  const prevGhId = process.env.GITHUB_CLIENT_ID;
  const prevGhSec = process.env.GITHUB_CLIENT_SECRET;
  delete process.env.GITHUB_CLIENT_ID;
  delete process.env.GITHUB_CLIENT_SECRET;
  try {
    const ghStart = buildOAuthStart('github', { origin });
    assert.equal(ghStart.ready, false);
    assert.match(ghStart.callbackUrl, /\/auth\/callback\/github$/);
    assert.match(ghStart.setupHint, /Client-ID/i);
  } finally {
    if (prevGhId !== undefined) process.env.GITHUB_CLIENT_ID = prevGhId;
    if (prevGhSec !== undefined) process.env.GITHUB_CLIENT_SECRET = prevGhSec;
  }

  // Invalid / replayed state must be rejected with 400 and safely escaped HTML
  const bad = await handleOAuthCallback('openrouter', { code: 'abc', state: 'invalid-state' });
  assert.equal(bad.status, 400);
  assert.match(bad.html, /OAUTH_AUTH_ERROR/);
  const xss = await handleOAuthCallback('openrouter', { error: '<script>alert(1)</script>' });
  assert.equal(xss.status, 400);
  assert.doesNotMatch(xss.html, /<script>alert\(1\)<\/script>/);
  assert.match(xss.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('projection & pdf_compiler: listoffigures and listoftables project live caption lists and render cleanly in PDF', () => {
  const doc = [
    '\\documentclass{article}',
    '\\begin{document}',
    '\\tableofcontents',
    '\\listoffigures',
    '\\listoftables',
    '\\section{Results}',
    '\\begin{figure}[t]',
    '\\caption{Annual heat demand profile}',
    '\\label{fig:heat}',
    '\\end{figure}',
    '\\begin{table}[h]',
    '\\caption{Scenario cost comparison}',
    '\\label{tab:cost}',
    '\\begin{tabular}{ll}A & B\\\\\\end{tabular}',
    '\\end{table}',
    '\\end{document}',
  ].join('\n');

  const blocks = browserBlocks(doc, {});
  const lof = blocks.find((b) => b.objectType === 'lof');
  const lot = blocks.find((b) => b.objectType === 'lot');
  assert.ok(lof, 'Expected lof block for \\listoffigures');
  assert.ok(lot, 'Expected lot block for \\listoftables');
  assert.equal(lof.listItems.length, 1);
  assert.equal(lof.listItems[0].number, 1);
  assert.match(lof.listItems[0].title, /Annual heat demand profile/);
  assert.equal(lot.listItems.length, 1);
  assert.equal(lot.listItems[0].number, 1);
  assert.match(lot.listItems[0].title, /Scenario cost comparison/);

  const html = buildStandalonePdfHtml(DEFAULT_SOURCE, doc, { columns: 1 });
  const leak = scanHtmlForLatexLeaks(html);
  assert.equal(leak.clean, true, `Unexpected LaTeX leak in lof/lot PDF HTML: ${leak.match}`);
  assert.match(html, /List of Figures/);
  assert.match(html, /List of Tables/);
  assert.match(html, /Annual heat demand profile/);
  assert.match(html, /Scenario cost comparison/);
});

test('style_rules: splitSentenceGrammatically produces grammatical EN/DE splits and refuses broken German Nebensatz splits', () => {
  // English subordinate clauses must receive full discourse markers, never bare "While/Whereas/Although ..."
  const enWhile =
    'The simulation framework evaluates hourly sector coupling across urban heating networks, while battery dispatch mitigates peak residual load during winter.';
  const splitWhile = splitSentenceGrammatically(enWhile);
  assert.ok(splitWhile && splitWhile.includes('. Meanwhile, battery dispatch'));
  assert.ok(!splitWhile.includes('. While '));

  const enWhereas =
    'Centralized heat pumps operate continuously during base load periods, whereas distributed thermal buffers absorb short-term demand spikes.';
  assert.match(splitSentenceGrammatically(enWhereas) || '', /\. By contrast, distributed thermal buffers/);

  const enAlthough =
    'The optimization model achieves rapid convergence on hourly datasets, although seasonal storage coupling increases computational effort considerably.';
  assert.match(splitSentenceGrammatically(enAlthough) || '', /\. However, seasonal storage coupling/);

  // English ", and <bare verb>" must NOT split into a subjectless fragment
  const enBareVerb =
    'The decentralized controller coordinates urban heat pumps across all modeled building clusters, and reduces winter peak electricity imports significantly.';
  assert.equal(splitSentenceGrammatically(enBareVerb), '');

  // English ", and <Subject + Verb>" splits cleanly into two complete sentences
  const enFullClause =
    'The decentralized controller coordinates urban heat pumps across all modeled building clusters, and the thermal storage absorbs evening demand peaks.';
  assert.match(splitSentenceGrammatically(enFullClause) || '', /\. The thermal storage absorbs/);

  // German verb-final Nebensätze (", wobei / während / obwohl ...") must NEVER be split into broken follow-up sentences
  const deWobei =
    'Das Optimierungsmodell berechnet die stündliche Sektorkopplung über alle städtischen Fernwärmenetze hinweg, wobei der Batteriespeicher die winterlichen Spitzenlasten im gesamten Verteilnetz deutlich reduziert.';
  assert.equal(splitSentenceGrammatically(deWobei), '');
  const deLongHits = findLongSentences(deWobei, 20);
  assert.equal(deLongHits.length, 1);
  assert.deepEqual(deLongHits[0].replacements, []);

  const deObwohl =
    'Die Simulation erreicht eine stabile Konvergenz über alle betrachteten Szenarien hinweg, obwohl die Einbindung saisonaler Wärmespeicher den Rechenaufwand deutlich erhöht.';
  assert.equal(splitSentenceGrammatically(deObwohl), '');

  // German V2 adverbial clause (", jedoch bleibt ...") splits grammatically
  const deJedoch =
    'Die Wärmepumpen senken den jährlichen Primärenergiebedarf über alle städtischen Bezirke hinweg, jedoch bleibt die winterliche Stromspitze im Verteilnetz weiterhin relevant.';
  assert.match(splitSentenceGrammatically(deJedoch) || '', /\. Jedoch bleibt die winterliche/);
});

test('ai_detector & language: humanizePassageLocal and generateAuthoring(humanize) rewrite clichés while preserving LaTeX', async () => {
  const aiPassage =
    'Furthermore, it is worth noting that this comprehensive framework plays a crucial role in modern optimization \\cite{doe2025grid} at $T = 65\\,^\\circ\\text{C}$. Moreover, we delve into a seamless tapestry of robust scalability.';
  const local = humanizePassageLocal(aiPassage);
  assert.notEqual(local, aiPassage, 'Expected local humanizer to rewrite AI clichés');
  assert.ok(local.includes('\\cite{doe2025grid}'), 'Citation must remain intact');
  assert.ok(local.includes('$T = 65\\,^\\circ\\text{C}$'), 'Inline math must remain intact');
  assert.doesNotMatch(local, /plays a crucial role|delve into|it is worth noting|tapestry/i);

  const deAi = 'Darüber hinaus spielt das Modell eine entscheidende Rolle für einen ganzheitlichen Ansatz in der Wärmewende.';
  const deLocal = humanizePassageLocal(deAi);
  assert.notEqual(deLocal, deAi);
  assert.doesNotMatch(deLocal, /spielt .* entscheidende Rolle|ganzheitlichen Ansatz/i);

  // Offline / no-LLM generateAuthoring({ feature: 'humanize' }) falls back cleanly to local humanizer
  const prevKeys = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    XAI_API_KEY: process.env.XAI_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    PERPLEXITY_API_KEY: process.env.PERPLEXITY_API_KEY,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
  };
  for (const k of Object.keys(prevKeys)) delete process.env[k];
  try {
    const res = await generateAuthoring({ feature: 'humanize', text: aiPassage, model: 'auto' });
    assert.ok(res.answer && res.answer.includes('\\cite{doe2025grid}'));
    assert.doesNotMatch(res.answer, /plays a crucial role|delve into/i);
  } finally {
    for (const [k, v] of Object.entries(prevKeys)) {
      if (v !== undefined) process.env[k] = v;
    }
  }
});

test('oauth: buildOAuthStart reads runtime-saved OAuth Client-ID and Secret for GitHub', () => {
  const origin = 'https://ais-dev-example.europe-west1.run.app';
  const prevId = process.env.GITHUB_CLIENT_ID;
  const prevSec = process.env.GITHUB_CLIENT_SECRET;
  delete process.env.GITHUB_CLIENT_ID;
  delete process.env.GITHUB_CLIENT_SECRET;
  try {
    saveSecret('github_client_id', 'Ov23liTestClientId');
    saveSecret('github_client_secret', 'test-client-secret-value');
    const ghStart = buildOAuthStart('github', { origin });
    assert.equal(ghStart.ready, true);
    assert.match(ghStart.url, /^https:\/\/github\.com\/login\/oauth\/authorize\?/);
    assert.match(ghStart.url, /client_id=Ov23liTestClientId/);
  } finally {
    saveSecret('github_client_id', '');
    saveSecret('github_client_secret', '');
    if (prevId !== undefined) process.env.GITHUB_CLIENT_ID = prevId;
    if (prevSec !== undefined) process.env.GITHUB_CLIENT_SECRET = prevSec;
  }
});

test('style_rules: Grammarly-level EN and DE spelling & grammar checks catch articles, agreement, comparatives, and typos', () => {
  const enSample =
    'A empirical analysis shows that these results is higher then a unit baseline and has lead to different than expected findings in the enviroment.';
  const enIssues = applyRuleSet(enSample);
  assert.ok(enIssues.some((i) => i.type === 'grammar' && i.replacements[0] === 'An '), 'Expected a->an before empirical');
  assert.ok(enIssues.some((i) => i.type === 'grammar' && i.replacements[0] === 'are'), 'Expected plural agreement for these results');
  assert.ok(enIssues.some((i) => i.type === 'grammar' && i.replacements[0] === 'higher than'), 'Expected higher then -> higher than');
  assert.ok(enIssues.some((i) => i.type === 'grammar' && i.replacements[0] === 'has led to'), 'Expected has lead to -> has led to');
  assert.ok(enIssues.some((i) => i.type === 'grammar' && i.replacements[0] === 'different from'), 'Expected different than -> different from');
  assert.ok(enIssues.some((i) => i.type === 'spelling' && i.replacements[0] === 'environment'), 'Expected enviroment -> environment');

  const deSample =
    'Die Studie zeigt, das der Wirkungsgrad seid 2020 deutlich höher wie beim Standart ist.';
  const deIssues = applyRuleSet(deSample);
  assert.ok(deIssues.some((i) => i.type === 'grammar' && i.replacements[0] === 'dass '), 'Expected zeigt, das -> dass');
  assert.ok(deIssues.some((i) => i.type === 'grammar' && i.replacements[0] === 'seit '), 'Expected seid 2020 -> seit 2020');
  assert.ok(deIssues.some((i) => i.type === 'grammar' && i.replacements[0] === 'höher als'), 'Expected höher wie -> höher als');
  assert.ok(deIssues.some((i) => i.type === 'spelling' && i.replacements[0] === 'Standard'), 'Expected Standart -> Standard');
});

test('templates: 2-column mode restricts table/figure floats strictly to top [t] or bottom [b]', () => {
  const src = [
    '\\documentclass[11pt]{article}',
    '\\begin{document}',
    '\\begin{figure}[h]\\caption{System overview}\\end{figure}',
    '\\begin{table}[b]\\caption{Cost summary}\\end{table}',
    '\\end{document}',
  ].join('\n');
  const twoCol = setDocumentColumns(src, 2);
  assert.equal(twoCol.columns, 2);
  assert.match(twoCol.text, /\\begin\{figure\}\[t\]/);
  assert.match(twoCol.text, /\\begin\{table\}\[b\]/);

  const floats = listDocumentFloats(twoCol.text);
  assert.equal(floats.length, 2);
  assert.equal(floats[0].position, 't');
  assert.equal(floats[1].position, 'b');

  const moved = setFloatSpan(twoCol.text, { kind: 'figure', number: 1, position: 'b' });
  assert.equal(moved.changed, true);
  assert.match(moved.text, /\\begin\{figure\}\[b\]/);
  const widened = setFloatSpan(moved.text, { kind: 'table', number: 1, span: 2, position: 't' });
  assert.match(widened.text, /\\begin\{table\*\}\[t\]/);
  assert.match(widened.text, /\\end\{table\*\}/);
});

test('oauth: cloud providers (Dropbox, OneDrive, Nextcloud, Google Drive) are exposed in summary and OAuth URLs', async () => {
  const origin = 'https://ais-dev-example.europe-west1.run.app';
  const prevDbxId = process.env.DROPBOX_CLIENT_ID;
  const prevDbxSec = process.env.DROPBOX_CLIENT_SECRET;
  const prevOdId = process.env.ONEDRIVE_CLIENT_ID;
  const prevOdSec = process.env.ONEDRIVE_CLIENT_SECRET;
  delete process.env.DROPBOX_CLIENT_ID;
  delete process.env.DROPBOX_CLIENT_SECRET;
  delete process.env.ONEDRIVE_CLIENT_ID;
  delete process.env.ONEDRIVE_CLIENT_SECRET;
  try {
    saveSecret('dropbox_client_id', 'dbx-app-key');
    saveSecret('dropbox_client_secret', 'dbx-app-secret');
    saveSecret('onedrive_client_id', 'od-client-id');
    saveSecret('onedrive_client_secret', 'od-client-secret');

    const dbx = buildOAuthStart('dropbox', { origin });
    assert.equal(dbx.ready, true);
    assert.match(dbx.url, /^https:\/\/www\.dropbox\.com\/oauth2\/authorize\?/);
    assert.match(dbx.url, /client_id=dbx-app-key/);

    const od = buildOAuthStart('onedrive', { origin });
    assert.equal(od.ready, true);
    assert.match(od.url, /^https:\/\/login\.microsoftonline\.com\/common\/oauth2\/v2\.0\/authorize\?/);
    assert.match(od.url, /client_id=od-client-id/);

    const summary = await buildConnectionsSummary('', { providers: {} }, origin);
    assert.ok(summary.cloud, 'Expected cloud section in connections summary');
    assert.equal(summary.cloud.dropbox.oauthReady, true);
    assert.equal(summary.cloud.onedrive.oauthReady, true);
    assert.equal(typeof summary.cloud.gdrive.configured, 'boolean');
    assert.equal(typeof summary.cloud.nextcloud.connected, 'boolean');
    assert.equal(typeof summary.cloud.folder.connected, 'boolean');
  } finally {
    saveSecret('dropbox_client_id', '');
    saveSecret('dropbox_client_secret', '');
    saveSecret('onedrive_client_id', '');
    saveSecret('onedrive_client_secret', '');
    if (prevDbxId !== undefined) process.env.DROPBOX_CLIENT_ID = prevDbxId;
    if (prevDbxSec !== undefined) process.env.DROPBOX_CLIENT_SECRET = prevDbxSec;
    if (prevOdId !== undefined) process.env.ONEDRIVE_CLIENT_ID = prevOdId;
    if (prevOdSec !== undefined) process.env.ONEDRIVE_CLIENT_SECRET = prevOdSec;
  }
});

test('style_rules: deduplicateIssues collapses exact and overlapping duplicate suggestions', () => {
  const raw = [
    { start: 10, end: 25, type: 'style', message: 'Duplicate style A', replacements: ['because'] },
    { start: 10, end: 25, type: 'grammar', message: 'Grammar priority', replacements: ['since', 'because'] },
    { start: 12, end: 23, type: 'style', message: 'Inner overlapping suggestion', replacements: ['as'] },
    { start: 40, end: 48, type: 'spelling', message: 'Spelling issue', replacements: ['method'] },
    { start: 40, end: 48, type: 'spelling', message: 'Spelling issue again', replacements: ['method', 'methods'] },
  ];
  const deduped = deduplicateIssues(raw);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].start, 10);
  assert.equal(deduped[0].end, 25);
  assert.equal(deduped[0].type, 'grammar');
  assert.ok(deduped[0].replacements.includes('since'));
  assert.ok(deduped[0].replacements.includes('because'));
  assert.equal(deduped[1].start, 40);
  assert.deepEqual(deduped[1].replacements, ['method', 'methods']);
});

test('templates + pdf_compiler: imported .zip template layoutProfile applies to entire document', async () => {
  const zip = new JSZip();
  zip.file(
    'custom-journal.cls',
    '\\NeedsTeXFormat{LaTeX2e}\n\\ProvidesClass{custom-journal}[2026/01/01 Custom Journal]\n\\LoadClass[11pt,twocolumn]{article}\n'
  );
  zip.file(
    'sample.tex',
    '\\documentclass[11pt,twocolumn]{custom-journal}\n\\usepackage{times}\n\\usepackage[margin=18mm]{geometry}\n\\begin{document}\n\\section{Intro}\nHello.\n\\end{document}\n'
  );
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  const base64 = 'data:application/zip;base64,' + buf.toString('base64');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuscript-tpl-zip-'));
  const texPath = path.join(tmpDir, 'main.tex');
  fs.writeFileSync(texPath, '\\documentclass{article}\n\\begin{document}\nHi\n\\end{document}\n', 'utf8');
  const imported = await importTemplateBundle(texPath, { filename: 'custom-journal-pack.zip', base64 });
  try {
    assert.ok(imported.id.length > 0);
    assert.equal(imported.columns, 2);
    assert.equal(imported.layoutProfile?.columns, 2);
    assert.match(String(imported.layoutProfile?.margins?.top || ''), /18mm/);

    const doc = `% manuscript-template-id: ${imported.id}\n\\documentclass[11pt,twocolumn]{custom-journal}\n\\title{Custom Template Check}\n\\begin{document}\n\\maketitle\n\\section{Results}\nFull document layout uses imported template.\n\\end{document}\n`;
    const profile = resolveTemplateProfile(doc, '', texPath);
    assert.equal(profile.defaultColumns, 2);
    assert.match(String(profile.margins?.top || ''), /18mm/);
    assert.match(String(profile.bodyFont || ''), /Times/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    const importedDir = path.join(ROOT, '.imported_templates', imported.id);
    if (fs.existsSync(importedDir)) fs.rmSync(importedDir, { recursive: true, force: true });
  }
});

test('projection + pdf_compiler: Word inline styles, alignment, paragraph shading/borders, links, and headers/footers render cleanly', () => {
  const src = `\\documentclass{article}
\\usepackage{fancyhdr}
\\fancyhead[L]{Running Manuscript Header}
\\fancyfoot[L]{Confidential Draft}
% manuscript-pagenum: top-right
\\title{Word Formatting Test}
\\begin{document}
\\maketitle
\\section{Formatting}
% word-p: align=right,indent=2,bg=#FEF9C3,border=box,ls=1.5
Plain \\sout{struck} H\\textsubscript{2}O and x\\textsuperscript{2} with \\textcolor[HTML]{C62828}{red}, \\colorbox[HTML]{FFF380}{highlighted}, and \\href{https://example.org}{Example Link}.

\\begin{center}
Centered statement block.
\\end{center}
\\end{document}
`;
  const blocks = browserBlocks(src);
  const blockText = (b) => (b.runs || []).map((r) => (Array.isArray(r) ? r[2] || r[1] || '' : r.text || '')).join('');
  const rightBlock = blocks.find((b) => b.kind === 'prose' && blockText(b).includes('Plain'));
  assert.ok(rightBlock, 'Expected styled prose block');
  assert.equal(rightBlock.align, 'right');
  assert.equal(rightBlock.indent, 2);
  assert.equal(rightBlock.shading, '#FEF9C3');
  assert.equal(rightBlock.border, 'box');
  assert.equal(rightBlock.lineSpacing, 1.5);

  const centerBlock = blocks.find((b) => b.kind === 'prose' && blockText(b).includes('Centered statement'));
  assert.ok(centerBlock, 'Expected centered prose block');
  assert.equal(centerBlock.align, 'center');

  const html = buildStandalonePdfHtml('', src, {});
  assert.match(html, /<s>struck<\/s>/);
  assert.match(html, /<sub>2<\/sub>/);
  assert.match(html, /<sup>2<\/sup>/);
  assert.match(html, /#C62828/);
  assert.match(html, /#FFF380/);
  assert.match(html, /href="https:\/\/example\.org"/);
  assert.match(html, /text-align:center/);
  assert.match(html, /text-align:right/);
  const leaks = scanHtmlForLatexLeaks(html);
  assert.equal(leaks.clean, true, `Unexpected LaTeX leaks: ${JSON.stringify(leaks)}`);
});

test('pdf_compiler: 2-column document with spanning 2-column table* compiles cleanly without leaks', async () => {
  const para = 'Sector coupling between district heating and power distribution networks reduces peak winter loads across urban blocks while maintaining thermal comfort under varying ambient temperatures. ';
  const src = `\\documentclass[twocolumn]{IEEEtran}
\\title{Two-Column Smooth Flow Study}
\\author{A. Researcher}
\\begin{document}
\\maketitle
\\section{Introduction}
${para.repeat(5)}

\\begin{table*}[t]
\\caption{Wide Two-Column Summary Table}
\\centering
\\begin{tabular}{lll}
\\hline
Scenario & Peak (MW) & Cost (EUR) \\\\
\\hline
Baseline & 420 & 12.4 \\\\
Coupled & 315 & 9.8 \\\\
\\hline
\\end{tabular}
\\end{table*}

\\section{Analysis}
${para.repeat(6)}
\\end{document}
`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuscript-2col-pdf-'));
  try {
    const texPath = path.join(tmpDir, 'main.tex');
    const pdfPath = path.join(tmpDir, 'main.pdf');
    fs.writeFileSync(texPath, src, 'utf8');
    const html = buildStandalonePdfHtml(texPath, src, {});
    assert.match(html, /column-fill:\s*balance/);
    const res = await compileBuiltInPdf(texPath, src, pdfPath, {});
    assert.equal(res.ok, true);
    assert.ok(fs.existsSync(pdfPath));
    assert.ok(fs.statSync(pdfPath).size > 4000);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await closePdfBrowser();
  }
});

test('services: AES-256-GCM encrypted secret persistence survives reload', () => {
  const key = 'github_client_id';
  const prev = getSecret(key);
  try {
    saveSecret(key, 'ghs_super_secret_token_42');
    assert.equal(getSecret(key), 'ghs_super_secret_token_42');
    reloadEncryptedSecretsForTest();
    assert.equal(getSecret(key), 'ghs_super_secret_token_42');
  } finally {
    saveSecret(key, prev || '');
    reloadEncryptedSecretsForTest();
  }
});

test('oauth & language: OpenRouter includes free/auto models and guards HTTP-200 error payloads', async () => {
  assert.ok(OPENROUTER_MODELS.some((m) => m.id === 'openrouter:free'));
  assert.ok(OPENROUTER_MODELS.some((m) => m.id === 'openrouter:auto'));

  const prevEnv = {
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_MODEL: process.env.LLM_MODEL,
    LLM_API_KEY: process.env.LLM_API_KEY,
  };
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 402, message: 'Insufficient credits on OpenRouter' } }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    process.env.LLM_BASE_URL = `http://127.0.0.1:${port}/v1`;
    process.env.LLM_MODEL = 'mock-or';
    process.env.LLM_API_KEY = 'test-key';
    await assert.rejects(
      () => generateAuthoring({ feature: 'chat', model: 'custom', text: 'Hallo' }),
      /Insufficient credits|Guthaben/i
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('templates: applyTemplate persists active template ID and updateFloatSize updates figures & tables for PDF', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuscript-tpl-persist-'));
  try {
    const texPath = path.join(tmpDir, 'main.tex');
    const baseSrc = '\\documentclass[preprint]{elsarticle}\n\\begin{document}\n\\section{Intro}\nText.\n\\end{document}\n';
    fs.writeFileSync(texPath, baseSrc, 'utf8');

    const applied = applyTemplate(texPath, baseSrc, 'ieee-journal');
    assert.match(applied.text, /% manuscript-template-id:\s*ieee-journal/);
    assert.equal(detectActiveTemplateId(texPath, applied.text), 'ieee-journal');
    const listed = listTemplates(texPath, applied.text);
    assert.equal(listed.activeTemplateId, 'ieee-journal');

    const floatDoc = [
      '\\documentclass[twocolumn]{IEEEtran}',
      '\\begin{document}',
      '\\begin{figure}[t]',
      '\\includegraphics[width=0.90\\linewidth]{plot.png}',
      '\\caption{Plot}',
      '\\end{figure}',
      '\\begin{table}[t]',
      '\\caption{Metrics}',
      '\\begin{tabular}{ll}A & B\\\\\\end{tabular}',
      '\\end{table}',
      '\\end{document}',
    ].join('\n');

    const figSized = updateFloatSize(floatDoc, { kind: 'figure', number: 1, width: 65, height: 6.5 });
    assert.equal(figSized.changed, true);
    assert.match(figSized.text, /width=0\.65\\linewidth/);
    assert.match(figSized.text, /height=6\.5cm/);

    const tabSized = updateFloatSize(figSized.text, { kind: 'table', number: 1, width: 80, fontSize: 'footnotesize', arraystretch: 1.25 });
    assert.equal(tabSized.changed, true);
    assert.match(tabSized.text, /\\footnotesize/);
    assert.match(tabSized.text, /\\renewcommand\{\\arraystretch\}\{1\.25\}/);
    assert.match(tabSized.text, /width=80/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('styles & projection: 12+ academic Formatvorlagen CRUD, CSS generation, and word-p style metadata', () => {
  assert.ok(DEFAULT_ACADEMIC_STYLES.length >= 12);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuscript-styles-'));
  try {
    const texPath = path.join(tmpDir, 'main.tex');
    fs.writeFileSync(texPath, '\\documentclass{article}\n\\begin{document}\nHi\n\\end{document}\n', 'utf8');

    const initial = listProjectStyles(texPath);
    assert.equal(initial.length, DEFAULT_ACADEMIC_STYLES.length);

    const savedRes = saveProjectStyle(texPath, {
      id: 'eigen-box',
      name: 'Hervorhebung Box',
      fontFamily: 'sans',
      fontSizePt: 10.5,
      bold: true,
      border: 'box',
      shading: '#eef6f4',
    });
    assert.ok(savedRes.styles.some((s) => s.id === 'eigen-box'));
    const css = buildProjectStylesCss(savedRes.styles, '#word-prose');
    assert.match(css, /data-word-style="eigen-box"/);
    assert.match(css, /10\.5pt/);

    const afterDel = deleteProjectStyle(texPath, 'eigen-box');
    assert.ok(!afterDel.styles.some((s) => s.id === 'eigen-box'));

    const styledDoc = '\\documentclass{article}\n\\begin{document}\n% word-p: align=justify, style=abstract\nSummary text here.\n\\end{document}\n';
    const blocks = browserBlocks(styledDoc, {});
    const prose = blocks.find((b) => b.kind === 'prose');
    assert.equal(prose?.wordStyle, 'abstract');
    assert.equal(prose?.align, 'justify');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('snapshots & preflight: local snapshots deduplicate and pre-flight flags missing cites, broken refs & TODOs', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuscript-snaps-'));
  try {
    const texPath = path.join(tmpDir, 'main.tex');
    const v1 = '\\documentclass{article}\n\\begin{document}\n\\section{Intro}\nText v1.\n\\end{document}\n';
    fs.writeFileSync(texPath, v1, 'utf8');

    const s1 = createSnapshot(texPath, v1, { label: 'Initial', reason: 'auto' });
    const s1Dup = createSnapshot(texPath, v1, { label: 'Duplicate', reason: 'auto' });
    assert.equal(s1.created, true);
    assert.equal(s1Dup.created, false);
    assert.equal(s1.snapshot.id, s1Dup.snapshot.id);
    const s2 = createSnapshot(texPath, v1 + '\n% more text\n', { label: 'Updated', reason: 'auto' });
    assert.notEqual(s1.snapshot.id, s2.snapshot.id);
    const listed = listSnapshots(texPath);
    assert.equal(listed.length, 2);
    assert.equal(getSnapshotById(texPath, s1.snapshot.id)?.text, v1);

    const messyDoc = [
      '\\documentclass{article}',
      '\\begin{document}',
      '\\begin{abstract}Short abstract.\\end{abstract}',
      '\\section{Intro}',
      'See \\cite{missingKey2026} and Figure~\\ref{fig:ghost}. TODO: finish results.',
      '\\begin{figure}[t]\\includegraphics{chart.png}\\label{fig:orphan}\\end{figure}',
      '\\end{document}',
    ].join('\n');
    const pf = runPreFlightCheck(messyDoc, ['known2025'], []);
    assert.ok(pf.issues.some((i) => i.id.startsWith('cite-')));
    assert.ok(pf.issues.some((i) => i.id.startsWith('ref-')));
    assert.ok(pf.issues.some((i) => i.id.startsWith('cap-')));
    assert.ok(pf.issues.some((i) => i.id.startsWith('unref-')));
    assert.ok(pf.issues.some((i) => i.id.startsWith('todo-')));
    assert.ok(pf.readinessScore < 100);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('billing: supports 4 plans incl. Pay-as-you-go, non-expiring credit packs, budget cap, and BYOK=0 credits', () => {
  assert.equal(PRICING_PLANS.length, 4);
  assert.ok(PRICING_PLANS.some((p) => p.id === 'payg' && p.priceMonthly === 0 && p.managedAiIncluded));
  assert.ok(CREDIT_PACKS.length >= 3);

  const prevState = getBillingState();
  try {
    setBillingPlan('payg', 'monthly');
    const afterPack = addCreditPack('pack-500');
    assert.ok(afterPack.packCreditsBalance >= 500);
    setMonthlyBudgetCap(150);
    assert.equal(getBillingState().monthlyCapCredits, 150);

    const beforeByok = getBillingState().totalCredits;
    const byokRes = recordAiUsage({ actionType: 'chat_standard', model: 'openai', byok: true });
    assert.equal(byokRes.credits, 0);
    assert.equal(getBillingState().totalCredits, beforeByok);

    const managedRes = recordAiUsage({ actionType: 'chat_search', model: 'gemini', byok: false });
    assert.equal(managedRes.credits, 4);
    assert.equal(getBillingState().totalCredits, beforeByok - 4);
  } finally {
    setBillingPlan(prevState.planId, prevState.billingCycle || 'monthly');
  }
});

test('workspace helpers: parseQuickTaskInput and computeWordDiff parse Todoist tokens and word diffs cleanly', () => {
  const parsed = parseQuickTaskInput('Abb. 3 prüfen @Anna morgen !1 #Einreichung');
  assert.equal(parsed.text, 'Abb. 3 prüfen');
  assert.equal(parsed.assignee, 'Anna');
  assert.equal(parsed.priority, 1);
  assert.equal(parsed.milestone, 'submission');
  assert.match(parsed.dueDate, /^\d{4}-\d{2}-\d{2}$/);

  const diff = computeWordDiff('Das alte Modell liefert gute Werte.', 'Das neue Modell liefert sehr gute Werte.');
  assert.ok(diff.some((p) => p.type === 'del' && p.text === 'alte'));
  assert.ok(diff.some((p) => p.type === 'ins' && p.text === 'neue'));
  assert.ok(diff.some((p) => p.type === 'ins' && p.text === 'sehr'));
});

test('locales: supports 41 world languages including European, Asian, African, Americas, and RTL languages', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 41);
  for (const rtlCode of ['ar', 'he', 'fa']) {
    const pack = getLanguagePack(rtlCode);
    assert.equal(pack.dir, 'rtl', `${rtlCode} must declare dir=rtl`);
    assert.ok(pack.strings.tab_review && pack.strings.btn_preflight);
  }
  const zh = getLanguagePack('zh-CN');
  assert.equal(zh.dir, 'ltr');
  assert.equal(zh.strings.mode_peer_review, '同行评审');
  const ja = getLanguagePack('ja');
  assert.equal(ja.strings.btn_preflight, '投稿前チェック');
  const ko = getLanguagePack('ko');
  assert.equal(ko.strings.tab_review, '검토');
});

test('journal_guidelines: imports publisher/journal ZIP archive and resolves matching journal checklist', async () => {
  const zip = new JSZip();
  zip.file(
    'Elsevier/Applied Energy/checklist.md',
    '# Applied Energy Author Checklist\n- Include Highlights (3-5 bullet points, max 85 chars)\n- Graphical abstract recommended\n- CRediT authorship contribution statement required\n- Word limit: max 8000 words\n'
  );
  zip.file(
    'IEEE/IEEE Transactions on Power Systems/guidelines.json',
    JSON.stringify({
      publisher: 'IEEE',
      journal: 'IEEE Transactions on Power Systems',
      checklist: ['Use IEEEtran two-column format', 'Include IEEE Keywords', 'Abstract max 250 words'],
      limits: { abstractMaxWords: 250, maxPages: 10 },
    })
  );
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  const imported = await importJournalGuidelinesZip({ buffer: buf, filename: 'test-publisher-kit.zip' });
  assert.equal(imported.ok, true);
  assert.ok(imported.importedCount >= 2);

  try {
    const listed = listJournalGuidelines();
    assert.ok(listed.journals.some((j) => j.imported && /Applied Energy/i.test(j.journal)));
    const resolved = resolveJournalGuideline({
      publisher: 'Elsevier',
      templateId: 'Applied Energy',
      docclassName: 'elsarticle',
    });
    assert.ok(resolved);
    assert.match(resolved.journal, /Applied Energy/i);
    assert.ok(resolved.checklist.length >= 3);
  } finally {
    // Clean up test-imported journal profiles
    const idxPath = path.join(GUIDELINES_DIR, 'index.json');
    if (fs.existsSync(idxPath)) {
      const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
      const testIds = new Set((imported.journals || []).map((j) => j.id));
      for (const id of testIds) {
        const tf = path.join(GUIDELINES_DIR, `${id}.txt`);
        if (fs.existsSync(tf)) fs.rmSync(tf, { force: true });
      }
      idx.journals = (idx.journals || []).filter((x) => !testIds.has(x.id));
      fs.writeFileSync(idxPath, JSON.stringify(idx, null, 2), 'utf8');
    }
  }
});

test('preflight: 7-pillar report, double-blind check, and deterministic codebase/results audit detect discrepancies', () => {
  const tex = [
    '\\documentclass{elsarticle}',
    '\\journal{Applied Energy}',
    '\\author{Jane Doe}',
    '\\affiliation{TU Wien}',
    '\\begin{document}',
    '\\begin{abstract}',
    'Our system reduces peak load by 24.5% across 1200 households (p = 0.012).',
    '\\end{abstract}',
    '\\section{Introduction}',
    'In our previous work (Doe et al., 2024), we published code at https://github.com/janedoe/energy-model.',
    '\\section{Results}',
    'Total cost reduction reached 31.8% with RMSE = 0.421.',
    '\\section{Data Availability}',
    'Code is available upon request.',
    '\\end{document}',
  ].join('\n');

  const blind = runDoubleBlindCheck(tex);
  assert.ok(blind.errors >= 1, 'Expected author/affiliation leak in Double-Blind check');
  assert.ok(blind.warnings >= 1, 'Expected self-citation/GitHub URL leak in Double-Blind check');

  const full = runFullPreFlightReport({
    sourceText: tex,
    reviewData: {
      notes: [{ id: 'n1', quote: 'Check peak load', text: 'Verify 24.5%', resolved: false }],
      tasks: [{ id: 't1', text: 'Update Table 2', done: false }],
      changes: [],
    },
  });
  assert.equal(full.pillars.teamGate.openNotesCount, 1);
  assert.equal(full.pillars.teamGate.openTasksCount, 1);
  assert.ok(full.pillars.mandatory.sections.length >= 4);

  const audit = runDeterministicCodebaseAudit(tex, [
    {
      path: 'results/summary.json',
      content: JSON.stringify({ peak_load_reduction_pct: 24.5, total_cost_reduction_pct: 28.1, rmse: 0.421 }),
    },
  ]);
  assert.ok(audit.matches >= 2, 'Expected 24.5 and 0.421 to match codebase results');
  assert.ok(audit.findings.some((f) => f.status === 'unverified' && String(f.repoValue).includes('28.1')));
});

test('peer_review: parses reviewer emails, computes tracked-changes diff, and exports .tex, .docx, and HTML', async () => {
  const email = `Decision: Major Revision

Editor Comments:
1. Please shorten the abstract to under 200 words and verify all table units.

Reviewer #1:
Major Comment 1: The sensitivity analysis for winter peak prices is missing. Please add a scenario.
Minor Comment 2: Fix typo in Section 3 regarding district heating efficiency.

Reviewer #2:
1. Clarify the objective function constraints in Equation 2.`;

  const items = parseReviewerEmailLocal(email);
  assert.ok(items.length >= 4, `Expected at least 4 parsed reviewer items, got ${items.length}`);
  assert.ok(items.some((i) => i.code.startsWith('E')));
  assert.ok(items.some((i) => i.code.startsWith('R1.') && i.severity === 'major'));
  assert.ok(items.some((i) => i.code.startsWith('R2.')));

  const oldText = '\\section{Results}\nPeak load dropped by 18% in winter.\n\nOld conclusion.';
  const newText = '\\section{Results}\nPeak load dropped by 24% in winter after storage expansion.\n\nOld conclusion.';
  const diff = computeManuscriptDiff(oldText, newText);
  assert.equal(diff.changedParagraphs, 1);
  assert.ok(diff.addedWords >= 3);
  assert.ok(diff.removedWords >= 1);

  const round = {
    label: 'Runde 1 – Major Revision',
    items: items.map((it) => ({ ...it, response: 'Thank you for this helpful comment. We updated Section 4 accordingly.', status: 'answered' })),
  };
  const texOut = buildResponseLetterTex(round, { manuscriptTitle: 'Urban Multi-Energy Storage' });
  assert.match(texOut, /\\documentclass/);
  assert.match(texOut, /Point-by-Point Response to Reviewers/);

  const docxBuf = await buildResponseLetterDocx(round, { manuscriptTitle: 'Urban Multi-Energy Storage' });
  assert.ok(Buffer.isBuffer(docxBuf) && docxBuf.length > 1000);
  const zip = await JSZip.loadAsync(docxBuf);
  assert.ok(zip.file('word/document.xml'));

  const htmlDiff = buildTrackedChangesHtml(round, oldText, newText, { manuscriptTitle: 'Urban Multi-Energy Storage' });
  assert.match(htmlDiff, /<ins\b/);
  assert.match(htmlDiff, /<del\b/);
});

test('services: encrypted secrets survive GEMINI_API_KEY rotation and merge concurrent writes without clobbering', () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    saveSecret('openrouter', 'sk-or-v1-stable-test-key');
    saveSecret('github', 'ghp_stable_test_token');

    // Simulate environment change (e.g., GEMINI_API_KEY injected later on restart)
    process.env.GEMINI_API_KEY = 'AIzaSimulatedChangedEnvKey12345';
    reloadEncryptedSecretsForTest();

    assert.equal(getSecret('openrouter'), 'sk-or-v1-stable-test-key');
    assert.equal(getSecret('github'), 'ghp_stable_test_token');

    // Disconnecting one provider must NOT wipe other saved providers
    saveSecret('github', '');
    reloadEncryptedSecretsForTest();
    assert.equal(getSecret('github'), '');
    assert.equal(getSecret('openrouter'), 'sk-or-v1-stable-test-key');
  } finally {
    saveSecret('openrouter', '');
    saveSecret('github', '');
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
  }
});

test('language: callOpenAiCompatible retries without response_format when provider rejects json_object', async () => {
  const seenBodies = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      seenBodies.push(body);
      if (body.response_format) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'response_format json_object is not supported by this model' } }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        model: 'mock/free-model',
        choices: [{ message: { content: '```json\n{"concise":"Shorter sentence.","plain":"Clearer sentence.","academic":"Scholarly sentence."}\n```' } }],
        usage: { total_tokens: 42 },
      }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const out = await callOpenAiCompatible({
      url: `http://127.0.0.1:${port}/v1/chat/completions`,
      apiKey: 'test-key',
      model: 'mock/free-model',
      system: 'Return JSON only.',
      prompt: 'Rewrite sentence.',
      jsonMode: true,
    });
    assert.equal(seenBodies.length, 2, 'Expected initial json_object request + automatic retry without response_format');
    assert.ok(seenBodies[0].response_format, 'First attempt should include response_format');
    assert.equal(seenBodies[1].response_format, undefined, 'Retry attempt should omit response_format');
    const parsed = extractJson(out.text);
    assert.equal(parsed.concise, 'Shorter sentence.');
    assert.equal(parsed.academic, 'Scholarly sentence.');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('language: runPaperCritiqueAi and style rewrite work via OpenAI-compatible provider without GEMINI_API_KEY', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      const sys = body.messages?.[0]?.content || '';
      if (sys.includes('overallDecision')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          model: 'mock-reviewer-v1',
          choices: [{
            message: {
              content: JSON.stringify({
                overallDecision: 'minor_revision',
                executiveSummary: 'Solides Manuskript mit klarer Methodik und kleinem Verbesserungsbedarf.',
                dimensions: {
                  writingStyle: { score: 8, verdict: 'Präziser akademischer Stil.', improvements: ['Lange Schachtelsätze kürzen.'] },
                  structure: { score: 9, verdict: 'Klare IMRaD-Struktur.', improvements: [] },
                  goldenThread: { score: 8, verdict: 'Roter Faden nachvollziehbar.', improvements: ['Hypothesen in der Diskussion spiegeln.'] },
                  literature: { score: 7, verdict: 'Aktuelle Quellen vorhanden.', improvements: ['Neuere Vergleichsstudien ergänzen.'] },
                  methodology: { score: 8, verdict: 'Reproduzierbar beschrieben.', improvements: [] },
                },
                strengths: ['Transparente Evaluation'],
                findings: [{ dimension: 'writingStyle', severity: 'minor', title: 'Satzlänge', detail: 'Satz teilen.', quote: 'The thermal energy system' }],
                likelyReviewerObjections: ['Sensitivitätsanalyse der Parameter ergänzen.'],
              }),
            },
          }],
        }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        model: 'mock-style-v1',
        choices: [{
          message: {
            content: JSON.stringify({
              concise: 'The system reduces peak load by 18% \\cite{smith2024}.',
              plain: 'This method cuts peak demand by 18% \\cite{smith2024}.',
              academic: 'The proposed framework achieves an 18% peak-load reduction \\cite{smith2024}.',
            }),
          },
        }],
      }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    saveSecret('llm_base_url', `http://127.0.0.1:${port}/v1`);
    saveSecret('llm_model', 'mock-reviewer-v1');
    saveSecret('llm_api_key', 'mock-key');

    const critique = await runPaperCritiqueAi({
      manuscriptText: '\\section{Introduction}\nThe thermal energy system improves district heating flexibility significantly over baseline operations across 24 urban clusters.',
      bibKeys: ['smith2024'],
      journalName: 'Applied Energy',
      language: 'de',
      model: 'custom',
    });
    assert.equal(critique.overallDecision, 'minor_revision');
    assert.equal(critique.dimensions.writingStyle.score, 8);
    assert.equal(critique.dimensions.goldenThread.score, 8);
    assert.equal(critique.findings.length, 1);

    const styleOut = await generateAuthoring({
      feature: 'style',
      model: 'custom',
      text: 'The thermal energy system reduces peak load by 18% \\cite{smith2024} across all tested winter scenarios.',
    });
    assert.match(styleOut.concise, /18%/);
    assert.match(styleOut.academic, /\\cite\{smith2024\}/);
  } finally {
    saveSecret('llm_base_url', '');
    saveSecret('llm_model', '');
    saveSecret('llm_api_key', '');
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    await new Promise((resolve) => server.close(resolve));
  }
});

test('oauth: ensureFreshCloudToken returns stored access token when not expired', async () => {
  try {
    saveSecret('dropbox', 'sl.valid-token-123');
    saveSecret('dropbox_expires_at', String(Date.now() + 3_600_000));
    const tok = await ensureFreshCloudToken('dropbox');
    assert.equal(tok, 'sl.valid-token-123');
  } finally {
    saveSecret('dropbox', '');
    saveSecret('dropbox_expires_at', '');
  }
});

test('plagiarism: Open-Science check detects verbatim literature matches, uncited status, and self-plagiarism', async () => {
  const manuscript = [
    '\\begin{document}',
    '\\section{Introduction}',
    'Distributed thermal energy storage systems substantially reduce winter peak electricity demand across European district heating networks.',
    '\\section{Methods}',
    'We evaluate a multi-objective optimization framework combining seasonal borehole storage with heat pump dispatch under hourly tariff constraints.',
    '\\section{Discussion}',
    'Distributed thermal energy storage systems substantially reduce winter peak electricity demand across European district heating networks.',
    '\\end{document}',
  ].join('\n\n');

  const priorDraft =
    'We evaluate a multi-objective optimization framework combining seasonal borehole storage with heat pump dispatch under hourly tariff constraints in urban districts.';

  const mockFetch = async (url) => {
    const s = String(url);
    if (s.includes('api.openalex.org')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          results: [
            {
              id: 'https://openalex.org/W123456',
              doi: 'https://doi.org/10.1016/j.apenergy.2024.0001',
              display_name: 'Thermal storage flexibility in European district heating',
              publication_year: 2024,
              authorships: [{ author: { display_name: 'A. Mueller' } }],
              abstract_inverted_index: {
                Distributed: [0],
                thermal: [1],
                energy: [2],
                storage: [3],
                systems: [4],
                substantially: [5],
                reduce: [6],
                winter: [7],
                peak: [8],
                electricity: [9],
                demand: [10],
                across: [11],
                European: [12],
                district: [13],
                heating: [14],
                networks: [15],
              },
            },
          ],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ resultList: { result: [] }, message: { items: [] } }),
      text: async () => '<feed></feed>',
    };
  };

  const report = await runOpenSciencePlagiarismCheck({
    sourceText: manuscript,
    referenceText: priorDraft,
    checkOpenScience: true,
    checkSelfOverlap: true,
    fetchImpl: mockFetch,
  });

  assert.equal(report.engine, 'open-science');
  assert.ok(report.overallSimilarityPercent > 0, 'Expected non-zero overall similarity');
  assert.ok(report.externalSimilarityPercent > 0, 'Expected external literature overlap');
  assert.ok(report.selfSimilarityPercent > 0, 'Expected prior-draft self-plagiarism overlap');
  assert.ok(report.uncitedMatchesCount >= 1, 'Expected uncited literature match warning');
  assert.ok(report.matches.some((m) => m.sourceType === 'literature' && m.doi === '10.1016/j.apenergy.2024.0001'));
  assert.ok(report.matches.some((m) => m.sourceType === 'self_draft'));
  assert.ok(!report.matches.some((m) => m.sourceType === 'internal_repeat'), 'Same-manuscript repetitions must not be flagged as plagiarism');

  // Repeating identical sentences inside the SAME manuscript alone must return 0% similarity
  const sameDocOnly = await runOpenSciencePlagiarismCheck({
    sourceText: [
      '\\begin{document}',
      'Our experimental protocol evaluates decentralized thermal storage units under realistic winter load profiles across five European districts.',
      'In the discussion section we reiterate our main experimental findings clearly for the reader.',
      'Our experimental protocol evaluates decentralized thermal storage units under realistic winter load profiles across five European districts.',
      '\\end{document}',
    ].join('\n\n'),
    referenceText: '',
    checkOpenScience: false,
    checkSelfOverlap: true,
  });
  assert.equal(sameDocOnly.matches.length, 0);
  assert.equal(sameDocOnly.overallSimilarityPercent, 0);
});

test('plagiarism: Turnitin Core API validates official tenant domains and completes submit + status flow', async () => {
  assert.equal(validateTurnitinTenantUrl('https://tu-wien.turnitin.com/api/v1'), 'https://tu-wien.turnitin.com');
  assert.equal(validateTurnitinTenantUrl('https://publisher.ithenticate.com/api'), 'https://publisher.ithenticate.com');
  assert.throws(() => validateTurnitinTenantUrl('https://evil.example.org/api'), /offizielle Domain/i);
  assert.throws(() => validateTurnitinTenantUrl('http://127.0.0.1:8080'), /https:\/\//i);
  assert.throws(() => saveSecret('turnitin_url', 'https://not-turnitin.example.com'), /turnitin\.com/i);

  const calls = [];
  const mockFetch = async (url, opts = {}) => {
    calls.push({ url: String(url), method: opts.method || 'GET' });
    if (String(url).endsWith('/api/v1/features-enabled')) {
      return { ok: true, status: 200, json: async () => ({ similarity: { enabled: true } }) };
    }
    if (String(url).endsWith('/api/v1/submissions') && opts.method === 'POST') {
      return { ok: true, status: 201, json: async () => ({ id: 'sub-987654' }) };
    }
    if (String(url).endsWith('/api/v1/submissions/sub-987654/original') && opts.method === 'PUT') {
      return { ok: true, status: 200, text: async () => '' };
    }
    if (String(url).endsWith('/api/v1/submissions/sub-987654/similarity') && opts.method === 'PUT') {
      return { ok: true, status: 202, text: async () => '' };
    }
    if (String(url).endsWith('/api/v1/submissions/sub-987654/similarity')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'COMPLETE',
          overall_match_percentage: 14,
          internet_match_percentage: 6,
          publication_match_percentage: 11,
          submitted_works_match_percentage: 2,
          top_matches: [{ name: 'Applied Energy (2024)', percentage: 8, matched_word_count_total: 120, source_type: 'PUBLICATION' }],
        }),
      };
    }
    if (String(url).endsWith('/api/v1/submissions/sub-987654/viewer-url')) {
      return { ok: true, status: 200, json: async () => ({ viewer_url: 'https://tu-wien.turnitin.com/viewer/sub-987654' }) };
    }
    return { ok: false, status: 404, text: async () => 'not found' };
  };

  try {
    saveSecret('turnitin_url', 'https://tu-wien.turnitin.com');
    saveSecret('turnitin_key', 'tca-secret-token-xyz');

    const conn = await testTurnitinConnection({ fetchImpl: mockFetch });
    assert.equal(conn.ok, true);

    const submitted = await submitManuscriptToTurnitin({
      sourceText: '\\begin{document}This scientific manuscript investigates renewable thermal storage systems and hourly optimization across European cities in rigorous detail.\\end{document}',
      title: 'Thermal Storage Study',
      addToIndex: false,
      fetchImpl: mockFetch,
    });
    assert.equal(submitted.submissionId, 'sub-987654');
    assert.equal(submitted.addToIndex, false);

    const status = await getTurnitinSimilarityStatus({ submissionId: 'sub-987654', fetchImpl: mockFetch });
    assert.equal(status.ready, true);
    assert.equal(status.overallMatchPercentage, 14);
    assert.equal(status.viewerUrl, 'https://tu-wien.turnitin.com/viewer/sub-987654');
    assert.equal(status.topMatches.length, 1);
  } finally {
    saveSecret('turnitin_url', '');
    saveSecret('turnitin_key', '');
  }
});

test('services: OpenAI saveSecret rejects Tracking IDs (key_...) and masked previews (sk-...XXXX)', () => {
  assert.throws(
    () => saveSecret('openai', 'key_qoZqf1idsmR172rs'),
    /Tracking-ID|sk-/i
  );
  assert.throws(
    () => saveSecret('openai', 'sk-...XXMA'),
    /gekürzte Vorschau|vollständig/i
  );
  try {
    saveSecret('openai', 'sk-proj-testValidKeyValue1234567890');
    assert.equal(getSecret('openai'), 'sk-proj-testValidKeyValue1234567890');
  } finally {
    saveSecret('openai', '');
  }
});

test('services: buildLiteratureLinks omits Patents and includes IEEE, ScienceDirect, Springer, Wiley & DOAB eBooks', () => {
  const links = buildLiteratureLinks('thermal energy storage');
  const byId = Object.fromEntries(links.map((l) => [l.id, l.url]));
  assert.equal(byId.patents, undefined, 'Patents link must be removed');
  assert.ok(!links.some((l) => /patent/i.test(`${l.id} ${l.label} ${l.url}`)), 'No patent portals should appear');
  assert.match(byId.ieee_web || '', /ieeexplore\.ieee\.org/);
  assert.match(byId.sciencedirect_web || '', /sciencedirect\.com/);
  assert.match(byId.springer_web || '', /link\.springer\.com/);
  assert.match(byId.wiley_web || '', /onlinelibrary\.wiley\.com/);
  assert.match(byId.doab_web || '', /doabooks\.org/);
  assert.match(byId.openalex_web || '', /openalex\.org/);
});

test('styles: buildProjectStylesCss binds neutral inks & light shadings to theme CSS variables for Dark Mode readability', () => {
  const css = buildProjectStylesCss(DEFAULT_ACADEMIC_STYLES);
  assert.match(css, /color:var\(--doc-ink,/, 'Neutral dark ink must bind to --doc-ink');
  assert.match(css, /color:var\(--doc-muted,/, 'Neutral muted ink must bind to --doc-muted');
  assert.match(css, /background-color:var\(--doc-shading,/, 'Neutral light shading must bind to --doc-shading');
});

test('integrations: getGitHubStatus keeps connected state across transient network failures and only disconnects on 401', async () => {
  const origFetch = globalThis.fetch;
  try {
    saveSecret('github', 'ghp_testPersistentTokenValue1234567890');

    // Transient network failure must NOT drop the connected state
    globalThis.fetch = async () => {
      throw new Error('fetch failed: ECONNRESET');
    };
    const transient = await getGitHubStatus(null);
    assert.equal(transient.connected, true);
    assert.equal(transient.logged_in, true);
    assert.equal(transient.degraded, true);

    // Explicit HTTP 401 (revoked/invalid token) must disconnect
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Bad credentials' }),
    });
    const revoked = await getGitHubStatus(null);
    assert.equal(revoked.connected, false);
    assert.equal(revoked.logged_in, false);
  } finally {
    globalThis.fetch = origFetch;
    saveSecret('github', '');
  }
});

test('context_engine: covers all 7 manuscript context cases including cross-project, Map-Reduce, live edits, and opt-in privacy', () => {
  const shortDoc = [
    '\\documentclass{article}',
    '\\title{Urban District Heating}',
    '\\begin{document}',
    '\\section{Introduction}',
    'First paragraph explains the live unsaved heat pump coupling hypothesis.',
    '\\section{Methods}',
    'Second section defines the hourly MILP dispatch model.',
    '\\end{document}',
  ].join('\n');

  // 1. Short manuscript -> full text with section/paragraph anchors
  const ctxFull = resolveManuscriptContext({
    mode: 'full',
    sourceText: shortDoc,
    projectId: 'projA',
    projectName: 'District Heating',
  });
  assert.equal(ctxFull.mode, 'full');
  assert.match(ctxFull.contextText, /\[S1\.P1\]/);
  assert.match(ctxFull.contextText, /\[S2\.P1\]/);
  assert.ok(ctxFull.anchors.length >= 2);

  // 2. Selected passage with surrounding paragraph
  const selStart = shortDoc.indexOf('live unsaved');
  const selText = 'live unsaved heat pump coupling hypothesis';
  const ctxSel = resolveManuscriptContext({
    mode: 'selection',
    sourceText: shortDoc,
    selection: { text: selText, start: selStart, end: selStart + selText.length },
    projectId: 'projA',
    projectName: 'District Heating',
  });
  assert.equal(ctxSel.mode, 'selection');
  assert.match(ctxSel.contextText, /live unsaved heat pump coupling hypothesis/);

  // 3. Chat-only sends zero manuscript context
  const ctxNone = resolveManuscriptContext({
    mode: 'chat_only',
    sourceText: shortDoc,
    projectId: 'projA',
  });
  assert.equal(ctxNone.contextText, '');
  assert.equal(ctxNone.anchors.length, 0);

  // 4. Cross-project context includes additional projects with [P2:S1.P1] anchors
  const secondDoc = '\\section{Results}\nCross-project thermal storage saved 18 percent peak load.';
  const ctxCross = resolveManuscriptContext({
    mode: 'cross_project',
    sourceText: shortDoc,
    projectId: 'projA',
    projectName: 'District Heating',
    extraProjects: [{ id: 'projB', name: 'Storage Study', sourceText: secondDoc }],
  });
  assert.equal(ctxCross.mode, 'cross_project');
  assert.match(ctxCross.contextText, /\[P2:S1\.P1\]/);
  assert.match(ctxCross.contextText, /Cross-project thermal storage/);
  assert.ok(ctxCross.anchors.some((a) => a.projectId === 'projB'));

  // 5. Large manuscript triggers Map-Reduce chunking when exceeding budget
  const bigSections = Array.from({ length: 18 }, (_, i) =>
    `\\section{Chapter ${i + 1}}\n` + `Detailed technical observation number ${i + 1} `.repeat(120)
  ).join('\n\n');
  const ctxBig = resolveManuscriptContext({
    mode: 'full',
    sourceText: bigSections,
    budgetOverride: 3500,
    projectId: 'projBig',
  });
  assert.equal(ctxBig.requiresMapReduce, true);
  assert.ok(ctxBig.chunks.length >= 2);

  // 6. Opt-in privacy: comments & attachments omitted by default, included only when opted in
  const ctxPrivDefault = resolveManuscriptContext({
    mode: 'full',
    sourceText: shortDoc,
    commentsText: 'Reviewer: Private internal note',
    attachmentsText: 'Confidential appendix table',
  });
  assert.doesNotMatch(ctxPrivDefault.contextText, /Private internal note/);
  assert.doesNotMatch(ctxPrivDefault.contextText, /Confidential appendix table/);

  const ctxPrivOptIn = resolveManuscriptContext({
    mode: 'full',
    sourceText: shortDoc,
    includeComments: true,
    includeAttachments: true,
    commentsText: 'Reviewer: Private internal note',
    attachmentsText: 'Confidential appendix table',
  });
  assert.match(ctxPrivOptIn.contextText, /Private internal note/);
  assert.match(ctxPrivOptIn.contextText, /Confidential appendix table/);
});

test('services: direct publisher filters, Q1-Q4 quartile classifier, and 3-tab advanced literature query compiler', () => {
  assert.equal(PUBLISHER_FILTERS.ieee.openAlexHost, 'P4310319808');
  assert.equal(PUBLISHER_FILTERS.ieee.crossrefPrefix, '10.1109');
  assert.equal(PUBLISHER_FILTERS.sciencedirect.crossrefPrefix, '10.1016');
  assert.equal(PUBLISHER_FILTERS.springer.crossrefPrefix, '10.1007');
  assert.equal(PUBLISHER_FILTERS.wiley.crossrefPrefix, '10.1002');

  assert.equal(classifyJournalQuartile({ meanCitedness2yr: 6.4, hIndex: 120 }).quartile, 'Q1');
  assert.equal(classifyJournalQuartile({ meanCitedness2yr: 2.5, hIndex: 45 }).quartile, 'Q2');
  assert.equal(classifyJournalQuartile({ meanCitedness2yr: 1.1, hIndex: 18 }).quartile, 'Q3');
  assert.equal(classifyJournalQuartile({ meanCitedness2yr: 0.2, hIndex: 4 }).quartile, 'Q4');

  const compiledRows = compileAdvancedLiteratureQuery('', {
    advancedMode: 'advanced',
    clauses: [
      { op: 'AND', term: 'energy transition', field: 'title' },
      { op: 'AND', term: 'Müller', field: 'author' },
    ],
  });
  assert.match(compiledRows.effectiveQuery, /energy transition/);
  assert.ok(compiledRows.fieldConstraints.some((fc) => fc.field === 'author' && fc.term === 'müller'));

  const compiledCmd = compileAdvancedLiteratureQuery('', {
    advancedMode: 'command',
    commandQuery: '"Document Title":"heat pump" AND "Author":Smith',
  });
  assert.match(compiledCmd.effectiveQuery, /heat pump/);

  const compiledCite = compileAdvancedLiteratureQuery('', {
    advancedMode: 'citation',
    citation: { doi: '10.1109/TPWRS.2024.123456', pubTitle: 'IEEE Trans Power Systems', year: 2024 },
  });
  assert.equal(compiledCite.citationDoi, '10.1109/TPWRS.2024.123456');
  assert.equal(compiledCite.citationYear, 2024);
});

test('citation_managers: parses RIS, EndNote ENW, EndNote XML and matches relevant citations across libraries', async () => {
  const ris = [
    'TY  - JOUR',
    'TI  - Grid flexibility from urban heat pumps',
    'AU  - Weber, Anna',
    'AU  - Novak, Lukas',
    'PY  - 2024',
    'JO  - Applied Energy',
    'DO  - 10.1016/j.apenergy.2024.122001',
    'ER  -',
  ].join('\n');
  const risItems = parseRisEntries(ris, 'citavi');
  assert.equal(risItems.length, 1);
  assert.equal(String(risItems[0].year), '2024');
  assert.equal(risItems[0].doi, '10.1016/j.apenergy.2024.122001');

  const enw = '%0 Journal Article\n%T Thermal Storage Dispatch in IEEE Microgrids\n%A Chen, Wei\n%D 2023\n%J IEEE Transactions on Smart Grid\n';
  const enwItems = parseEnwEntries(enw, 'endnote');
  assert.equal(enwItems.length, 1);
  assert.equal(String(enwItems[0].year), '2023');

  const xml = '<xml><records><record><titles><title>District Heating Decarbonization</title></titles><contributors><authors><author>Keller, Jonas</author></authors></contributors><dates><year>2025</year></dates></record></records></xml>';
  const xmlItems = parseEndnoteXmlEntries(xml, 'endnote');
  assert.equal(xmlItems.length, 1);
  assert.equal(String(xmlItems[0].year), '2025');

  try {
    importCitationManagerLibrary({ manager: 'citavi', format: 'ris', content: ris, label: 'Test Citavi' });
    const result = await findMatchingCitations({
      sentence: 'urban heat pumps provide grid flexibility in applied energy systems',
      sourcePath: '',
      includeExternal: true,
      limit: 5,
    });
    assert.ok(result.matches.length >= 1);
    assert.match(result.matches[0].title, /Grid flexibility from urban heat pumps/);
  } finally {
    clearCitationManagerLibrary('citavi');
  }
});

test('context_engine & wcag: MathML conversion, accessible HTML export, help guide offline answers, and theme contrast >= 4.5:1', async () => {
  const mml = latexMathToMathML('\\frac{Q_{in}}{T_0} + \\alpha^2');
  assert.match(mml, /<math/);
  assert.match(mml, /<mfrac>/);
  assert.match(mml, /<msup>/);

  const htmlRes = buildAccessibleManuscriptHtml(
    '\\section{Einleitung}\nFormel $E = m c^2$ im Fließtext.',
    { title: 'Barrierefreies Manuskript', language: 'de' }
  );
  assert.match(htmlRes.html, /lang="de"/);
  assert.match(htmlRes.html, /<article/);
  assert.match(htmlRes.html, /<math/);

  const helpRes = await answerHelpGuideQuestion({ question: 'Wie verbinde ich Zotero oder JabRef?' });
  assert.match(helpRes.answer, /Zitierprogramme/i);

  const relLum = (hex) => {
    const c = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => {
      const s = parseInt(c.slice(i, i + 2), 16) / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const l1 = Math.max(relLum(a), relLum(b));
    const l2 = Math.min(relLum(a), relLum(b));
    return (l1 + 0.05) / (l2 + 0.05);
  };
  const palettes = [
    { name: 'petrol-standard', bg: '#ffffff', ink: '#1f2d2e', muted: '#4b615d', accent: '#16665b', accentInk: '#ffffff' },
    { name: 'night', bg: '#1c2027', ink: '#e8e5dd', muted: '#a8b2bf', accent: '#1f7a69', accentInk: '#ffffff' },
    { name: 'warm-paper', bg: '#faf6ec', ink: '#2b241d', muted: '#5c4e41', accent: '#8c4a27', accentInk: '#ffffff' },
    { name: 'hc-light', bg: '#ffffff', ink: '#0a0f10', muted: '#1f3431', accent: '#0c594f', accentInk: '#ffffff' },
    { name: 'hc-dark', bg: '#0d1213', ink: '#ffffff', muted: '#d4e4e1', accent: '#39d5be', accentInk: '#04110f' },
  ];
  for (const p of palettes) {
    assert.ok(ratio(p.ink, p.bg) >= 7.0, `${p.name} ink/bg contrast must be >= 7:1, got ${ratio(p.ink, p.bg).toFixed(2)}`);
    assert.ok(ratio(p.muted, p.bg) >= 4.5, `${p.name} muted/bg contrast must be >= 4.5:1, got ${ratio(p.muted, p.bg).toFixed(2)}`);
    assert.ok(ratio(p.accent, p.accentInk) >= 4.5 || ratio(p.accent, p.bg) >= 4.5, `${p.name} accent contrast must be >= 4.5:1`);
  }
});

test('official guidelines catalog: all 29 profiles have valid URLs and honest 4-stage evaluation', () => {
  assert.equal(OFFICIAL_JOURNAL_PROFILES.length, 29, 'Catalog must contain all 29 official profiles (incl. Medical Physics 2021)');
  for (const p of OFFICIAL_JOURNAL_PROFILES) {
    assert.ok(p.id && p.name && p.category, `Profile missing metadata: ${p.id}`);
    assert.ok(Array.isArray(p.sources) && p.sources.length >= 1, `${p.id} must have official source URLs`);
    for (const s of p.sources) {
      assert.match(s.url, /^https:\/\//, `${p.id} source URL must be HTTPS: ${s.url}`);
    }
    assert.ok(Array.isArray(p.rules) && p.rules.length >= 2, `${p.id} must define rules`);
  }
  const sampleLatex = `
\\documentclass{article}
\\title{Grid Storage Optimization}
\\begin{document}
\\begin{abstract}Short abstract text here.\\end{abstract}
\\section{Introduction} We analyze battery storage.
\\end{document}
`;
  const evalPlos = evaluateOfficialProfile('plos-one', { latex: sampleLatex, bibKeys: [] });
  assert.equal(evalPlos.profile.id, 'plos-one');
  assert.ok(evalPlos.summary.manualPending >= 1, 'PLOS ONE must keep manual verifications distinct from automated checks');
  assert.ok(Array.isArray(AI_DECLARATION_PRESETS) && AI_DECLARATION_PRESETS.length >= 8);
});

test('scientific QA suite: audits refs, abbreviations, claims, numeric consistency, and red-thread matrix', () => {
  const latex = `
\\documentclass{article}
\\begin{document}
\\section{Introduction}
We ask how MILP improves district heating dispatch. Several studies prove that renewable penetration exceeds 45\\% across cities.
Our work compares MPC and BESS in urban networks without defining BESS first.
\\section{Methodology}
We formulate a mixed-integer linear program and validate it on hourly load profiles. See Figure~\\ref{fig:missing_one} and Supplementary Table S1.
\\section{Results}
Our model achieves a 42\\% reduction in emissions across all scenarios \\cite{unknown2025}.
\\section{Conclusion}
In conclusion, the optimization reduces emissions significantly.
\\end{document}
`;
  const qa = runManuscriptQualityAudit({ latex, bibText: '@article{known2024, title={Known}, year={2024}}', siLatex: '' });
  assert.ok(qa.citations.missingBibKeys.some((m) => m.key === 'unknown2025'));
  assert.ok(qa.citations.brokenRefs.some((r) => r.label === 'fig:missing_one'));
  assert.ok(qa.citations.brokenSiMentions.length >= 1);
  assert.ok(qa.abbreviations.undefinedAbbrs.some((u) => u.abbr === 'BESS'));
  assert.ok(qa.abbreviations.latexNomenclature.includes('Nomenclature') || qa.abbreviations.latexNomenclature.includes('BESS'));
  assert.ok(qa.claims.length >= 1);
  assert.ok(qa.evidence.some(item => item.evidence === 'citation' && item.missingKeys.includes('unknown2025')));
  assert.ok(qa.redThread.items.length >= 1);
  assert.ok(qa.redThread.items.some(item => !item.complete));
});

test('dual-lens IdeaLens + ProseLens AI detector preserves legacy keys and adds IdeaLens discourse outline', () => {
  const sample = `
\\section{Introduction}
Furthermore, it is important to note that in recent years, multi-energy systems play a crucial role in modern urban infrastructure. Moreover, it is worth noting that comprehensive optimization frameworks offer significant potential for decarbonization.

\\section{Results}
Additionally, our comprehensive methodology demonstrates a significant improvement of 14.2\\% in peak shaving performance compared to baseline dispatch. Notably, these findings underscore the transformative importance of sector coupling.
`;
  const res = analyzeAiLikelihoodLocal(sample, { fprThreshold: 1, format: 'academic' });
  assert.ok(typeof res.overallConfidence === 'number');
  assert.ok(Array.isArray(res.flagged));
  assert.ok(Array.isArray(res.allPassages));
  assert.ok(res.verdict);
  assert.ok(res.ideaLens && typeof res.ideaLens.score === 'number');
  assert.ok(res.proseLens && typeof res.proseLens.score === 'number');
  assert.ok(res.quadrant && res.quadrant.code && res.quadrant.title);
  assert.ok(Array.isArray(res.ideaLens.outline) && res.ideaLens.outline.length >= 1);
});

test('submission kit, conflict-filtered reviewers, Reviewer #2 simulator, and Rebuttal Tone Check', () => {
  const latex = `
\\title{Sector Coupling in Urban District Heating}
\\author{Anna Mueller and Max Mustermann}
\\begin{document}
\\begin{abstract}We evaluate coupled thermal and electrical storage.\\end{abstract}
\\section{Introduction} Motivation for coupled storage.
\\section{Results} Cost decreases by 12\\%.
\\end{document}
`;
  const kit = buildSubmissionKit({ latex, profileId: 'plos-one', siLatex: '\\section{Extra}' });
  assert.ok(kit.coverLetter.includes('PLOS ONE'));
  assert.ok(Array.isArray(kit.highlights) && kit.highlights.length >= 3);
  assert.ok(Boolean(kit.titlePageText));
  assert.ok(Boolean(kit.figurePackage));

  const filtered = filterConflictedReviewers(
    [
      { name: 'Anna Mueller', institution: 'TU Wien', hIndex: 25 },
      { name: 'Dr. Clara Schmidt', institution: 'ETH Zurich', hIndex: 31 },
    ],
    ['Anna Mueller']
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].name, 'Dr. Clara Schmidt');

  const r2 = simulateReviewer2Local(latex, { name: 'IEEE Journals & Transactions' });
  assert.ok(r2.totalComments >= 4);
  assert.ok(r2.personas.length === 3);

  const tone = analyzeRebuttalToneLocal('As we already stated, the reviewer misunderstood our method and obviously missed Section 2.');
  assert.ok(tone.score < 80);
  assert.ok(tone.issues.length >= 2);
  assert.ok(tone.suggestion && tone.suggestion !== 'As we already stated, the reviewer misunderstood our method and obviously missed Section 2.');
});

test('i18n: 5 neutral UN regions with flags, native names, no Naher Osten, no French in Amerika', () => {
  const regions = [...new Set(SUPPORTED_LANGUAGES.map((l) => l.region))];
  assert.deepEqual(regions, ['Europa', 'Amerika', 'Asien', 'Westasien & Nordafrika', 'Afrika']);
  assert.ok(!regions.some((r) => /Naher Osten|Ost- & Mitteleuropa/i.test(r)));
  const amerikaCodes = SUPPORTED_LANGUAGES.filter((l) => l.region === 'Amerika').map((l) => l.code);
  assert.ok(!amerikaCodes.includes('fr') && !amerikaCodes.includes('fr-CA'));
  for (const l of SUPPORTED_LANGUAGES) {
    assert.ok(l.flag && l.flag.length >= 2, `${l.code} must have flag emoji`);
    assert.ok(l.name && l.name.length >= 2, `${l.code} must have native name`);
  }
  const enPack = getLanguagePack('en-US');
  assert.equal(enPack.flag, '🇺🇸');
  assert.equal(enPack.phrases['Schreibprüfung'], 'Writing Review');
});

test('5-category writing rules: clarity & consistency rules produce dedicated categories', () => {
  const clarityText = 'This is basically a very important thing with obviously high impact.';
  const clarityHits = applyRuleSet(clarityText, clarityText, []);
  assert.ok(clarityHits.some((h) => h.type === 'clarity'));
  const consText = 'See Figure S1 for details and TODO check this number.';
  const consHits = applyRuleSet(consText, consText, []);
  assert.ok(consHits.some((h) => h.type === 'consistency'));
  const mixed = findConsistencyIssuesInSource('We analyse colour behavior and analyze color efficiency in the same paper.');
  assert.ok(mixed.some((h) => h.type === 'consistency'));
});

test('writing review fixes: plural subject "Key messages of this study are", deduplication, and US/UK English auto-conversion', () => {
  const pluralStudy = 'Key messages of this study are summarized in the final section.';
  const hits = applyRuleSet(pluralStudy, pluralStudy, []);
  const falseSingular = hits.find((h) => /this study is/i.test((h.replacements || []).join(' ')) || /\bstudy are\b/i.test(pluralStudy.slice(h.start, h.end)));
  assert.equal(falseSingular, undefined, 'Must NOT flag "Key messages of this study are" as singular "is"');

  const deduped = deduplicateIssues([
    { start: 0, end: 10, type: 'style', message: 'Kürzer formulieren', replacements: ['To show'] },
    { start: 0, end: 10, type: 'style', message: 'Kürzer formulieren', replacements: ['To show'] },
    { start: 0, end: 10, type: 'clarity', message: 'Kürzer formulieren', replacements: ['To show'] },
  ]);
  assert.equal(deduped.length, 1, 'Duplicate overlapping suggestions on identical span must collapse to 1');

  const toUs = convertEnglishDialect('We analyse the colour behaviour of the optimisation model.', 'en-US');
  assert.equal(toUs.text, 'We analyze the color behavior of the optimization model.');
  assert.ok(toUs.changes >= 4);

  const toUk = convertEnglishDialect('We analyze the color behavior of the optimization model.', 'en-GB');
  assert.equal(toUk.text, 'We analyse the colour behaviour of the optimisation model.');
  assert.ok(toUk.changes >= 4);
});

test('references: decodeLatexAccents and formatInTextCitation render clean Harvard, APA, Chicago, IEEE, Vancouver without LaTeX leaks', () => {
  assert.equal(decodeLatexAccents('M{\\"u}ller and Schr{\\"o}der and Jos{\\\'e} Garc{\\\'i}a'), 'Müller and Schröder and José García');

  const meta = {
    mueller2024: { number: '1', authors: 'M{\\"u}ller, Anna and Schr{\\"o}der, Max', year: '2024' },
    garcia2025: { number: '2', authors: 'Garc{\\\'i}a, Jos{\\\'e} and Lee, Min and Patel, Raj', year: '2025' },
  };
  const harvard = formatInTextCitation('harvard', ['mueller2024', 'garcia2025'], meta);
  const apa = formatInTextCitation('apa', ['mueller2024', 'garcia2025'], meta);
  const chicago = formatInTextCitation('chicago', ['mueller2024', 'garcia2025'], meta);
  const ieee = formatInTextCitation('ieee', ['mueller2024', 'garcia2025'], meta);
  const vancouver = formatInTextCitation('vancouver', ['mueller2024', 'garcia2025'], meta);

  assert.equal(harvard, '(Müller & Schröder, 2024; García et al., 2025)');
  assert.equal(apa, '(Müller & Schröder, 2024; García et al., 2025)');
  assert.equal(chicago, '(Müller and Schröder 2024; García, Lee, and Patel 2025)');
  assert.equal(ieee, '[1, 2]');
  assert.equal(vancouver, '(1, 2)');

  for (const out of [harvard, apa, chicago, ieee, vancouver]) {
    assert.doesNotMatch(out, /\\cite|\\"|\\'|\\{|}/, `Citation must be free of LaTeX artifacts: ${out}`);
  }
});

test('zenodo: buildZenodoMetadata generates valid .zenodo.json and CITATION.cff from LaTeX', () => {
  const latex = `
\\title{District Heating Flexibility in {Vienna}}
\\author{Anna M{\\"u}ller}
\\author{Max Mustermann}
\\begin{document}
\\begin{abstract}We evaluate thermal storage across urban grids.\\end{abstract}
\\begin{keyword}district heating \\sep sector coupling \\sep flexibility\\end{keyword}
\\end{document}
`;
  const pack = buildZenodoMetadata({ latex });
  assert.equal(pack.zenodoJson.title, 'District Heating Flexibility in Vienna');
  assert.equal(pack.zenodoJson.creators.length, 2);
  assert.equal(pack.zenodoJson.creators[0].name, 'Anna Müller');
  assert.deepEqual(pack.zenodoJson.keywords, ['district heating', 'sector coupling', 'flexibility']);
  assert.equal(pack.zenodoJson.prereserve_doi, true);
  assert.match(pack.citationCff, /cff-version: 1\.2\.0/);
  assert.match(pack.citationCff, /family-names: "Müller"/);
  assert.match(pack.citationCff, /given-names: "Anna"/);
});

test('strict scientific QA: 3-tier strictness increases rigor findings and NEVER emits Gesamturteil/overallVerdict', () => {
  const weakPaper = `
\\documentclass{article}
\\begin{document}
\\section{Introduction}
Our novel approach is superior and significantly outperforms previous methods with massive gains.
\\section{Methods}
We run a simulation of a thermal grid.
\\section{Results}
\\begin{figure}[t]\\caption{Plot}\\label{fig:unused}\\end{figure}
The output clearly improves performance across all cases.
\\section{Conclusion}
The system works dramatically better.
\\end{document}
`;
  const standard = runManuscriptQualityAudit({ latex: weakPaper, strictness: 'standard' });
  const strict = runManuscriptQualityAudit({ latex: weakPaper, strictness: 'strict' });
  const topJournal = runManuscriptQualityAudit({ latex: weakPaper, strictness: 'top_journal' });

  assert.equal(standard.strictness, 'standard');
  assert.equal(strict.strictness, 'strict');
  assert.equal(topJournal.strictness, 'top_journal');
  assert.ok(topJournal.rigorFindings.length >= strict.rigorFindings.length);
  assert.ok(topJournal.rigorFindings.length > standard.rigorFindings.length, 'top_journal must report more rigor issues than standard');
  assert.ok(topJournal.rigorFindings.some((f) => /fig:unused|Abbildung|Referenz/i.test(`${f.title} ${f.message}`)));
  assert.equal('overallVerdict' in topJournal, false, 'QA audit must NOT contain overallVerdict');
  assert.equal('gesamturteil' in topJournal, false, 'QA audit must NOT contain gesamturteil');
  assert.equal('verdict' in topJournal, false, 'QA audit must NOT contain verdict');
});

test('preflight: Keywords and Highlights are strictly separated', () => {
  const onlyKeywords = `
\\documentclass{elsarticle}
\\begin{document}
\\begin{abstract}This manuscript analyzes district heating flexibility in Vienna using hourly optimization across twenty representative years.\\end{abstract}
\\begin{keyword}district heating \\sep thermal storage \\sep flexibility\\end{keyword}
\\end{document}
`;
  const check = runMandatorySectionsAndLimits(onlyKeywords);
  const kw = check.sections.find((s) => s.id === 'keywords');
  const hl = check.sections.find((s) => s.id === 'highlights');
  assert.equal(kw.present, true, 'Keywords section should be detected');
  assert.equal(hl.present, false, 'Keywords must NEVER satisfy Highlights requirement');

  const withHighlights = `${onlyKeywords}\n\\begin{highlights}\n\\item Thermal storage cuts peak demand by 18\\%.\n\\end{highlights}`;
  const check2 = runMandatorySectionsAndLimits(withHighlights);
  assert.equal(check2.sections.find((s) => s.id === 'highlights').present, true);
});

test('language: sanitizeModelOutputText and extractJson reject literal "null" responses cleanly', () => {
  assert.equal(sanitizeModelOutputText(null), '');
  assert.equal(sanitizeModelOutputText('null'), '');
  assert.equal(sanitizeModelOutputText('  NULL  '), '');
  assert.equal(sanitizeModelOutputText('undefined'), '');
  assert.equal(sanitizeModelOutputText('Valid scientific prose.'), 'Valid scientific prose.');
  assert.throws(() => extractJson('null'), /leer|kein Objekt|Ungültiges JSON/i);
  assert.throws(() => extractJson('```json\nnull\n```'), /leer|kein Objekt|Ungültiges JSON/i);
});

test('i18n: zh-CN provides 100% native Chinese coverage of all UI_PHRASES_EN keys with zero German/English fallback leaks', () => {
  const zh = getLanguagePack('zh-CN');
  assert.equal(zh.name, '中文 (简体)');
  assert.equal(zh.flag, '🇨🇳');
  const enKeys = Object.keys(UI_PHRASES_EN);
  assert.ok(enKeys.length >= 200, `Expected full UI dictionary, got ${enKeys.length}`);
  const missing = enKeys.filter((k) => !UI_PHRASES_ZH_CN[k] || !zh.phrases[k]);
  assert.deepEqual(missing, [], `Missing zh-CN translations for keys: ${missing.slice(0, 10).join(', ')}`);

  for (const key of ['Design', 'Datenschutz', 'Einreichungs-Check', 'Literaturdatenbanken', 'Schreibprüfung', 'Wörterbuch', 'Gespeichert', 'Wörter']) {
    const val = zh.phrases[key] || '';
    assert.match(val, /[\u4e00-\u9fff]/, `Expected Chinese characters for "${key}", got "${val}"`);
  }
});

test('templates: catalog verification agrees with the native PDF matrix and preserves separate Medical Physics exports', () => {
  const report=JSON.parse(fs.readFileSync(new URL('../scripts/template-validation.json',import.meta.url),'utf8'));
  const fixtures=new Map(report.checks.filter(row=>row.input==='fixture').map(row=>[row.template,row]));
  assert.equal(fixtures.size,TEMPLATES.length);
  for(const tpl of TEMPLATES){
    const row=fixtures.get(tpl.id);assert.ok(row,'Missing matrix entry for '+tpl.id);
    const verified=Boolean(row.pdf && row.pages>0 && !row.warnings.length && Object.values(row.contents).every(Boolean));
    assert.equal(tpl.verified,verified,tpl.id);
  }
  const medphys = TEMPLATES.find((t) => t.id === 'medphys-2021');
  assert.ok(medphys && medphys.verified === true, 'Medical Physics 2021 official package must be marked verified');

  const sampleTex = [
    '\\documentclass[12pt]{article}',
    '\\title{Monte Carlo Dose Verification in Proton Therapy}',
    '\\author{Dr. Jane Doe\\\\Department of Medical Physics, Vienna}',
    '\\begin{document}',
    '\\maketitle',
    '\\begin{abstract}We evaluate proton beam dose accuracy across phantom measurements.\\end{abstract}',
    '\\section{Introduction}',
    'This work builds on our previous clinical study at Vienna General Hospital.',
    '\\end{document}',
  ].join('\n');
  const bundle = buildTemplateSubmissionBundle(sampleTex, 'medphys-2021');
  assert.ok(bundle && bundle.separateFiles === true && Array.isArray(bundle.files) && bundle.files.length >= 2, 'Medical Physics bundle must emit split files');
  const titleFile = bundle.files.find((f) => /title_page/i.test(f.name));
  const anonFile = bundle.files.find((f) => /blinded|anonymized/i.test(f.name));
  assert.ok(titleFile && /Dr\. Jane Doe/.test(titleFile.content), 'Separate title page must retain author details');
  assert.ok(anonFile && /\\linenumbers/.test(anonFile.content), 'Anonymized manuscript must include continuous \\linenumbers');
  assert.doesNotMatch(anonFile.content, /Dr\. Jane Doe/, 'Anonymized manuscript must strip author names');
});

test('preflight: never fabricates 8000/250 word limits and emits zero raw LaTeX in figure/table warnings', () => {
  const sampleLatex = [
    '\\documentclass[conference]{IEEEtran}',
    '\\title{Grid Optimization}',
    '\\begin{document}',
    '\\begin{abstract}We optimize district heating grids.\\end{abstract}',
    '\\section{Introduction}',
    'Thermal storage improves operational flexibility.',
    '\\begin{figure}[t]\\includegraphics[width=0.8\\linewidth]{missing_plot.pdf}\\caption{Load profile}\\label{fig:load}\\end{figure}',
    '\\begin{table}[t]\\caption{Summary}\\label{tab:sum}\\begin{tabular}{cc}a&b\\\\\\end{tabular}\\end{table}',
    '\\end{document}',
  ].join('\n');

  const ieeeReport = runFullPreFlightReport({ sourceText: sampleLatex, officialProfileId: 'ieee-conferences' });
  const ieeeWords = ieeeReport.pillars.mandatory.limitChecks.find((c) => c.id === 'total-words');
  assert.ok(ieeeWords, 'Expected word limit check entry');
  assert.equal(ieeeWords.limit, null, 'IEEE Conferences must NOT fabricate an 8000-word limit');
  assert.equal(ieeeWords.status, 'unverified');
  assert.notEqual(ieeeWords.limit, 8000);
  assert.ok(typeof ieeeReport.passedChecks === 'number' && typeof ieeeReport.totalChecks === 'number');

  const elsReport = runFullPreFlightReport({ sourceText: sampleLatex, officialProfileId: 'elsevier-cas' });
  const elsWords = elsReport.pillars.mandatory.limitChecks.find((c) => c.id === 'total-words');
  assert.ok(elsWords, 'Expected word limit check entry for Elsevier CAS');
  assert.equal(elsWords.limit, null, 'Elsevier CAS must NOT fabricate a global word limit');
  assert.notEqual(elsWords.limit, 8000);

  const tech = runPreFlightCheck(DEFAULT_SOURCE, sampleLatex);
  for (const issue of tech.issues || []) {
    const combined = `${issue.title || ''} ${issue.detail || ''}`;
    assert.doesNotMatch(combined, /\\label\{|\\ref\{|\\includegraphics|\\begin\{/, `Technical issue must not leak raw LaTeX: ${combined}`);
  }
});

test('style rules: sanitizeStyleVariantText repairs ext%/\\text{%} artifacts and strips null/nullnull', () => {
  assert.equal(sanitizeStyleVariantText('Efficiency increased by 18ext% in winter.'), 'Efficiency increased by 18\\% in winter.');
  assert.equal(sanitizeStyleVariantText('Peak load fell by 24\\text{%} overall.'), 'Peak load fell by 24\\% overall.');
  assert.equal(sanitizeStyleVariantText('nullnull'), '');
  assert.equal(sanitizeStyleVariantText('null'), '');

  const variants = buildLocalStyleVariants('In order to improve efficiency by 18%, it is important to note that storage helps.');
  assert.ok(variants.concise && variants.plain && variants.academic);
  for (const v of [variants.concise, variants.plain, variants.academic]) {
    assert.doesNotMatch(v, /ext%|\\text\{%\}|nullnull/i);
  }
});

test('submission kit: produces 5 separate standalone statements, excludes reviewers from Cover Letter, and exports clean ZIP', async () => {
  const latex = [
    '\\documentclass{elsarticle}',
    '\\title{Surrogate Optimization of Energy Systems}',
    '\\author{Anna M{\\"u}ller}',
    '\\begin{document}',
    '\\begin{abstract}We compare surrogate models for district heating optimization.\\end{abstract}',
    '\\begin{keyword}surrogate \\sep optimization \\sep energy\\end{keyword}',
    '\\section{Introduction}District heating optimization reduces emissions by 18\\%.',
    '\\end{document}',
  ].join('\n');

  const kit = buildSubmissionKit({
    latex,
    journalName: 'Applied Energy',
    manuscriptType: 'Original Research Article',
    authorName: 'Anna Müller',
    affiliation: 'TU Wien',
    email: 'anna@example.edu',
    suggestedReviewers: [
      { name: 'Prof. Ralph Evins', affiliation: 'University of Victoria', rationale: 'Surrogate expert' },
    ],
  });

  assert.ok(kit.coverLetter && kit.coverLetter.length > 100);
  assert.ok(kit.declarationOfInterests && /Competing|Interests/i.test(kit.declarationOfInterests));
  assert.ok(kit.fundingDataStatement && /Funding|Data Availability/i.test(kit.fundingDataStatement));
  assert.ok(kit.creditStatement && /CRediT|Conceptualization/i.test(kit.creditStatement));
  assert.ok(kit.aiDeclarationStatement && /Generative AI|AI/i.test(kit.aiDeclarationStatement));
  assert.doesNotMatch(kit.coverLetter, /Ralph Evins|Recommended reviewers/i, 'Cover Letter must NEVER auto-insert suggested reviewers');
  assert.doesNotMatch(kit.coverLetter, /\\cite|\\ref|nullnull/i);

  const zipBuf = await exportSubmissionKitZip(kit, { latex, templateId: 'medphys-2021' });
  const zip = await JSZip.loadAsync(zipBuf);
  const names = Object.keys(zip.files);
  for (const required of [
    '02_Cover_Letter.txt',
    '05_Declaration_of_Interests.txt',
    '06_Funding_and_Data_Availability.txt',
    '07_CRediT_Author_Statement.txt',
    '08_AI_Declaration_Statement.txt',
    '01_Title_Page.tex',
    '02_Manuscript_Blinded_LineNumbers.tex',
  ]) {
    assert.ok(names.includes(required), `Submission ZIP must include standalone file ${required}, found: ${names.join(', ')}`);
  }
});

test('services & oauth: OpenAI curated/live models and full reasoning/verbosity/token/temperature settings persist', async () => {
  saveSecret('openai_model', 'gpt-5.4');
  saveSecret('openai_reasoning_effort', 'xhigh');
  saveSecret('openai_verbosity', 'high');
  saveSecret('openai_max_tokens', '32768');
  saveSecret('openai_temperature', '0.4');
  assert.equal(getSecret('openai_model'), 'gpt-5.4');
  assert.equal(getSecret('openai_reasoning_effort'), 'xhigh');
  assert.equal(getSecret('openai_verbosity'), 'high');
  assert.equal(getSecret('openai_max_tokens'), '32768');
  assert.equal(getSecret('openai_temperature'), '0.4');

  const ids = CURATED_OPENAI_MODELS.map((m) => m.id);
  for (const expected of ['gpt-5.4', 'gpt-5.4-pro', 'gpt-5.4-mini', 'o3-pro', 'o3', 'o4-mini', 'gpt-4.1']) {
    assert.ok(ids.includes(expected), `Expected ${expected} in CURATED_OPENAI_MODELS`);
  }

  const prevKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  saveSecret('openai', '');
  try {
    const res = await fetchOpenAiLiveModels({ force: true });
    assert.equal(res.source, 'curated');
    assert.equal(res.connected, false);
    assert.equal(res.currentModel, 'gpt-5.4');
    assert.equal(res.currentEffort, 'xhigh');
    assert.equal(res.currentVerbosity, 'high');
    assert.equal(res.currentMaxTokens, '32768');
    assert.equal(res.currentTemperature, '0.4');
    assert.ok(res.models.length >= 15);
  } finally {
    if (prevKey !== undefined) process.env.OPENAI_API_KEY = prevKey;
  }
});

test('cloud import: Pfade ohne Aufstieg und WebDAV-Liste', () => {
  assert.equal(assertSafeCloudPath('Manuskripte/kapitel.tex'), 'Manuskripte/kapitel.tex');
  assert.throws(() => assertSafeCloudPath('../geheim.tex'), /Ungültiger Cloud-Pfad/);
  assert.throws(() => assertSafeCloudPath('ordner/%2e%2e/geheim.tex'), /Ungültiger Cloud-Pfad/);
  const rows = parseWebDavListing(`<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:">
  <d:response><d:href>/remote.php/dav/files/ada/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
  <d:response><d:href>/remote.php/dav/files/ada/paper.tex</d:href><d:propstat><d:prop><d:getcontentlength>120</d:getcontentlength><d:resourcetype/></d:prop></d:propstat></d:response>
</d:multistatus>`);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].folder, true);
  assert.equal(rows[1].name, 'paper.tex');
  assert.equal(rows[1].folder, false);
  assert.equal(rows[1].size, 120);
});

test('cloud import: Nextcloud-Liste und Import ohne GitHub', async () => {
  const origFetch = globalThis.fetch;
  const tex = '\\documentclass{article}\\begin{document}Hallo Cloud\\end{document}\n';
  saveSecret('nextcloud_url', 'https://cloud.example.test/remote.php/dav/files/ada');
  saveSecret('nextcloud_user', 'ada');
  saveSecret('nextcloud_password', 'app-passwort-test');
  globalThis.fetch = async (url, opts = {}) => {
    const target = String(url);
    if (opts.method === 'PROPFIND') {
      return new Response(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">
        <d:response><d:href>/remote.php/dav/files/ada/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
        <d:response><d:href>/remote.php/dav/files/ada/kapitel.tex</d:href><d:propstat><d:prop><d:getcontentlength>${tex.length}</d:getcontentlength><d:resourcetype/></d:prop></d:propstat></d:response>
      </d:multistatus>`, { status: 207, headers: { 'Content-Type': 'application/xml' } });
    }
    if (target.endsWith('/kapitel.tex')) {
      return new Response(tex, { status: 200 });
    }
    throw new Error('unerwarteter Abruf ' + target);
  };
  try {
    const listed = await listCloudFiles('nextcloud', '');
    assert.equal(listed.entries.length, 1);
    assert.equal(listed.entries[0].path, 'kapitel.tex');
    const imported = await importCloudDocument('nextcloud', { filePath: 'kapitel.tex', name: 'kapitel.tex', syncGithub: true });
    assert.equal(imported.ok, true);
    assert.ok(imported.project);
    assert.equal(imported.github.synced, false);
    assert.match(imported.message, /GitHub/);
    const created = path.resolve(process.cwd(), imported.path);
    fs.rmSync(path.resolve(created, '..', '..'), { recursive: true, force: true });
  } finally {
    globalThis.fetch = origFetch;
    saveSecret('nextcloud_url', '');
    saveSecret('nextcloud_user', '');
    saveSecret('nextcloud_password', '');
  }
});

test('github sync: Bibliographie verdeckt keine eingebundene PDF und große Dateien gelten nicht als Änderung', () => {
  const tex = manuscriptRemoteText('/proj/main.tex', [
    { localPath: '/proj/main.tex', binary: false, remoteContent: '\\includepdf{kapitel.pdf}\n' },
    { localPath: '/proj/refs.bib', binary: false, remoteContent: '@article{ada, title={Cloud}}' },
  ]);
  assert.match(tex, /\\includepdf\{kapitel\.pdf\}/);
  assert.equal(githubPreviewDecision({ tooLarge: true, exists: true, content: '' }, { binary: false, content: 'lokal' }), 'skipped');
  assert.equal(githubPreviewDecision({ exists: true, content: 'gleich' }, { binary: false, content: 'gleich' }), 'same');
  assert.equal(githubPreviewDecision({ incomplete: true, exists: false, content: '' }, { binary: false, content: 'lokal' }), 'changed');
});

test('github sync: Datei-Fingerabdruck ändert sich nach dem Speichern', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-fingerprint-'));
  const file = path.join(tmp, 'main.tex');
  fs.writeFileSync(file, 'alt\n', 'utf8');
  const before = fileFingerprint(file);
  fs.writeFileSync(file, 'neu\n', 'utf8');
  const after = fileFingerprint(file);
  assert.notEqual(before, after);
  assert.equal(fileFingerprint(path.join(tmp, 'fehlt.tex')), '');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('github confirm: newer local save is kept and the remote SHA is remembered', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-confirm-'));
  const file = path.join(tmp, 'main.tex');
  fs.writeFileSync(file, 'alt\n', 'utf8');
  const token = stagePendingGitHubPull(file, [{ localPath: file, text: 'github\n' }], { sha: 'sha-github' });
  fs.writeFileSync(file, 'neu\n', 'utf8');
  const result = confirmGitHubPull(file, token);
  assert.equal(result.deferred, true);
  assert.equal(result.sha, 'sha-github');
  assert.equal(fs.readFileSync(file, 'utf8'), 'neu\n');
  const meta = JSON.parse(fs.readFileSync(path.join(projectDir(file), '.manuscript', 'github.json'), 'utf8'));
  assert.equal(meta.headSha, 'sha-github');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(projectDir(file), { recursive: true, force: true });
});

test('github confirm: unchanged disk receives the staged GitHub copy', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-apply-'));
  const file = path.join(tmp, 'main.tex');
  fs.writeFileSync(file, 'alt\n', 'utf8');
  const token = stagePendingGitHubPull(file, [{ localPath: file, text: 'github\n' }], { sha: 'sha-applied' });
  const result = confirmGitHubPull(file, token);
  assert.equal(result.deferred, false);
  assert.equal(result.changed, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'github\n');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(projectDir(file), { recursive: true, force: true });
});

test('github confirm: only unchanged files receive the GitHub copy', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-partial-'));
  const tex = path.join(tmp, 'main.tex');
  const bib = path.join(tmp, 'refs.bib');
  fs.writeFileSync(tex, 'alt-tex\n', 'utf8');
  fs.writeFileSync(bib, 'alt-bib\n', 'utf8');
  const token = stagePendingGitHubPull(tex, [
    { localPath: tex, text: 'github-tex\n' },
    { localPath: bib, text: 'github-bib\n' },
  ], { sha: 'sha-partial' });
  fs.writeFileSync(tex, 'neu-tex\n', 'utf8');
  const result = confirmGitHubPull(tex, token);
  assert.equal(result.deferred, false);
  assert.equal(result.changed, true);
  assert.equal(result.skipped, 1);
  assert.equal(fs.readFileSync(tex, 'utf8'), 'neu-tex\n');
  assert.equal(fs.readFileSync(bib, 'utf8'), 'github-bib\n');
  const meta = JSON.parse(fs.readFileSync(path.join(projectDir(tex), '.manuscript', 'github.json'), 'utf8'));
  assert.equal(meta.headSha, 'sha-partial');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(projectDir(tex), { recursive: true, force: true });
});

test('new project dialog can import from connected clouds', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'manuscript_shell_dialogs.mjs'), 'utf8');
  const css = fs.readFileSync(path.join(process.cwd(), 'manuscript_shell.css'), 'utf8');
  assert.match(src, /createCloudImportPanel/);
  assert.match(src, /Aus der Cloud holen/);
  assert.match(src, /\/cloud\/import/);
  assert.match(src, /includeGdrive:true/);
  assert.match(src, /nextcloud/);
  assert.match(src, /dropbox/);
  assert.match(src, /onedrive/);
  assert.match(css, /#project-dialog\[open\]/);
  assert.doesNotMatch(css, /#project-dialog\{[^}]*\bdisplay\s*:\s*flex/);
});

test('github sync: große Dateien ohne Inhalt gelten als unvollständig', () => {
  const blob = { content: Buffer.from('Hallo Manuskript').toString('base64') };
  const loaded = githubFilePayload({ encoding: 'none', size: 2_000_000, content: '' }, blob);
  assert.equal(loaded.incomplete, false);
  assert.equal(loaded.content, 'Hallo Manuskript');
  const missing = githubFilePayload({ encoding: 'none', size: 2_000_000, content: '' }, null);
  assert.equal(missing.incomplete, true);
  assert.equal(missing.content, '');
});

test('cloud import: Leerzeichen, Bibliographie und Dropbox-Umlaute', async () => {
  assert.equal(safeCloudFileName('Mein Paper 2026.pdf', 'original.pdf'), 'Mein_Paper_2026.pdf');
  assert.equal(dropboxApiArg({ path: '/Ordner/Übersicht.tex' }).includes('\\u00dc'), true);
  assert.equal(/[^\u0000-\u007f]/.test(dropboxApiArg({ path: '/Ordner/Übersicht.tex' })), false);

  const origFetch = globalThis.fetch;
  saveSecret('nextcloud_url', 'https://cloud.example.test/remote.php/dav/files/ada/Meine%20Dateien');
  saveSecret('nextcloud_user', 'ada');
  saveSecret('nextcloud_password', 'app-passwort-test');
  const bib = '@article{ada, title={Cloud}}\n';
  globalThis.fetch = async (url, opts = {}) => {
    const target = String(url);
    if (opts.method === 'PROPFIND') {
      return new Response(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">
        <d:response><d:href>/remote.php/dav/files/ada/Meine%20Dateien/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
        <d:response><d:href>/remote.php/dav/files/ada/Meine%20Dateien/literatur.bib</d:href><d:propstat><d:prop><d:getcontentlength>${bib.length}</d:getcontentlength><d:resourcetype/></d:prop></d:propstat></d:response>
      </d:multistatus>`, { status: 207 });
    }
    if (target.endsWith('/literatur.bib')) return new Response(bib, { status: 200 });
    throw new Error('unerwarteter Abruf ' + target);
  };
  try {
    const listed = await listCloudFiles('nextcloud', '');
    assert.equal(listed.entries.length, 1);
    assert.equal(listed.entries[0].path, 'literatur.bib');
    const imported = await importCloudDocument('nextcloud', { filePath: 'literatur.bib', name: 'literatur.bib' });
    assert.equal(imported.ok, true);
    const tex = fs.readFileSync(path.resolve(process.cwd(), imported.path), 'utf8');
    assert.match(tex, /\\addbibresource\{literatur\.bib\}/);
    fs.rmSync(path.resolve(process.cwd(), imported.path, '..', '..'), { recursive: true, force: true });
  } finally {
    globalThis.fetch = origFetch;
    saveSecret('nextcloud_url', '');
    saveSecret('nextcloud_user', '');
    saveSecret('nextcloud_password', '');
  }
});

test('Startseite: gebautes dist, nie Vite-Quell-index (weiße Seite)', () => {
  const built = fs.readFileSync(path.join('starting-page', 'dist', 'index.html'), 'utf8');
  assert.match(built, /\/start\/assets\/index-[^"]+\.js/);
  assert.doesNotMatch(built, /\/src\/main\.tsx/);
  const server = fs.readFileSync('server.js', 'utf8');
  assert.match(server, /Vite-Quell-index\.html hat nur leeres #root/);
  assert.match(server, /return res\.redirect\(302, '\/editor'\)/);
});










