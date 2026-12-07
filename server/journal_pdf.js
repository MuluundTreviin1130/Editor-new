import fs from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';

const assetExtension = /\.(tex|bib|cls|sty|bst|def|clo|cfg|fd|bbx|cbx|lbx|png|jpe?g|pdf|eps|svg|tiff?|otf|ttf|rtx|lco|csv)$/i;

async function copyLatexAssets(from, to, { skip = [], keepProjectBibliography = false } = {}) {
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || skip.includes(entry.name)) continue;
    const source = path.join(from, entry.name);
    const destination = path.join(to, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'manuscript_projects', 'compiled', 'layout-preview', 'revisions'].includes(entry.name)) continue;
      await copyLatexAssets(source, destination, { keepProjectBibliography });
    } else if (entry.isFile() && assetExtension.test(entry.name)) {
      await fs.mkdir(to, { recursive: true });
      try {
        await fs.copyFile(source, destination, constants.COPYFILE_EXCL);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if (keepProjectBibliography && /\.bib$/i.test(entry.name)) continue;
        const [existing, incoming] = await Promise.all([fs.readFile(destination), fs.readFile(source)]);
        if (!existing.equals(incoming)) {
          throw new Error('Zwei unterschiedliche LaTeX-Dateien haben denselben Zielpfad: ' + entry.name);
        }
      }
    }
  }
}

export async function runJournalLatex({ text, sourcePath, templateDir, entryDir, output, engine, execCompiler, hasBibtex, hasBiber }) {
  const parent = path.dirname(output);
  await fs.mkdir(parent, { recursive: true });
  const stage = await fs.mkdtemp(path.join(parent, '.latex-'));
  const logs = [];
  try {
    const sourceDir = path.dirname(sourcePath);
    await copyLatexAssets(sourceDir, stage, { skip: [path.basename(sourcePath)] });
    const workingDir = entryDir ? path.join(stage, entryDir) : stage;
    if (workingDir !== stage) {
      await fs.mkdir(workingDir, { recursive: true });
      await copyLatexAssets(sourceDir, workingDir, { skip: [path.basename(sourcePath)] });
    }
    if (templateDir) await copyLatexAssets(templateDir, stage, { keepProjectBibliography: true });
    await fs.writeFile(path.join(workingDir, 'manuscript.tex'), text, 'utf8');

    const latexInputs = templateDir ? ['.', stage.replaceAll('\\', '/') + '//', ''].join(path.delimiter) : undefined;
    const env = {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      WINDIR: process.env.WINDIR,
      USERPROFILE: process.env.USERPROFILE,
      LOCALAPPDATA: process.env.LOCALAPPDATA,
      APPDATA: process.env.APPDATA,
      HOME: process.env.HOME,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      SOURCE_DATE_EPOCH: process.env.SOURCE_DATE_EPOCH,
      FORCE_SOURCE_DATE: process.env.FORCE_SOURCE_DATE,
      MIKTEX_ENABLEINSTALLER: '0',
      openin_any: 'p',
      openout_any: 'p',
      TEXINPUTS: latexInputs,
      BSTINPUTS: latexInputs,
    };
    const run = async (command, args) => {
      const result = await execCompiler(command, args, workingDir, 180000, env);
      logs.push(result.output);
      if (!result.ok) {
        const lines = result.output.split(/\r?\n/);
        const index = lines.findIndex(line => /^! |^.*\.(?:tex|cls|sty):\d+:|^error:|^I couldn't|^I found no|^Illegal,/i.test(line));
        const first = lines[index]?.trim();
        const problem = /(?:LaTeX|fontspec) Error:\s*$/.test(first || '')
          ? [first, ...lines.slice(index + 1, index + 10).map(line => line.trim()).filter(Boolean).slice(0, 3)].join(' ')
          : first;
        const failure = result.timedOut ? command + ' hat die Zeitgrenze für einen LaTeX-Durchlauf überschritten.' : command + ' konnte das Manuskript nicht setzen.';
        const error = new Error(problem || failure);
        error.log = logs.join('\n\n');
        throw error;
      }
    };
    const version = await execCompiler(engine, ['--version'], workingDir, 45000, env);
    const miktex = /MiKTeX/i.test(version.output);
    const args = [
      ...(miktex ? ['--disable-write18', '--disable-installer'] : ['-no-shell-escape']),
      '-interaction=nonstopmode', '-halt-on-error', '-file-line-error', '-recorder', 'manuscript.tex',
    ];
    // Tectonic is deliberately not substituted for publisher-selected pdfLaTeX.
    await run(engine, args);
    const aux = await fs.readFile(path.join(workingDir, 'manuscript.aux'), 'utf8').catch(() => '');
    const bcf = await fs.stat(path.join(workingDir, 'manuscript.bcf')).catch(() => null);
    if (bcf?.isFile()) {
      if (!hasBiber) throw new Error('Für diese Vorlage ist Biber erforderlich.');
      await run('biber', ['manuscript']);
    } else if (/\\bibliography\s*\{/.test(text.replace(/^\s*%.*$/gm, '')) && /\\bibdata\{/.test(aux) && /\\citation\{/.test(aux)) {
      if (!hasBibtex) throw new Error('Für diese Vorlage ist BibTeX erforderlich.');
      await run('bibtex', [...(miktex ? ['--disable-installer'] : []), 'manuscript']);
    }
    await run(engine, args);
    await run(engine, args);
    const logPath = path.join(workingDir, 'manuscript.log');
    let finalLog = await fs.readFile(logPath, 'utf8');
    for (let extraPass = 0; extraPass < 2 && /Label\(s\) may have changed/i.test(finalLog); extraPass++) {
      await run(engine, args);
      finalLog = await fs.readFile(logPath, 'utf8');
    }
    const unresolved = finalLog.split(/\r?\n/).find(line => /There were undefined (references|citations)|Citation .* undefined|Label\(s\) may have changed/i.test(line));

    const pdf = path.join(workingDir, 'manuscript.pdf');
    const bytes = await fs.readFile(pdf);
    if (bytes.subarray(0, 5).toString() !== '%PDF-') throw new Error('LaTeX hat kein gültiges PDF erzeugt.');
    await fs.rename(pdf, output);
    const overfullBoxes = [...finalLog.matchAll(/^Overfull \\[hv]box/gm)].length;
    return { log: logs.join('\n\n'), overfullBoxes, unresolved: unresolved?.trim() || '' };
  } finally {
    await fs.rm(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(error => {
      console.warn('LaTeX-Arbeitsverzeichnis konnte nicht entfernt werden: ' + error.message);
    });
  }
}
