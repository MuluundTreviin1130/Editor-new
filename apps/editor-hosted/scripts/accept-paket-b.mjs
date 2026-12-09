#!/usr/bin/env node
/**
 * Paket-B Abnahme-Harness gegen eine laufende Editor-Instanz.
 *
 * Usage:
 *   node scripts/accept-paket-b.mjs
 *   APP_URL=http://127.0.0.1:3000 node scripts/accept-paket-b.mjs
 *
 * Exit 0 = automatisierbare Checks grün (Live-Konten können trotzdem offen sein).
 * Exit 2 = Server/App nicht erreichbar oder Kernpfade kaputt.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = String(process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const outPath = path.join(root, 'scripts', 'paket-b-acceptance.json');

const manuscript = String.raw`\section{Introduction}
District heating systems improve flexibility. The thermal energy system reduces peak load by 18 percent across 24 urban clusters. We ask whether storage capacity explains the observed peak reduction.
\section{Methods}
We used a mixed-integer linear program on winter demand profiles.
\section{Results}
Peak load fell by 27 percent in scenario A.
\section{Conclusion}
The approach reduces peak load by 31 percent and answers the research question.
`;

async function json(url, init) {
  const res = await fetch(url, init);
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = {raw: text.slice(0, 400)}; }
  return {ok: res.ok, status: res.status, body};
}

const report = {
  generatedAt: new Date().toISOString(),
  appUrl: base,
  github: {
    repo: 'https://github.com/MuluundTreviin1130/Editor-new',
    defaultBranch: 'main',
    note: 'Actual version = main in this repo.',
  },
  checks: {},
  blockers: [],
  summary: {},
};

let fatal = false;

try {
  const health = await json(`${base}/health`);
  report.checks.health = {pass: health.ok && health.body?.ok === true, detail: health.body};
  if (!report.checks.health.pass) fatal = true;
} catch (error) {
  report.checks.health = {pass: false, error: error.message};
  fatal = true;
}

try {
  const caps = await json(`${base}/authoring/capabilities`);
  const models = Array.isArray(caps.body?.models) ? caps.body.models : [];
  const ready = models.filter((m) => m.ready).map((m) => m.id);
  report.checks.aiCapabilities = {
    pass: caps.ok,
    readyModels: ready,
    modelCount: models.length,
  };
  if (!ready.length) {
    report.blockers.push({
      id: 'live-ai-model',
      item: 'KI-Tiefenprüfung mit verbundenem Modell',
      reason: 'Kein ready-Modell. Mindestens einen API-Key (z. B. GEMINI_API_KEY / OPENAI_API_KEY) setzen und Editor neu starten.',
    });
  }
} catch (error) {
  report.checks.aiCapabilities = {pass: false, error: error.message};
  fatal = true;
}

try {
  const deep = await json(`${base}/api/qa/deep-review`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({text: manuscript, strictness: 'strict', profileKind: 'Fachartikel'}),
  });
  const findings = Array.isArray(deep.body?.findings) ? deep.body.findings : [];
  const anchored = findings.filter((f) => f.quote && Number.isInteger(f.start) && Number.isInteger(f.end) && f.end > f.start);
  const aiFindings = findings.filter((f) => f.source === 'ai');
  const aiAnchoredWithQuestion = aiFindings.filter((f) =>
    f.quote &&
    Number.isInteger(f.start) &&
    Number.isInteger(f.end) &&
    f.end > f.start &&
    String(f.question || '').trim().endsWith('?')
  );
  report.checks.deepReviewLocal = {
    pass: deep.ok && deep.body?.ok === true && findings.length >= 1 && anchored.length >= 1,
    model: deep.body?.model || '',
    notes: deep.body?.notes || '',
    findings: findings.length,
    anchored: anchored.length,
    aiFindings: aiFindings.length,
    aiFindingsWithQuestion: aiAnchoredWithQuestion.length,
  };
  if (!report.checks.deepReviewLocal.pass) fatal = true;
  if (!deep.body?.model) {
    report.checks.deepReviewLive = {
      pass: false,
      skipped: true,
      reason: 'Kein Live-Modell verbunden — lokale Stufe ok, KI-Stufe offen.',
    };
  } else {
    const livePass = report.checks.deepReviewLocal.pass && aiAnchoredWithQuestion.length >= 1;
    report.checks.deepReviewLive = {
      pass: livePass,
      model: deep.body.model,
      aiFindings: aiFindings.length,
      aiAnchoredWithQuestion: aiAnchoredWithQuestion.length,
      note: livePass
        ? 'Live-Modell lieferte mindestens einen verankerten Befund mit Prüffrage. UI-Abnahme Bestätigen/Ausblenden/Erneut prüfen weiterhin im Browser prüfen.'
        : 'Live-Modell antwortete, aber ohne verankerte KI-Befunde mit Prüffrage — Abnahme fehlgeschlagen.',
    };
    if (!livePass) {
      fatal = true;
      report.blockers.push({
        id: 'live-deep-review-unanchored',
        item: 'KI-Tiefenprüfung Live-Verankerung',
        reason: 'Modell verbunden, aber keine AI-Findings mit eindeutigem Manuskriptzitat und Prüffrage.',
      });
    }
  }
} catch (error) {
  report.checks.deepReviewLocal = {pass: false, error: error.message};
  fatal = true;
}

try {
  const lit = await json(`${base}/literature/search`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({q: 'district heating flexibility', page: 1}),
  });
  const dbs = Array.isArray(lit.body?.databases) ? lit.body.databases : [];
  const freeOk = dbs.filter((d) => d.free && d.status === 'ok');
  const licensed = dbs.filter((d) => d.free === false);
  report.checks.literatureSearch = {
    pass: lit.ok && (lit.body?.hits?.length || 0) > 0 && freeOk.length >= 2,
    hits: lit.body?.hits?.length || 0,
    freeOk: freeOk.map((d) => d.id),
    licensed: licensed.map((d) => ({id: d.id, status: d.status, configured: d.configured})),
  };
  if (!report.checks.literatureSearch.pass) fatal = true;
  for (const d of licensed) {
    if (d.status === 'missing_key') {
      report.blockers.push({
        id: `licensed-api-${d.id}`,
        item: `Hochschul-/Verlags-API ${d.label || d.id}`,
        reason: 'API-Key fehlt. Browser-Hochschulzugang ist unabhängig davon über „Datenbanken & Zugang“ nutzbar.',
      });
    }
  }
} catch (error) {
  report.checks.literatureSearch = {pass: false, error: error.message};
  fatal = true;
}

try {
  const inst = await json(`${base}/svc/institutions?q=Wien`);
  report.checks.institutions = {
    pass: inst.ok && Array.isArray(inst.body?.institutions),
    count: inst.body?.institutions?.length || 0,
  };
} catch (error) {
  report.checks.institutions = {pass: false, error: error.message};
}

report.checks.readingMarksLiveTwoAccounts = {
  pass: false,
  skipped: true,
  reason: 'Benötigt zwei echte Firebase-Konten im Browser. Lokale Rules: scripts/check-reading-permissions.mjs + FIRESTORE_EMULATOR_HOST.',
};
report.blockers.push({
  id: 'two-firebase-accounts',
  item: 'PDF-Markierungen & projektweite Freigaben',
  reason: 'Live-Test mit zwei angemeldeten Accounts ausstehend (Privat vs. Projekt-sichtbar; PDF getrennt von Notizen).',
});

report.checks.campusAccessLiveLicensedLogin = {
  pass: false,
  skipped: true,
  reason: 'Benötigt reales Uni-Konto. Architektur-Matrix: scripts/campus-access-matrix.json.',
};
report.blockers.push({
  id: 'uni-licensed-login',
  item: 'Hochschulzugänge je Anbieter',
  reason: 'Live-Login mit lizenziertem Uni-Konto ausstehend. Code trennt Browser-SSO und API-Keys bereits.',
});

const passCount = Object.values(report.checks).filter((c) => c.pass).length;
const total = Object.keys(report.checks).length;
report.summary = {
  passCount,
  total,
  fatal,
  readyForDailyUse: report.checks.health?.pass && report.checks.literatureSearch?.pass && report.checks.deepReviewLocal?.pass,
  paketBFullyAccepted: report.blockers.length === 0 && !fatal,
};

await fs.writeFile(outPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report.summary, null, 2));
console.log('Wrote', outPath);
if (report.blockers.length) {
  console.log('Blockers:');
  for (const b of report.blockers) console.log('-', b.id + ':', b.reason);
}
process.exit(fatal ? 2 : 0);
