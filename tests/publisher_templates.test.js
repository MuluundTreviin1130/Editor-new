import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { officialPublisherPdfPath } from '../server/native_latex.js';
import { OFFICIAL_TEMPLATE_BRANCH, OFFICIAL_TEMPLATE_PREFIX, OFFICIAL_TEMPLATE_REPO, officialSiblingPdfName } from '../server/journal_guidelines.js';

test('publisher packages on GitHub main are the template source', () => {
  assert.equal(OFFICIAL_TEMPLATE_REPO, 'MuluundTreviin1130/Editor-new');
  assert.equal(OFFICIAL_TEMPLATE_BRANCH, 'main');
  assert.equal(OFFICIAL_TEMPLATE_PREFIX, 'latex-publisher-packages');
});

test('official sample PDF matches the checksum stored with the GitHub package', async () => {
  const tpl = {
    id: 'springer-lncs',
    label: 'Springer LNCS',
    publisher: 'Springer',
    sourceFile: 'Springer-LNCS/samplepaper.tex',
  };
  const official = officialPublisherPdfPath(tpl);
  assert.ok(official.endsWith(`${path.sep}Springer-LNCS${path.sep}samplepaper.pdf`));
  const bytes = fs.readFileSync(official);
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  const listed = fs.readFileSync('latex-publisher-packages/SHA256SUMS', 'utf8')
    .split('\n')
    .find((line) => line.endsWith('Springer-LNCS/samplepaper.pdf'));
  assert.equal(sha, listed.split(/\s+/)[0]);
  assert.equal(officialSiblingPdfName(['fig1.pdf', 'llncsdoc.pdf', 'samplepaper.tex', 'samplepaper.pdf']), 'samplepaper.pdf');
  assert.equal(officialSiblingPdfName(['figure.pdf', 'readme.pdf']), '');
});

test('publisher sample PDF is the official GitHub file', () => {
  const sample = officialPublisherPdfPath({ sourceFile: 'Springer-LNCS/samplepaper.tex' });
  assert.ok(fs.existsSync(sample));
  assert.equal(path.basename(sample), 'samplepaper.pdf');
});
