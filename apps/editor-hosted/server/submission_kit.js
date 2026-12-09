// Complete Journal-Specific Submission Kit, Suggested Reviewers (with Co-Author Conflict Filter),
// Reviewer #2 Multi-Persona Simulator, and Rebuttal Tone Checker.

import JSZip from 'jszip';
import { findOfficialProfile, AI_DECLARATION_PRESETS } from './official_guidelines_catalog.js';
import { latexToPlainProse, splitSections } from './manuscript_qa.js';
import { buildTemplateSubmissionBundle } from './templates.js';

function cleanPlainText(raw = '') {
  return latexToPlainProse(String(raw || ''))
    .replace(/\bnullnull\b/gi, '')
    .replace(/^(?:null|undefined)$/i, '')
    .replace(/\\(?:sep|and)\b/g, ', ')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractBalancedCmd(src, cmd) {
  const re = new RegExp(`\\\\${cmd}\\*?\\s*(?:\\[[^\\]]*\\])?\\s*\\{`, 'g');
  const results = [];
  let m;
  while ((m = re.exec(src)) !== null) {
    let depth = 0;
    let i = m.index + m[0].length - 1;
    const start = i + 1;
    for (; i < src.length; i++) {
      if (src[i] === '\\') { i++; continue; }
      if (src[i] === '{') depth++;
      else if (src[i] === '}') {
        depth--;
        if (depth === 0) {
          results.push(src.slice(start, i).trim());
          break;
        }
      }
    }
  }
  return results;
}

export function extractManuscriptMeta(latex = '') {
  const src = String(latex || '');
  const title = latexToPlainProse(extractBalancedCmd(src, 'title')[0] || 'Untitled Manuscript');
  const rawAuthors = extractBalancedCmd(src, 'author');
  const authors = rawAuthors
    .flatMap((a) => a.split(/\\and|,|;/))
    .map((a) => latexToPlainProse(a).replace(/\*|\d+/g, '').trim())
    .filter((a) => a.length >= 2);
  const affiliations = [
    ...extractBalancedCmd(src, 'affiliation'),
    ...extractBalancedCmd(src, 'affil'),
    ...extractBalancedCmd(src, 'institute'),
    ...extractBalancedCmd(src, 'address'),
  ].map((a) => latexToPlainProse(a)).filter(Boolean);

  const absMatch = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/i.exec(src);
  const abstractText = absMatch ? latexToPlainProse(absMatch[1]) : '';
  const abstractWords = abstractText ? abstractText.split(/\s+/).filter(Boolean).length : 0;

  const kwMatch = /\\(?:keywords|begin\{keyword\}|begin\{IEEEkeywords\})([\s\S]*?)(?:\\end\{keyword\}|\\end\{IEEEkeywords\}|\})/i.exec(src);
  const keywords = kwMatch
    ? latexToPlainProse(kwMatch[1]).split(/[,;\\]+/).map((k) => k.trim()).filter((k) => k.length >= 2)
    : [];

  const figures = [];
  const figRe = /\\begin\{figure\*?\}([\s\S]*?)\\end\{figure\*?\}/g;
  let fm;
  while ((fm = figRe.exec(src)) !== null) {
    const block = fm[1];
    const fileMatch = /\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/.exec(block);
    const capMatch = extractBalancedCmd(block, 'caption')[0] || '';
    const lblMatch = /\\label\{([^}]+)\}/.exec(block);
    figures.push({
      index: figures.length + 1,
      file: fileMatch ? fileMatch[1].trim() : '(nicht verknüpft)',
      label: lblMatch ? lblMatch[1].trim() : `fig:${figures.length + 1}`,
      caption: latexToPlainProse(capMatch),
    });
  }

  return { title, authors, affiliations, abstractText, abstractWords, keywords, figures };
}

