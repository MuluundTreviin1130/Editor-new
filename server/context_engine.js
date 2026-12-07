// Shared & cross-project manuscript context engine for 4writing AI features.
// Zero external dependencies; works identically on live unsaved Word & LaTeX buffers.

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'our', 'their', 'these', 'those', 'which', 'what', 'when', 'where', 'how', 'why', 'can',
  'could', 'should', 'would', 'will', 'may', 'might', 'does', 'did', 'about', 'over', 'under', 'between',
  'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einer', 'einem', 'einen', 'und', 'oder', 'aber',
  'mit', 'von', 'vom', 'für', 'fuer', 'auf', 'aus', 'bei', 'nach', 'über', 'ueber', 'unter', 'durch',
  'sind', 'ist', 'war', 'waren', 'wird', 'werden', 'wurde', 'wurden', 'hat', 'haben', 'hatte', 'kann',
  'können', 'koennen', 'soll', 'sollen', 'unsere', 'unserer', 'unserem', 'unseren', 'diese', 'dieser',
  'dieses', 'diesem', 'wie', 'was', 'wer', 'wo', 'wann', 'warum', 'nicht', 'auch', 'noch', 'nur', 'sehr',
  'mehr', 'als', 'bei', 'zum', 'zur', 'sich', 'ihr', 'ihre', 'man', 'bitte', 'tragen', 'passen', 'zeigt',
]);

// Section intent clusters (EN + DE) for automatic context routing
const INTENT_CLUSTERS = [
  {
    queryRe: /schlussfolgerung|fazit|conclusion|tragen.*ergebnis|support.*conclusion|beleg|deckung|konsisten/i,
    sectionRe: /abstract|intro|einleitung|frage|question|result|ergebnis|discuss|diskussion|limit|einschränk|conclu|schluss|fazit/i,
    boost: 8,
  },
  {
    queryRe: /method|modell|model|daten|data|experiment|messung|simul|annahm|assumption|aufbau/i,
    sectionRe: /method|model|data|daten|experiment|setup|aufbau|material|simul|verfahren/i,
    boost: 8,
  },
  {
    queryRe: /ergebnis|result|zahl|wert|tabelle|abbildung|table|figure|messwert|auswertung|finding/i,
    sectionRe: /result|ergebnis|finding|auswertung|eval|discuss|diskussion|table|tabelle|figure|abbildung/i,
    boost: 8,
  },
  {
    queryRe: /diskussion|discuss|limitation|einschränk|schwäch|future|ausblick|implikation|bedeutung/i,
    sectionRe: /discuss|diskussion|limit|einschränk|result|ergebnis|conclu|schluss|ausblick|future/i,
    boost: 8,
  },
  {
    queryRe: /literatur|stand der technik|related work|state of the art|zitat|quelle|citation|reference|einleitung|intro/i,
    sectionRe: /intro|einleitung|related|background|hintergrund|literatur|review|state of the art/i,
    boost: 8,
  },
  {
    queryRe: /abstract|zusammenfassung|titel|title|keyword|schlagwort/i,
    sectionRe: /abstract|zusammenfassung|intro|einleitung|result|ergebnis|conclu|schluss/i,
    boost: 7,
  },
];

// Conservative character budgets per provider/model to avoid silent truncation
export function getModelContextBudget(modelId = '') {
  const m = String(modelId || '').toLowerCase();
  if (/gemini/.test(m)) return 120000;
  if (/claude|anthropic/.test(m)) return 100000;
  if (/gpt-4o|gpt-4\.1|openai/.test(m)) return 72000;
  if (/openrouter:free|llama-free|gemma-free|ollama/.test(m)) return 20000;
  if (/openrouter/.test(m)) return 48000;
  if (/groq/.test(m)) return 24000;
  return 32000;
}

function stripLatexInline(raw) {
  let s = String(raw || '');
  s = s.replace(/(^|[^\\])%[^\n]*/g, '$1');
  s = s.replace(/\\(?:textbf|textit|emph|underline|textrm|textsf|texttt|text)\{([^{}]*)\}/g, '$1');
  s = s.replace(/\\(?:label|index|phantom)\{[^{}]*\}/g, '');
  s = s.replace(/\\(?:footnote)\{([^{}]*)\}/g, ' ($1)');
  s = s.replace(/~+/g, ' ');
  s = s.replace(/\\,/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function tokenizeKeywords(text) {
  const words = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9äöüß\-]+/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return [...new Set(words)];
}

function extractBodyRange(sourceText) {
  const src = String(sourceText || '');
  const beginMatch = /\\begin\{document\}/.exec(src);
  const endMatch = /\\end\{document\}/.exec(src);
  const start = beginMatch ? beginMatch.index + beginMatch[0].length : 0;
  const end = endMatch && endMatch.index > start ? endMatch.index : src.length;
  return { start, end, body: src.slice(start, end) };
}

function extractTitle(src) {
  const m = /\\title(?:\[[^\]]*\])?\{([\s\S]*?)\}/.exec(String(src || ''));
  return m ? stripLatexInline(m[1]).slice(0, 220) : '';
}

