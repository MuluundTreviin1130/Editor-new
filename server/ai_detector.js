// Multi-signal stylometric & optional LLM-calibrated AI text likelihood checker.
// Preserves exact LaTeX source offsets so passages can be highlighted directly in Word/LaTeX views.

const EN_AI_MARKERS = [
  { re: /\b(?:delve(?:s|d)?\s+into|delving\s+into)\b/gi, weight: 22, label: 'Typische KI-Wendung („delve into“)' },
  { re: /\b(?:plays?\s+a\s+(?:crucial|pivotal|vital|key)\s+role)\b/gi, weight: 16, label: 'Typische KI-Wendung („crucial/pivotal role“)' },
  { re: /\b(?:underscore(?:s|d)?\s+the\s+(?:importance|significance|need))\b/gi, weight: 18, label: 'Typische KI-Wendung („underscore the importance“)' },
  { re: /\b(?:rich\s+tapestry|intricate\s+tapestry|ever-evolving\s+landscape|rapidly\s+evolving\s+landscape)\b/gi, weight: 24, label: 'Typische KI-Metapher („tapestry/landscape“)' },
  { re: /\b(?:comprehensive\s+(?:overview|framework|analysis|understanding))\b/gi, weight: 12, label: 'Häufige KI-Formel („comprehensive …“)' },
  { re: /\b(?:it\s+is\s+(?:worth\s+noting|important\s+to\s+note)\s+that)\b/gi, weight: 14, label: 'Typische KI-Einleitung („it is worth noting“)' },
  { re: /\b(?:pave(?:s|d)?\s+the\s+way\s+for|foster(?:s|ing)?\s+(?:innovation|collaboration|sustainability))\b/gi, weight: 16, label: 'Typische KI-Wendung („pave the way / foster“)' },
  { re: /\b(?:multifaceted|holistic\s+approach|seamless(?:ly)?\s+integrat\w+|harness(?:ing)?\s+the\s+(?:power|potential))\b/gi, weight: 15, label: 'Typische KI-Adjektive („multifaceted / holistic / seamless“)' },
  { re: /\b(?:in\s+summary,\s+this\s+(?:study|paper)|in\s+conclusion,\s+this\s+(?:study|paper)\s+(?:highlights|demonstrates|underscores))\b/gi, weight: 14, label: 'Formelhafter KI-Abschluss' },
  { re: /\b(?:not\s+only\s+[^.]{6,70}\s+but\s+also)\b/gi, weight: 10, label: 'Symmetrische „Not only … but also“-Struktur' },
  { re: /\b(?:shed(?:s)?\s+light\s+on|paramount\s+importance|testament\s+to|nuanced\s+understanding)\b/gi, weight: 16, label: 'Typische KI-Phrase' },
];

const DE_AI_MARKERS = [
  { re: /\b(?:spielt\s+eine\s+(?:entscheidende|zentrale|wesentliche)\s+Rolle)\b/gi, weight: 16, label: 'Typische KI-Wendung („entscheidende Rolle“)' },
  { re: /\b(?:darüber\s+hinaus\s+ist\s+es\s+(?:wichtig|entscheidend|bemerkenswert))\b/gi, weight: 16, label: 'Typische KI-Überleitung („darüber hinaus ist es wichtig“)' },
  { re: /\b(?:zusammenfassend\s+lässt\s+sich\s+(?:sagen|festhalten|feststellen))\b/gi, weight: 14, label: 'Formelhafter KI-Abschluss' },
  { re: /\b(?:ganzheitlicher\s+Ansatz|vielschichtige\s+(?:Landschaft|Herausforderung)|nahtlos(?:e|en)?\s+Integration)\b/gi, weight: 18, label: 'Typische KI-Formulierung („ganzheitlich / nahtlos“)' },
  { re: /\b(?:unterstreicht\s+die\s+(?:Bedeutung|Wichtigkeit)|ebnet\s+den\s+Weg\s+für)\b/gi, weight: 16, label: 'Typische KI-Wendung („unterstreicht die Bedeutung“)' },
  { re: /\b(?:es\s+ist\s+bemerkenswert,\s+dass|im\s+Rahmen\s+dieser\s+umfassenden\s+Analyse)\b/gi, weight: 13, label: 'Typische KI-Einleitung' },
];

