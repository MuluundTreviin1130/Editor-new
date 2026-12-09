import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { TEMPLATES } from '../server/templates.js';
import {
  parseManuscriptStructure,
  adaptManuscriptForTemplate,
  resolveMdpiJournalOption,
  compileNativeTemplatePdf,
  buildTexChildEnv,
} from '../server/native_latex.js';

test('buildTexChildEnv keeps TeX paths but drops host secrets and sets paranoid open modes', () => {
  const prev = process.env.OPENAI_API_KEY;
  const prevDist = process.env.TEXMFDIST;
  const prevTfm = process.env.TFMFONTS;
  process.env.OPENAI_API_KEY = 'sk-test-should-not-leak';
  process.env.TEXMFDIST = '/usr/share/texlive/texmf-dist';
  process.env.TFMFONTS = '/usr/share/texlive/texmf-dist/fonts/tfm//';
  const env = buildTexChildEnv('/tmp/build:');
  assert.equal(env.openin_any, 'p');
  assert.equal(env.openout_any, 'p');
  assert.equal(env.shell_escape, 'f');
  assert.equal(env.TEXINPUTS, '/tmp/build:');
  assert.equal(env.OPENAI_API_KEY, undefined);
  assert.equal(env.TEXMFDIST, '/usr/share/texlive/texmf-dist');
  assert.equal(env.TFMFONTS, '/usr/share/texlive/texmf-dist/fonts/tfm//');
  assert.ok(env.PATH);
  if (prev === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = prev;
  if (prevDist === undefined) delete process.env.TEXMFDIST;
  else process.env.TEXMFDIST = prevDist;
  if (prevTfm === undefined) delete process.env.TFMFONTS;
  else process.env.TFMFONTS = prevTfm;
});

const MES_PATH = path.resolve(process.cwd(), 'editing-qa-review/main.tex');
const MES_TEX = fs.existsSync(MES_PATH) ? fs.readFileSync(MES_PATH, 'utf8') : '';

test('parseManuscriptStructure extracts real MES frontmatter accurately', { skip: !MES_TEX }, () => {
  const parsed = parseManuscriptStructure(MES_TEX);
  assert.match(parsed.title, /Surrogate-assisted multi-objective optimization/);
  assert.equal(parsed.journal, 'Applied Energy');
  assert.equal(parsed.authors.length, 3);
  assert.equal(parsed.authors[0].name, 'Philipp Groiss');
  assert.equal(parsed.authors[0].isCorresponding, true);
  assert.equal(parsed.authors[0].email, 'philipp.thunshirn@technikum-wien.at');
  assert.equal(parsed.affiliations.length, 2);
  assert.match(parsed.affiliations[0].formatted, /Technikum Wien/);
  assert.match(parsed.affiliations[1].formatted, /INESC TEC/);
  assert.ok(parsed.keywords.length >= 6);
  assert.equal(parsed.bibliography, 'references');
});

test('adaptManuscriptForTemplate generates valid MDPI source with journal option and no duplicate bibstyle', { skip: !MES_TEX }, () => {
  const mdpi = TEMPLATES.find((t) => t.id === 'mdpi');
  const { tex, meta } = adaptManuscriptForTemplate(MES_TEX, mdpi, { journalOption: 'energies' });
  assert.equal(meta.journalOption, 'energies');
  assert.match(tex, /^\\documentclass\[energies,article,submit,pdftex,moreauthors\]\{Definitions\/mdpi\}/);
  assert.doesNotMatch(tex, /\\usepackage(?:\[[^\]]*\])?\{geometry\}/);
  assert.doesNotMatch(tex, /\\bibliographystyle\{/);
  assert.match(tex, /\\externalbibliography\{yes\}/);
  assert.match(tex, /\\Title\{Surrogate-assisted/);
  assert.match(tex, /\\corres\{Correspondence: philipp\.thunshirn@technikum-wien\.at\}/);
  assert.doesNotMatch(tex, /\u00B4/);
});

test('resolveMdpiJournalOption validates MDPI journals and falls back to journal for non-MDPI names', () => {
  const r1 = resolveMdpiJournalOption('energies', 'Applied Energy');
  assert.equal(r1.journalOption, 'energies');
  const r2 = resolveMdpiJournalOption('', 'Applied Energy');
  assert.equal(r2.journalOption, 'journal');
});

test('adaptManuscriptForTemplate adapts MES for IEEE Conference and ACM without package clashes', { skip: !MES_TEX }, () => {
  const ieee = TEMPLATES.find((t) => t.id === 'ieee-conf');
  const ieeeOut = adaptManuscriptForTemplate(MES_TEX, ieee);
  assert.match(ieeeOut.tex, /^\\documentclass\[conference\]\{IEEEtran\}/);
  assert.match(ieeeOut.tex, /\\IEEEauthorblockN\{/);
  assert.match(ieeeOut.tex, /\\begin\{IEEEkeywords\}/);
  assert.match(ieeeOut.tex, /\\bibliographystyle\{IEEEtran\}/);
  assert.doesNotMatch(ieeeOut.tex, /\\usepackage(?:\[[^\]]*\])?\{geometry\}/);

  const acm = TEMPLATES.find((t) => t.id === 'acmart-sigconf');
  const acmOut = adaptManuscriptForTemplate(MES_TEX, acm);
  assert.match(acmOut.tex, /^\\documentclass\[sigconf\]\{acmart\}/);
  assert.doesNotMatch(acmOut.tex, /\\usepackage(?:\[[^\]]*\])?\{amssymb\}/);
  assert.match(acmOut.tex, /\\bibliographystyle\{ACM-Reference-Format\}/);
  assert.ok(acmOut.tex.indexOf('\\begin{abstract}') < acmOut.tex.indexOf('\\maketitle'));
});

test('AASTeX preview labels missing author affiliations', () => {
  const source = String.raw`\documentclass{article}
\title{Test manuscript}
\author{Independent Author}
\begin{document}
Sample text.
\end{document}`;
  for (const id of ['aastex-701', 'aastex-702']) {
    const template = TEMPLATES.find((entry) => entry.id === id);
    const { tex } = adaptManuscriptForTemplate(source, template);
    assert.ok(tex.includes('\\author{Independent Author}\n\\affiliation{Affiliation not provided}'));
  }
});

test('compileNativeTemplatePdf fails strictly on broken LaTeX and removes stale output PDFs', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-fail-test-'));
  const fakePdf = path.join(tmpDir, 'preview.pdf');
  fs.writeFileSync(fakePdf, '%PDF-1.4 STALE OLD PDF');
  const tpl = TEMPLATES.find((t) => t.id === 'article-1col');
  const res = await compileNativeTemplatePdf({
    sourcePath: MES_PATH,
    sourceText: '\\documentclass{article}\\begin{document}\\undefinedcommandxyz\\end{document}',
    template: tpl,
    outPdfPath: fakePdf,
  });
  assert.equal(res.ok, false);
  assert.equal(fs.existsSync(fakePdf), false);
  assert.ok(res.log.length > 50);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
