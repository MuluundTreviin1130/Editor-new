import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import JSZip from 'jszip';
import { compileJournalPdf, getProjectName, readSourceText } from './projects.js';
import { getAppliedTemplate } from './templates.js';
import { assertSubmissionFormat, reviewIdentity, separatePlosFigures } from './journal_source.js';
import { assertPathWithin, sanitizeSlug } from './security.js';

const run = promisify(execFile);
const reviewTemplates = new Set(['acl-pdflatex', 'acl-lualatex', 'icml-2026-original', 'uai-2026-original', 'colt-2026-original']);

async function assertAnonymousPdf(output, identity) {
  const [text, metadata] = await Promise.all([
    run('pdftotext', ['-layout', output, '-'], {timeout: 15000, maxBuffer: 8 * 1024 * 1024}),
    run('pdfinfo', [output], {timeout: 15000}),
  ]).catch(() => { throw new Error('Für den anonymen PDF-Export werden pdftotext und pdfinfo benötigt.'); });
  assertReviewPdfContent(text.stdout, metadata.stdout, identity);
}

export function assertReviewPdfContent(text, metadata, identity = []) {
  const normalize = value => value.replace(/\s+/g,' ').toLowerCase();
  const rendered = normalize(text);
  const metadataText = normalize(metadata);
  const author = /^Author:[ \t]*([^\r\n]*)/mi.exec(metadata)?.[1]?.trim();
  if ((author && !/^(?:anonymous(?: author(?:s)?)?|anonym)$/i.test(author)) ||
      identity.some(item => rendered.includes(normalize(item)) || metadataText.includes(normalize(item)))) {
    throw new Error('Im Review-PDF wurden Autorendaten gefunden. Prüfe Manuskript und PDF-Metadaten.');
  }
}

async function compareCompiledPages(first, rebuilt, directory) {
  async function render(pdf, name) {
    const folder = path.join(directory, name);
    await fs.mkdir(folder);
    await run('pdftoppm', ['-r', '120', '-png', pdf, path.join(folder, 'page')], {
      timeout: 120000, maxBuffer: 1024 * 1024,
    }).catch(() => { throw new Error('Das PDF konnte für den Layoutvergleich nicht gerendert werden.'); });
    const pages = (await fs.readdir(folder)).filter(file => /^page-\d+\.png$/.test(file)).sort();
    return pages.map(file => path.join(folder, file));
  }
  const [original, recompiled] = await Promise.all([render(first,'original-pages'),render(rebuilt,'rebuilt-pages')]);
  if (!original.length || original.length !== recompiled.length) {
    throw new Error('Der Neuaufbau des ZIP hat eine abweichende Seitenzahl.');
  }
  for (const [index, originalPage] of original.entries()) {
    const [before, after] = await Promise.all([fs.readFile(originalPage),fs.readFile(recompiled[index])]);
    if (!before.equals(after)) {
      throw new Error('Das aus dem ZIP neu gesetzte Layout weicht auf Seite ' + (index + 1) + ' ab.');
    }
  }
}

export async function exportSubmission(sourcePath, overrideText) {
  const source = typeof overrideText === 'string' ? overrideText : readSourceText(sourcePath);
  const applied = getAppliedTemplate(sourcePath, source);
  const template = applied.template;
  if (!template?.sourceUrl || !template.installed) {
    throw new Error('Wähle für den Einreichungsexport ein installiertes Originalpaket.');
  }
  assertSubmissionFormat(applied.text, template);
  if (template.id === 'mdpi') {
    const journal = /^\\documentclass\[\s*([^,\]]+)/m.exec(applied.text)?.[1]?.trim();
    const registry = await fs.readFile(path.join(template.filesDir, 'Definitions','journalnames.tex'), 'utf8');
    const entries = [...registry.matchAll(/^\\DeclareOption\{([^{}]+)\}/gm)];
    const index = entries.findIndex(entry => entry[1] === journal);
    if (index < 0) throw new Error('Das MDPI-Zieljournal steht nicht in der installierten Paketversion.');
    const entry = registry.slice(entries[index].index, entries[index+1]?.index);
    if (!/\\@journaltype\{ACS\}/.test(entry)) throw new Error('Dieses MDPI-Zieljournal benötigt eine andere Zitierstilvariante.');
  }
  if (template.id === 'oup-original' && !/^\\journaltitle\{(?!Journal Title Here\})[^{}\r\n]+\}/m.test(applied.text)) {
    throw new Error('Für den Oxford-Export muss das konkrete Zieljournal im Feld journaltitle stehen.');
  }
  if (template.id === 'vldb-original' &&
      (!/^\\author(?:\[[^\]]*\])?\{\S/m.test(applied.text) || !/^\\affiliation\s*\{/m.test(applied.text))) {
    throw new Error('PVLDB verlangt Namen und Institutionen auf der ersten Seite.');
  }
  const base = sanitizeSlug(getProjectName(sourcePath), 'manuskript');
  const review = reviewTemplates.has(template.id);
  const identity = review ? reviewIdentity(applied.text) : [];
  const prepared = template.id === 'plos-one-submission'
    ? separatePlosFigures(applied.text) : {text: applied.text, files: []};
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'editor-submission-'));
  try {
    const output = path.join(directory, 'first', 'manuscript.pdf');
    const compiled = await compileJournalPdf(sourcePath, {
      ...applied, text: prepared.text, output, collectFiles: !review, extraFiles: prepared.files,
    });
    const buffer = await fs.readFile(output);
    if (review) {
      await assertAnonymousPdf(output, identity);
      return { buffer, filename: base + '-review.pdf', type: 'application/pdf', overfullBoxes: compiled.overfullBoxes };
    }
    const zip = new JSZip();
    for (const [name, data] of compiled.files) zip.file(name, data);
    zip.file('manuscript.tex', prepared.text);
    zip.file('manuscript.pdf', buffer);

    const archive = await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
    const extracted = path.join(directory, 'archive');
    await fs.mkdir(extracted);
    const reopened = await JSZip.loadAsync(archive);
    for (const entry of Object.values(reopened.files)) {
      if (entry.dir || entry.name === 'manuscript.pdf') continue;
      const target = assertPathWithin(extracted, path.join(extracted, entry.name));
      await fs.mkdir(path.dirname(target), {recursive:true});
      await fs.writeFile(target, await entry.async('nodebuffer'));
    }
    const rebuilt = path.join(directory, 'recompiled', 'manuscript.pdf');
    const reopenedSource = path.join(extracted, 'manuscript.tex');
    await compileJournalPdf(reopenedSource, {
      text: await fs.readFile(reopenedSource, 'utf8'), engine: applied.engine,
      localDependencies: false, output: rebuilt,
    });
    await compareCompiledPages(output, rebuilt, directory);
    return { buffer:archive, filename:base + '-einreichung.zip', type:'application/zip', overfullBoxes: compiled.overfullBoxes };
  } finally {
    await fs.rm(directory, {recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
}