const TRANSITION_OPENERS = /^(?:furthermore|moreover|additionally|consequently|therefore|however|nevertheless|nonetheless|overall|importantly|notably|specifically|ultimately|darüber hinaus|zudem|folglich|insgesamt|schließlich|dennoch|jedoch),?\s+/i;

function stripLatexKeepingLength(text) {
  // Replace non-prose LaTeX constructs with spaces of identical length so character offsets stay exact.
  let out = String(text || '');
  const blank = (m) => ' '.repeat(m.length);
  out = out.replace(/%[^\n]*/g, blank);
  out = out.replace(/\\begin\{(?:table\*?|figure\*?|equation\*?|align\*?|flalign\*?|gather\*?|multline\*?|tikzpicture|tabularx?|thebibliography|description)\}[\s\S]*?\\end\{(?:table\*?|figure\*?|equation\*?|align\*?|flalign\*?|gather\*?|multline\*?|tikzpicture|tabularx?|thebibliography|description)\}/g, blank);
  out = out.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, blank);
  out = out.replace(/\\(?:cite[a-z]*|ref|eqref|label|pageref|autoref|cref|Cref|bibliography|bibliographystyle|documentclass|usepackage|journal|author|affiliation|cortext|ead|address|begin|end|includegraphics|caption|newcommand|renewcommand|setcounter|tableofcontents|listoffigures|listoftables)\*?(?:\[[^\]]*\])?(?:\{[^{}]*\})*/g, blank);
  out = out.replace(/\\(?:section|subsection|subsubsection|paragraph|chapter|title)\*?(?:\[[^\]]*\])?\{[^{}]*\}/g, blank);
  out = out.replace(/\\(?:textbf|textit|emph|text|textrm|textsf|underline|textsc)\{/g, (m) => ' '.repeat(m.length));
  out = out.replace(/\\[A-Za-z]+\*?(?:\[[^\]]*\])?/g, blank);
  out = out.replace(/[{}~]/g, ' ');
  return out;
}

function extractParagraphSpans(sourceText) {
  const src = String(sourceText || '');
  const docIdx = src.indexOf('\\begin{document}');
  const bodyOffset = docIdx >= 0 ? docIdx + '\\begin{document}'.length : 0;
  const endIdx = src.indexOf('\\end{document}', bodyOffset);
  const bodySlice = endIdx > bodyOffset ? src.slice(bodyOffset, endIdx) : src.slice(bodyOffset);
  const masked = stripLatexKeepingLength(bodySlice);

  const paragraphs = [];
  const paraRe = /[^\n]+(?:\n(?!\s*\n)[^\n]+)*/g;
  let m;
  while ((m = paraRe.exec(masked))) {
    const rawMasked = m[0];
    const clean = rawMasked.replace(/\s+/g, ' ').trim();
    const words = clean.split(/\s+/).filter((w) => /[A-Za-zÄÖÜäöüß]{2,}/.test(w));
    if (words.length < 28) continue;

    // Trim leading/trailing spaces inside masked slice to get exact source span
    const leadSpaces = rawMasked.length - rawMasked.trimStart().length;
    const trailSpaces = rawMasked.length - rawMasked.trimEnd().length;
    const start = bodyOffset + m.index + leadSpaces;
    const end = bodyOffset + m.index + rawMasked.length - trailSpaces;
    if (end <= start) continue;

    paragraphs.push({
      start,
      end,
      clean,
      sourceSnippet: src.slice(start, end),
      words,
    });
  }
  return paragraphs;
}

function splitSentences(cleanText) {
  return String(cleanText || '')
    .split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ0-9„"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 4);
}