function extractTablesAndFigures(body, bodyOffset, projectTag) {
  const tables = [];
  const figures = [];

  const tabRe = /\\begin\{(table\*?|longtable)\}([\s\S]*?)\\end\{\1\}/g;
  let m;
  let tabIdx = 0;
  while ((m = tabRe.exec(body)) !== null) {
    tabIdx += 1;
    const raw = m[2] || '';
    const capM = /\\caption(?:\[[^\]]*\])?\{([\s\S]*?)\}/.exec(raw);
    const lblM = /\\label\{([^{}]+)\}/.exec(raw);
    const caption = capM ? stripLatexInline(capM[1]) : `Tabelle ${tabIdx}`;
    const label = lblM ? lblM[1].trim() : '';
    // Extract readable table rows
    const tabBodyM = /\\begin\{tabular[x*]?\}(?:\{[^{}]*\})*(?:\[[^\]]*\])?(?:\{[^{}]*\})*([\s\S]*?)\\end\{tabular[x*]?\}/.exec(raw);
    const rawRows = (tabBodyM ? tabBodyM[1] : raw)
      .replace(/\\(?:toprule|midrule|bottomrule|hline|cline\{[^{}]*\}|cmidrule(?:\([^)]*\))?\{[^{}]*\})/g, '')
      .split(/\\\\/)
      .map((r) => stripLatexInline(r).replace(/\s*&\s*/g, ' | ').trim())
      .filter((r) => r.length > 2)
      .slice(0, 14);
    const anchorId = projectTag ? `${projectTag}:Tab.${tabIdx}` : `Tab.${tabIdx}`;
    tables.push({
      anchorId,
      index: tabIdx,
      caption,
      label,
      offset: bodyOffset + m.index,
      rows: rawRows,
      summary: `[${anchorId}] Tabelle ${tabIdx}${label ? ` (${label})` : ''}: ${caption}${rawRows.length ? '\n' + rawRows.join('\n') : ''}`,
    });
  }

  const figRe = /\\begin\{(figure\*?)\}([\s\S]*?)\\end\{\1\}/g;
  let figIdx = 0;
  while ((m = figRe.exec(body)) !== null) {
    figIdx += 1;
    const raw = m[2] || '';
    const capM = /\\caption(?:\[[^\]]*\])?\{([\s\S]*?)\}/.exec(raw);
    const lblM = /\\label\{([^{}]+)\}/.exec(raw);
    const altM = /%+\s*alt:\s*([^\n]+)/i.exec(raw);
    const caption = capM ? stripLatexInline(capM[1]) : `Abbildung ${figIdx}`;
    const label = lblM ? lblM[1].trim() : '';
    const altText = altM ? altM[1].trim() : '';
    const anchorId = projectTag ? `${projectTag}:Fig.${figIdx}` : `Fig.${figIdx}`;
    figures.push({
      anchorId,
      index: figIdx,
      caption,
      label,
      altText,
      offset: bodyOffset + m.index,
      summary: `[${anchorId}] Abbildung ${figIdx}${label ? ` (${label})` : ''}: ${caption}${altText ? ` (Alt: ${altText})` : ''}`,
    });
  }

  return { tables, figures };
}

