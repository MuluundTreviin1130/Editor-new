#!/usr/bin/env node
/**
 * Builds apps/editor-hosted for Grok Build publish (50 MB pack limit).
 *
 * NOT the product build. Desktop/Web product ships latex-publisher-packages
 * via the full repo / Docker image (SHA256SUMS in Dockerfile).
 *
 * Intentional omissions in this preview tree only:
 * - latex-publisher-packages (+ font/image binaries): product keeps them;
 *   this preview uses the built-in PDF path under the pack size limit.
 * - Sample projects, AI Studio dumps, WordNet, translation models.
 *
 * Never copies local secrets (unanchored excludes + recursive scrub).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'apps', 'editor-hosted');
fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });

// Unanchored patterns (no "./") so GNU tar and bsdtar match any directory depth.
const excludes = [
  '--exclude=node_modules',
  '--exclude=.git',
  '--exclude=apps',
  '--exclude=starting-page',
  '--exclude=manuscript_projects',
  '--exclude=public/assets/aistudio',
  '--exclude=latex-publisher-packages',
  '--exclude=manuscript_wordnet',
  '--exclude=manuscript_translation',
  '--exclude=compact_pdf_qa',
  '--exclude=editing-qa-review/Figures',
  '--exclude=manuscript_review_inbox',
  '--exclude=internal',
  '--exclude=.cursor',
  // Secrets / local credentials (aligned with .dockerignore)
  '--exclude=.env',
  '--exclude=.env.*',
  '--exclude=manuscript_keys.json',
  '--exclude=*_keys.json',
  '--exclude=*.pem',
  '--exclude=*.key',
  '--exclude=credentials.json',
  '--exclude=token.json',
  '--exclude=.secrets',
  '--exclude=.manuscript-secrets.enc',
  '--exclude=.manuscript-billing.json',
  '--exclude=.manuscript-secret-key',
  '--exclude=.manuscript-citation-managers.json',
  '--exclude=manuscript_people.json',
  // Heavy binaries not needed for built-in PDF publish
  '--exclude=*.pdf',
  '--exclude=*.docx',
  '--exclude=*.ttf',
  '--exclude=*.otf',
  '--exclude=*.eps',
  '--exclude=*.jpg',
  '--exclude=*.jpeg',
  '--exclude=*.png',
];

const pack = spawnSync('tar', ['-cf', '-', ...excludes, '.'], {
  cwd: root,
  encoding: null,
  maxBuffer: 1024 * 1024 * 200,
});
if (pack.status !== 0) {
  console.error(pack.stderr?.toString() || 'tar pack failed');
  process.exit(pack.status || 1);
}
const unpack = spawnSync('tar', ['-xf', '-', '-C', dest], {
  input: pack.stdout,
  maxBuffer: 1024 * 1024 * 200,
});
if (unpack.status !== 0) {
  console.error(unpack.stderr?.toString() || 'tar unpack failed');
  process.exit(unpack.status || 1);
}

const SECRET_EXACT = new Set([
  '.env',
  'manuscript_keys.json',
  'credentials.json',
  'token.json',
  '.manuscript-secrets.enc',
  '.manuscript-billing.json',
  '.manuscript-secret-key',
  '.manuscript-citation-managers.json',
  'manuscript_people.json',
]);

function isSecretName(name) {
  if (SECRET_EXACT.has(name)) return true;
  if (name === '.secrets') return true;
  if (name.startsWith('.env.')) return true;
  if (name.endsWith('_keys.json')) return true;
  if (name.endsWith('.pem') || name.endsWith('.key')) return true;
  return false;
}

/** Defense in depth: scrub secret-looking files anywhere under dest. */
function scrubSecrets(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (isSecretName(entry.name)) {
      fs.rmSync(full, { recursive: true, force: true });
      continue;
    }
    if (entry.isDirectory()) scrubSecrets(full);
  }
}

scrubSecrets(dest);

fs.mkdirSync(path.join(dest, 'manuscript_projects'), { recursive: true });
fs.mkdirSync(path.join(dest, 'public', 'assets'), { recursive: true });
fs.writeFileSync(
  path.join(dest, 'README.md'),
  [
    '# Hosted Editor (Grok Build preview only)',
    '',
    'Not the Desktop/Web product. Slim tree for Grok Build size limit (built-in PDF).',
    'Product builds must ship `latex-publisher-packages` from the full repo / Docker image.',
    '',
    'Refresh: `node scripts/sync-editor-hosted.mjs`',
    'Publish preview: `project_dir=apps/editor-hosted`',
    '',
  ].join('\n')
);
console.log('synced', dest);
