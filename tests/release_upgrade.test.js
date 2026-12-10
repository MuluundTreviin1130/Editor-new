import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';

import { extractManuscriptNotation, translateNaturalLanguageToBoolean } from '../server/language.js';
import { getDownloadsCatalog, buildDownloadPackageZip } from '../server/downloads.js';
import { buildOAuthStart } from '../server/oauth.js';
import { browserBlocks } from '../server/projection.js';

test('extractManuscriptNotation detects recurring Greek symbols, variables, and subscripts', () => {
  const sample = `
\\section{Model}
The efficiency $\\eta_{\\text{el}}$ depends on temperature $T_{\\text{in}}$ and heat rate $\\dot{Q}_{\\text{th}}$.
We define $\\eta_{\\text{el}} = P_{\\text{el}} / \\dot{Q}_{\\text{th}}$ with $\\alpha = 0.42$.
`;
  const res = extractManuscriptNotation(sample);
  assert.ok(Array.isArray(res.symbols));
  assert.ok(res.symbols.length >= 3, 'should extract subscripted variables and Greek symbols');
  assert.ok(res.symbols.some((s) => /\\eta_/.test(s.symbol)), 'should detect \\eta_{\\text{el}}');
  assert.ok(res.symbols.some((s) => /\\dot\{Q\}_/.test(s.symbol)), 'should detect \\dot{Q}_{\\text{th}}');
});

test('translateNaturalLanguageToBoolean produces a structured Boolean query and German explanation offline', async () => {
  const res = await translateNaturalLanguageToBoolean({
    text: 'Biomasse Kraft-Wärme-Kopplung oder Fernwärme aber nicht Kohle',
    model: '',
  });
  assert.ok(res.booleanQuery && res.booleanQuery.length > 5);
  assert.ok(/AND|OR|NOT/.test(res.booleanQuery));
  assert.ok(typeof res.explanation === 'string' && res.explanation.length > 10);
});

test('downloads catalog and macOS starter ZIP bundle runnable Desktop files without secrets', async () => {
  const catalog = await getDownloadsCatalog();
  assert.equal(catalog.ok, true);
  assert.equal(catalog.desktop.length, 3);
  assert.equal(catalog.mobile.length, 2);

  const pkg = await buildDownloadPackageZip('macos');
  assert.equal(pkg.filename, '4writing-desktop-macos.zip');
  assert.ok(Buffer.isBuffer(pkg.buffer) && pkg.buffer.length > 10000);

  const zip = await JSZip.loadAsync(pkg.buffer);
  const names = Object.keys(zip.files);
  assert.ok(names.some((n) => n.endsWith('/Start-4writing.command')), 'includes macOS launcher');
  assert.ok(names.some((n) => n.endsWith('/electron/main.cjs')), 'includes Electron main');
  assert.ok(names.some((n) => n.endsWith('/server.js')), 'includes embedded server');
  assert.ok(names.some((n) => n.endsWith('/LIESMICH.txt')), 'includes German README');
  assert.ok(!names.some((n) => /manuscript_keys\.json|\.env$/i.test(n)), 'never bundles secret files');
});

test('OAuth start supports Notion, Mendeley, ORCID, and Zenodo callback URLs', () => {
  for (const provider of ['notion', 'mendeley', 'orcid', 'zenodo']) {
    const out = buildOAuthStart(provider, { origin: 'http://127.0.0.1:3000' });
    assert.equal(out.provider, provider);
    assert.ok(out.callbackUrl.endsWith(`/auth/callback/${provider}`));
  }
});

test('Word projection strips raw LaTeX layout commands cleanly', () => {
  const tex = `
\\documentclass{report}
\\begin{document}
\\begin{titlepage}
\\centering
{\\LARGE\\bfseries My Thesis Title\\par}
\\end{titlepage}
\\pagenumbering{arabic}
\\chapter{Introduction}
\\FloatBarrier
This is clean prose with \\textbf{bold} text.
\\end{document}
`;
  const blocks = browserBlocks(tex);
  const displayText = blocks
    .flatMap((b) => (Array.isArray(b.runs) ? b.runs.map((r) => r[2] || '') : [b.text || '']))
    .join('\n');
  assert.ok(!/\\pagenumbering|\\FloatBarrier|\\chapter|\\bfseries|\\LARGE|\\par\b/.test(displayText), `no raw LaTeX artifacts leaked: ${displayText}`);
  assert.ok(displayText.includes('Introduction'));
  assert.ok(displayText.includes('My Thesis Title'));
});