export function anonymizeManuscriptLatex(latex = '') {
  let out = String(latex || '');
  out = out.replace(/\\author\*?(?:\[[^\]]*\])?\{[^{}]*\}/g, '\\author{Anonymous Author(s)}');
  out = out.replace(/\\(?:affiliation|affil|institute|address|ead|cortext)\*?(?:\[[^\]]*\])?\{[^{}]*\}/g, '');
  out = out.replace(/\\section\*?\{[^}]*(?:acknowledg|danksagung|funding|förderung)[^}]*\}[\s\S]*?(?=\\section|\\bibliography|\\end\{document\}|$)/gi, '\\section*{Acknowledgments}\nOmitted for double-blind review.\n\n');
  out = out.replace(/https?:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/gi, 'https://anonymous.4open.science/r/anonymized-repo');
  return out;
}

export function buildSubmissionKit({
  latex = '',
  siLatex = '',
  profileId = 'elsevier-cas',
  templateId = '',
  aiTools = '',
  aiPurpose = 'language editing and readability improvement',
  suggestedReviewers = [],
  customHighlights = null,
  overrides = {},
} = {}) {
  const profile = findOfficialProfile(profileId) || findOfficialProfile('elsevier-cas');
  const meta = extractManuscriptMeta(latex);
  const sections = splitSections(latex);
  const fullProseWords = sections.map((s) => s.text).join(' ').split(/\s+/).filter(Boolean).length;
  const todayStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const cleanTitle = cleanPlainText(meta.title || 'Untitled Manuscript');
  const cleanAbstract = cleanPlainText(meta.abstractText || '');
  const cleanAuthors = (meta.authors || []).map((a) => cleanPlainText(a)).filter(Boolean);
  const cleanAffils = (meta.affiliations || []).map((a) => cleanPlainText(a)).filter(Boolean);
  const cleanKeywords = (meta.keywords || []).map((k) => cleanPlainText(k)).filter(Boolean);

  const titlePageText = overrides?.titlePage || [
    `TITLE PAGE — ${profile.name}`,
    '='.repeat(48),
    `Title: ${cleanTitle}`,
    `Authors: ${cleanAuthors.length ? cleanAuthors.join(', ') : '[Autorennamen ergänzen]'}`,
    `Affiliations: ${cleanAffils.length ? cleanAffils.join(' | ') : '[Institutionen & ORCID ergänzen]'}`,
    `Corresponding Author: ${cleanAuthors[0] || '[Corresponding Author]'}`,
    `Target Journal / Venue: ${profile.name} (${profile.publisher})`,
    `Abstract Word Count: ${meta.abstractWords}${profile.wordBudget?.abstractMax ? ` / ${profile.wordBudget.abstractMax}` : ''}`,
    `Keywords: ${cleanKeywords.join('; ') || '[4–6 Keywords ergänzen]'}`,
  ].join('\n');

  const anonymizedLatex = anonymizeManuscriptLatex(latex);

  // Extract 3-5 Highlights (each <= 85 chars) from abstract/conclusion
  const candidateSentences = [
    ...cleanAbstract.split(/(?<=[.!?])\s+/),
    ...(sections.find((s) => s.role === 'conclusion')?.text || '').split(/(?<=[.!?])\s+/),
  ].map((s) => cleanPlainText(s)).filter((s) => s.length >= 25);

  const fallbackHighlights = [
    `Evaluates ${cleanTitle.slice(0, 65)}`,
    'Demonstrates reproducible methodology and empirical validation.',
    'Quantifies key performance metrics and practical trade-offs.',
  ];
  const mergedHighlightSources = [...candidateSentences.slice(0, 4)];
  for (const fb of fallbackHighlights) {
    if (mergedHighlightSources.length >= 3) break;
    if (!mergedHighlightSources.includes(fb)) mergedHighlightSources.push(fb);
  }

  const highlights = Array.isArray(customHighlights) && customHighlights.length
    ? customHighlights.map((h) => {
        const t = cleanPlainText(h);
        return { text: t, length: t.length, withinLimit: t.length <= 85 };
      })
    : mergedHighlightSources.map((s) => {
        const compact = s.length > 82 ? s.slice(0, 79).replace(/\s+\S*$/, '') + '…' : s;
        return { text: compact, length: compact.length, withinLimit: compact.length <= 85 };
      });

  const authorLines = cleanAuthors.length
    ? cleanAuthors.map((a, idx) => `${a}${cleanAffils[idx] ? ` — ${cleanAffils[idx]}` : cleanAffils[0] ? ` — ${cleanAffils[0]}` : ''}${idx === 0 ? ' (corresponding author)' : ''}.`).join('\n')
    : '[Corresponding Author] — [Institution, Address] (corresponding author).';

  // 1. Formal Cover Letter (matching reference 09_Cover_Letter.pdf — NEVER auto-inserting suggested reviewers!)
  const coverLetter = overrides?.coverLetter || [
    todayStr,
    '',
    'Editor-in-Chief',
    profile.name,
    '',
    `Re: Submission of "${cleanTitle}"`,
    '',
    'Dear Editor-in-Chief,',
    '',
    `Please consider our manuscript, "${cleanTitle}," for publication in ${profile.name}.`,
    '',
    cleanAbstract
      ? cleanAbstract.slice(0, 750)
      : 'This manuscript presents original research aligned with the scope and readership of your journal.',
    '',
    `Article type: Research Article${fullProseWords ? ` (word count: ${fullProseWords.toLocaleString('en-US')})` : ''}.`,
    '',
    'Authors and affiliations:',
    authorLines,
    '',
    'Prior dissemination: None',
    'Special issue or conference connection: None',
    '',
    'The manuscript is original, has not been published previously, and is not under consideration by another journal. All authors have approved the manuscript and its submission. The authors declare no competing interests, and the work received no external funding. The data and derived tables and figures are available from the corresponding author upon request.',
    '',
    `We confirm that the authors have read and will comply with ${profile.publisher}'s ethics-in-publishing requirements.`,
    '',
    'Thank you for considering our manuscript.',
    '',
    'Sincerely,',
    cleanAuthors[0] || '[Corresponding Author]',
    cleanAffils[0] || '[Institution]',
  ].join('\n');

  // 2. Declaration of Interests (standalone formal document)
  const declarationOfInterests = overrides?.declarationOfInterests || [
    'Declaration of Interests',
    '',
    `Manuscript: "${cleanTitle}"`,
    '',
    'The authors declare that they have no known competing financial interests or personal relationships that could have appeared to influence the work reported in this paper.',
    '',
    `Authors: ${cleanAuthors.length ? cleanAuthors.join(', ') : '[Autorennamen ergänzen]'}`,
  ].join('\n');

  // 3. Funding and Data Availability Statement (standalone formal document)
  const fundingDataStatement = overrides?.fundingDataStatement || [
    'Funding and Data Availability',
    '',
    `Manuscript: "${cleanTitle}"`,
    '',
    'Funding:',
    'This research did not receive any specific grant from funding agencies in the public, commercial, or not-for-profit sectors. [Alternativ: Förderquelle und Grant-Nummer eintragen.]',
    '',
    'Data Availability:',
    'Data, code, and derived tables/figures supporting the findings of this study are available via the linked repository or from the corresponding author upon reasonable request.',
  ].join('\n');

  // 4. CRediT Author Statement (standalone formal document)
  const creditStatement = overrides?.creditStatement || [
    'CRediT Author Statement',
    '',
    `Manuscript: "${cleanTitle}"`,
    '',
    ...(cleanAuthors.length
      ? cleanAuthors.map((a, idx) =>
          idx === 0
            ? `${a}: Conceptualization, Methodology, Software, Formal analysis, Investigation, Data Curation, Writing – Original Draft, Visualization.`
            : `${a}: Validation, Supervision, Writing – Review & Editing.`
        )
      : [
          '[Author 1]: Conceptualization, Methodology, Formal analysis, Writing – Original Draft.',
          '[Author 2]: Validation, Supervision, Writing – Review & Editing.',
        ]),
  ].join('\n');

  // 5. AI Declaration Statement (standalone formal document, clean prose + LaTeX option)
  const preset =
    AI_DECLARATION_PRESETS.find((p) => profile.publisher.toLowerCase().includes(p.publisher.toLowerCase().split(' ')[0])) ||
    AI_DECLARATION_PRESETS[0];
  const aiDeclarationLatex = aiTools
    ? preset.template(aiTools, aiPurpose)
    : AI_DECLARATION_PRESETS.find((p) => p.id === 'none').template();
  const aiDeclarationStatement = overrides?.aiDeclarationStatement || [
    preset.title || 'Declaration of Generative AI and AI-Assisted Technologies',
    '',
    `Manuscript: "${cleanTitle}"`,
    '',
    cleanPlainText(aiDeclarationLatex.replace(/\\section\*?\{[^{}]*\}/g, '')),
  ].join('\n');

  // Keep combined fundingCoiStatement for backwards compatibility with any older caller
  const fundingCoiStatement = `${declarationOfInterests}\n\n${fundingDataStatement}`;

  const figurePackage = {
    requiredSeparate: Boolean(profile.submissionKit?.separateFigures),
    recommendedFormat: profile.submissionKit?.figureFormat || 'PDF / EPS / TIFF ≥ 300 dpi',
    count: meta.figures.length,
    items: meta.figures,
  };

  const siPackage = {
    hasSi: Boolean(String(siLatex || '').trim().length > 20),
    mode: profile.siMode || 'separate_pdf',
    modeLabel:
      profile.siMode === 'appended'
        ? 'An Haupt-PDF anhängen (z. B. ICML / ACL / ARR)'
        : profile.siMode === 'separate_zip'
          ? 'Separates Supplement-ZIP (z. B. UAI / ACM)'
          : 'Separates SI-PDF (z. B. Elsevier / Nature / ACS / RSS)',
  };

  const absMax = Number(profile.wordBudget?.abstractMax) || null;
  const checklist = [
    { item: 'Separate Titelseite', required: Boolean(profile.submissionKit?.separateTitlePage), ready: Boolean(cleanTitle) },
    { item: 'Separater Abstract', required: Boolean(profile.submissionKit?.separateAbstract), ready: meta.abstractWords > 0 && (!absMax || meta.abstractWords <= absMax) },
    { item: `Abbildungs-Paket (${figurePackage.recommendedFormat})`, required: figurePackage.requiredSeparate, ready: figurePackage.count > 0 || !figurePackage.requiredSeparate },
    { item: 'Cover Letter (Anschreiben)', required: Boolean(profile.submissionKit?.coverLetter), ready: true },
    { item: 'Highlights (3–5 Punkte ≤ 85 Zeichen)', required: Boolean(profile.submissionKit?.highlights), ready: highlights.every((h) => h.withinLimit) },
    { item: 'Declaration of Interests', required: true, ready: true },
    { item: 'Funding & Data Availability', required: true, ready: true },
    { item: 'CRediT Author Statement', required: true, ready: true },
    { item: 'AI Declaration Statement', required: Boolean(profile.submissionKit?.aiDeclaration), ready: true },
    { item: 'Suggested Reviewers (ohne Interessenkonflikt)', required: Boolean(profile.submissionKit?.suggestedReviewers), ready: suggestedReviewers.length > 0 },
  ];

  const isSplitTemplate = templateId === 'medphys-2021' || profile.id === 'medical-physics-2021';

  return {
    profile,
    meta: { ...meta, title: cleanTitle, authors: cleanAuthors, affiliations: cleanAffils, abstractText: cleanAbstract, keywords: cleanKeywords },
    titlePageText,
    anonymizedLatex,
    separateAbstract: overrides?.abstract ?? cleanAbstract,
    abstractLimit: absMax,
    abstractWords: meta.abstractWords,
    highlights,
    coverLetter,
    declarationOfInterests,
    fundingDataStatement,
    creditStatement,
    aiDeclarationStatement,
    fundingCoiStatement,
    aiDeclarationLatex,
    figurePackage,
    siPackage,
    suggestedReviewers,
    checklist,
    isSplitTemplate,
  };
}

