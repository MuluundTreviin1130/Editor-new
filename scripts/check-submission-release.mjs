import fs from 'node:fs/promises';
import { DEFAULT_SOURCE } from '../server/projects.js';
import { TEMPLATES, listTemplates } from '../server/templates.js';
import { journalCatalogForRelease, submissionTestFingerprint } from '../server/journal_catalog.js';

const official = journalCatalogForRelease();
const replaced = new Set(official.flatMap(item => item.replaces || []));
const required = [...official, ...TEMPLATES.filter(item => !replaced.has(item.id))];
const installed = new Map(listTemplates(DEFAULT_SOURCE).templates.map(item => [item.id, item]));
const evidenceFile = process.argv[2] || 'submission-verification.json';
const evidence = JSON.parse(await fs.readFile(evidenceFile, 'utf8').catch(error => {
  if (error.code === 'ENOENT') return '{}';
  throw error;
}));
const exportReportFile = process.argv[3] || 'submission-export-results.json';
const report = JSON.parse(await fs.readFile(exportReportFile,'utf8').catch(error => {
  if (error.code === 'ENOENT') return '{}';
  throw error;
}));
const currentBuild = report.fingerprint === await submissionTestFingerprint();
const automated = new Map((report.results || []).map(result => [result.id,result]));
const checks = ['nativePdf','uploadFiles','layoutComparison','realisticManuscript'];
let passed = 0;
for (const item of required) {
  const local = installed.get(item.id);
  const proof = evidence[item.id];
  const issues = [];
  if (!local?.installed) issues.push('Vorlage fehlt vor Ort');
  if (!item.checksum) issues.push('Journalpaket und genaue Einreichungsvariante fehlen');
  const exportResult = automated.get(item.id);
  if (!currentBuild || exportResult?.ok !== true || exportResult.packageSha256 !== item.checksum) {
    issues.push('Aktueller automatisierter Exporttest fehlt');
  }
  if (!proof) issues.push('Prüfnachweis fehlt');
  else {
    if (!proof.venue || !proof.articleType || !proof.phase || !/^https:\/\//.test(proof.authorInstructions || '')) {
      issues.push('Ziel, Artikeltyp, Phase oder offizielle Quelle fehlt');
    }
    if (exportResult?.ok && ((exportResult.type === 'application/pdf') !== (proof.phase === 'anonymous-review'))) {
      issues.push('Einreichungsphase passt nicht zum geprüften Exportmodus');
    }
    if (item.checksum && (proof.packageSha256 !== item.checksum || local?.checksum !== item.checksum)) {
      issues.push('Prüfung und installierte Paketversion stimmen nicht überein');
    }
    const missing = checks.filter(key => proof[key] !== true);
    if (proof.phase === 'anonymous-review' && proof.anonymity !== true) missing.push('anonymity');
    if (missing.length) issues.push('Prüfung offen: ' + missing.join(', '));
  }
  if (!issues.length) passed++;
  console.log(item.id + ' — ' + (issues.join(' · ') || 'geprüft'));
}
console.log(passed + ' von ' + required.length + ' Vorlagen für den Launch freigegeben.');
if (passed !== required.length) process.exitCode = 1;
