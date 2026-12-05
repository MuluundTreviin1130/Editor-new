import { runPreFlightCheck } from './snapshots.js';
import { resolveJournalGuideline, listJournalGuidelines, getGuidelinesRepoConfig } from './journal_guidelines.js';
import { findOfficialProfile } from './official_guidelines_catalog.js';

function countWords(text) {
  const clean = String(text || '')
    .replace(/(^|[^\\0-9])%[^\n]*/g, '$1 ')
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/[{}[\]$\\]/g, ' ');
  return clean.split(/\s+/).filter((w) => /[A-Za-zÄÖÜäöüß0-9]/.test(w)).length;
}

function stripLatex(text) {
  return String(text || '')
    .replace(/(^|[^\\0-9])%[^\n]*/g, '$1 ')
    .replace(/\\%/g, '%')
    .replace(/\\(?:cite|ref|eqref|autoref|cref|label)\*?(?:\[[^\]]*\])*\{[^{}]*\}/g, ' ')
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function runDoubleBlindCheck(sourceText) {
  const src = String(sourceText || '');
  const findings = [];

  // 1. Non-anonymous \author{...}
  const authorRe = /\\author(?:\[[^\]]*\])?\{([\s\S]*?)\}/g;
  let m;
  while ((m = authorRe.exec(src))) {
    const val = stripLatex(m[1]);
    if (val && !/\b(?:anonymous|blinded|anonym|redacted|withheld)\b/i.test(val)) {
      findings.push({
        id: `db-author-${m.index}`,
        severity: 'error',
        kind: 'Autorenangabe',
        title: 'Autorenname im \\author-Block sichtbar',
        detail: `Gefunden: „${val.slice(0, 90)}“. Für Double-Blind durch „Anonymous“ ersetzen.`,
        offset: m.index,
        excerpt: m[0].slice(0, 120),
      });
    }
  }

  // 2. Affiliations / institutes
  const affilRe = /\\(?:affil|affiliation|institute|address)\*?(?:\[[^\]]*\])?\{([\s\S]*?)\}/g;
  while ((m = affilRe.exec(src))) {
    const val = stripLatex(m[1]);
    if (val && !/\b(?:anonymous|blinded|redacted)\b/i.test(val)) {
      findings.push({
        id: `db-affil-${m.index}`,
        severity: 'error',
        kind: 'Institution',
        title: 'Institution / Affiliation im Manuskript sichtbar',
        detail: `Gefunden: „${val.slice(0, 90)}“.`,
        offset: m.index,
        excerpt: m[0].slice(0, 120),
      });
    }
  }

  // 3. Emails & ORCIDs
  const emailRe = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  let count = 0;
  while ((m = emailRe.exec(src)) && count < 6) {
    count++;
    findings.push({
      id: `db-email-${m.index}`,
      severity: 'error',
      kind: 'E-Mail',
      title: `E-Mail-Adresse sichtbar: ${m[0]}`,
      detail: 'Kontakt-E-Mails identifizieren Autorinnen oder Institutionen.',
      offset: m.index,
      excerpt: m[0],
    });
  }

  const orcidRe = /\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b/g;
  while ((m = orcidRe.exec(src))) {
    findings.push({
      id: `db-orcid-${m.index}`,
      severity: 'error',
      kind: 'ORCID',
      title: `ORCID-Kennung sichtbar: ${m[0]}`,
      detail: 'ORCID vor Double-Blind-Einreichung entfernen.',
      offset: m.index,
      excerpt: m[0],
    });
  }

  // 4. Grant numbers, acknowledgements & personal GitHub/institutional links
  const ackRe = /\\(?:section|subsection|paragraph)\*?\{[^}]*(?:acknowledg|danksagung|funding|förder)[^}]*\}/gi;
  while ((m = ackRe.exec(src))) {
    findings.push({
      id: `db-ack-${m.index}`,
      severity: 'warning',
      kind: 'Danksagung / Förderung',
      title: 'Danksagungs- oder Förderabschnitt vorhanden',
      detail: 'Prüfe, ob Fördernummern, Personen oder Institute im Begutachtungsexemplar geschwärzt sind.',
      offset: m.index,
      excerpt: m[0],
    });
  }

  const repoRe = /https?:\/\/(?:github\.com|gitlab\.com|bitbucket\.org)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/gi;
  while ((m = repoRe.exec(src))) {
    findings.push({
      id: `db-url-${m.index}`,
      severity: 'warning',
      kind: 'Repository-Link',
      title: `Nicht-anonymisierter Code-Link: ${m[0]}`,
      detail: 'Für Double-Blind besser Anonymous GitHub / OSF blind link nutzen.',
      offset: m.index,
      excerpt: m[0],
    });
  }

  // 5. Self-identifying phrasing
  const selfCiteRe = /\b(?:in our previous (?:study|work|paper|article)|we previously (?:showed|demonstrated|proposed|developed)|our (?:group|lab|laboratory|institute|university)|wie wir bereits in|in unserer früheren (?:studie|arbeit))\b/gi;
  let selfCount = 0;
  while ((m = selfCiteRe.exec(src)) && selfCount < 8) {
    selfCount++;
    findings.push({
      id: `db-self-${m.index}`,
      severity: 'warning',
      kind: 'Selbstverweis',
      title: `Möglicher Selbstverweis: „${m[0]}“`,
      detail: 'Formuliere Selbstzitate neutral in der dritten Person (z. B. „Smith et al. (2024) showed …“).',
      offset: m.index,
      excerpt: src.slice(Math.max(0, m.index - 25), m.index + 85).trim(),
    });
  }

  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.filter((f) => f.severity === 'warning').length;
  return {
    passed: errors === 0,
    errors,
    warnings,
    findings,
  };
}