function scoreParagraph(para) {
  const sentences = splitSentences(para.clean);
  const words = para.words;
  const wordCount = words.length;
  const reasons = [];

  // 1. Burstiness (sentence length coefficient of variation)
  const sentLengths = sentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  let meanLen = 0;
  let cv = 0.5;
  if (sentLengths.length >= 3) {
    meanLen = sentLengths.reduce((a, b) => a + b, 0) / sentLengths.length;
    const variance = sentLengths.reduce((acc, l) => acc + (l - meanLen) ** 2, 0) / sentLengths.length;
    const sd = Math.sqrt(variance);
    cv = meanLen > 0 ? sd / meanLen : 0.5;
  }
  let burstinessPoints = 0;
  if (sentLengths.length >= 3) {
    if (cv < 0.22 && meanLen >= 14 && meanLen <= 32) {
      burstinessPoints = 26;
      reasons.push(`Sehr gleichmäßige Satzlängen (Burstiness-CV ${(cv * 100).toFixed(0)} %, Ø ${meanLen.toFixed(0)} Wörter)`);
    } else if (cv < 0.32 && meanLen >= 15 && meanLen <= 30) {
      burstinessPoints = 15;
      reasons.push(`Geringe Satzlängenvarianz (Burstiness-CV ${(cv * 100).toFixed(0)} %)`);
    } else if (cv > 0.55) {
      burstinessPoints = -8;
    }
  }

  // 2. LLM marker / cliché density
  let markerPoints = 0;
  const seenLabels = new Set();
  for (const rule of [...EN_AI_MARKERS, ...DE_AI_MARKERS]) {
    const matches = para.clean.match(rule.re);
    if (matches && matches.length) {
      markerPoints += rule.weight * Math.min(2, matches.length);
      if (!seenLabels.has(rule.label)) {
        seenLabels.add(rule.label);
        reasons.push(rule.label);
      }
    }
  }
  markerPoints = Math.min(46, markerPoints);

  // 3. Formulaic transition opener density
  const openerHits = sentences.filter((s) => TRANSITION_OPENERS.test(s)).length;
  const openerRatio = sentences.length ? openerHits / sentences.length : 0;
  let openerPoints = 0;
  if (openerHits >= 2 && openerRatio >= 0.34) {
    openerPoints = 18;
    reasons.push(`Häufige formelhafte Satzanfänge (${openerHits} von ${sentences.length} Sätzen)`);
  } else if (openerHits >= 2 && openerRatio >= 0.22) {
    openerPoints = 9;
  }

  // 4. Lexical smoothness & punctuation uniformity (lack of parentheticals/dashes/numbers lowers human variance)
  const lowerWords = words.map((w) => w.toLowerCase().replace(/[^a-zäöüß-]/g, '')).filter((w) => w.length >= 4);
  const uniqueRatio = lowerWords.length ? new Set(lowerWords).size / lowerWords.length : 0.7;
  const hasSpecificData = /\b\d+(?:[.,]\d+)?\s*(?:%|GW|MW|kW|TWh|MWh|EUR|USD|kg|km|mm|°C|K|Hz|ms|s)\b/.test(para.clean);
  let uniformityPoints = 0;
  if (wordCount >= 60 && uniqueRatio < 0.58) {
    uniformityPoints += 10;
    reasons.push('Wiederholende Wortwahl / geringe lexikalische Streuung');
  }
  if (hasSpecificData) {
    uniformityPoints -= 8; // concrete empirical measurements lower false positives in STEM papers
  }

  // 5. Base prior + clamped confidence (0..96)
  const rawScore = 18 + burstinessPoints + markerPoints + openerPoints + uniformityPoints;
  const confidence = Math.max(4, Math.min(96, Math.round(rawScore)));
  const level = confidence >= 65 ? 'high' : confidence >= 45 ? 'medium' : 'low';

  return {
    start: para.start,
    end: para.end,
    quote: para.clean.slice(0, 220) + (para.clean.length > 220 ? '…' : ''),
    confidence,
    level,
    wordCount,
    sentenceCount: sentences.length,
    metrics: {
      burstinessCv: Number(cv.toFixed(2)),
      meanSentenceWords: Number(meanLen.toFixed(1)),
      markerScore: markerPoints,
      transitionRatio: Number(openerRatio.toFixed(2)),
    },
    reasons: reasons.length
      ? reasons.slice(0, 4)
      : [confidence >= 45 ? 'Gleichmäßiger akademischer Stil mit moderater Satzvarianz' : 'Natürliche Satzvarianz und spezifische Fachsprache'],
  };
}

