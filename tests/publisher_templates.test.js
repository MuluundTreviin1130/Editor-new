import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compileProjectPdf } from '../server/projects.js';
import { officialPublisherPdfPath } from '../server/native_latex.js';
import { OFFICIAL_TEMPLATE_BRANCH, OFFICIAL_TEMPLATE_PREFIX, OFFICIAL_TEMPLATE_REPO } from '../server/journal_guidelines.js';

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

  const out = path.join(os.tmpdir(), `publisher-sample-${process.pid}.pdf`);
  try {
    const result = await compileProjectPdf(path.join(os.tmpdir(), `missing-${process.pid}.tex`), {
      sourceText: '\\documentclass{article}\n\\begin{document}\nNicht die Verlagsdatei.\n\\end{document}\n',
      template: tpl.id,
      templateObj: tpl,
      outPdfPath: out,
      preferOfficialSample: true,
    });
    assert.equal(result.ok, true);
    assert.equal(result.engine, 'publisher-pdf');
    assert.equal(result.byteExact, true);
    assert.equal(result.sha256, sha);
    assert.deepEqual(fs.readFileSync(out), bytes);
  } finally {
    fs.rmSync(out, { force: true });
  }
});
