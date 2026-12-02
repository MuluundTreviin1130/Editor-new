import fs from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';

const assetExtension = /\.(tex|bib|cls|sty|bst|def|clo|cfg|fd|bbx|cbx|lbx|png|jpe?g|pdf|eps|svg|tiff?)$/i;

export async function copyLatexAssets(from, to, { skip = [] } = {}) {
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || skip.includes(entry.name)) continue;
    const source = path.join(from, entry.name);
    const destination = path.join(to, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'manuscript_projects', 'compiled', 'layout-preview', 'revisions'].includes(entry.name)) continue;
      await copyLatexAssets(source, destination);
    } else if (entry.isFile() && assetExtension.test(entry.name)) {
      await fs.mkdir(to, { recursive: true });
      try {
        await fs.copyFile(source, destination, constants.COPYFILE_EXCL);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        const [existing, incoming] = await Promise.all([fs.readFile(destination), fs.readFile(source)]);
        if (!existing.equals(incoming)) {
          throw new Error('Zwei unterschiedliche LaTeX-Dateien haben denselben Zielpfad: ' + entry.name);
        }
      }
    }
  }
}

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function findBundleAsset(root, name) {
  const matches = [];
  async function visit(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(file);
      else if (entry.isFile() && path.relative(root, file).split(path.sep).join('/').endsWith('/' + name)) matches.push(file);
    }
  }
  await visit(root);
  if (matches.length > 1) throw new Error('Mehrdeutige Datei für den Einreichungsexport: ' + name);
  return matches[0];
}

