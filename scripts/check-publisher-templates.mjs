// Run from the repository root. Results and build logs stay in the chosen directory.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { TEMPLATES } from '../server/templates.js';
import { compileNativeTemplatePdf } from '../server/native_latex.js';

const output = process.argv[2];
if (!output) throw new Error('Usage: node scripts/check-publisher-templates.mjs OUTPUT [manuscript.tex]');
const dest = path.resolve(output);
const fixture = path.join(dest, 'fixture');
await fs.mkdir(fixture, { recursive: true });
const bib = '@inproceedings{probe, author={Ada Probe}, title={Benchmark proceedings}, booktitle={Example Conference}, year={2020}}\n@misc{archive,author={Alex Archive},title={Benchmark archive},year={2021}}';
const text = String.raw`\documentclass{article}
\usepackage{graphicx}
\title{Template validation}\author{Ada Probe}
\begin{document}\maketitle
\begin{abstract}Validation of a common manuscript across output formats.\end{abstract}
\section{Results}Prior work \cite{probe,archive}. Equation \ref{eq:probe}, Table \ref{tab:probe} and Figure \ref{fig:probe} describe the calibration.
\begin{equation}x=42\label{eq:probe}\end{equation}
\begin{table}[htbp]\centering\caption{Calibration measurements}\label{tab:probe}\begin{tabular}{lc}Sample&Value\\Alpha&42\end{tabular}\end{table}
\begin{figure}[htbp]\centering\fbox{\rule{0pt}{8mm}\rule{15mm}{1pt}}\caption{Calibration diagram}\label{fig:probe}\end{figure}
\bibliographystyle{plain}\bibliography{references}\end{document}`;
const source = path.join(fixture, 'main.tex');
await fs.writeFile(source, text);
await fs.writeFile(path.join(fixture, 'references.bib'), bib);
const inputs = [{ name: 'fixture', file: source, templates: TEMPLATES.filter(t=>t.origin!=='imported') }];
if (process.argv[3]) {
  const publishers = new Set();
  inputs.push({ name: 'manuscript', file: path.resolve(process.argv[3]), templates: TEMPLATES.filter(t => {
    if (publishers.has(t.publisher)) return false;
    publishers.add(t.publisher);
    return true;
  }) });
}
const jobs = inputs.flatMap(input => input.templates.map(template => ({ input, template })));
const results = [];
async function worker() {
  while (jobs.length) {
    const { input, template } = jobs.shift();
    const dir = path.join(dest, input.name + '-builds', template.id);
    await fs.mkdir(dir, { recursive: true });
    const pdf = path.join(dir, 'preview.pdf');
    try {
      const result = await compileNativeTemplatePdf({ sourcePath: input.file, sourceText: await fs.readFile(input.file, 'utf8'), template, outPdfPath: pdf });
      const words = result.ok ? execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }) : '';
      const normalized = words.normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
      const bbl=await fs.readFile(path.join(dir,'preview.bbl'),'utf8').catch(()=>'');
      const referenceKeys=['probe','archive'].every(key=>bbl.includes('{'+key+'}'));
      const contents = input.name === 'fixture' ? {
        equation: /x\s*=\s*42/.test(normalized), table: normalized.includes('alpha'),
        figureCaption: normalized.includes('calibration diagram'), references: referenceKeys && /probe/i.test(words) && /archive/i.test(words),
        resolvedCitations: !/\[\s*\?|\?\?/.test(normalized),
      } : { renderedText: words.trim().length > 100 };
      results.push({ input: input.name, template: template.id, engine: result.engine, pdf: Boolean(result.ok && words), contents, loadedClass: result.loadedClassPath, bibliographyStyle: result.loadedBstPath, warnings: result.bibliographyWarnings || [], error: result.errorSummary });
    } catch (error) {
      results.push({ input: input.name, template: template.id, pdf: false, error: error.message });
    }
  }
}
await Promise.all(Array.from({ length: 3 }, worker));
results.sort((a,b) => a.input.localeCompare(b.input) || a.template.localeCompare(b.template));
await fs.writeFile(path.join(dest, 'results.json'), JSON.stringify(results, null, 2));
for (const row of results) console.log([row.input, row.template, row.engine, row.pdf ? 'PDF' : 'failed', row.error || ''].join('\t'));
if (results.some(row => !row.pdf || !Object.values(row.contents || {}).every(Boolean) || row.warnings?.length)) process.exitCode = 1;
