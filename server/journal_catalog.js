import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ROOT, DEFAULT_SOURCE } from './projects.js';
import { importTemplateBundle } from './templates.js';

const packages = [
  ['mdpi-publisher', 'MDPI', 'MDPI_template_ACS.zip', 'https://www.mdpi.com/authors/latex', 'f6d5ae546a3d246bd73ee1dbaefc60a8b7398496ef7cfc8e10b7cc83d26067b7', [
    { id: 'mdpi', label: 'MDPI · Artikel (numerische Zitate)', file: 'template.tex', adapter: 'mdpi', replaces: ['mdpi'], requiredAssets: ['Definitions/logo-mdpi-eps-converted-to.pdf', 'Definitions/logo-updates-eps-converted-to.pdf'] },
  ]],
  ['plos-one-publisher', 'PLOS', 'PLOS-ONE.zip', 'https://journals.plos.org/plosone/s/latex', 'ea3a8a0fdbac77f95de47639541b09ef1583e059ace6783367490af9fa0b9a60', [
    { id: 'plos-one-submission', label: 'PLOS ONE · Einreichung', file: 'plos_latex_template.tex', adapter: 'plos-one', replaces: ['plos'] },
  ]],
  ['ieee-publisher', 'IEEE', 'IEEEtran.zip', 'https://ctan.org/pkg/ieeetran', 'e0cd4f5afbd42c8076092280e72b3e0a5111efe501d35de9f715cfb8da313cb4', [
    { id: 'ieee-journal-original', label: 'IEEE · Transactions / Journal', file: 'IEEEtran/bare_jrnl.tex', replaces: ['ieee-journal'] },
    { id: 'ieee-conference-original', label: 'IEEE · Konferenz', file: 'IEEEtran/bare_conf.tex', replaces: ['ieee-conf'] },
    { id: 'ieee-journal-compsoc', label: 'IEEE · Computer Society Journal', file: 'IEEEtran/bare_jrnl_compsoc.tex' },
    { id: 'ieee-conference-compsoc', label: 'IEEE · Computer Society Konferenz', file: 'IEEEtran/bare_conf_compsoc.tex' },
  ]],
  ['elsevier-cas-publisher', 'Elsevier', 'els-cas-templates.zip', 'https://ctan.org/pkg/els-cas-templates', '36d97da01c6bbd134f315bff6c3de553735e2550444a6ddd4f869ddc67a20757', [
    { id: 'elsevier-cas-sc-original', label: 'Elsevier · CAS, eine Spalte', file: 'els-cas-templates/cas-sc-template.tex' },
    { id: 'elsevier-cas-dc-original', label: 'Elsevier · CAS, zwei Spalten', file: 'els-cas-templates/cas-dc-template.tex', replaces: ['cas-dc'] },
  ]],
  ['elsevier-article-publisher', 'Elsevier', 'elsarticle.zip', 'https://ctan.org/pkg/elsarticle', 'f25a3e1b006e0f86abb091a02f3afa7c6d60491665c7aa89f70cc5609e14d9dc', [
    { id: 'elsevier-article-numeric', label: 'Elsevier · elsarticle, numerische Zitate', file: 'elsarticle/elsarticle-template-num.tex' },
    { id: 'elsevier-article-harvard', label: 'Elsevier · elsarticle, Autor–Jahr', file: 'elsarticle/elsarticle-template-harv.tex' },
  ]],
  ['revtex-publisher', 'APS / AIP', 'revtex.zip', 'https://ctan.org/pkg/revtex', '5a5ebc9831ae219b2bcf2f8b408dc07a55a9e244af1317f1f25ca187daa40d82', [
    { id: 'aps-revtex-original', label: 'APS · REVTeX', file: 'revtex/sample/aps/apstemplate.tex' },
    { id: 'aip-revtex-original', label: 'AIP · REVTeX', file: 'revtex/sample/aip/aiptemplate.tex' },
  ]],
  ['aas-publisher', 'AAS', 'aastex.zip', 'https://journals.aas.org/aastex-package-for-manuscript-preparation/', '8b76872176f499607d63c477629ffd06b90f1d765b3910e1d2fa02d2306e0ab9', [
    { id: 'aastex-701-original', label: 'AAS · AASTeX 7.0.1', file: 'aastex/aastex701-sample.tex' },
  ]],
  ['aas-publisher-702', 'AAS', 'aastex702.zip', 'https://journals.aas.org/aastex-package-for-manuscript-preparation/', '008ed27b62a3b1689a256a53893df05080cd01b754b206f4833f864cb16fc25f', [
    { id: 'aastex-702-original', label: 'AAS · AASTeX 7.0.2', file: 'sample702.tex', replaces: ['aastex-701-original'], bibstyle: 'aasjournalv7.1' },
  ]],
  ['acs-publisher', 'ACS', 'achemso.zip', 'https://ctan.org/pkg/achemso', '0fd9e883a2ff3f074859be868e3b468935b89e2c7474e3a8b1dd62a220619b45', [
    { id: 'acs-achemso-original', label: 'ACS · achemso', file: 'achemso/achemso-demo.tex' },
  ]],
  ['oup-publisher', 'Oxford University Press', 'oup-authoring-template.zip', 'https://ctan.org/pkg/oup-authoring-template', '025434f53ed3a46b9fd84d50a78c734c309476bc47b1cb7a90c383734df38e97', [
    { id: 'oup-original', label: 'OUP · allgemeine Autorenvorlage', file: 'oup-authoring-template/oup-authoring-template.tex' },
  ]],
  ['acl-publisher', 'ACL', 'acl-style-files.zip', 'https://github.com/acl-org/acl-style-files', 'bead1eec1aa2c4de8596ddcdd5ac22917f38b2c8441b853ff13015c0b0b8b92e', [
    { id: 'acl-pdflatex', label: 'ACL · pdfLaTeX', file: 'acl-style-files-master/acl_latex.tex' },
    { id: 'acl-lualatex', label: 'ACL · LuaLaTeX', file: 'acl-style-files-master/acl_lualatex.tex', engine: 'lualatex' },
  ]],
  ['icml-publisher-2026', 'ICML', 'ICML-2026.zip', 'https://media.icml.cc/Conferences/ICML2026/Styles/icml2026.zip', '8b29290f5828e176debb57ea9cc00252502973d55ea561a2f18a7f0a326bfc6c', [
    { id: 'icml-2026-original', label: 'ICML 2026', file: 'example_paper.tex' },
  ]],
  ['uai-publisher-2026', 'UAI', 'UAI-2026.zip', 'https://www.auai.org/uai2026/public/formatting/uai2026-template.zip', '8a35c4a03672f202d207fcea14c6988ba65e4780fccfc428ab45b0441634ae5a', [
    { id: 'uai-2026-original', label: 'UAI 2026', file: 'uai2026-template/uai2026-template.tex' },
  ]],
  ['colt-publisher-2026', 'COLT', 'COLT-2026.zip', 'https://learningtheory.org/colt2026/colt2026-style.zip', 'e4e93d8bd2ebd681e0c2617f0410200acb92a0dc1c0da66f3c5342608ef47212', [
    { id: 'colt-2026-original', label: 'COLT 2026', file: 'colt2026-sample.tex' },
  ]],
  ['vldb-publisher', 'PVLDB', 'vldb-template.zip', 'https://github.com/vldbproceedings/VLDB-Template', '7f18190838ab3e821d627831ee8543db1680e3e7bdd7b20850df6c0a01febaa1', [
    { id: 'vldb-original', label: 'PVLDB · Manuskript', file: 'VLDB-Template-main/main.tex' },
  ]],
];