function extractDomainTerminology(cleanFullText) {
  const counts = new Map();
  // Capture acronyms (e.g. PV, CHP, BESS, LCOE) and capitalized/hyphenated technical terms
  const acronymRe = /\b[A-Z]{2,8}(?:-[A-Z0-9]{1,5})?\b/g;
  for (const m of cleanFullText.matchAll(acronymRe)) {
    const tok = m[0];
    if (/^(II|III|IV|VI|PDF|TEX|URL|DOI|AND|NOT|THE|FOR)$/.test(tok)) continue;
    counts.set(tok, (counts.get(tok) || 0) + 2);
  }
  const termRe = /\b[A-Za-zÄÖÜäöüß]{6,}(?:-[A-Za-zÄÖÜäöüß]{3,})?\b/g;
  for (const m of cleanFullText.matchAll(termRe)) {
    const low = m[0].toLowerCase();
    if (STOPWORDS.has(low)) continue;
    counts.set(m[0], (counts.get(m[0]) || 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 28)
    .map(([t]) => t);
}

export function parseManuscriptStructure(sourceText = '', { projectId = 'current', projectName = 'Aktuelles Manuskript', projectTag = '' } = {}) {
  const src = String(sourceText || '');
  const title = extractTitle(src);
  const { start: bodyStart, body } = extractBodyRange(src);
  const { tables, figures } = extractTablesAndFigures(body, bodyStart, projectTag);

  const sections = [];
  const anchors = [];

  // Extract abstract if present
  const absM = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/.exec(body);
  if (absM) {
    const absClean = stripLatexInline(absM[1]);
    if (absClean) {
      const anchorId = projectTag ? `${projectTag}:S0.P1` : 'S0.P1';
      const para = {
        anchorId,
        projectId,
        projectName,
        sectionIndex: 0,
        sectionTitle: 'Abstract',
        paragraphIndex: 1,
        offset: bodyStart + absM.index,
        text: absM[1].trim(),
        cleanText: absClean,
      };
      anchors.push(para);
      sections.push({
        index: 0,
        level: 1,
        title: 'Abstract',
        projectId,
        projectName,
        startOffset: bodyStart + absM.index,
        endOffset: bodyStart + absM.index + absM[0].length,
        paragraphs: [para],
        charCount: absClean.length,
      });
    }
  }

  // Split remaining body by \section / \subsection / \subsubsection
  const headingRe = /\\(section|subsection|subsubsection)\*?(?:\[[^\]]*\])?\{([\s\S]*?)\}/g;
  const headings = [];
  let hm;
  while ((hm = headingRe.exec(body)) !== null) {
    const level = hm[1] === 'section' ? 1 : hm[1] === 'subsection' ? 2 : 3;
    headings.push({
      level,
      title: stripLatexInline(hm[2]) || 'Abschnitt',
      start: hm.index,
      contentStart: hm.index + hm[0].length,
    });
  }

  const addSectionBlocks = (secIdx, level, secTitle, rawChunk, chunkOffset) => {
    // Strip float environments (already parsed structurally) and abstract
    const stripped = rawChunk
      .replace(/\\begin\{(table\*?|longtable|figure\*?|abstract)\}[\s\S]*?\\end\{\1\}/g, '\n\n')
      .replace(/\\(?:maketitle|tableofcontents|listoffigures|listoftables|bibliography\{[^{}]*\}|bibliographystyle\{[^{}]*\}|printbibliography)/g, '');
    const rawParas = stripped.split(/\n\s*\n/);
    const paras = [];
    let cursor = 0;
    let pNum = 0;
    for (const rawP of rawParas) {
      const idxInRaw = rawChunk.indexOf(rawP.trim().slice(0, 40), cursor);
      const localOffset = idxInRaw >= 0 ? idxInRaw : cursor;
      cursor = localOffset + rawP.length;
      const clean = stripLatexInline(rawP);
      if (clean.length < 8) continue;
      pNum += 1;
      const anchorId = projectTag ? `${projectTag}:S${secIdx}.P${pNum}` : `S${secIdx}.P${pNum}`;
      const paraObj = {
        anchorId,
        projectId,
        projectName,
        sectionIndex: secIdx,
        sectionTitle: secTitle,
        paragraphIndex: pNum,
        offset: chunkOffset + localOffset,
        text: rawP.trim(),
        cleanText: clean,
      };
      paras.push(paraObj);
      anchors.push(paraObj);
    }
    const charCount = paras.reduce((acc, p) => acc + p.cleanText.length, 0);
    sections.push({
      index: secIdx,
      level,
      title: secTitle,
      projectId,
      projectName,
      startOffset: chunkOffset,
      endOffset: chunkOffset + rawChunk.length,
      paragraphs: paras,
      charCount,
    });
  };

  if (!headings.length) {
    addSectionBlocks(1, 1, 'Manuskripttext', body, bodyStart);
  } else {
    // Capture any prose before first heading (excluding frontmatter/abstract)
    const preBody = body.slice(0, headings[0].start).replace(/\\begin\{frontmatter\}[\s\S]*?\\end\{frontmatter\}/g, '');
    if (stripLatexInline(preBody).length > 40) {
      addSectionBlocks(sections.length ? sections.length : 1, 1, 'Vorspann', preBody, bodyStart);
    }
    for (let i = 0; i < headings.length; i += 1) {
      const h = headings[i];
      const nextStart = i + 1 < headings.length ? headings[i + 1].start : body.length;
      const chunk = body.slice(h.contentStart, nextStart);
      addSectionBlocks(sections.length + 1, h.level, h.title, chunk, bodyStart + h.contentStart);
    }
  }

  const citationKeys = [...new Set([...src.matchAll(/\\(?:cite|citep|citet|parencite|textcite|autocite)(?:\[[^\]]*\])*\{([^{}]+)\}/g)]
    .flatMap((m) => m[1].split(',').map((k) => k.trim()).filter(Boolean)))];

  const allClean = sections.flatMap((s) => s.paragraphs.map((p) => p.cleanText)).join(' ');
  const terminology = extractDomainTerminology(allClean);

  return {
    projectId,
    projectName,
    projectTag,
    title,
    sections,
    tables,
    figures,
    anchors,
    citationKeys,
    terminology,
    totalChars: allClean.length,
  };
}

function renderSectionForPrompt(sec, { includeProjectPrefix = false } = {}) {
  const prefix = includeProjectPrefix ? `${sec.projectName} · ` : '';
  const lines = [`### ${prefix}${sec.title}`];
  for (const p of sec.paragraphs) {
    lines.push(`[${p.anchorId}] ${p.cleanText}`);
  }
  return lines.join('\n');
}

function scoreSectionForQuery(sec, query, queryKeywords) {
  let score = 0;
  const titleLow = sec.title.toLowerCase();
  const bodyLow = sec.paragraphs.map((p) => p.cleanText).join(' ').toLowerCase();

  for (const cluster of INTENT_CLUSTERS) {
    if (cluster.queryRe.test(query) && cluster.sectionRe.test(titleLow)) {
      score += cluster.boost;
    }
  }
  for (const kw of queryKeywords) {
    if (titleLow.includes(kw)) score += 4;
    if (bodyLow.includes(kw)) score += 1.5;
  }
  // Slight baseline preference for Abstract, Results, Discussion, Conclusion when question is general
  if (/abstract|ergebnis|result|diskussion|discuss|conclu|schluss/i.test(titleLow)) score += 1;
  return score;
}

export function buildNeighborContext(sourceText = '', start = 0, end = 0) {
  const src = String(sourceText || '');
  const s = Math.max(0, Number(start) || 0);
  const e = Math.max(s, Number(end) || s);
  const before = stripLatexInline(src.slice(Math.max(0, s - 420), s));
  const after = stripLatexInline(src.slice(e, Math.min(src.length, e + 420)));
  return { before, after };
}