async function submissionFiles(stage, workingDir, dependencyDir, bibliographyLog, extraFiles) {
  const result = new Map();
  async function add(file, name) {
    const archiveName = name.split(path.sep).join('/');
    const data = await fs.readFile(file);
    const previous = result.get(archiveName);
    if (previous && !previous.equals(data)) throw new Error('Mehrdeutiger Dateiname im Einreichungsexport: ' + archiveName);
    result.set(archiveName, data);
  }
  const recorder = await fs.readFile(path.join(workingDir, 'manuscript.fls'), 'utf8');
  for (const match of recorder.matchAll(/^INPUT (.+)\r?$/gm)) {
    const file = path.resolve(workingDir, match[1].trim());
    if (!assetExtension.test(file) || path.basename(file) === 'manuscript.pdf') continue;
    if (inside(workingDir, file)) await add(file, path.relative(workingDir, file));
    else if (inside(stage, file) || inside(dependencyDir, file)) await add(file, path.basename(file));
  }
  for (const match of bibliographyLog.matchAll(/^(?:Database file #\d+:|The style file:)\s*(.+\.(?:bib|bst))\s*$/gmi)) {
    const name = match[1].trim().replaceAll('\\', '/');
    if (path.isAbsolute(name) || name.split('/').includes('..')) throw new Error('Die Bibliografie verweist auf einen Pfad außerhalb des Manuskripts.');
    const direct = path.resolve(workingDir, name);
    const candidate = await fs.stat(direct).then(s => s.isFile() ? direct : null).catch(() => null);
    const file = candidate || await findBundleAsset(stage, name);
    if (file) await add(file, name);
    else if (/\.bib$/i.test(name)) throw new Error('Die Bibliografiedatei fehlt im Einreichungsexport: ' + name);
  }
  for (const {source, label} of extraFiles) {
    const ext = path.extname(source);
    const stem = ext ? source.slice(0,-ext.length) : source;
    const candidates = /\.(?:eps|tiff?)$/i.test(ext) ? [source] : ['tif','tiff','eps'].map(suffix => stem + '.' + suffix);
    let found;
    for (const candidate of candidates) {
      const file = path.resolve(workingDir, candidate);
      if (!inside(workingDir, file)) throw new Error('Abbildungsdatei liegt außerhalb des Manuskripts: ' + source);
      const state = await fs.stat(file).catch(() => null);
      if (!state?.isFile()) continue;
      if (state.size > 10_000_000) throw new Error('Die PLOS-ONE-Datei für ' + label + ' ist größer als 10 MB.');
      found = file;
      break;
    }
    if (!found) throw new Error('Für ' + label + ' fehlt die separate TIFF- oder EPS-Datei: ' + source);
    await add(found, label + (/\.eps$/i.test(found) ? '.eps' : '.tif'));
  }
  return result;
}

export async function runJournalLatex({ text, sourcePath, templateDir, entryDir, output, engine, execCompiler, hasBibtex, hasBiber, collectFiles = false, extraFiles = [], localDependencies = true }) {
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
    if (templateDir) await copyLatexAssets(templateDir, stage);
    await fs.writeFile(path.join(workingDir, 'manuscript.tex'), text, 'utf8');

    const dependencyDir = path.resolve('.latex-dependencies');
    const hasLocalDependencies = localDependencies && await fs.stat(dependencyDir).then(stat => stat.isDirectory()).catch(() => false);
    const searchPath = [templateDir ? stage : '', hasLocalDependencies ? dependencyDir : '']
      .filter(Boolean).map(dir => dir.replaceAll('\\', '/') + '//');
    const latexInputs = searchPath.length ? ['.', ...searchPath, ''].join(path.delimiter) : undefined;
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
      openin_any: 'p',
      openout_any: 'p',
      TEXINPUTS: latexInputs,
      BSTINPUTS: latexInputs,
    };
    const run = async (command, args) => {
      const result = await execCompiler(command, args, workingDir, 90000, env);
      logs.push(result.output);
      if (!result.ok) {
        const lines = result.output.split(/\r?\n/);
        const index = lines.findIndex(line => /^! |^.*\.tex:\d+:|^error:|^I couldn't/i.test(line));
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
    const version = await execCompiler(engine, ['--version'], workingDir, 20000, env);
    const miktex = /MiKTeX/i.test(version.output);
    const args = [
      ...(miktex ? ['--disable-write18', '--disable-installer'] : ['-no-shell-escape']),
      '-interaction=nonstopmode', '-halt-on-error', '-file-line-error', '-recorder', 'manuscript.tex',
    ];
    // Tectonic is deliberately not substituted for publisher-selected pdfLaTeX.
    await run(engine, args);
    const aux = await fs.readFile(path.join(workingDir, 'manuscript.aux'), 'utf8').catch(() => '');
    let bibliographyLog = '';
    const bcf = await fs.stat(path.join(workingDir, 'manuscript.bcf')).catch(() => null);
    if (bcf?.isFile()) {
      if (!hasBiber) throw new Error('Für diese Vorlage ist Biber erforderlich.');
      await run('biber', ['manuscript']);
      bibliographyLog = logs.at(-1).replace(/^.*Found BibTeX data source '([^']+)'.*$/gm, (_, file) => 'Database file #1: ' + file);
    } else if (/\\bibliography\s*\{/.test(text.replace(/^\s*%.*$/gm, '')) && /\\bibdata\{/.test(aux) && /\\citation\{/.test(aux)) {
      if (!hasBibtex) throw new Error('Für diese Vorlage ist BibTeX erforderlich.');
      await run('bibtex', ['manuscript']);
      bibliographyLog = logs.at(-1);
    }
    await run(engine, args);
    await run(engine, args);
    const finalLog = await fs.readFile(path.join(workingDir, 'manuscript.log'), 'utf8');
    const unresolved = finalLog.split(/\r?\n/).find(line => /There were undefined (references|citations)|Citation .* undefined|Label\(s\) may have changed/i.test(line));
    if (unresolved) {
      const error = new Error('LaTeX meldet offene Verweise oder Zitate: ' + unresolved.trim());
      error.log = logs.join('\n\n');
      throw error;
    }
    const pdf = path.join(workingDir, 'manuscript.pdf');
    if (!(await fs.stat(pdf)).size) throw new Error('LaTeX hat ein leeres PDF erzeugt.');
    await fs.copyFile(pdf, output);
    const overfullBoxes = [...finalLog.matchAll(/^Overfull \\[hv]box/gm)].length;
    const files = collectFiles ? await submissionFiles(stage, workingDir, dependencyDir, bibliographyLog, extraFiles) : undefined;
    return { log: logs.join('\n\n'), overfullBoxes, files };
  } finally {
    await fs.rm(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(error => {
      console.warn('LaTeX-Arbeitsverzeichnis konnte nicht entfernt werden: ' + error.message);
    });
  }
}
