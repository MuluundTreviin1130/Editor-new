#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'apps', 'editor-hosted');
fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });

const excludes = [
  '--exclude=./node_modules',
  '--exclude=./.git',
  '--exclude=./apps',
  '--exclude=./manuscript_projects',
  '--exclude=./public/assets/aistudio',
  '--exclude=./latex-publisher-packages',
  '--exclude=./manuscript_wordnet',
  '--exclude=./manuscript_translation',
  '--exclude=./compact_pdf_qa',
  '--exclude=./editing-qa-review/Figures',
  '--exclude=./internal',
  '--exclude=./.cursor',
  '--exclude=*.pdf',
  '--exclude=*.docx',
  '--exclude=*.ttf',
  '--exclude=*.otf',
  '--exclude=*.eps',
  '--exclude=*.jpg',
  '--exclude=*.jpeg',
  '--exclude=*.png',
];

const pack = spawnSync('tar', ['-cf', '-', ...excludes, '.'], { cwd: root, encoding: null, maxBuffer: 1024 * 1024 * 200 });
if (pack.status !== 0) {
  console.error(pack.stderr?.toString() || 'tar pack failed');
  process.exit(pack.status || 1);
}
const unpack = spawnSync('tar', ['-xf', '-', '-C', dest], { input: pack.stdout, maxBuffer: 1024 * 1024 * 200 });
if (unpack.status !== 0) {
  console.error(unpack.stderr?.toString() || 'tar unpack failed');
  process.exit(unpack.status || 1);
}
fs.mkdirSync(path.join(dest, 'manuscript_projects'), { recursive: true });
fs.mkdirSync(path.join(dest, 'public', 'assets'), { recursive: true });
fs.writeFileSync(
  path.join(dest, 'README.md'),
  '# Hosted Editor (Grok Build)\n\nSchlanker Deploy-Baum ohne Verlags-PDF-Samples, Nutzer-Projekte und AI-Studio-Asset-Duplikate.\nZum Aktualisieren: `node scripts/sync-editor-hosted.mjs`\nPublish: `project_dir=apps/editor-hosted`.\n'
);
console.log('synced', dest);