export function resolveManuscriptContext({
  mode = 'auto',
  task = 'chat',
  question = '',
  sourceText = '',
  projectId = 'current',
  projectName = 'Aktuelles Manuskript',
  selection = null,
  extraProjects = [],
  modelId = '',
  budgetOverride = 0,
  includeComments = false,
  commentsText = '',
  includeAttachments = false,
  attachmentsText = '',
  includeReviewerNotes = false,
  reviewerNoteText = '',
  diffSummary = '',
} = {}) {
  const normalizedMode = ['auto', 'selection', 'full', 'cross_project', 'chat_only'].includes(mode) ? mode : 'auto';
  const budget = Math.max(2500, Number(budgetOverride) || getModelContextBudget(modelId));

  // Mode: Nur Chat -> guaranteed 0 manuscript characters
  if (normalizedMode === 'chat_only') {
    return {
      mode: 'chat_only',
      contextText: '',
      sectionsUsed: [],
      projectsUsed: [],
      skippedSections: [],
      anchors: [],
      terminology: [],
      citationKeys: [],
      requiresMapReduce: false,
      chunks: [],
      summaryLabel: 'Nur Chat (kein Manuskriptkontext)',
    };
  }

  const primaryStruct = parseManuscriptStructure(sourceText, {
    projectId,
    projectName,
    projectTag: normalizedMode === 'cross_project' ? 'P1' : '',
  });

  // Explicit opt-in supplemental blocks (never attached unless explicitly enabled)
  const optInBlocks = [];
  if (includeComments && String(commentsText || '').trim()) {
    optInBlocks.push(`### Ausgewählte Team-Kommentare\n${String(commentsText).trim().slice(0, 3000)}`);
  }
  if (includeAttachments && String(attachmentsText || '').trim()) {
    optInBlocks.push(`### Ausgewählte Anhänge & Projekt-Materialien\n${String(attachmentsText).trim().slice(0, 12000)}`);
  }
  if (includeReviewerNotes && String(reviewerNoteText || '').trim()) {
    optInBlocks.push(`### Aktiver Gutachterpunkt\n${String(reviewerNoteText).trim().slice(0, 3500)}`);
  }
  if (String(diffSummary || '').trim()) {
    optInBlocks.push(`### Nachgewiesene Änderungen seit eingereichtem Stand\n${String(diffSummary).trim().slice(0, 4500)}`);
  }
  const optInText = optInBlocks.join('\n\n');

  // Mode: Markierte Stelle (also used for style & translation tasks)
  if (normalizedMode === 'selection') {
    const selText = String(selection?.text || '').trim();
    if (!selText) {
      return {
        mode: 'selection',
        emptySelection: true,
        warning: 'Keine Textstelle markiert. Bitte markiere zuerst einen Satz oder Absatz im Editor oder wechsle den Kontext auf „Automatisch“.',
        contextText: '',
        sectionsUsed: [],
        projectsUsed: [projectName],
        skippedSections: [],
        anchors: [],
        terminology: primaryStruct.terminology,
        citationKeys: primaryStruct.citationKeys,
        requiresMapReduce: false,
        chunks: [],
        summaryLabel: 'Markierte Stelle (keine Auswahl)',
      };
    }
    const neighbors = buildNeighborContext(sourceText, selection?.start, selection?.end);
    const parts = [
      `### Markierte Textstelle (${projectName})\n${selText}`,
      neighbors.before ? `### Vorheriger Kontext\n${neighbors.before}` : '',
      neighbors.after ? `### Nachfolgender Kontext\n${neighbors.after}` : '',
      primaryStruct.terminology.length
        ? `### Fachbegriffe im Manuskript (Terminologie-Konsistenz)\n${primaryStruct.terminology.slice(0, 18).join(', ')}`
        : '',
      optInText,
    ].filter(Boolean);

    return {
      mode: 'selection',
      contextText: parts.join('\n\n'),
      sectionsUsed: ['Markierte Stelle'],
      projectsUsed: [projectName],
      skippedSections: [],
      anchors: [
        {
          anchorId: 'Auswahl',
          projectId,
          projectName,
          sectionTitle: 'Markierte Stelle',
          paragraphIndex: 1,
          offset: Number(selection?.start || 0),
          snippet: selText.slice(0, 140),
        },
      ],
      terminology: primaryStruct.terminology,
      citationKeys: primaryStruct.citationKeys,
      requiresMapReduce: false,
      chunks: [],
      summaryLabel: 'Markierte Stelle (+ Terminologie)',
    };
  }

  // Collect all project structures (1 for auto/full, 1 + selected extras for cross_project)
  const structures = [primaryStruct];
  if (normalizedMode === 'cross_project' && Array.isArray(extraProjects)) {
    let pIdx = 2;
    for (const ep of extraProjects) {
      const epId = ep?.projectId || ep?.id || `proj-${pIdx}`;
      const epName = ep?.projectName || ep?.name || epId;
      if (!ep?.sourceText || epId === projectId) continue;
      structures.push(
        parseManuscriptStructure(ep.sourceText, {
          projectId: epId,
          projectName: epName,
          projectTag: `P${pIdx}`,
        })
      );
      pIdx += 1;
    }
  }

  const multiProject = structures.length > 1;
  const allSections = structures.flatMap((st) => st.sections);
  const allTables = structures.flatMap((st) => st.tables);
  const allFigures = structures.flatMap((st) => st.figures);
  const allAnchors = structures.flatMap((st) => st.anchors);
  const allCitations = [...new Set(structures.flatMap((st) => st.citationKeys))];
  const allTerminology = [...new Set(structures.flatMap((st) => st.terminology))].slice(0, 30);

  // Mode: Full or Cross-Project full scan
  if (normalizedMode === 'full' || normalizedMode === 'cross_project') {
    const fullBlocks = [
      ...structures.map((st) => (st.title ? `## Dokument: ${st.projectName} — „${st.title}“` : `## Dokument: ${st.projectName}`)),
      ...allSections.map((sec) => renderSectionForPrompt(sec, { includeProjectPrefix: multiProject })),
      ...(allTables.length ? ['### Tabellen im Manuskript\n' + allTables.map((t) => t.summary).join('\n\n')] : []),
      ...(allFigures.length ? ['### Abbildungslegenden\n' + allFigures.map((f) => f.summary).join('\n')] : []),
      ...(allCitations.length ? [`### Vorhandene Zitatschlüssel (.bib / Text)\n${allCitations.slice(0, 80).join(', ')}`] : []),
      optInText,
    ].filter(Boolean);

    const combined = fullBlocks.join('\n\n');
    const projectsUsed = structures.map((s) => s.projectName);
    const sectionsUsed = allSections.map((s) => (multiProject ? `${s.projectName} · ${s.title}` : s.title));

    if (combined.length <= budget) {
      return {
        mode: normalizedMode,
        contextText: combined,
        sectionsUsed,
        projectsUsed,
        skippedSections: [],
        anchors: allAnchors,
        tables: allTables,
        figures: allFigures,
        terminology: allTerminology,
        citationKeys: allCitations,
        requiresMapReduce: false,
        chunks: [],
        summaryLabel: multiProject
          ? `Projektübergreifend (${projectsUsed.join(' + ')})`
          : `Gesamtes Manuskript (${sectionsUsed.length} Abschnitte${allTables.length ? `, ${allTables.length} Tab.` : ''}${allFigures.length ? `, ${allFigures.length} Abb.` : ''})`,
      };
    }

    // Exceeds model context budget -> build ordered section chunks for Map-Reduce (NO silent truncation!)
    const chunkBudget = Math.max(2400, Math.floor(budget * 0.72));
    const chunks = [];
    let currentText = '';
    let currentLabels = [];
    const pushChunk = () => {
      if (!currentText.trim()) return;
      chunks.push({
        index: chunks.length + 1,
        sectionLabels: [...currentLabels],
        text: currentText.trim(),
      });
      currentText = '';
      currentLabels = [];
    };

    for (const sec of allSections) {
      const rendered = renderSectionForPrompt(sec, { includeProjectPrefix: multiProject });
      const label = multiProject ? `${sec.projectName} · ${sec.title}` : sec.title;
      if (rendered.length > chunkBudget) {
        // Split very large single section across paragraph boundaries while keeping anchors intact
        pushChunk();
        let subBuf = `### ${label}\n`;
        for (const p of sec.paragraphs) {
          const line = `[${p.anchorId}] ${p.cleanText}\n`;
          if (subBuf.length + line.length > chunkBudget && subBuf.length > label.length + 8) {
            chunks.push({ index: chunks.length + 1, sectionLabels: [label], text: subBuf.trim() });
            subBuf = `### ${label} (Forts.)\n`;
          }
          subBuf += line;
        }
        if (subBuf.trim().length > label.length + 12) {
          chunks.push({ index: chunks.length + 1, sectionLabels: [label], text: subBuf.trim() });
        }
        continue;
      }
      if (currentText.length + rendered.length + 2 > chunkBudget) {
        pushChunk();
      }
      currentText += (currentText ? '\n\n' : '') + rendered;
      currentLabels.push(label);
    }
    if (allTables.length || allFigures.length) {
      const floatText = [
        allTables.length ? '### Tabellen\n' + allTables.map((t) => t.summary).join('\n\n') : '',
        allFigures.length ? '### Abbildungen\n' + allFigures.map((f) => f.summary).join('\n') : '',
      ].filter(Boolean).join('\n\n');
      if (currentText.length + floatText.length > chunkBudget) {
        pushChunk();
      }
      currentText += (currentText ? '\n\n' : '') + floatText;
      currentLabels.push('Tabellen & Abbildungen');
    }
    pushChunk();

    // Cap maximum map chunks sensibly (e.g. 8) and explicitly report any skipped sections
    const MAX_MAP_CHUNKS = 8;
    const activeChunks = chunks.slice(0, MAX_MAP_CHUNKS);
    const skippedChunks = chunks.slice(MAX_MAP_CHUNKS);
    const skippedSections = [...new Set(skippedChunks.flatMap((c) => c.sectionLabels))];
    const processedSections = [...new Set(activeChunks.flatMap((c) => c.sectionLabels))];

    return {
      mode: normalizedMode,
      contextText: combined.slice(0, budget),
      sectionsUsed: processedSections,
      projectsUsed,
      skippedSections,
      anchors: allAnchors,
      tables: allTables,
      figures: allFigures,
      terminology: allTerminology,
      citationKeys: allCitations,
      requiresMapReduce: true,
      chunks: activeChunks,
      optInText,
      summaryLabel: `${multiProject ? 'Projektübergreifend' : 'Gesamtes Manuskript'} (${activeChunks.length} Teilanalysen${skippedSections.length ? `, ${skippedSections.length} Abschn. übersprungen` : ''})`,
    };
  }

  // Mode: Automatisch (smart section retrieval based on question/task)
  const queryKeywords = tokenizeKeywords(`${question} ${task}`);
  const scored = allSections.map((sec, idx) => ({
    sec,
    order: idx,
    score: scoreSectionForQuery(sec, question, queryKeywords),
  }));
  scored.sort((a, b) => b.score - a.score || a.order - b.order);

  const chosen = [];
  const skipped = [];
  let usedChars = optInText.length + 800;

  for (const item of scored) {
    const rendered = renderSectionForPrompt(item.sec, { includeProjectPrefix: false });
    if (!rendered.trim()) continue;
    if (usedChars + rendered.length <= budget || chosen.length === 0) {
      chosen.push({ ...item, rendered: rendered.slice(0, Math.max(1200, budget - usedChars)) });
      usedChars += rendered.length;
    } else {
      skipped.push(item.sec.title);
    }
  }

  // Restore manuscript reading order for clarity
  chosen.sort((a, b) => a.order - b.order);

  // Include matching tables/figures if space allows
  const relevantTables = allTables.filter((t) => {
    const txt = `${t.caption} ${t.rows.join(' ')}`.toLowerCase();
    return queryKeywords.some((k) => txt.includes(k)) || /tabelle|table|zahl|ergebnis|result/i.test(question);
  });
  const relevantFigures = allFigures.filter((f) => {
    const txt = `${f.caption} ${f.altText}`.toLowerCase();
    return queryKeywords.some((k) => txt.includes(k)) || /abbildung|figure|fig\.|grafik/i.test(question);
  });

  const blocks = [
    primaryStruct.title ? `## Manuskripttitel: ${primaryStruct.title}` : '',
    ...chosen.map((c) => c.rendered),
    relevantTables.length ? '### Relevante Tabellen\n' + relevantTables.slice(0, 4).map((t) => t.summary).join('\n\n') : '',
    relevantFigures.length ? '### Relevante Abbildungslegenden\n' + relevantFigures.slice(0, 6).map((f) => f.summary).join('\n') : '',
    primaryStruct.citationKeys.length ? `### Vorhandene Zitatschlüssel\n${primaryStruct.citationKeys.slice(0, 60).join(', ')}` : '',
    optInText,
  ].filter(Boolean);

  const sectionsUsed = chosen.map((c) => c.sec.title);
  return {
    mode: 'auto',
    contextText: blocks.join('\n\n'),
    sectionsUsed,
    projectsUsed: [projectName],
    skippedSections: skipped,
    anchors: allAnchors,
    tables: relevantTables,
    figures: relevantFigures,
    terminology: primaryStruct.terminology,
    citationKeys: primaryStruct.citationKeys,
    requiresMapReduce: false,
    chunks: [],
    summaryLabel: sectionsUsed.length
      ? sectionsUsed.slice(0, 4).join(', ') + (sectionsUsed.length > 4 ? ` (+${sectionsUsed.length - 4})` : '')
      : 'Aktuelles Manuskript',
  };
}