export function analyzeAiLikelihoodLocal(sourceText) {
  const paragraphs = extractParagraphSpans(sourceText);
  if (!paragraphs.length) {
    return {
      overallConfidence: 0,
      verdict: 'Zu wenig Fließtext für eine zuverlässige Prüfung (mind. ca. 30 Wörter pro Absatz).',
      method: 'Stylometrie (Burstiness, Übergangsmuster & KI-Marker)',
      scannedParagraphs: 0,
      flagged: [],
      allPassages: [],
    };
  }

  const scored = paragraphs.map(scoreParagraph);
  const totalWords = scored.reduce((s, p) => s + p.wordCount, 0) || 1;
  const weighted = scored.reduce((s, p) => s + p.confidence * p.wordCount, 0) / totalWords;
  const overallConfidence = Math.max(4, Math.min(96, Math.round(weighted)));
  const flagged = scored
    .filter((p) => p.confidence >= 45)
    .sort((a, b) => b.confidence - a.confidence);

  const verdict =
    overallConfidence >= 65
      ? 'Mehrere Abschnitte zeigen deutlich KI-typische Muster.'
      : overallConfidence >= 42
        ? 'Gemischtes Bild: Einzelne Passagen wirken KI-typisch oder stark geglättet.'
        : 'Überwiegend natürliche, fachspezifische Schreibweise mit geringer KI-Auffälligkeit.';

  return {
    overallConfidence,
    verdict,
    method: 'Stylometrie (Burstiness, Lexik & KI-Marker, inspiriert von RAID/Fast-DetectGPT)',
    scannedParagraphs: scored.length,
    flagged,
    allPassages: scored,
  };
}