export function runMandatorySectionsAndLimits(sourceText, limits = {}, { limitNote = '', pageLimit = null } = {}) {
  const src = String(sourceText || '');
  const absM = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/.exec(src);
  const abstractWords = absM ? countWords(absM[1]) : 0;
  const totalWords = countWords(src);
  const figures = (src.match(/\\begin\{figure\*?\}/g) || []).length;
  const tables = (src.match(/\\begin\{table\*?\}/g) || []).length;

  const sections = [
    {
      id: 'abstract',
      label: 'Abstract',
      present: Boolean(absM && abstractWords >= 20),
      detail: absM ? `${abstractWords} Wörter` : 'Fehlt',
      required: true,
    },
    {
      id: 'keywords',
      label: 'Keywords / Index Terms',
      present: /\\(?:keywords|begin\{keyword\}|begin\{IEEEkeywords\}|ccsdesc)/i.test(src) || /(?:^|\n)\s*(?:\\textbf\{)?(?:keywords|index terms|schlüsselwörter)(?:\})?\s*[:]/i.test(src),
      detail: 'Schlagwörter für die Indexierung (Scopus, Web of Science, Google Scholar)',
      required: true,
    },
    {
      id: 'highlights',
      label: 'Highlights (3–5 Kernaussagen ≤ 85 Zeichen)',
      present: /\\begin\{highlights\}[\s\S]*?\\item\b/i.test(src) || /\\section\*?\{[^}]*highlights[^}]*\}[\s\S]{10,}?(?:\\item|[-•*])/i.test(src),
      detail: 'Prägnante Kernergebnisse (z. B. Elsevier: 3–5 Sätze à max. 85 Zeichen)',
      required: false,
    },
    {
      id: 'funding',
      label: 'Funding / Förderhinweis',
      present: /\b(?:funding|funded by|grant|gefördert|förderung|finanzierung|financial support)\b/i.test(src),
      detail: 'Transparenz zur Finanzierung',
      required: true,
    },
    {
      id: 'coi',
      label: 'Conflict of Interest / Competing Interests',
      present: /\b(?:conflict(?:s)? of interest|competing interest(?:s)?|interessenkonflikt|declare no competing)\b/i.test(src),
      detail: 'Pflichterklärung fast aller Verlage',
      required: true,
    },
    {
      id: 'data',
      label: 'Data Availability Statement',
      present: /\b(?:data availability|datenverfügbarkeit|data are available|datasets? generated|repository)\b/i.test(src),
      detail: 'Nachvollziehbarkeit der Forschungsdaten',
      required: true,
    },
    {
      id: 'code',
      label: 'Code Availability Statement',
      present: /\b(?:code availability|source code|github\.com|gitlab\.com|zenodo|osf\.io|reproduzierbar)\b/i.test(src),
      detail: 'Verweis auf Analysecode / Skripte',
      required: false,
    },
    {
      id: 'credit',
      label: 'CRediT / Author Contributions',
      present: /\b(?:author contribution|credit|conceptualization|methodology|writing\s*[–-]\s*original|autorenbeitr)/i.test(src),
      detail: 'Rollenverteilung der Co-Autoren',
      required: true,
    },
  ];

  const parsePosNum = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const absMax = parsePosNum(limits?.abstractMaxWords ?? limits?.abstractMax);
  const wordsMax = parsePosNum(limits?.maxWords ?? limits?.totalMax);
  const figsMax = parsePosNum(limits?.maxFigures);
  const tabsMax = parsePosNum(limits?.maxTables);

  const pageNote = pageLimit?.initial
    ? `Seitenlimit laut Profil: max. ${pageLimit.initial} Seiten${pageLimit.excludesReferences ? ' (ohne Referenzen)' : ''} — kein festes Wortlimit`
    : (limitNote || 'Nicht im Profil hinterlegt');

  const limitChecks = [
    {
      id: 'abstract-limit',
      label: 'Abstract-Umfang',
      actual: abstractWords,
      limit: absMax,
      unit: 'Wörter',
      status: absMax ? (abstractWords >= 20 && abstractWords <= absMax ? 'ok' : 'violation') : 'unverified',
      ok: absMax ? (abstractWords >= 20 && abstractWords <= absMax) : null,
      note: absMax ? `Offizielles Limit: max. ${absMax} Wörter` : 'Kein festes Abstract-Limit im Profil hinterlegt',
    },
    {
      id: 'total-words',
      label: 'Gesamtumfang Manuskript',
      actual: totalWords,
      limit: wordsMax,
      unit: 'Wörter',
      status: wordsMax ? (totalWords <= wordsMax ? 'ok' : 'violation') : 'unverified',
      ok: wordsMax ? totalWords <= wordsMax : null,
      note: wordsMax ? `Offizielles Limit: max. ${wordsMax.toLocaleString('de-DE')} Wörter` : pageNote,
    },
    {
      id: 'figures-limit',
      label: 'Anzahl Abbildungen',
      actual: figures,
      limit: figsMax,
      unit: 'Abb.',
      status: figsMax ? (figures <= figsMax ? 'ok' : 'violation') : 'unverified',
      ok: figsMax ? figures <= figsMax : null,
      note: figsMax ? `Max. ${figsMax} Abbildungen` : 'Nicht im Profil hinterlegt',
    },
    {
      id: 'tables-limit',
      label: 'Anzahl Tabellen',
      actual: tables,
      limit: tabsMax,
      unit: 'Tab.',
      status: tabsMax ? (tables <= tabsMax ? 'ok' : 'violation') : 'unverified',
      ok: tabsMax ? tables <= tabsMax : null,
      note: tabsMax ? `Max. ${tabsMax} Tabellen` : 'Nicht im Profil hinterlegt',
    },
  ];

  const missingRequired = sections.filter((s) => s.required && !s.present).length;
  const limitViolations = limitChecks.filter((l) => l.status === 'violation').length;

  return {
    sections,
    limitChecks,
    missingRequired,
    limitViolations,
    limitNote: pageNote,
  };
}

