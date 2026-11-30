import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';

import {
  extractDoi,
  buildBibKey,
  formatBibtexEntry,
  parseBibEntries,
  parseBibEntriesText,
  importMetadataToBib,
  importRawBibtex,
} from '../server/references.js';
import {
  buildLiteratureLinks,
  sendWebhookNotification,
} from '../server/services.js';
import {
  protectLatexTokens,
  restoreLatexTokens,
  chunkForTranslation,
  extractJson,
} from '../server/language.js';
import {
  detectDocumentColumns,
  setDocumentColumns,
} from '../server/templates.js';
import {
  applyRuleSet,
  findLongSentences,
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

test('services: buildLiteratureLinks generates Google Scholar, Patents, and Books URLs', () => {
  const links = buildLiteratureLinks('district heating storage');
  assert.equal(links.length, 3);
  assert.equal(links[0].label, 'Google Scholar');
  assert.match(links[0].url, /scholar\.google\.com\/scholar\?q=district%20heating%20storage/);
  assert.equal(links[1].label, 'Google Patents');
  assert.match(links[1].url, /patents\.google\.com\/\?q=district%20heating%20storage/);
  assert.equal(links[2].label, 'Google Books');
  assert.match(links[2].url, /google\.com\/search\?tbm=bks&q=district%20heating%20storage/);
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
  assert.match(longHits[0].replacements[0], /\. While /);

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