export function extractReferencedAnchors(answerText = '', anchors = [], tables = [], figures = []) {
  const txt = String(answerText || '');
  const byId = new Map();
  for (const a of anchors || []) byId.set(a.anchorId, a);
  for (const t of tables || []) {
    byId.set(t.anchorId, {
      anchorId: t.anchorId,
      projectId: 'current',
      projectName: 'Aktuelles Manuskript',
      sectionTitle: `Tabelle ${t.index}`,
      paragraphIndex: t.index,
      offset: t.offset,
      snippet: t.caption,
    });
  }
  for (const f of figures || []) {
    byId.set(f.anchorId, {
      anchorId: f.anchorId,
      projectId: 'current',
      projectName: 'Aktuelles Manuskript',
      sectionTitle: `Abbildung ${f.index}`,
      paragraphIndex: f.index,
      offset: f.offset,
      snippet: f.caption,
    });
  }

  const found = [];
  const seen = new Set();
  for (const m of txt.matchAll(/\[((?:P\d+:)?(?:S\d+\.P\d+|Tab\.\d+|Fig\.\d+))\]/g)) {
    const id = m[1];
    if (seen.has(id)) continue;
    const hit = byId.get(id);
    if (!hit) continue;
    seen.add(id);
    found.push({
      anchorId: id,
      projectId: hit.projectId,
      projectName: hit.projectName,
      sectionTitle: hit.sectionTitle,
      paragraphIndex: hit.paragraphIndex,
      offset: hit.offset,
      snippet: String(hit.cleanText || hit.snippet || '').slice(0, 140),
    });
  }
  return found.slice(0, 14);
}

