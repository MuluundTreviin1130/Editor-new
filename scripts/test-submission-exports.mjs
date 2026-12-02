import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { listTemplates, createTemplatePreview } from '../server/templates.js';
import { exportSubmission } from '../server/journal_submission.js';
import { journalCatalogForRelease, submissionTestFingerprint } from '../server/journal_catalog.js';

const fingerprint = await submissionTestFingerprint();
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'editor-submission-exports-'));
const input = path.join(root, 'input');
await fs.mkdir(input);
const sourcePath = path.join(input, 'main.tex');
const manuscript = String.raw`\documentclass{article}
\usepackage{graphicx}
\title{Editorial export verification}
\author{Ada Example}
\begin{document}
\maketitle
\begin{abstract}A test for the editorial package.\end{abstract}
\section{Introduction}
The input has a citation~\cite{sample}.
\bibliography{references}
\end{document}
`;
const authorDetails = String.raw`\affiliation{organization={Synthetic Institute},city={Vienna},country={Austria}}
\email{ada@example.test}`;
await fs.writeFile(sourcePath, manuscript);
await fs.writeFile(path.join(input,'references.bib'), '@article{sample,author={A. Example},title={Test reference}, journal={Test journal}, year={2025}, volume={1}, pages={1--2}}\n');
await fs.writeFile(path.join(input,'main.tex.review.json'), '{"notes":[{"text":"Private synthetic review note"}]}');
await fs.writeFile(path.join(input,'diagram.eps'), '%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 200 200\nnewpath 0 0 moveto 200 200 lineto stroke\nshowpage\n');

const selected = process.argv.slice(2);
const intended = new Set(selected.length ? selected : journalCatalogForRelease().map(item => item.id));
const variants = listTemplates(sourcePath).templates.filter(item => item.sourceUrl && item.installed && intended.has(item.id));
const installed = new Set(variants.map(item => item.id));
const missing = [...intended].filter(id => !installed.has(id));
if (missing.length) throw new Error('Die Testprofile fehlen im installierten Vorlagenkatalog: ' + missing.join(', '));
const review = new Set(['acl-pdflatex','acl-lualatex','icml-2026-original','colt-2026-original','uai-2026-original']);
const results = [];
let cursor = 0;
await Promise.all(Array.from({length:2}, async () => {
  while (cursor < variants.length) {
    const {id, checksum: packageSha256} = variants[cursor++];
    try {
      let inputText = manuscript;
      if (['vldb-original','oup-original','acs-achemso-original','aastex-702-original'].includes(id)) {
        inputText = inputText.replace('\\author{Ada Example}', '\\author{Ada Example}\n' + authorDetails);
      }
      if (id === 'plos-one-submission') {
        inputText = inputText.replace('\\bibliography', '\\begin{figure}\\includegraphics{diagram.eps}\\caption{Test figure.}\\end{figure}\n\\bibliography');
      }
      let {text} = createTemplatePreview(sourcePath, inputText, id);
      if (id === 'mdpi') text = text.replace(/\\documentclass\[journal,/, '\\documentclass[energies,');
      if (id === 'oup-original') text = text.replace('\\journaltitle{}','\\journaltitle{Synthetic Journal}');
      if (review.has(id)) {
        const identifying = text.replace('\\end{document}', '\\section*{Acknowledgments}\nThank Ada Example.\n\\end{document}');
        await assert.rejects(exportSubmission(sourcePath, identifying), /Danksagung/);
      }
      const result = await exportSubmission(sourcePath, text);
      if (review.has(id)) {
        assert.equal(result.type,'application/pdf');
        assert.equal(result.buffer.subarray(0,4).toString(),'%PDF');
      } else {
        const zip = await JSZip.loadAsync(result.buffer);
        const archivedText = await zip.file('manuscript.tex').async('string');
        assert.ok(zip.file('manuscript.pdf') && zip.file('references.bib'));
        assert.ok(!Object.keys(zip.files).some(name => name.endsWith('.review.json')));
        if (id === 'plos-one-submission') {
          assert.ok(zip.file('Fig1.eps'));
          assert.doesNotMatch(archivedText, /includegraphics\{diagram/);
        }
        if (id === 'mdpi') assert.ok(zip.file('Definitions/mdpi.cls') && zip.file('Definitions/mdpi.bst'));
        if (id.startsWith('ieee-')) assert.ok(zip.file('IEEEtran.cls') && zip.file('IEEEtran.bst'));
        if (id === 'aastex-702-original') assert.ok(zip.file('aasjournalv7.1.bst'));
      }
      results.push({id,packageSha256,ok:true,type:result.type});
      console.log('PASS ' + id + ' ' + result.type);
    } catch (error) {
      results.push({id,ok:false,error:error.message});
      console.log('FAIL ' + id + ' ' + error.message);
    }
  }
}));
await fs.writeFile(path.join(root,'results.json'),JSON.stringify({fingerprint, results},null,2));
const passed = results.filter(row => row.ok).length;
console.log(passed + '/' + variants.length + ' export tests passed. ' + root);
if (passed !== variants.length) process.exitCode = 1;