// Deterministic, LaTeX-preserving naturalizer for AI-flagged passages (used as offline fallback or quick polish).
export function humanizePassageLocal(sourceText) {
  const original = String(sourceText || '').trim();
  if (!original) return '';

  // Protect LaTeX commands, citations, math, and environments verbatim
  const tokens = [];
  const pattern = /\\begin\{[^}]+\}(?:\[[^\]]*\])?|\\end\{[^}]+\}|\\[A-Za-z*]+(?:\[[^\]]*\])*\{[^{}]*\}|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\[A-Za-z]+\b/g;
  let masked = original.replace(pattern, (m) => {
    const id = `@@TEX${tokens.length}@@`;
    tokens.push(m);
    return id;
  });

  const matchCase = (orig, rep) => {
    if (!rep) return '';
    return /^[A-ZÄÖÜ]/.test(orig) ? rep[0].toUpperCase() + rep.slice(1) : rep;
  };

  const replacements = [
    // English AI cliché phrases -> direct, concrete academic phrasing
    [/\b(?:it\s+is\s+(?:worth\s+noting|important\s+to\s+note)\s+that)\s+/gi, ''],
    [/\bdelve(?:s)?\s+into\b/gi, (m) => matchCase(m, /s\s+into/i.test(m) ? 'examines' : 'examine')],
    [/\bdelved\s+into\b/gi, (m) => matchCase(m, 'examined')],
    [/\bdelving\s+into\b/gi, (m) => matchCase(m, 'examining')],
    [/\bplays?\s+a\s+(?:crucial|pivotal|vital|key)\s+role\s+in\b/gi, (m) => matchCase(m, /^plays/i.test(m) ? 'is central to' : 'are central to')],
    [/\bunderscore(?:s)?\s+the\s+(?:importance|significance|need)\s+of\b/gi, (m) => matchCase(m, /underscores/i.test(m) ? 'highlights' : 'highlight')],
    [/\b(?:a\s+)?(?:rich|intricate|seamless)\s+tapestry\s+of\b/gi, (m) => matchCase(m, 'a mix of')],
    [/\b(?:an?\s+)?(?:ever-evolving|rapidly\s+evolving)\s+landscape\b/gi, (m) => matchCase(m, 'a changing field')],
    [/\bcomprehensive\s+(overview|framework|analysis|understanding)\b/gi, (m, noun) => matchCase(m, `detailed ${noun}`)],
    [/\bpave(?:s)?\s+the\s+way\s+for\b/gi, (m) => matchCase(m, /paves/i.test(m) ? 'enables' : 'enable')],
    [/\bfoster(?:s)?\s+(innovation|collaboration|sustainability|resilience)\b/gi, (m, noun) => matchCase(m, `${/fosters/i.test(m) ? 'supports' : 'support'} ${noun}`)],
    [/\bseamlessly\s+integrat(e|es|ed|ing)\b/gi, (m, end) => matchCase(m, `combin${end}`)],
    [/\bseamless\s+integration\b/gi, (m) => matchCase(m, 'direct integration')],
    [/\bholistic\s+approach\b/gi, (m) => matchCase(m, 'integrated approach')],
    [/\bmultifaceted\b/gi, (m) => matchCase(m, 'complex')],
    [/\bharness(?:ing)?\s+the\s+(?:power|potential)\s+of\b/gi, (m) => matchCase(m, /ing/i.test(m) ? 'using' : 'use')],
    [/\bshed(?:s)?\s+light\s+on\b/gi, (m) => matchCase(m, /sheds/i.test(m) ? 'clarifies' : 'clarify')],
    [/\bof\s+paramount\s+importance\b/gi, (m) => matchCase(m, 'critical')],
    [/\bcutting-edge\s+paradigms?\b/gi, (m) => matchCase(m, /s$/i.test(m) ? 'recent methods' : 'a recent method')],
    [/\btransformative\s+potential\b/gi, (m) => matchCase(m, 'strong potential')],
    [/\bunprecedented\s+resilience\b/gi, (m) => matchCase(m, 'high resilience')],
    [/\brobust\s+scalability\b/gi, (m) => matchCase(m, 'reliable scaling')],
    [/\bin\s+conclusion,\s+furthermore,\s*/gi, 'Overall, '],
    [/\bin\s+summary,\s+this\s+(study|paper)\s+(?:highlights|demonstrates|underscores)\b/gi, (_, noun) => `Overall, this ${noun} shows`],
    [/\bin\s+conclusion,\s+this\s+(study|paper)\s+(?:highlights|demonstrates|underscores)\b/gi, (_, noun) => `This ${noun} shows`],
    // German AI cliché phrases -> natural academic German
    [/\bspielt\s+eine\s+(?:entscheidende|zentrale|wesentliche)\s+Rolle\b/gi, (m) => matchCase(m, 'ist besonders wichtig')],
    [/\bspielt\b(\s+[^.,;:!?]{2,36}?)\beine\s+(?:entscheidende|zentrale|wesentliche)\s+Rolle\b/gi, (m, mid) => `${matchCase(m, 'ist')}${mid}besonders wichtig`],
    [/\bdarüber\s+hinaus\s+ist\s+es\s+(?:wichtig|entscheidend|bemerkenswert),?\s+dass\s+/gi, ''],
    [/\bes\s+ist\s+bemerkenswert,\s+dass\s+/gi, ''],
    [/\bzusammenfassend\s+lässt\s+sich\s+(?:sagen|festhalten|feststellen),\s+dass\s+/gi, ''],
    [/\bganzheitlicher\s+Ansatz\b/g, 'integrierter Ansatz'],
    [/\bganzheitlichen\s+Ansatz\b/g, 'integrierten Ansatz'],
    [/\bnahtlose\s+Integration\b/g, 'direkte Einbindung'],
    [/\bnahtlosen\s+Integration\b/g, 'direkten Einbindung'],
    [/\bunterstreicht\s+die\s+(?:Bedeutung|Wichtigkeit)\b/gi, (m) => matchCase(m, 'zeigt den Stellenwert')],
    [/\bebnet\s+den\s+Weg\s+für\b/gi, (m) => matchCase(m, 'ermöglicht')],
  ];

  for (const [re, rep] of replacements) {
    masked = masked.replace(re, rep);
  }

  // Strip repeated robotic transition openers when >= 2 appear in the same paragraph
  const openerRe = /(^|[.!?]\s+)(Furthermore|Moreover|Additionally|Consequently|Notably|Importantly|Ultimately|Darüber hinaus|Zudem|Folglich|Schließlich),?\s+([a-zäöüA-ZÄÖÜ])/g;
  let seenOpeners = 0;
  masked = masked.replace(openerRe, (full, prefix, _word, nextChar) => {
    seenOpeners += 1;
    if (seenOpeners === 1) return full; // keep at most one natural connector
    return `${prefix}${nextChar.toUpperCase()}`;
  });

  // Clean whitespace and capitalize sentence starts cleanly
  masked = masked
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/(^|[.!?]\s+)([a-zäöü])/g, (_, pre, ch) => `${pre}${ch.toUpperCase()}`)
    .trim();

  return masked.replace(/@@TEX(\d+)@@/g, (full, idx) => {
    const n = Number(idx);
    return Number.isInteger(n) && tokens[n] !== undefined ? tokens[n] : full;
  });
}

