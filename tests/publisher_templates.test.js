import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compileNativeTemplatePdf, injectPdfLatexUnicodeDeclarations, officialClassMatches, officialPublisherPdfPath, sanitizeTexForEngine, stageReferencedGraphics } from '../server/native_latex.js';
import { attachReferencedFigures } from '../server/projects.js';
import { TEMPLATES } from '../server/templates.js';
import { compileProjectPdf } from '../server/projects.js';
import { OFFICIAL_TEMPLATE_BRANCH, OFFICIAL_TEMPLATE_PREFIX, OFFICIAL_TEMPLATE_REPO, officialSiblingPdfName } from '../server/journal_guidelines.js';

test('publisher packages on GitHub main are the template source', () => {
  assert.equal(OFFICIAL_TEMPLATE_REPO, 'MuluundTreviin1130/Editor-new');
  assert.equal(OFFICIAL_TEMPLATE_BRANCH, 'main');
  assert.equal(OFFICIAL_TEMPLATE_PREFIX, 'latex-publisher-packages');
});

test('official sample PDF matches the checksum stored with the GitHub package', async () => {
  const tpl = {
    id: 'springer-lncs',
    label: 'Springer LNCS',
    publisher: 'Springer',
    sourceFile: 'Springer-LNCS/samplepaper.tex',
  };
  const official = officialPublisherPdfPath(tpl);
  assert.ok(official.endsWith(`${path.sep}Springer-LNCS${path.sep}samplepaper.pdf`));
  const bytes = fs.readFileSync(official);
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  const listed = fs.readFileSync('latex-publisher-packages/SHA256SUMS', 'utf8')
    .split('\n')
    .find((line) => line.endsWith('Springer-LNCS/samplepaper.pdf'));
  assert.equal(sha, listed.split(/\s+/)[0]);
  assert.equal(officialSiblingPdfName(['fig1.pdf', 'llncsdoc.pdf', 'samplepaper.tex', 'samplepaper.pdf']), 'samplepaper.pdf');
  assert.equal(officialSiblingPdfName(['figure.pdf', 'readme.pdf']), '');
});

test('publisher sample PDF is the official GitHub file', () => {
  const sample = officialPublisherPdfPath({ sourceFile: 'Springer-LNCS/samplepaper.tex' });
  assert.ok(fs.existsSync(sample));
  assert.equal(path.basename(sample), 'samplepaper.pdf');
});

test('every publisher catalog sourceFile exists in latex-publisher-packages', () => {
  const missing = [];
  for (const tpl of TEMPLATES.filter((t) => t.origin === 'publisher' && t.sourceFile)) {
    const full = path.join('latex-publisher-packages', tpl.sourceFile);
    if (!fs.existsSync(full)) missing.push(`${tpl.id} → ${tpl.sourceFile}`);
  }
  assert.equal(missing.length, 0, missing.join('; '));
  const mdpiCls = path.join('latex-publisher-packages', 'MDPI', 'Definitions', 'mdpi.cls');
  assert.ok(fs.existsSync(mdpiCls), 'MDPI/Definitions/mdpi.cls must exist on disk from GitHub packages');
});

test('officialClassMatches accepts only the publisher class, never a stand-in', () => {
  const mdpi = TEMPLATES.find((t) => t.id === 'mdpi');
  assert.equal(officialClassMatches(mdpi, 'latex-publisher-packages/MDPI/Definitions/mdpi.cls'), true);
  assert.equal(officialClassMatches(mdpi, './Definitions/mdpi.cls'), true);
  assert.equal(officialClassMatches(mdpi, '/usr/share/texlive/texmf-dist/tex/latex/base/article.cls'), false);
  assert.equal(officialClassMatches(mdpi, ''), false);
  const els = TEMPLATES.find((t) => t.id === 'elsarticle-num');
  assert.equal(officialClassMatches(els, 'elsarticle.cls'), true);
  assert.equal(officialClassMatches(els, 'article.cls'), false);
  assert.equal(officialClassMatches(els, 'Definitions/mdpi.cls'), false);
  const plos = TEMPLATES.find((t) => t.id === 'plos-one');
  assert.equal(officialClassMatches(plos, 'article.cls'), true);
  assert.equal(officialClassMatches(plos, 'elsarticle.cls'), false);
});