export async function exportSubmissionKitZip(kit, { latex = '', siLatex = '', bibText = '', templateId = '' } = {}) {
  const zip = new JSZip();
  zip.file(
    '00_README_SUBMISSION.txt',
    `4writing Submission Kit for ${kit.profile.name} (${kit.profile.publisher})\nValid as of: ${kit.profile.validAsOf}\nOfficial Guidelines:\n${(kit.profile.sources || []).map((s) => `- ${s.label}: ${s.url}`).join('\n')}\n`
  );
  zip.file('01_Title_Page.txt', kit.titlePageText);
  zip.file('02_Cover_Letter.txt', kit.coverLetter);
  zip.file('03_Abstract.txt', kit.separateAbstract || '(Abstract ergänzen)');
  zip.file('04_Highlights.txt', (kit.highlights || []).map((h) => `- ${h.text} (${h.length} chars)`).join('\n'));
  zip.file('05_Declaration_of_Interests.txt', kit.declarationOfInterests);
  zip.file('06_Funding_and_Data_Availability.txt', kit.fundingDataStatement);
  zip.file('07_CRediT_Author_Statement.txt', kit.creditStatement);
  zip.file('08_AI_Declaration_Statement.txt', kit.aiDeclarationStatement);
  if (kit.figurePackage?.items?.length) {
    zip.file(
      '09_Figures_Manifest.txt',
      `Recommended Format: ${kit.figurePackage.recommendedFormat}\n\n` +
        kit.figurePackage.items.map((f) => `Figure ${f.index} [${f.label}] -> ${f.file}\nCaption: ${f.caption}`).join('\n\n')
    );
  }
  if (kit.suggestedReviewers?.length) {
    zip.file(
      '10_Suggested_Reviewers.txt',
      kit.suggestedReviewers
        .map((r, i) => `${i + 1}. ${r.name} — ${r.institution || 'Independent'}\n   Field / Recent Work: ${r.recentWork || '—'} (${r.year || '—'})\n   ORCID: ${r.orcid || '—'} | Citations: ${r.citations ?? r.worksCount ?? 0}\n   Rationale: ${r.rationale}`)
        .join('\n\n')
    );
  }
  if (latex) {
    zip.file('manuscript_main.tex', latex);
    const effectiveTpl = templateId || (kit.profile?.id === 'medical-physics-2021' ? 'medphys-2021' : '');
    if (effectiveTpl) {
      const bundle = buildTemplateSubmissionBundle(latex, effectiveTpl, { phase: 'initial' });
      if (bundle?.separateFiles && Array.isArray(bundle.files)) {
        for (const f of bundle.files) {
          if (f?.name && f?.content) zip.file(f.name, f.content);
        }
      }
    } else if (kit.profile.anonymization === 'double-blind' || kit.profile.submissionKit?.separateTitlePage) {
      zip.file('manuscript_anonymized.tex', kit.anonymizedLatex);
    }
  }
  if (siLatex && String(siLatex).trim()) {
    zip.file('supplementary_information.tex', siLatex);
  }
  if (bibText && String(bibText).trim()) {
    zip.file('references.bib', bibText);
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function normalizePersonName(name = '') {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function filterConflictedReviewers(candidates = [], manuscriptAuthors = [], recentCoAuthors = []) {
  const blocked = new Set([...manuscriptAuthors, ...recentCoAuthors].map(normalizePersonName).filter(Boolean));
  const blockedLastNames = new Set(
    [...blocked].map((n) => n.split(' ').at(-1)).filter((l) => l && l.length >= 4)
  );
  const seen = new Set();
  const clean = [];
  for (const cand of candidates) {
    const norm = normalizePersonName(cand.name);
    if (!norm || seen.has(norm)) continue;
    const last = norm.split(' ').at(-1) || '';
    const isSelfOrCoAuthor = blocked.has(norm) || (cand.coAuthors || []).some((co) => blocked.has(normalizePersonName(co)));
    if (isSelfOrCoAuthor) continue;
    seen.add(norm);
    clean.push({
      ...cand,
      conflictStatus: blockedLastNames.has(last) ? 'check_surname' : 'clear',
    });
  }
  return clean;
}

export async function findSuggestedReviewers({ title = '', abstract = '', keywords = [], manuscriptAuthors = [], limit = 7 } = {}) {
  const stop = new Set(['about', 'above', 'after', 'among', 'analysis', 'approach', 'based', 'between', 'paper', 'review', 'study', 'system', 'systems', 'using', 'under', 'untitled', 'manuscript', 'method', 'methods', 'model', 'models', 'towards', 'toward', 'through']);
  const cleanTerms = (str) =>
    cleanPlainText(str)
      .replace(/[^A-Za-z0-9ÄÖÜäöüß\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !stop.has(w.toLowerCase()));

  const kwTerms = (Array.isArray(keywords) ? keywords : []).map((k) => cleanPlainText(k)).filter(Boolean).slice(0, 4);
  const titleTerms = cleanTerms(title).slice(0, 6);
  const absTerms = cleanTerms(abstract).slice(0, 6);
  const primaryQuery = [...kwTerms, ...titleTerms].join(' ').trim() || absTerms.join(' ').trim() || 'scientific optimization modeling';
  const fallbackQuery = (titleTerms.slice(0, 3).join(' ') || absTerms.slice(0, 3).join(' ') || kwTerms.slice(0, 2).join(' ')).trim();

  const candidates = [];
  const recentCoAuthors = [];
  let usedQuery = primaryQuery;

  const fetchOpenAlexWorks = async (q) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const url = `https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=25&sort=cited_by_count:desc&filter=from_publication_date:2019-01-01`;
      const resp = await fetch(url, {
        headers: { 'User-Agent': '4writing-academic-editor/1.0 (mailto:support@4writing.local)' },
        signal: controller.signal,
      });
      if (!resp.ok) return [];
      const data = await resp.json();
      return Array.isArray(data?.results) ? data.results : [];
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let works = await fetchOpenAlexWorks(primaryQuery);
    if (!works.length && fallbackQuery && fallbackQuery !== primaryQuery) {
      usedQuery = fallbackQuery;
      works = await fetchOpenAlexWorks(fallbackQuery);
    }
    const authorNormSet = new Set((manuscriptAuthors || []).map(normalizePersonName).filter(Boolean));
    for (const work of works) {
      const authorships = work.authorships || [];
      const namesInWork = authorships.map((a) => a.author?.display_name || '').filter(Boolean);
      if (namesInWork.some((n) => authorNormSet.has(normalizePersonName(n)))) {
        recentCoAuthors.push(...namesInWork);
        continue;
      }
      const field = work.primary_topic?.display_name || work.concepts?.[0]?.display_name || '';
      const picks = [authorships[0], authorships[authorships.length - 1]].filter(Boolean);
      for (const a of picks) {
        const name = a.author?.display_name || '';
        if (!name) continue;
        const inst = a.institutions?.[0]?.display_name || '';
        const country = a.institutions?.[0]?.country_code || '';
        candidates.push({
          name,
          institution: inst ? `${inst}${country ? ` (${country})` : ''}` : 'Akademische Einrichtung',
          field: field || 'Fachgebiet laut Publikation',
          orcid: a.author?.orcid || '',
          recentWork: work.title || '',
          year: work.publication_year || '',
          doi: work.doi || '',
          citations: work.cited_by_count || 0,
          worksCount: work.cited_by_count || 0,
          coAuthors: namesInWork,
          rationale: `Publikation: „${String(work.title || '').slice(0, 95)}“ (${work.publication_year || 'aktuell'}, ${work.cited_by_count || 0} Zitationen)${field ? ` · Fachgebiet: ${field}` : ''}. Kein Koautoren-Konflikt im geprüften Fenster erkannt.`,
        });
      }
    }
  } catch {
    // network unavailable
  }

  const filtered = filterConflictedReviewers(candidates, manuscriptAuthors, recentCoAuthors).slice(0, limit);
  return {
    query: usedQuery,
    totalCandidatesScanned: candidates.length,
    excludedConflicts: Math.max(0, candidates.length - filtered.length),
    reviewers: filtered,
  };
}

export function simulateReviewer2Local(latex = '', profile = null) {
  const sections = splitSections(latex);
  const fullText = sections.map((s) => s.text).join(' ');
  const totalWords = fullText.split(/\s+/).filter(Boolean).length;
  const hasMethods = sections.some((s) => s.role === 'methods');
  const hasResults = sections.some((s) => s.role === 'results');
  const hasLimitations = /limitation|einschränkung|caveat|future\s+work/i.test(fullText);
  const hasStats = /\b(?:p\s*[<≤=]|confidence\s+interval|std|standard\s+deviation|anova|t-test|wilcoxon|spearman|pearson|r\^2|rmse|mae|sensitivity|uncertainty)\b/i.test(fullText);
  const hasBaseline = /\b(?:baseline|benchmark|state-of-the-art|sota|compared\s+(?:with|to)|existing\s+methods?|vergleich)\b/i.test(fullText);
  const hasCodeData = /\b(?:github|zenodo|osf|data\s+availability|code\s+availability|reproducib|open\s+source)\b/i.test(fullText);

  const methodSec = sections.find((s) => s.role === 'methods') || sections[0];
  const resultSec = sections.find((s) => s.role === 'results') || sections[Math.min(1, sections.length - 1)];
  const introSec = sections.find((s) => s.role === 'introduction') || sections[0];

  const personas = [
    {
      persona: 'Reviewer #2 · Methodik & Reproduzierbarkeit',
      verdict: hasMethods && hasCodeData ? 'Minor Revision' : 'Major Revision',
      comments: [
        !hasMethods
          ? { severity: 'major', title: 'Methodik-Abschnitt fehlt oder unklar abgegrenzt', detail: 'Die experimentelle/modellbasierte Vorgehensweise muss in einem klar abgegrenzten Methodenabschnitt mit allen Annahmen und Parametern dokumentiert werden.', start: introSec?.start || 0 }
          : { severity: 'minor', title: 'Modellannahmen & Parameter-Sensitivität schärfen', detail: 'Bitte begründen Sie explizit die gewählten Randbedingungen und ergänzen Sie eine kurze Begründung, wie sensibel die Hauptbefunde auf Parameteränderungen reagieren.', start: methodSec?.start || 0 },
        !hasCodeData
          ? { severity: 'major', title: 'Reproduzierbarkeit: Code- & Datenverfügbarkeit fehlt', detail: 'Ohne Verweis auf ein öffentliches Daten-/Code-Repository (z. B. Zenodo/GitHub) oder detaillierte Pseudocode-Angaben ist die Studie kaum reproduzierbar.', start: methodSec?.start || 0 }
          : { severity: 'minor', title: 'Reproduzierbarkeits-Details im SI ergänzen', detail: 'Dokumentieren Sie Software-Versionen, Hardware-Laufzeiten und Zufalls-Seeds im Supplementary Information.', start: methodSec?.start || 0 },
      ],
    },
    {
      persona: 'Reviewer #2 · Daten, Statistik & Validierung',
      verdict: hasResults && hasStats ? 'Minor Revision' : 'Major Revision',
      comments: [
        !hasStats
          ? { severity: 'major', title: 'Statistische Absicherung & Unsicherheitsquantifizierung fehlen', detail: 'Die Ergebnisse nennen Punktwerte, aber kaum Konfidenzintervalle, Fehlermaße (RMSE/MAE/SD) oder Signifikanz-/Sensitivitätstests. Bitte statistisch absichern.', start: resultSec?.start || 0 }
          : { severity: 'minor', title: 'Effektgrößen & Konfidenzintervalle konsistent berichten', detail: 'Prüfen Sie, ob alle im Text genannten Hauptvergleiche konsistent mit Unsicherheitsintervallen und Stichprobengrößen versehen sind.', start: resultSec?.start || 0 },
        !hasBaseline
          ? { severity: 'major', title: 'Baseline-Vergleich gegen State of the Art fehlt', detail: 'Es fehlt ein quantitativer Vergleich gegen mindestens eine etablierte Referenzmethode (Baseline), um den Mehrwert belastbar zu belegen.', start: resultSec?.start || 0 }
          : { severity: 'minor', title: 'Vergleichsbedingungen für Baselines transparent machen', detail: 'Stellen Sie klar, dass alle verglichenen Baselines auf identischen Eingangsdaten und Hyperparameter-Budgets evaluiert wurden.', start: resultSec?.start || 0 },
      ],
    },
    {
      persona: 'Reviewer #2 · Neuheit, Relevanz & Journal-Fit',
      verdict: hasLimitations && totalWords >= 800 ? 'Minor Revision' : 'Major Revision',
      comments: [
        !hasLimitations
          ? { severity: 'major', title: 'Limitationen & Gültigkeitsgrenzen fehlen', detail: 'Jede empirische Arbeit muss explizit benennen, unter welchen Bedingungen die Ergebnisse nicht übertragbar sind. Ergänzen Sie einen klaren Abschnitt „Limitations“.', start: (sections.at(-1)?.start || 0) }
          : { severity: 'minor', title: 'Abgrenzung zur neuesten Literatur schärfen', detail: 'Arbeiten Sie in der Einleitung noch klarer heraus, welche konkrete Forschungslücke gegenüber Arbeiten der letzten 2–3 Jahre geschlossen wird.', start: introSec?.start || 0 },
        {
          severity: 'minor',
          title: `Journal-Fit & Leserschaft (${profile?.name || 'Zieljournal'})`,
          detail: `Stellen Sie in Abstract und Fazit die breitere Implikation für die internationale Leserschaft von ${profile?.name || 'Ihrem Zieljournal'} noch prägnanter heraus.`,
          start: 0,
        },
      ],
    },
  ];

  return {
    venue: profile?.name || 'Allgemeines Fachjournal',
    wordCount: totalWords,
    personas,
    totalComments: personas.reduce((s, p) => s + p.comments.length, 0),
  };
}

export function analyzeRebuttalToneLocal(draft = '') {
  const text = String(draft || '').trim();
  if (!text) {
    return { score: 100, label: 'Leer', issues: [], suggestion: '' };
  }
  const rules = [
    { re: /\b(?:obviously|clearly|as\s+anyone\s+can\s+see|needless\s+to\s+say|offensichtlich|selbstverständlich)\b/gi, label: 'Herablassende/belehrende Formulierung', replace: 'as detailed in the revised manuscript' },
    { re: /\b(?:the\s+reviewer\s+(?:misunderstood|failed\s+to|missed|ignored|did\s+not\s+read)|der\s+gutachter\s+hat\s+(?:nicht\s+verstanden|übersehen|ignoriert))\b/gi, label: 'Konfrontative Schuldzuweisung an Reviewer', replace: 'we apologize that this point was not sufficiently clear in the original version' },
    { re: /\b(?:we\s+(?:strongly\s+)?disagree|this\s+is\s+(?:wrong|incorrect|unfair|irrelevant)|wir\s+widersprechen|das\s+ist\s+falsch)\b/gi, label: 'Defensiver / scharfer Widerspruch', replace: 'we appreciate this perspective and would like to clarify' },
    { re: /!+/g, label: 'Ausrufezeichen wirken im Peer-Review-Rebuttal emotional', replace: '.' },
    { re: /\b(?:already\s+explained|we\s+already\s+stated|wie\s+bereits\s+erklärt)\b/gi, label: 'Ungeduldige Formulierung („bereits erklärt“)', replace: 'we have now made this explanation more explicit' },
  ];

  const issues = [];
  let rewritten = text;
  for (const r of rules) {
    const matches = text.match(r.re);
    if (matches && matches.length) {
      issues.push({ phrase: matches[0], reason: r.label, recommendation: r.replace });
      rewritten = rewritten.replace(r.re, r.replace);
    }
  }
  if (!/^(?:thank\s+you|we\s+thank|vielen\s+dank|wir\s+danken)/i.test(rewritten)) {
    rewritten = `We thank the reviewer for this constructive comment. ${rewritten}`;
  }
  const score = Math.max(25, 100 - issues.length * 22);
  const label = score >= 85 ? 'Diplomatisch & konstruktiv' : score >= 60 ? 'Teilweise defensiv – Glättung empfohlen' : 'Zu konfrontativ – unbedingt diplomatisch umschreiben';
  return {
    score,
    label,
    issues,
    suggestion: rewritten.replace(/\s{2,}/g, ' ').replace(/\.\./g, '.').trim(),
  };
}