export function journalCatalogForRelease() {
  const entries = packages.flatMap(([, , , , checksum, variants]) => variants.map(variant => ({ ...variant, checksum })));
  const superseded = new Set(entries.flatMap(item => (item.replaces || []).filter(id => id !== item.id)));
  return entries.filter(item => !superseded.has(item.id));
}

export async function submissionTestFingerprint() {
  const sources = ['server/journal_catalog.js','server/journal_source.js','server/journal_pdf.js',
    'server/journal_submission.js','server/projects.js','server/templates.js','server.js',
    'scripts/test-submission-exports.mjs'];
  const hash = createHash('sha256');
  for (const file of sources) hash.update(file).update(await fs.readFile(path.join(ROOT,file)));
  return hash.digest('hex');
}

const runConverter = promisify(execFile);

async function preparePublisherAssets(packageDir, variants) {
  for (const relativePath of new Set(variants.flatMap(item => item.requiredAssets || []))) {
    const target = path.join(packageDir, relativePath);
    if (await fs.access(target).then(() => true).catch(() => false)) continue;
    const original = target.replace(/-eps-converted-to\.pdf$/, '.eps');
    await runConverter('epstopdf', ['--outfile=' + target, original], { timeout: 30000 });
  }
}

export async function installJournalPackages(directory) {
  const candidates = directory ? [directory] : [path.join(ROOT, 'LaTeX-Vorlagen', 'Originalpakete'), path.join(ROOT, '..', 'LaTeX-Vorlagen', 'Originalpakete')];
  const root = (await Promise.all(candidates.map(candidate => fs.stat(candidate).then(stat => stat.isDirectory() ? candidate : null).catch(() => null)))).find(Boolean);
  if (!root) return [];
  const results = [];
  for (const [id, publisher, filename, sourceUrl, sha256, variants] of packages) {
    try {
      const bytes = await fs.readFile(path.join(root, filename));
      const packageDir = path.join(ROOT, '.manuscript-templates', id);
      const installedPath = path.join(packageDir, 'template.json');
      const installed = await fs.readFile(installedPath, 'utf8').then(JSON.parse).catch(() => null);
      const checksum = installed?.variants?.[0]?.checksum;
      if (checksum === sha256 && installed.variants.every((item,index) => JSON.stringify(item.requiredAssets || []) === JSON.stringify(variants[index]?.requiredAssets || []))) {
        await preparePublisherAssets(packageDir, variants);
        results.push({filename, variants: installed.variants});
        continue;
      }
      const result = await importTemplateBundle(DEFAULT_SOURCE, {filename, base64: bytes.toString('base64')},
        {id, publisher, sourceUrl, sha256, variants});
      await preparePublisherAssets(packageDir, variants);
      results.push({filename, variants: result.variants});
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Vorlagenpaket ' + filename + ': ' + error.message);
    }
  }
  return results;
}
