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
} from '../server/references.js';
import {
  buildStandalonePdfHtml,
  resolveTemplateProfile,
  scanHtmlForLatexLeaks,
  validateLatexSource,
  compileBuiltInPdf,
  closePdfBrowser,
} from '../server/pdf_compiler.js';
import {
  buildLiteratureLinks,
  buildWebEngineLinks,
  adaptSynonymToGrammar,
  sendWebhookNotification,
  loadDotEnv,
  getSecret,
  saveSecret,
  parseArxivAtom,
} from '../server/services.js';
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
} from '../server/language.js';
import {
  buildOAuthStart,
  handleOAuthCallback,
  resolvePublicAppUrl,
  buildConnectionsSummary,
} from '../server/oauth.js';
import {
  TEMPLATES,
  detectDocumentColumns,
  setDocumentColumns,
  listDocumentFloats,
  setFloatSpan,
  listTemplates,
  importTemplateBundle,
  createProjectFromTemplate,
} from '../server/templates.js';
import {
  applyRuleSet,
  deduplicateIssues,
  findLongSentences,
  findHardSentences,
  splitSentenceGrammatically,
  buildLocalStyleVariants,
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
  sanitizeSlug,
  validateServiceUrl,
  verifyPasscode,
} from '../server/security.js';
import {
  exportProjectZip,
  DEFAULT_SOURCE,
  PROJECTS_ROOT,
  ROOT,
} from '../server/projects.js';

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

test('services: buildLiteratureLinks generates Google Scholar, Patents, Books, and OpenAlex URLs', () => {
  const links = buildLiteratureLinks('district heating storage');
  assert.equal(links.length, 4);
  assert.equal(links[0].label, 'Google Scholar');
  assert.match(links[0].url, /scholar\.google\.com\/scholar\?q=district%20heating%20storage/);
  assert.equal(links[1].label, 'Google Patents');
  assert.match(links[1].url, /patents\.google\.com\/\?q=district%20heating%20storage/);
  assert.equal(links[2].label, 'Google Books');
  assert.match(links[2].url, /google\.com\/search\?tbm=bks&q=district%20heating%20storage/);
  assert.equal(links[3].label, 'OpenAlex Web');
  assert.match(links[3].url, /openalex\.org\/works\?search=district%20heating%20storage/);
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
  assert.match(els2.text, /\\documentclass\[5p,12pt,times,numbers\]\{elsarticle\}/);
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
  for (const pub of ['Elsevier', 'IEEE', 'Springer Nature', 'Nature Portfolio', 'ACM', 'MDPI', 'Wiley', 'APS (Physical Review)', 'ACS (Chemistry)']) {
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
  fs.rmSync(tplDir, { recursive: true, force: true });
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
  assert.match(ieeeHtml, /IEEE TRANSACTIONS/);
  assert.match(ieeeHtml, /<em>Abstract<\/em>—/);

  const natureHtml = buildStandalonePdfHtml(DEFAULT_SOURCE, sourceText, { template: 'nature-2col', citations, references });
  assert.match(natureHtml, /class="pdf-sheet tpl-nature cols-2"/);
  assert.match(natureHtml, /tpl-masthead-nature/);
  assert.match(natureHtml, /#9a1b2f/);

  assert.equal(resolveTemplateProfile(sourceText, 'mdpi').family, 'mdpi');
  assert.equal(resolveTemplateProfile(sourceText, 'revtex-reprint').sectionNumberStyle, 'roman');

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

test('services: buildWebEngineLinks provides major search engines with encoded queries', () => {
  const links = buildWebEngineLinks('district heating vienna', 'de');
  const ids = links.map((l) => l.id);
  for (const id of ['google', 'duckduckgo', 'bing', 'brave', 'ecosia', 'startpage', 'wikipedia', 'scholar']) {
    assert.ok(ids.includes(id), `Expected search engine link for ${id}`);
  }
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