// ---------------------------------------------------------------------------
// WCAG 2.2 AA Barrierearme HTML- & MathML-Ansicht (next to PDF preview)
// ---------------------------------------------------------------------------

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const GREEK_MAP = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ',
  eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ',
  sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ',
  Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', infty: '∞', pm: '±', times: '×', cdot: '·',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', approx: '≈', to: '→', rightarrow: '→',
  sum: '∑', int: '∫', prod: '∏', partial: '∂', nabla: '∇', forall: '∀', exists: '∃',
};

function readBalancedGroup(str, startIdx) {
  if (str[startIdx] !== '{') return null;
  let depth = 0;
  for (let i = startIdx; i < str.length; i += 1) {
    if (str[i] === '{') depth += 1;
    else if (str[i] === '}') {
      depth -= 1;
      if (depth === 0) return { content: str.slice(startIdx + 1, i), nextIdx: i + 1 };
    }
  }
  return null;
}

function convertMathTokens(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  let out = '';
  let i = 0;
  const wrapAtom = (atom) => {
    if (!atom) return '<mrow></mrow>';
    if (atom.startsWith('<')) return atom;
    if (/^[0-9]+(?:\.[0-9]+)?$/.test(atom)) return `<mn>${escHtml(atom)}</mn>`;
    if (/^[A-Za-z]+$/.test(atom)) return `<mi>${escHtml(atom)}</mi>`;
    return `<mo>${escHtml(atom)}</mo>`;
  };
  const readNextUnit = (idx) => {
    while (idx < s.length && /\s/.test(s[idx])) idx += 1;
    if (idx >= s.length) return { html: '', nextIdx: idx };
    if (s[idx] === '{') {
      const grp = readBalancedGroup(s, idx);
      if (grp) return { html: `<mrow>${convertMathTokens(grp.content)}</mrow>`, nextIdx: grp.nextIdx };
    }
    if (s[idx] === '\\') {
      const m = /^\\([A-Za-z]+)/.exec(s.slice(idx));
      if (m) {
        const cmd = m[1];
        const afterCmd = idx + m[0].length;
        if (cmd === 'frac') {
          const g1 = readBalancedGroup(s, afterCmd);
          const g2 = g1 ? readBalancedGroup(s, g1.nextIdx) : null;
          if (g1 && g2) {
            return {
              html: `<mfrac><mrow>${convertMathTokens(g1.content)}</mrow><mrow>${convertMathTokens(g2.content)}</mrow></mfrac>`,
              nextIdx: g2.nextIdx,
            };
          }
        }
        if (cmd === 'sqrt') {
          const g1 = readBalancedGroup(s, afterCmd);
          if (g1) return { html: `<msqrt>${convertMathTokens(g1.content)}</msqrt>`, nextIdx: g1.nextIdx };
        }
        if (cmd === 'text' || cmd === 'mathrm' || cmd === 'mathbf') {
          const g1 = readBalancedGroup(s, afterCmd);
          if (g1) return { html: `<mtext>${escHtml(g1.content)}</mtext>`, nextIdx: g1.nextIdx };
        }
        if (GREEK_MAP[cmd]) return { html: `<mo>${GREEK_MAP[cmd]}</mo>`, nextIdx: afterCmd };
        return { html: `<mi>${escHtml(cmd)}</mi>`, nextIdx: afterCmd };
      }
      return { html: '', nextIdx: idx + 1 };
    }
    const numMatch = /^[0-9]+(?:\.[0-9]+)?/.exec(s.slice(idx));
    if (numMatch) return { html: `<mn>${escHtml(numMatch[0])}</mn>`, nextIdx: idx + numMatch[0].length };
    if (/[A-Za-z]/.test(s[idx])) return { html: `<mi>${escHtml(s[idx])}</mi>`, nextIdx: idx + 1 };
    return { html: wrapAtom(s[idx]), nextIdx: idx + 1 };
  };

  while (i < s.length) {
    if (/\s/.test(s[i])) {
      i += 1;
      continue;
    }
    const unit = readNextUnit(i);
    i = unit.nextIdx;
    let baseHtml = unit.html;
    let subHtml = '';
    let supHtml = '';
    while (i < s.length && (s[i] === '_' || s[i] === '^')) {
      const marker = s[i];
      i += 1;
      const arg = readNextUnit(i);
      i = arg.nextIdx;
      if (marker === '_') subHtml = arg.html;
      else supHtml = arg.html;
    }
    if (subHtml && supHtml) out += `<msubsup>${baseHtml}${subHtml}${supHtml}</msubsup>`;
    else if (subHtml) out += `<msub>${baseHtml}${subHtml}</msub>`;
    else if (supHtml) out += `<msup>${baseHtml}${supHtml}</msup>`;
    else out += baseHtml;
  }
  return out;
}