test('official MDPI GitHub template compiles with Definitions/mdpi.cls, never Chromium', async () => {
  const mdpi = TEMPLATES.find((t) => t.id === 'mdpi');
  const srcPath = path.resolve('latex-publisher-packages/MDPI/template.tex');
  const source = fs.readFileSync(srcPath, 'utf8');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mdpi-official-'));
  const outPdf = path.join(tmp, 'preview.pdf');
  fs.writeFileSync(outPdf, '%PDF-1.4 invented');
  const native = await compileNativeTemplatePdf({
    sourcePath: srcPath,
    sourceText: source,
    template: mdpi,
    outPdfPath: outPdf,
    skipAdaptation: true,
  });
  assert.equal(native.ok, true, native.errorSummary || native.log?.slice(-400));
  assert.equal(native.engine, 'pdflatex');
  assert.match(String(native.loadedClassPath), /mdpi\.cls/i);
  assert.ok(fs.existsSync(outPdf));
  assert.ok(fs.statSync(outPdf).size > 1000);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('pdflatex compile copy maps Unicode ε, publisher class files stay byte-identical', () => {
  const mapped = sanitizeTexForEngine('augmented $ε$-constraint with ρ and Δ', 'pdflatex');
  assert.match(mapped, /\\ensuremath\{\\varepsilon\}/);
  assert.match(mapped, /\\ensuremath\{\\rho\}/);
  assert.match(mapped, /\\ensuremath\{\\Delta\}/);
  assert.doesNotMatch(mapped, /\u03B5/);
  assert.equal(sanitizeTexForEngine('\\varepsilon', 'pdflatex'), '\\varepsilon');
  const italicEpsilon = String.fromCodePoint(0x1D700);
  const italicMapped = sanitizeTexForEngine(`augmented $${italicEpsilon}$-constraint`, 'pdflatex');
  assert.match(italicMapped, /\\ensuremath\{\\varepsilon\}/);
  assert.equal(italicMapped.includes(italicEpsilon), false);
  const urlKept = sanitizeTexForEngine('see \\url{https://example.com/μ-test}', 'pdflatex');
  assert.match(urlKept, /\\url\{https:\/\/example\.com\/μ-test\}/);
  const decls = injectPdfLatexUnicodeDeclarations('\\documentclass{elsarticle}\n\\usepackage[utf8]{inputenc}\n\\begin{document}augmented $ε$\\end{document}');
  assert.match(decls, /DeclareUnicodeCharacter\{03B5\}\{\\ensuremath\{\\varepsilon\}\}/);
  const mdpiClean = injectPdfLatexUnicodeDeclarations('\\documentclass{mdpi}\n\\begin{document}\\Title{Title}\\end{document}');
  assert.doesNotMatch(mdpiClean, /4writing-pdflatex-unicode/);
  const cls = path.join('latex-publisher-packages', 'Elsevier-elsarticle', 'elsarticle.cls');
  const shaListed = fs.readFileSync('latex-publisher-packages/SHA256SUMS', 'utf8')
    .split('\n')
    .find((line) => line.endsWith('Elsevier-elsarticle/elsarticle.cls'));
  assert.ok(shaListed, 'elsarticle.cls must stay in the official GitHub SHA256SUMS');
  const sha = crypto.createHash('sha256').update(fs.readFileSync(cls)).digest('hex');
  assert.equal(sha, shaListed.split(/\s+/)[0]);
});

test('Elsevier elsarticle compiles Unicode ε with official elsarticle.cls, never Chromium', async () => {
  const els = TEMPLATES.find((t) => t.id === 'elsarticle-num');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'els-unicode-'));
  const texPath = path.join(tmp, 'main.tex');
  const outPdf = path.join(tmp, 'preview.pdf');
  const source = [
    '\\documentclass[preprint,12pt,times,numbers]{elsarticle}',
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage{amsmath,amssymb}',
    '\\begin{document}',
    '\\title{Unicode epsilon}',
    '\\author{Test}',
    '\\begin{abstract}Test.\\end{abstract}',
    '\\maketitle',
    'Multi-objective MILP with augmented $ε$-constraint method.',
    '\\end{document}',
    '',
  ].join('\n');
  fs.writeFileSync(texPath, source);
  const result = await compileProjectPdf(texPath, {
    sourceText: source,
    template: 'elsarticle-num',
    templateObj: els,
    outPdfPath: outPdf,
  });
  assert.equal(result.ok, true, result.errorSummary || result.log?.slice(-500));
  assert.notEqual(result.engine, 'built-in-pdf');
  assert.match(String(result.loadedClassPath), /elsarticle\.cls/i);
  assert.ok(officialClassMatches(els, result.loadedClassPath));
  assert.ok(fs.existsSync(outPdf));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('publisher compile never writes a Chromium stand-in PDF', async () => {
  const mdpi = TEMPLATES.find((t) => t.id === 'mdpi');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mdpi-native-'));
  const texPath = path.join(tmp, 'main.tex');
  const outPdf = path.join(tmp, 'preview.pdf');
  const source = fs.readFileSync(path.join('editing-qa-review', 'main.tex'), 'utf8');
  fs.writeFileSync(texPath, source);
  fs.writeFileSync(outPdf, '%PDF-1.4 invented');
  const result = await compileProjectPdf(texPath, {
    sourceText: source,
    template: 'mdpi',
    templateObj: mdpi,
    outPdfPath: outPdf,
    journalOption: 'energies',
  });
  assert.notEqual(result.engine, 'built-in-pdf');
  assert.equal(Boolean(result.nativeFallback), false);
  if (result.ok) {
    assert.match(String(result.loadedClassPath), /mdpi/i);
    assert.ok(fs.existsSync(outPdf));
    const head = fs.readFileSync(outPdf).subarray(0, 8).toString('latin1');
    assert.equal(head.startsWith('%PDF'), true);
  } else {
    assert.equal(fs.existsSync(outPdf), false, 'failed publisher compile must not leave a PDF');
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('new project without Figures/ still stages bundled Vienna MES images for pdflatex', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'figs-stage-'));
  const texPath = path.join(tmp, 'main.tex');
  const buildDir = path.join(tmp, 'build');
  fs.mkdirSync(buildDir);
  const rel = 'Figures/Vienna_MES_paper/methodological_framework_vienna_2040_mes_v3.png';
  const source = [
    '\\documentclass{article}',
    '\\usepackage{graphicx}',
    '\\begin{document}',
    `\\includegraphics[width=\\linewidth]{${rel}}`,
    '\\end{document}',
    '',
  ].join('\n');
  fs.writeFileSync(texPath, source);
  const missing = stageReferencedGraphics(buildDir, texPath, source);
  assert.deepEqual(missing, []);
  assert.ok(fs.existsSync(path.join(buildDir, rel)));
  const attached = attachReferencedFigures(texPath, source);
  assert.ok(attached.includes(rel));
  assert.ok(fs.existsSync(path.join(tmp, rel)));
  fs.rmSync(tmp, { recursive: true, force: true });
});
