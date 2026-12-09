import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'mobile-dist');

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'writing'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'public'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'starting-page'), { recursive: true });

// Copy static landing and public PWA assets
copyRecursive(path.join(ROOT, 'starting-page'), path.join(OUT, 'starting-page'));
copyRecursive(path.join(ROOT, 'public'), path.join(OUT, 'public'));

// Copy editor entry as index.html for Capacitor native launch
fs.copyFileSync(path.join(ROOT, 'latex_split.html'), path.join(OUT, 'index.html'));
fs.copyFileSync(path.join(ROOT, 'public', 'manifest.webmanifest'), path.join(OUT, 'manifest.webmanifest'));

// Copy shared frontend modules under writing/
const moduleFiles = fs.readdirSync(ROOT).filter((f) => /^manuscript_.*\.(mjs|css)$/.test(f));
for (const file of moduleFiles) {
  const shortName = file.replace(/^manuscript_/, '');
  fs.copyFileSync(path.join(ROOT, file), path.join(OUT, 'writing', shortName));
}

console.log(`Prepared Capacitor mobile bundle in ${path.relative(ROOT, OUT)} (${moduleFiles.length} shared frontend modules).`);