export function runTeamCommentsGate(reviewData = {}) {
  const notes = Array.isArray(reviewData?.notes) ? reviewData.notes : [];
  const tasks = Array.isArray(reviewData?.tasks) ? reviewData.tasks : [];
  const changes = Array.isArray(reviewData?.changes) ? reviewData.changes : [];

  const openNotes = notes.filter((n) => !n.done && !n.resolved && n.status !== 'resolved');
  const openTasks = tasks.filter((t) => !t.done && t.status !== 'done' && t.status !== 'erledigt');
  const pendingChanges = changes.filter((c) => !c.accepted && !c.rejected && c.status !== 'accepted' && c.status !== 'rejected');

  return {
    passed: openNotes.length === 0 && openTasks.length === 0 && pendingChanges.length === 0,
    totalNotes: notes.length,
    openNotesCount: openNotes.length,
    openNotes: openNotes.slice(0, 30).map((n) => ({
      id: n.id || '',
      author: n.author || 'Team',
      body: String(n.text || n.body || n.note || '').slice(0, 220),
      quote: String(n.quote || '').slice(0, 140),
    })),
    totalTasks: tasks.length,
    openTasksCount: openTasks.length,
    openTasks: openTasks.slice(0, 30).map((t) => ({
      id: t.id || '',
      title: String(t.title || t.text || '').slice(0, 180),
      assignee: t.assignee || t.owner || '',
      priority: t.priority || 'medium',
      due: t.due || t.dueDate || '',
    })),
    pendingChangesCount: pendingChanges.length,
  };
}

