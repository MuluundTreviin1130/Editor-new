import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';
import { ROOT } from '../server/projects.js';
import { assertReviewPdfContent } from '../server/journal_submission.js';
import { composeJournalSource, completeJournalBibliography, assertSubmissionFormat, reviewIdentity, separatePlosFigures } from '../server/journal_source.js';
import { createTemplatePreview, importTemplateBundle, listTemplates } from '../server/templates.js';

const manuscript = String.raw`\documentclass{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath}
\title{A {nested} title}
\author{Ada Example}
\begin{document}
\maketitle
\begin{abstract}
Original abstract with \cite{sample}.
\end{abstract}
A paragraph before the first heading.
\section{Methods}\label{sec:methods}
Equation \(a^2+b^2=c^2\), see Section~\ref{sec:methods}.
\begin{table}
\begin{minipage}{\linewidth}
\caption{Example table}
\end{minipage}
\centering
\label{tab:example}
\begin{tabular}{l}Example\end{tabular}
\end{table}
\bibliographystyle{plain}
\bibliography{references}
\end{document}
`;

test('journal source: publisher layout wins and manuscript text, math, and references are carried over', () => {
  const template = String.raw`\documentclass[10pt,letterpaper]{article}
\usepackage[top=0.85in,left=2.75in,footskip=0.75in]{geometry}
\bibliographystyle{plos2025}
\begin{document}
\section{A sample heading}
Publisher filler.
\end{document}
`;
  const result = composeJournalSource(template, manuscript, 'plos-one');
  assert.match(result, /\\title\{A \{nested\} title\}/);
  assert.match(result, /Original abstract with \\cite\{sample\}/);
  assert.match(result, /A paragraph before the first heading/);
  assert.match(result, /a\^2\+b\^2=c\^2/);
  assert.match(result, /\\nameref\{sec:methods\}/);
  assert.match(result, /\\caption\{Example table\}\\label\{tab:example\}/);
  assert.match(result, /\\linenumbers/);
  assert.match(result, /\\bibliographystyle\{plos2025\}/);
  assert.match(result, /\\bibliography\{references\}/);
  assert.doesNotMatch(result, /Publisher filler|margin=1in|bibliographystyle\{plain\}/);
});

test('journal import: separate ZIP entry points keep same-named assets and their class options', async () => {
  const name = 'variants-' + crypto.randomBytes(6).toString('hex');
  const target = path.join(ROOT, '.manuscript-templates', name);
  const zip = new JSZip();
  zip.file('review/sample.tex', manuscript.replace('\\documentclass{article}', '\\documentclass[11pt]{article}'));
  zip.file('final/sample.tex', manuscript.replace('\\documentclass{article}', '\\documentclass[twocolumn]{article}'));
  zip.file('review/assets/references.bib', 'review bibliography');
  zip.file('final/assets/references.bib', 'final bibliography');
  const base64 = await zip.generateAsync({type:'base64'});
  const sourcePath = path.join(ROOT, 'editing-qa-review', 'main.tex');
  try {
    const imported = await importTemplateBundle(sourcePath, {filename:name + '.zip',base64});
    assert.equal(imported.variants.length, 2);
    assert.equal(await fs.readFile(path.join(target,'review','assets','references.bib'),'utf8'), 'review bibliography');
    assert.equal(await fs.readFile(path.join(target,'final','assets','references.bib'),'utf8'), 'final bibliography');
    const final = listTemplates(sourcePath).templates.find(item => item.id === imported.variants[0].id);
    assert.match(final.docclass, /twocolumn/);
    const preview = createTemplatePreview(sourcePath, manuscript, final.id);
    assert.equal(preview.entryDir, 'final');
    assert.match(preview.text, /\\documentclass\[twocolumn\]\{article\}/);
    assert.throws(() => createTemplatePreview(sourcePath, manuscript, 'unknown-template'), /nicht verfügbar/);
  } finally {
    await fs.rm(target, {recursive:true,force:true});
  }
});