export function latexMathToMathML(latexExpr = '', display = false) {
  const clean = String(latexExpr || '').trim();
  if (!clean) return '';
  const body = convertMathTokens(clean);
  const modeAttr = display ? ' display="block"' : '';
  return `<math xmlns="http://www.w3.org/1998/Math/MathML"${modeAttr} aria-label="${escHtml(clean)}"><mrow>${body}</mrow></math>`;
}

export function buildAccessibleManuscriptHtml(sourceText = '', { title = 'Manuskript', language = 'de', citations = {} } = {}) {
  const raw = String(sourceText || '');
  const struct = parseManuscriptStructure(raw, { projectName: title });
  const docTitle = struct.title || title || 'Manuskript';
  const parts = [];
  parts.push(`<article lang="${escHtml(language)}" aria-label="${escHtml(docTitle)}" class="a11y-manuscript-article">`);
  parts.push(`<header class="a11y-doc-header"><h1>${escHtml(docTitle)}</h1>`);
  if (struct.abstract) {
    parts.push(`<section aria-labelledby="a11y-abstract-h"><h2 id="a11y-abstract-h">Abstract</h2><p>${escHtml(struct.abstract)}</p></section>`);
  }
  parts.push(`</header>`);

  const formatInlineAccessible = (text) => {
    let out = escHtml(text);
    // Render inline math $...$ as MathML
    out = out.replace(/\$([^$\n]+)\$/g, (_m, expr) => latexMathToMathML(expr, false));
    // Render \cite{key} cleanly
    out = out.replace(/\\(?:cite|citep|citet|autocite)\*?\{([^{}]+)\}/g, (_m, keys) => {
      const labels = keys.split(',').map((k) => citations[k.trim()] || k.trim());
      return `<cite>[${escHtml(labels.join('; '))}]</cite>`;
    });
    return out;
  };

  for (const sec of struct.sections || []) {
    if (sec.title === 'Abstract') continue;
    const tag = sec.level === 1 ? 'h2' : sec.level === 2 ? 'h3' : 'h4';
    const secId = `a11y-sec-${sec.index}`;
    parts.push(`<section aria-labelledby="${secId}" data-offset="${sec.offset}">`);
    parts.push(`<${tag} id="${secId}">${escHtml(sec.title)}</${tag}>`);
    for (const p of sec.paragraphs || []) {
      const pText = p.cleanText || '';
      if (!pText) continue;
      parts.push(`<p data-anchor="${escHtml(p.anchorId)}">${formatInlineAccessible(pText)}</p>`);
    }
    parts.push(`</section>`);
  }

  // Extract display equations as semantic MathML blocks
  const eqRe = /\\begin\{(equation|align|gather)\*?\}([\s\S]*?)\\end\{\1\*?\}/g;
  const equations = [];
  let em;
  while ((em = eqRe.exec(raw)) !== null) {
    const cleaned = em[2].replace(/\\label\{[^{}]+\}/g, '').trim();
    if (cleaned) equations.push(cleaned);
  }
  if (equations.length) {
    parts.push(`<section aria-labelledby="a11y-eq-h"><h2 id="a11y-eq-h">Gleichungen (MathML)</h2>`);
    equations.forEach((eq, idx) => {
      parts.push(`<figure class="a11y-math-block" aria-label="Gleichung ${idx + 1}">${latexMathToMathML(eq, true)}<figcaption>Gleichung (${idx + 1})</figcaption></figure>`);
    });
    parts.push(`</section>`);
  }

  // Extract tables with real <thead> and <th scope="col">
  const tabRe = /\\begin\{table\*?\}([\s\S]*?)\\end\{table\*?\}/g;
  let tabIdx = 0;
  let tm;
  while ((tm = tabRe.exec(raw)) !== null) {
    tabIdx += 1;
    const block = tm[1];
    const cap = /\\caption(?:\[[^\]]*\])?\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/.exec(block)?.[1] || `Tabelle ${tabIdx}`;
    const tabularM = /\\begin\{tabularx?\}(?:\{[^{}]*\})?\{[^{}]*\}([\s\S]*?)\\end\{tabularx?\}/.exec(block);
    if (!tabularM) continue;
    const rows = tabularM[1]
      .replace(/\\(?:toprule|midrule|bottomrule|hline|cline\{[^{}]*\})/g, '')
      .split(/\\\\/)
      .map((r) => r.trim())
      .filter((r) => r && r.includes('&'));
    if (!rows.length) continue;
    const headerCells = rows[0].split('&').map((c) => stripLatexInline(c));
    const bodyRows = rows.slice(1).map((r) => r.split('&').map((c) => stripLatexInline(c)));
    parts.push(`<figure class="a11y-table-wrap"><table class="a11y-table"><caption>${escHtml(stripLatexInline(cap))}</caption><thead><tr>`);
    for (const h of headerCells) parts.push(`<th scope="col">${escHtml(h)}</th>`);
    parts.push(`</tr></thead><tbody>`);
    for (const row of bodyRows) {
      parts.push(`<tr>`);
      row.forEach((cell, cIdx) => {
        if (cIdx === 0) parts.push(`<th scope="row">${escHtml(cell)}</th>`);
        else parts.push(`<td>${escHtml(cell)}</td>`);
      });
      parts.push(`</tr>`);
    }
    parts.push(`</tbody></table></figure>`);
  }

  // Extract figures with explicit alt-text support (\includegraphics[alt={...}] or \caption)
  const figRe = /\\begin\{figure\*?\}([\s\S]*?)\\end\{figure\*?\}/g;
  let figIdx = 0;
  let fm;
  while ((fm = figRe.exec(raw)) !== null) {
    figIdx += 1;
    const block = fm[1];
    const cap = stripLatexInline(/\\caption(?:\[[^\]]*\])?\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/.exec(block)?.[1] || '');
    const altM = /alt\s*=\s*(?:\{([^{}]+)\}|([^,\]]+))/i.exec(block);
    const altText = stripLatexInline(altM ? (altM[1] || altM[2]) : '') || cap || `Abbildung ${figIdx} (Alternativtext noch ergänzen)`;
    const missingAlt = !altM && !cap;
    const imgName = /\\includegraphics(?:\[[^\]]*\])?\{([^{}]+)\}/.exec(block)?.[1] || '';
    parts.push(
      `<figure class="a11y-figure">` +
        (imgName ? `<img src="/project/image?name=${encodeURIComponent(imgName)}" alt="${escHtml(altText)}" loading="lazy">` : '') +
        `<figcaption><strong>Abbildung ${figIdx}:</strong> ${escHtml(cap || imgName || 'Ohne Beschriftung')}${
          missingAlt ? ' <span class="a11y-warn-tag">Hinweis: Alternativtext fehlt</span>' : ''
        }</figcaption></figure>`
    );
  }

  parts.push(`</article>`);
  return {
    html: parts.join('\n'),
    stats: {
      sections: (struct.sections || []).length,
      tables: tabIdx,
      figures: figIdx,
      equations: equations.length,
    },
  };
}