export function runDeterministicCodebaseAudit(manuscriptText, repoFiles = []) {
  const src = String(manuscriptText || '');
  const cleanPaper = stripLatex(src);
  const findings = [];

  // Extract numeric key=value metrics from repo files (JSON, CSV, Python/R output logs)
  const repoMetrics = [];
  for (const file of repoFiles) {
    const lines = String(file.content || '').split(/\r?\n/);
    lines.forEach((line, idx) => {
      // JSON / YAML / Python / R assignments like "r2": 0.874, rmse = 12.4, n_samples = 420
      const kvRe = /["']?([A-Za-z][A-Za-z0-9_.\- ]{1,32})["']?\s*[:=]\s*(-?\d+(?:\.\d+)?%?)/g;
      let m;
      while ((m = kvRe.exec(line))) {
        const key = m[1].trim();
        const val = m[2].trim();
        const normKey = key.replace(/\s+/g, '_');
        if (/(?:^|_)(?:r2|r_squared|rmse|mae|mape|mse|accuracy|f1|precision|recall|auc|p_value|pval|alpha|beta|n|n_samples|sample_size|epochs|batch_size|lr|learning_rate|total|mean|median|std|sd|cost|emissions|efficiency|capacity|share|growth|reduction|peak|load|score|error|loss)(?:$|_)/i.test(normKey)) {
          repoMetrics.push({ file: file.path, line: idx + 1, key, value: val, raw: line.trim().slice(0, 140) });
        }
      }
    });
  }

  // Extract numbers mentioned in the manuscript around metric terms
  const metricTerms = ['R^2', 'R²', 'RMSE', 'MAE', 'MAPE', 'accuracy', 'F1', 'AUC', 'p-value', 'n =', 'N =', 'samples', 'Stichprobe', 'epochs', 'efficiency', 'reduction'];
  const paperNums = new Set();
  for (const rawNum of cleanPaper.match(/\b\d+(?:[.,]\d+)?%?\b/g) || []) {
    const clean = rawNum.replace(',', '.');
    paperNums.add(clean);
    paperNums.add(clean.replace(/%$/, ''));
  }

  const checkedKeys = new Set();
  for (const rm of repoMetrics.slice(0, 40)) {
    const dedup = `${rm.key.toLowerCase()}:${rm.value}`;
    if (checkedKeys.has(dedup)) continue;
    checkedKeys.add(dedup);
    const bareVal = rm.value.replace(/%$/, '');
    const numVal = Number(bareVal);
    const rounded2 = Number.isFinite(numVal) ? numVal.toFixed(2) : bareVal;
    const rounded1 = Number.isFinite(numVal) ? numVal.toFixed(1) : bareVal;
    const matched = paperNums.has(rm.value) || paperNums.has(bareVal) || paperNums.has(rounded2) || paperNums.has(rounded1);
    findings.push({
      id: `code-${rm.file}-${rm.line}-${rm.key}`,
      status: matched ? 'match' : 'unverified',
      metric: rm.key,
      manuscriptValue: matched ? rm.value : 'Nicht exakt im Text gefunden',
      repoFile: rm.file,
      repoLine: rm.line,
      repoValue: rm.value,
      explanation: matched
        ? `Wert ${rm.value} für „${rm.key}“ stimmt mit einer Zahl im Manuskript überein.`
        : `Im Repository (${rm.file}, Z. ${rm.line}) steht ${rm.key} = ${rm.value}, dieser exakte Wert taucht im Manuskript nicht auf.`,
      offset: 0,
    });
  }

  const matches = findings.filter((f) => f.status === 'match').length;
  const mismatches = findings.filter((f) => f.status === 'mismatch').length;
  const unverified = findings.filter((f) => f.status === 'unverified').length;

  return {
    checkedAt: new Date().toISOString(),
    filesScanned: repoFiles.length,
    metricsExtracted: repoMetrics.length,
    metricHintsFound: metricTerms.filter((t) => cleanPaper.toLowerCase().includes(t.toLowerCase())).length,
    matches,
    mismatches,
    unverified,
    findings: findings.slice(0, 30),
  };
}

export function runFullPreFlightReport({
  sourceText = '',
  bibKeys = [],
  figureFiles = [],
  reviewData = {},
  templateId = '',
  journalId = '',
  officialProfileId = '',
  publisher = '',
  docclassName = '',
  customGuidelines = '',
}) {
  const technical = runPreFlightCheck(sourceText, bibKeys, figureFiles);
  const officialProfile = officialProfileId ? findOfficialProfile(officialProfileId) : null;
  const guideline = resolveJournalGuideline({
    journalId,
    publisher: publisher || officialProfile?.publisher || '',
    templateId: templateId || officialProfile?.id || '',
    docclassName,
  });
  const catalog = listJournalGuidelines();
  const repoConfig = getGuidelinesRepoConfig();
  const teamGate = runTeamCommentsGate(reviewData);
  const doubleBlind = runDoubleBlindCheck(sourceText);

  // Prefer imported GitHub/ZIP guideline limits if explicitly parsed, otherwise use officialProfile.wordBudget (honoring nulls!)
  const mergedLimits = {
    abstractMaxWords: guideline?.imported && guideline?.limits?.abstractMaxWords
      ? guideline.limits.abstractMaxWords
      : (officialProfile?.wordBudget?.abstractMax ?? guideline?.limits?.abstractMaxWords ?? null),
    maxWords: guideline?.imported && guideline?.limits?.maxWords
      ? guideline.limits.maxWords
      : (officialProfile?.wordBudget?.totalMax ?? guideline?.limits?.maxWords ?? null),
    maxFigures: guideline?.imported && guideline?.limits?.maxFigures
      ? guideline.limits.maxFigures
      : (officialProfile?.wordBudget?.maxFigures ?? guideline?.limits?.maxFigures ?? null),
    maxTables: guideline?.imported && guideline?.limits?.maxTables
      ? guideline.limits.maxTables
      : (officialProfile?.wordBudget?.maxTables ?? guideline?.limits?.maxTables ?? null),
  };

  const mandatory = runMandatorySectionsAndLimits(sourceText, mergedLimits, {
    limitNote: officialProfile?.limitNote || guideline?.limitNote || '',
    pageLimit: officialProfile?.pageLimit || null,
  });

  const checklistItems = [
    ...(Array.isArray(guideline?.checklist) ? guideline.checklist : []),
    ...String(customGuidelines || '')
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter((l) => l.length >= 8),
  ].slice(0, 45);

  const srcLower = stripLatex(sourceText).toLowerCase();
  const journalChecklist = checklistItems.map((text, idx) => {
    let status = 'pending';
    let note = 'Bereit für KI-Prüfung gegen die Journal-Richtlinien.';
    if (/abstract/i.test(text)) {
      const absCheck = mandatory.limitChecks[0];
      status = absCheck?.status === 'ok' ? 'passed' : absCheck?.status === 'violation' ? 'warning' : (technical.abstractWords >= 20 ? 'passed' : 'warning');
      note = absCheck?.limit
        ? `Abstract: ${technical.abstractWords} / ${absCheck.limit} Wörter.`
        : `Abstract: ${technical.abstractWords} Wörter (kein fixes Limit im Profil hinterlegt).`;
    } else if (/keyword|index term/i.test(text)) {
      const ok = mandatory.sections.find((s) => s.id === 'keywords')?.present;
      status = ok ? 'passed' : 'open';
      note = ok ? 'Keywords im Manuskript erkannt.' : 'Keine Keywords erkannt.';
    } else if (/highlight/i.test(text)) {
      const ok = mandatory.sections.find((s) => s.id === 'highlights')?.present;
      status = ok ? 'passed' : 'open';
      note = ok ? 'Highlights gefunden.' : 'Keine Highlights gefunden.';
    } else if (/conflict|competing/i.test(text)) {
      const ok = mandatory.sections.find((s) => s.id === 'coi')?.present;
      status = ok ? 'passed' : 'open';
      note = ok ? 'Interessenkonflikt-Erklärung erkannt.' : 'Kein Conflict-of-Interest-Hinweis erkannt.';
    } else if (/funding|förder/i.test(text)) {
      const ok = mandatory.sections.find((s) => s.id === 'funding')?.present;
      status = ok ? 'passed' : 'open';
      note = ok ? 'Förderhinweis erkannt.' : 'Kein Funding-Abschnitt erkannt.';
    } else if (/data availability|datenverfüg/i.test(text)) {
      const ok = mandatory.sections.find((s) => s.id === 'data')?.present;
      status = ok ? 'passed' : 'open';
      note = ok ? 'Data Availability Statement erkannt.' : 'Kein Data Availability Statement erkannt.';
    } else if (/credit|author contribution/i.test(text)) {
      const ok = mandatory.sections.find((s) => s.id === 'credit')?.present;
      status = ok ? 'passed' : 'open';
      note = ok ? 'Author Contributions erkannt.' : 'Kein CRediT / Author Contributions Statement erkannt.';
    } else if (/abbildung|figure|table|tabelle|caption/i.test(text)) {
      const figIssues = technical.issues.filter((i) => i.category === 'Abbildungen & Tabellen').length;
      status = figIssues === 0 ? 'passed' : 'warning';
      note = figIssues === 0 ? 'Alle Abbildungen/Tabellen formal in Ordnung.' : `${figIssues} Hinweise bei Abbildungen/Tabellen.`;
    } else if (srcLower.length > 200) {
      status = 'pending';
    }
    return { id: `jc-${idx + 1}`, text, status, note };
  });

  // Honest count of verifiable checks instead of an opaque weighted percentage
  const requiredSections = mandatory.sections.filter((s) => s.required);
  const verifiedLimits = mandatory.limitChecks.filter((l) => l.limit !== null);
  const verifiableChecks = [
    technical.errors === 0,
    teamGate.passed,
    ...requiredSections.map((s) => s.present),
    ...verifiedLimits.map((l) => l.ok === true),
  ];
  const passedChecks = verifiableChecks.filter(Boolean).length;
  const totalChecks = verifiableChecks.length;
  const overallScore = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 100;

  const latexInstructions = officialProfile?.latexInstructions
    || guideline?.latexInstructions
    || (officialProfile ? `Vorlagen-Hinweise: ${(officialProfile.templateHints || []).join(', ') || 'Standard'} · Spalten: ${officialProfile.columns || 'journalabhängig'} · Zitierstil: ${officialProfile.citationStyle || 'journalabhängig'} · SI-Modus: ${officialProfile.siMode || 'separat'}.` : '');

  return {
    ...technical,
    readinessScore: overallScore,
    passedChecks,
    totalChecks,
    repoConfig,
    activeJournal: guideline
      ? {
          id: guideline.id,
          publisher: guideline.publisher,
          journal: guideline.journal,
          source: guideline.source,
          imported: Boolean(guideline.imported),
          files: guideline.files || [],
          limits: mergedLimits,
          limitNote: officialProfile?.limitNote || guideline.limitNote || '',
          latexInstructions,
        }
      : null,
    availableJournals: catalog.journals,
    importedJournalsCount: catalog.importedCount,
    pillars: {
      technical,
      journalChecklist: {
        items: journalChecklist,
        rawGuidelinesPreview: String(guideline?.rawText || '').slice(0, 6000),
        latexInstructions,
        importedSource: guideline?.imported ? guideline.source : '',
      },
      teamGate,
      doubleBlind,
      mandatory,
    },
  };
}