test('MDPI uses the publisher metadata fields and preserves manuscript content', () => {
  const template = String.raw`\documentclass[journal,article,submit,moreauthors]{Definitions/mdpi}
\Title{Sample Title}
\Author{Sample Author}
\AuthorNames{Sample Author}
\address{Sample Address}
\corres{sample@example.org}
\abstract{Sample Abstract}
\keyword{Sample Keywords}
\begin{document}
\section{Sample Section}
\end{document}
`;
  const source = manuscript.replace('Original abstract with', 'First paragraph.\n\nOriginal abstract with');
  const result = composeJournalSource(template, source, 'mdpi');
  assert.match(result, /\\documentclass\[journal,article,submit,moreauthors\]\{Definitions\/mdpi\}/);
  assert.match(result, /\\Title\{A \{nested\} title\}/);
  assert.match(result, /\\Author\{Ada Example\}/);
  assert.match(result, /\\abstract\{First paragraph\.\nOriginal abstract with \\cite\{sample\}/);
  assert.match(result, /\\bibliography\{references\}/);
  assert.doesNotMatch(result, /Sample Title|Sample Author|sample@example\.org|Sample Section|bibliographystyle\{plain\}/);
});

test('bibliography completion adds the selected style once', () => {
  for (const [docclassName, expected] of [['IEEEtran','IEEEtran'], ['elsarticle','elsarticle-num'], ['oup-authoring-template','oup-plain']]) {
    const source = manuscript.replace(/\\bibliographystyle\{plain\}\n/, '');
    const completed = completeJournalBibliography(source, {docclassName});
    assert.ok(completed.includes('\\bibliographystyle{' + expected + '}'));
    assert.equal(completeJournalBibliography(completed, {docclassName}), completed);
  }
  const uai = manuscript.replace('\\begin{document}', '\\bibliographystyle{plainnat}\n\\begin{document}');
  const deduplicated = completeJournalBibliography(uai, {docclassName:'uai2026'});
  assert.equal((deduplicated.match(/\\bibliographystyle\s*\{/g) || []).length, 1);
  assert.match(deduplicated, /\\bibliographystyle\{plainnat\}/);
});

test('review PDF preparation blocks identifying sections and records the known author names', () => {
  assert.deepEqual(reviewIdentity(manuscript), ['Ada Example']);
  const source = manuscript.replace('\\section{Methods}', '\\section*{Acknowledgments}\nThank Ada.\n\\section{Methods}');
  assert.throws(() => reviewIdentity(source), /Danksagung/);
});

test('PLOS preparation retains captions and labels while exporting one separate named asset per figure', () => {
  const block = String.raw`\begin{figure}[h]
\includegraphics[width=5cm]{Figures/overview.pdf}
\caption{Overview}\label{fig:overview}
\end{figure}`;
  const prepared = separatePlosFigures(manuscript.replace('\\end{document}', block + '\n\\end{document}'));
  assert.deepEqual(prepared.files, [{ source:'Figures/overview.pdf', label:'Fig1' }]);
  assert.match(prepared.text, /\\caption\{Overview\}\n\\label\{fig:overview\}/);
  assert.doesNotMatch(prepared.text, /includegraphics/);
  assert.throws(() => separatePlosFigures(block.replace('\\includegraphics[width=5cm]{Figures/overview.pdf}', '\\rule{1cm}{1cm}')), /eine einzelne externe Datei/);
});

test('review PDF metadata treats a blank Author field as blank', () => {
  assert.doesNotThrow(() => assertReviewPdfContent('Synthetic abstract', 'Author:\t \r\nCreator: LaTeX\r\n', ['Ada Example']));
  assert.doesNotThrow(() => assertReviewPdfContent('Synthetic abstract', 'Author: Anonymous Authors\nCreator: LaTeX', ['Ada Example']));
  assert.throws(() => assertReviewPdfContent('Synthetic abstract', 'Author: Ada Example\nCreator: LaTeX'), /Autorendaten/);
  assert.throws(() => assertReviewPdfContent('Thank Ada\n Example.', 'Author: \nCreator: LaTeX', ['Ada Example']), /Autorendaten/);
});

test('submission format rejects changed class options and non-portable asset paths', () => {
  const template = {id:'sample-publisher', docclass:'\\documentclass[11pt,twocolumn]{article}'};
  const source = manuscript.replace('\\documentclass{article}', '\\documentclass[twocolumn,11pt]{article}');
  assert.doesNotThrow(() => assertSubmissionFormat(source, template));
  assert.throws(() => assertSubmissionFormat(source.replace('twocolumn','onecolumn'), template), /Klassenoptionen/);
  const external = source.replace('\\begin{document}', '\\graphicspath{{../Figures/}}\n\\begin{document}');
  assert.throws(() => assertSubmissionFormat(external, template), /Dateipfad/);
});
