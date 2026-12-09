import {createTemplateFixture} from '../server/template_fixture.js';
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
const {source}=await createTemplateFixture(fixture);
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
      const images=result.ok && input.name==='fixture'?execFileSync('pdfimages',['-list',pdf],{encoding:'utf8'}):'';
      const normalized = words.normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
      const bbl=await fs.readFile(path.join(dir,'preview.bbl'),'utf8').catch(()=>'');
      const referenceKeys=['probe','archive'].every(key=>bbl.includes('{'+key+'}'));
      const contents = input.name === 'fixture' ? {
        equation: /x\s*=\s*42/.test(normalized), table: normalized.includes('alpha'),
        image: /\bimage\s+37\s+19\b/.test(images), figureCaption: normalized.includes('calibration diagram'), references: referenceKeys && /probe/i.test(words) && /archive/i.test(words),
        resolvedCitations: !/\[\s*\?|\?\?/.test(normalized),
      } : { renderedText: words.trim().length > 100 };
      results.push({ input: input.name, template: template.id, engine: result.engine, pages: result.ok ? Number(execFileSync('pdfinfo',[pdf],{encoding:'utf8'}).match(/^Pages:\s*(\d+)/m)?.[1]) : 0, pdf: Boolean(result.ok && words), contents, loadedClass: result.loadedClassPath, bibliographyStyle: result.loadedBstPath, warnings: result.bibliographyWarnings || [], error: result.errorSummary });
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
