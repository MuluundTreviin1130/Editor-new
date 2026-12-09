// Scientific Quality Assurance & Consistency Suite (deterministic + whole-manuscript AI deep review)
// Covers:
// 1. Consistency & Citation checks (.bib missing/unused keys, broken \ref/\eqref, SI Fig. S1/Table S1, undefined abbreviations + Nomenclature generator)
// 2. Claim-to-Evidence (Beleg-Audit): flags strong empirical/causal/comparative claims without \cite or \ref
// 3. Numbers & Metrics consistency across Abstract, Methods, Results, Discussion, Conclusion
// 4. Red-Thread Matrix (Roter-Faden-Matrix): maps Research Questions / Hypotheses from Intro/Abstract to Methods, Results, Conclusion

import { resolveManuscriptContext } from './context_engine.js';

const COMMON_ACRONYMS = new Set([
  'EU', 'US', 'USA', 'UK', 'UN', 'WHO', 'OECD', 'IEEE', 'ACM', 'PDF', 'HTML', 'CSS', 'XML', 'JSON',
  'URL', 'URI', 'DOI', 'ISBN', 'ISSN', 'HTTP', 'HTTPS', 'API', 'CPU', 'GPU', 'RAM', 'SQL', 'AI',
  'ML', 'DL', 'NLP', 'LLM', 'SI', 'CO', 'NO', 'SO', 'CH', 'PH', 'MW', 'GW', 'KW', 'TW', 'MWH',
  'GWH', 'KWH', 'TWH', 'USD', 'EUR', 'GBP', 'GDP', 'KPI', 'MAX', 'MIN', 'AVG', 'STD', 'SD', 'SE',
  'CI', 'OR', 'RR', 'HR', 'IQR', 'RMSE', 'MAE', 'MAPE', 'ANOVA', 'PCA', 'SVM', 'CNN', 'RNN', 'GAN',
  'PV', 'EV', 'AC', 'DC', 'LED', 'HVAC', 'CHP', 'DH', 'LCA', 'GHG', 'LCOE', 'NPV', 'IRR', 'ROI',
  'CAPEX', 'OPEX', 'MILP', 'LP', 'NLP', 'CFD', 'FEM', 'GIS', 'GPS', 'IOT', 'CSV', 'ZIP', 'PNG',
  'EPS', 'TIFF', 'SVG', 'DPI', 'RGB', 'CMYK', 'UTF', 'ASCII', 'LATEX', 'BIBTEX', 'ORCID', 'CREDIT',
  'FIG', 'TAB', 'EQ', 'SEC', 'REF', 'ET', 'AL', 'VS', 'EG', 'IE', 'CF', 'NB', 'DR', 'PROF', 'INC',
  'LTD', 'GMBH', 'AG', 'DIN', 'ISO', 'IEC', 'EN', 'DE', 'FR', 'IT', 'ES', 'ZH', 'JA', 'KO', 'PT',
]);

export function latexToPlainProse(raw = '') {
  return String(raw || '')
    .replace(/(?<!\\)%[^\n]*/g, ' ')
    .replace(/\\(?:cite|citep|citet|autocite|parencite|textcite|footcite|nocite)\*?(?:\[[^\]]*\])*\{([^}]*)\}/g, (_m, keys) => {
      const list = String(keys || '').split(',').map((k) => k.trim()).filter(Boolean);
      return list.length ? `[${list.length > 1 ? list.length + ' Quellen' : 'Quelle'}]` : '';
    })
    .replace(/\\(?:ref|eqref|autoref|cref|Cref|pageref)\{([^}]*)\}/g, (_m, lbl) => {
      const clean = String(lbl || '').replace(/^(?:fig|tab|eq|sec|sfig|stab):/i, '');
      return clean ? `(${clean})` : '';
    })
    .replace(/\\(?:textbf|textit|emph|underline|texttt|textrm|textsf|textsc|mbox|hbox)\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:section|subsection|subsubsection|paragraph|caption|title)\*?(?:\[[^\]]*\])?\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:begin|end)\{[^}]*\}(?:\[[^\]]*\])?/g, ' ')
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/\\([%&#_$])/g, '$1')
    .replace(/[{}~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractBibKeys(bibText = '') {
  const keys = [];
  const seen = new Set();
  const re = /@[a-zA-Z]+\s*\{\s*([^,\s}]+)\s*,/g;
  let m;
  while ((m = re.exec(String(bibText || ''))) !== null) {
    const k = m[1].trim();
    if (k && !seen.has(k)) {
      seen.add(k);
      keys.push(k);
    }
  }
  return keys;
}

export function extractDocumentBody(latex = '') {
  const src = String(latex || '');
  const start = src.indexOf('\\begin{document}');
  if (start < 0) return { body: src, offset: 0 };
  const bodyStart = start + '\\begin{document}'.length;
  const end = src.indexOf('\\end{document}', bodyStart);
  return {
    body: end > bodyStart ? src.slice(bodyStart, end) : src.slice(bodyStart),
    offset: bodyStart,
  };
}

export function splitSections(latex = '') {
  const { body, offset } = extractDocumentBody(latex);
  const sections = [];
  const abstractMatch = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/i.exec(body);
  if (abstractMatch) {
    sections.push({
      id: 'abstract',
      role: 'abstract',
      title: 'Abstract',
      start: offset + abstractMatch.index,
      end: offset + abstractMatch.index + abstractMatch[0].length,
      raw: abstractMatch[1],
      text: latexToPlainProse(abstractMatch[1]),
    });
  }

  const secRe = /\\section\*?(?:\[[^\]]*\])?\{([^{}]*)\}/g;
  const headers = [];
  let m;
  while ((m = secRe.exec(body)) !== null) {
    headers.push({
      title: latexToPlainProse(m[1]) || m[1].trim(),
      start: m.index,
      contentStart: m.index + m[0].length,
    });
  }

  const classifyRole = (title) => {
    const t = String(title || '').toLowerCase();
    if (/abstract|zusammenfassung/.test(t)) return 'abstract';
    if (/intro|einleitung|background|hintergrund|motivation|related\s+work|state\s+of\s+the\s+art/.test(t)) return 'introduction';
    if (/method|material|model|modell|data|daten|experiment|setup|approach|verfahren|design|framework/.test(t)) return 'methods';
    if (/result|ergebnis|finding|evaluation|auswertung|analyse|analysis|case\s+study|fallstudie|performance/.test(t)) return 'results';
    if (/discuss|diskussion|limitation|einschränkung|implication/.test(t)) return 'discussion';
    if (/conclu|fazit|schluss|summary|outlook|ausblick|future\s+work/.test(t)) return 'conclusion';
    return 'other';
  };

  for (let i = 0; i < headers.length; i++) {
    const cur = headers[i];
    const nextStart = i + 1 < headers.length ? headers[i + 1].start : body.length;
    const raw = body.slice(cur.contentStart, nextStart);
    sections.push({
      id: `sec-${i + 1}`,
      role: classifyRole(cur.title),
      title: cur.title,
      start: offset + cur.start,
      end: offset + nextStart,
      raw,
      text: latexToPlainProse(raw),
    });
  }

  if (!sections.length && body.trim()) {
    sections.push({
      id: 'full',
      role: 'other',
      title: 'Manuskript',
      start: offset,
      end: offset + body.length,
      raw: body,
      text: latexToPlainProse(body),
    });
  }
  return sections;
}

export function auditCitationsAndRefs(latex = '', bibText = '', siLatex = '') {
  const src = String(latex || '');
  const bibKeys = new Set(extractBibKeys(bibText));
  const citedKeys = new Map();
  const citeRe = /\\(?:[a-zA-Z]*cite[a-zA-Z]*)\*?(?:\[[^\]]*\])*\{([^}]*)\}/g;
  let m;
  while ((m = citeRe.exec(src)) !== null) {
    const keys = String(m[1] || '').split(',').map((k) => k.trim()).filter(Boolean);
    for (const key of keys) {
      if (!citedKeys.has(key)) citedKeys.set(key, []);
      citedKeys.get(key).push({ start: m.index, end: m.index + m[0].length });
    }
  }

  const missingBibKeys = [];
  for (const [key, locs] of citedKeys.entries()) {
    if (!bibKeys.has(key)) {
      missingBibKeys.push({
        key,
        count: locs.length,
        start: locs[0].start,
        end: locs[0].end,
        message: `Zitierschlüssel „${key}“ wird im Text genutzt, fehlt aber in der .bib-Datei.`,
      });
    }
  }

  const unusedBibKeys = [];
  for (const key of bibKeys) {
    if (!citedKeys.has(key)) {
      unusedBibKeys.push(key);
    }
  }

  const definedLabels = new Set();
  const labelRe = /\\label\{([^}]+)\}/g;
  while ((m = labelRe.exec(src)) !== null) definedLabels.add(m[1].trim());
  const siLabels = new Set();
  while ((m = labelRe.exec(String(siLatex || ''))) !== null) {
    siLabels.add(m[1].trim());
    definedLabels.add(m[1].trim());
  }

  const brokenRefs = [];
  const refRe = /\\(?:ref|eqref|autoref|cref|Cref|pageref)\{([^}]+)\}/g;
  while ((m = refRe.exec(src)) !== null) {
    const target = m[1].trim();
    if (target && !definedLabels.has(target)) {
      brokenRefs.push({
        label: target,
        start: m.index,
        end: m.index + m[0].length,
        message: `Querverweis \\ref{${target}} hat kein passendes \\label{${target}} im Manuskript oder SI.`,
      });
    }
  }

  // Check Supplementary Information textual mentions (Fig. S1, Table S2, Section S1, Eq. S1)
  const siMentions = [];
  const siRefRe = /\b(?:Fig(?:ure)?\.?|Abb(?:ildung)?\.?|Table|Tab(?:elle)?\.?|Section|Sec\.?|Eq(?:uation)?\.?)\s+S(\d+[a-z]?)\b/gi;
  const siAvailableText = String(siLatex || '');
  while ((m = siRefRe.exec(src)) !== null) {
    const token = m[0];
    const num = m[1];
    const hasSi = siAvailableText.trim().length > 20;
    const hasMatchingLabel = [...siLabels].some((lbl) => new RegExp(`(?:^|[:_-])s?${num}$`, 'i').test(lbl));
    const hasMatchingEnv = hasSi && new RegExp(`(?:figure|table|section|equation)`, 'i').test(siAvailableText);
    siMentions.push({
      mention: token,
      index: num,
      start: m.index,
      end: m.index + m[0].length,
      verified: hasSi && (hasMatchingLabel || hasMatchingEnv),
      message: !hasSi
        ? `Verweis „${token}“ gefunden, aber noch kein Supplementary Information (SI) angelegt.`
        : (!hasMatchingLabel && !hasMatchingEnv)
          ? `Verweis „${token}“ könnte im SI fehlen – Label prüfen.`
          : `SI-Verweis „${token}“ vorhanden.`,
    });
  }

  return {
    totalCitations: citedKeys.size,
    totalBibEntries: bibKeys.size,
    missingBibKeys,
    unusedBibKeys,
    brokenRefs,
    siMentions,
    brokenSiMentions: siMentions.filter((x) => !x.verified),
  };
}

export function auditAbbreviations(latex = '', strictness = 'strict') {
  const { body, offset } = extractDocumentBody(latex);
  const cleanedBody = body
    .replace(/(?<!\\)%[^\n]*/g, (m) => ' '.repeat(m.length))
    .replace(/\\(?:begin|end)\{[^}]*\}/g, (m) => ' '.repeat(m.length))
    .replace(/\\(?:cite|ref|label|url|includegraphics|eqref|autoref|cref)\*?(?:\[[^\]]*\])*\{[^}]*\}/g, (m) => ' '.repeat(m.length));

  const defined = new Map();
  // Match "Full Term (ABC)" or "ABC (Full Term)"
  const defRe1 = /([A-ZÄÖÜa-zäöüß][A-Za-zÄÖÜäöüß0-9\-\s]{5,70}?)\s*\(([A-Z][A-Z0-9\-]{1,7})\)/g;
  let m;
  while ((m = defRe1.exec(cleanedBody)) !== null) {
    const term = m[1].trim().replace(/^(?:the|a|an|der|die|das|ein|eine|of|for|in|and|und)\s+/i, '');
    const abbr = m[2].trim();
    if (!defined.has(abbr)) defined.set(abbr, { abbr, expansion: term, pos: m.index });
  }
  const defRe2 = /\b([A-Z][A-Z0-9\-]{1,7})\s*\(([A-ZÄÖÜa-zäöüß][A-Za-zÄÖÜäöüß0-9\-\s]{4,60})\)/g;
  while ((m = defRe2.exec(cleanedBody)) !== null) {
    const abbr = m[1].trim();
    const term = m[2].trim();
    if (!defined.has(abbr)) defined.set(abbr, { abbr, expansion: term, pos: m.index });
  }

  const occurrences = new Map();
  const abbrRe = /\b([A-Z]{2,6}(?:-[A-Z0-9]{1,3})?)\b/g;
  while ((m = abbrRe.exec(cleanedBody)) !== null) {
    const abbr = m[1];
    if (COMMON_ACRONYMS.has(abbr.toUpperCase())) continue;
    if (/^[IVXLCDM]+$/.test(abbr)) continue; // Roman numerals
    if (!occurrences.has(abbr)) {
      occurrences.set(abbr, { abbr, firstPos: m.index, endPos: m.index + abbr.length, count: 0 });
    }
    occurrences.get(abbr).count++;
  }

  const minUndefinedCount = strictness === 'top_journal' ? 1 : 2;
  const undefinedAbbrs = [];
  const usedBeforeDefinition = [];
  const nomenclature = [];

  for (const [abbr, info] of occurrences.entries()) {
    const def = defined.get(abbr);
    if (!def) {
      if (info.count >= minUndefinedCount) {
        undefinedAbbrs.push({
          abbr,
          count: info.count,
          start: offset + info.firstPos,
          end: offset + info.endPos,
          message: `Abkürzung „${abbr}“ wird ${info.count}× genutzt, aber nie bei Erstnennung ausgeschrieben.`,
        });
      }
      nomenclature.push({ abbr, expansion: 'Definition ergänzen', count: info.count, defined: false });
    } else {
      if (info.firstPos + 3 < def.pos) {
        usedBeforeDefinition.push({
          abbr,
          count: info.count,
          start: offset + info.firstPos,
          end: offset + info.endPos,
          message: `Abkürzung „${abbr}“ erscheint vor ihrer Einführung (${def.expansion}).`,
        });
      }
      nomenclature.push({ abbr, expansion: def.expansion, count: info.count, defined: true });
    }
  }

  nomenclature.sort((a, b) => a.abbr.localeCompare(b.abbr));
  const latexNomenclature = nomenclature.length
    ? [
        '\\section*{Nomenclature / Abkürzungsverzeichnis}',
        '\\begin{description}',
        ...nomenclature.map((n) => `  \\item[${n.abbr}] ${n.expansion}`),
        '\\end{description}',
      ].join('\n')
    : '';

  return {
    defined: [...defined.values()],
    undefinedAbbrs,
    usedBeforeDefinition,
    nomenclature,
    latexNomenclature,
  };
}

export function auditClaimsWithoutEvidence(latex = '', strictness = 'strict', { bibText = '', includeCited = false } = {}) {
  const knownKeys = new Set(extractBibKeys(bibText));
  const { body, offset } = extractDocumentBody(latex);
  const cleanBody = body
    .replace(/\\begin\{abstract\}[\s\S]*?\\end\{abstract\}/gi, (m) => ' '.repeat(m.length))
    .replace(/\\begin\{(?:table|figure|equation|align|tabular|verbatim)\*?\}[\s\S]*?\\end\{(?:table|figure|equation|align|tabular|verbatim)\*?\}/gi, (m) => ' '.repeat(m.length))
    .replace(/(?<!\\)%[^\n]*/g, (m) => ' '.repeat(m.length))
    .replace(/(?<=[^\n}])\n(?=[^\n\\])/g, ' ');

  const baseTrigger = /\b(?:studies\s+(?:show|prove|demonstrate|indicate|confirm|reveal|suggest)|research\s+(?:shows|proves|demonstrates|indicates|suggests)|literature\s+(?:shows|reports|suggests|confirms)|previous\s+(?:work|studies|research)|prior\s+(?:studies|work)|it\s+is\s+(?:well\s+known|widely\s+(?:accepted|recognized|reported))|significantly\s+(?:higher|lower|reduces?|increases?|improves?|outperforms?)|outperforms?\s+(?:existing|conventional|baseline|traditional)|proven\s+to|has\s+been\s+shown\s+to|have\s+been\s+shown\s+to|(?:accounts?\s+for|exceeds?|reaches?)\s+\d+(?:\.\d+)?\s*(?:\\?%)|studien\s+(?:zeigen|belegen|beweisen)|in\s+der\s+literatur|bisherige\s+(?:arbeiten|studien)|es\s+ist\s+bekannt|signifikant\s+(?:höher|niedriger|besser|reduziert|erhöht)|übertrifft\s+(?:bestehende|konventionelle)|verursacht\s+(?:rund|etwa|ca\.?)?\s*\d+(?:\.\d+)?\s*(?:\\?%))/i;
  const strictTrigger = /\b(?:causes?\s+(?:a|an|the|significant|substantial)|leads?\s+to\s+(?:a|an|higher|lower|major|significant)|confirms?\s+that|demonstrates?\s+that|proves?\s+that|clearly\s+(?:shows?|demonstrates?|indicates?)|strongly\s+(?:suggests?|indicates?|correlates?)|superior\s+to|state-of-the-art|novel\s+(?:approach|method|framework)|most\s+effective|best\s+performing|führt\s+zu\s+(?:einer|einem|deutlichen|signifikanten)|beweist\s*,?\s*dass|bestätigt\s*,?\s*dass|zeigt\s+eindeutig|überlegen|neuartig)/i;

  const claims = [];
  const sentenceRe = /[^!?\n]+?(?:[!?]|\.(?=\s|$)|(?=\n|$))/g;
  let m;
  const maxClaims = strictness === 'top_journal' ? 50 : 40;
  while ((m = sentenceRe.exec(cleanBody)) !== null) {
    const raw = m[0];
    if (/\\(?:section|subsection|title|author|caption|label|documentclass|usepackage)\b/.test(raw)) continue;
    const citation = /\\(?:[a-zA-Z]*cite[a-zA-Z]*)\*?(?:\[[^\]]*\])*\{([^}]+)\}/g;
    const citeKeys = [...new Set([...raw.matchAll(citation)].flatMap(hit => hit[1].split(',').map(key => key.trim()).filter(Boolean)))];
    const hasReference = /\\(?:ref|eqref|autoref|cref)\*?\{/.test(raw);
    if (!includeCited && (citeKeys.length || hasReference)) continue;
    const hitBase = baseTrigger.test(raw);
    const hitStrict = strictness !== 'standard' && strictTrigger.test(raw);
    const quantified = /\b(?:report(?:s|ed)?|estim(?:ate|ates|ated)|found|observ(?:e|es|ed)|achiev(?:e|es|ed)|increase[ds]?|reduc(?:e|es|ed|tion)|decreas(?:e|es|ed)|chang(?:e|es|ed)|higher|lower|compared|berichtet|geschätzt|beobachtet|erreicht|steigt|stieg|sinkt|sank|höher|niedriger|geringer)\b/i.test(raw)
      && /\d+(?:[.,]\d+)?\s*(?:\\?%|\b(?:GW|MWp?|kW|MWh|kWh|mg|pp)\b)/i.test(raw);
    if (!hitBase && !hitStrict && !quantified) continue;
    const plain = latexToPlainProse(raw);
    if (plain.length < 24) continue;
    const keywords = plain
      .replace(/[^A-Za-zÄÖÜäöüß0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !/^(?:this|that|these|those|with|from|into|have|been|were|shows?|showed|shown|that|which|studies|research|previous|prior|significantly|higher|lower|wider|diese|dieser|dieses|haben|wurde|wurden|zeigt|zeigen|studien|literatur)$/i.test(w))
      .slice(0, 6)
      .join(' ');
    claims.push({
      start: offset + m.index,
      end: offset + m.index + raw.length,
      excerpt: plain.length > 210 ? plain.slice(0, 207) + '…' : plain,
      query: keywords || plain.slice(0, 60),
      severity: hitBase ? 'major' : 'strict',
      citeKeys,
      missingKeys: citeKeys.filter(key => !knownKeys.has(key)),
      evidence: citeKeys.length ? 'citation' : hasReference ? 'reference' : 'missing',
      reason: citeKeys.length
        ? 'Literaturverweis vorhanden. Prüfe, ob die Quelle genau diese Aussage stützt.'
        : hasReference
          ? 'Interner Verweis vorhanden. Prüfe, ob das Ergebnis die Aussage trägt.'
          : 'Zu dieser empirischen, vergleichenden oder kausalen Aussage fehlt ein direkter Verweis.',
    });
    if (claims.length >= maxClaims) break;
  }
  return claims;
}

export function auditScientificRigor(latex = '', strictness = 'strict') {
  const src = String(latex || '');
  const { body, offset } = extractDocumentBody(src);
  const sections = splitSections(src);
  const findings = [];
  const level = ['standard', 'strict', 'top_journal'].includes(strictness) ? strictness : 'strict';

  // 1. Unreferenced figures & tables + short captions
  const figTabRe = /\\begin\{(figure|table)\*?\}([\s\S]*?)\\end\{\1\*?\}/gi;
  let m;
  while ((m = figTabRe.exec(body)) !== null) {
    const kind = m[1].toLowerCase() === 'figure' ? 'Abbildung' : 'Tabelle';
    const block = m[2];
    const start = offset + m.index;
    const end = start + Math.min(m[0].length, 80);
    const labelM = /\\label\{([^}]+)\}/.exec(block);
    const captionM = /\\caption(?:\[[^\]]*\])?\{([\s\S]*?)\}/.exec(block);
    if (!labelM) {
      findings.push({
        severity: level === 'standard' ? 'minor' : 'major',
        category: 'Abbildungen & Tabellen',
        title: `${kind} ohne \\label{...}`,
        message: `${kind} besitzt kein \\label und kann im Fließtext nicht sauber per \\ref referenziert werden.`,
        start,
        end,
      });
    } else {
      const lbl = labelM[1].trim();
      const refUseRe = new RegExp(`\\\\(?:ref|eqref|autoref|cref|Cref|pageref)\\{${lbl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`);
      if (!refUseRe.test(body)) {
        findings.push({
          severity: 'major',
          category: 'Abbildungen & Tabellen',
          title: `${kind} „${lbl}“ wird im Text nie referenziert`,
          message: `Top-Journals verlangen, dass jede Abbildung/Tabelle explizit im Fließtext diskutiert und per \\ref{${lbl}} verknüpft wird.`,
          start,
          end,
        });
      }
    }
    if (level !== 'standard') {
      const capWords = captionM ? latexToPlainProse(captionM[1]).split(/\s+/).filter(Boolean).length : 0;
      if (!captionM || capWords < (level === 'top_journal' ? 8 : 5)) {
        findings.push({
          severity: level === 'top_journal' ? 'major' : 'minor',
          category: 'Abbildungen & Tabellen',
          title: `${kind} mit zu knapper oder fehlender Beschriftung (${capWords} Wörter)`,
          message: `Beschriftungen sollten selbstständig verständlich sein (Variable, Einheit, Datenbasis / Stichprobe nennen).`,
          start,
          end,
        });
      }
    }
  }

  // 2. Statistical rigor & uncertainty quantification in Results
  const resultsSections = sections.filter((s) => s.role === 'results');
  if (level !== 'standard' && resultsSections.length) {
    const resText = resultsSections.map((s) => s.raw).join('\n');
    const hasStats = /(?:p\s*[<>=≤≥]\s*0?\.\d|\bCI\b|\bSD\b|\bIQR\b|\bRMSE\b|\bMAE\b|\bMAPE\b|R\^2|R²|\\pm|±|\bANOVA\b|t-test|Mann-Whitney|Wilcoxon|bootstrap|confidence interval|standard deviation|Standardabweichung|Konfidenzintervall|Signifikanz|Sensitivität|sensitivity)/i.test(resText);
    if (!hasStats) {
      findings.push({
        severity: 'major',
        category: 'Statistik & Unsicherheit',
        title: 'Ergebnisteil ohne statistische Streuungs-, Fehler- oder Signifikanzmaße',
        message: 'Im Abschnitt „Results“ wurden keine Unsicherheits- oder Gütemaße (z. B. p-Wert, Konfidenzintervall, ± SD, RMSE, R², Sensitivitätsanalyse) gefunden. Gutachter monieren bloße Punktwerte ohne Fehlerbalken.',
        start: resultsSections[0].start,
        end: resultsSections[0].start + 40,
      });
    }
  }

  // 3. Unquantified superlatives & vague magnitude words
  if (level !== 'standard') {
    const cleanBody = body
      .replace(/(?<!\\)%[^\n]*/g, (x) => ' '.repeat(x.length))
      .replace(/\\begin\{(?:table|figure|equation|align)\*?\}[\s\S]*?\\end\{(?:table|figure|equation|align)\*?\}/gi, (x) => ' '.repeat(x.length));
    const vagueRe = /\b(significantly|substantially|dramatically|remarkably|vastly|enormously|hugely|obviously|undoubtedly|clearly\s+superior|groundbreaking|revolutionary|paradigm\s+shift|erheblich|drastisch|enorm|offensichtlich|zweifellos|bahnbrechend)\b/gi;
    let vagueHits = 0;
    const maxVague = level === 'top_journal' ? 14 : 8;
    while ((m = vagueRe.exec(cleanBody)) !== null && vagueHits < maxVague) {
      const winStart = Math.max(0, m.index - 80);
      const winEnd = Math.min(cleanBody.length, m.index + m[0].length + 90);
      const windowStr = cleanBody.slice(winStart, winEnd);
      const hasQuant = /\d+(?:[.,]\d+)?\s*(?:\\?%|p\s*[<>=]|MW|GW|kW|ms|s\b|kg|°C|±|\\pm)|\\cite\{|\\ref\{/.test(windowStr);
      if (!hasQuant) {
        vagueHits++;
        findings.push({
          severity: level === 'top_journal' ? 'major' : 'minor',
          category: 'Präzision & Quantifizierung',
          title: `Unquantifiziertes Steigerungs-/Wertwort „${m[0]}“`,
          message: `Wissenschaftliche Gutachter fordern statt vager Verstärker („${m[0]}“) konkrete Effektgrößen, Prozentwerte, Konfidenzintervalle oder einen Beleg.`,
          start: offset + m.index,
          end: offset + m.index + m[0].length,
        });
      }
    }
  }

  // 4. Mandatory rigor sections (Limitations, Data/Code Availability, Comparative Baseline)
  const fullPlain = latexToPlainProse(body);
  if (fullPlain.split(/\s+/).length >= 180) {
    if (level !== 'standard' && !/\b(?:limitation(?:s)?|threats?\s+to\s+validity|einschränkung(?:en)?|grenzen\s+der\s+(?:studie|methodik|arbeit)|caveats?)\b/i.test(body)) {
      findings.push({
        severity: 'major',
        category: 'Methodische Transparenz',
        title: 'Kein expliziter Abschnitt zu Limitationen / Threats to Validity',
        message: 'Strenge Gutachter erwarten eine offene Diskussion methodischer Grenzen, Annahmen und potenzieller Verzerrungen.',
        start: Math.max(0, src.indexOf('\\end{document}') - 120),
        end: Math.max(0, src.indexOf('\\end{document}') - 60),
      });
    }
    if (level !== 'standard' && !/\b(?:data\s+availability|code\s+availability|reproducib|datenverfügbarkeit|zenodo|github\.com|gitlab\.com|osf\.io|open\s+data)\b/i.test(src)) {
      findings.push({
        severity: level === 'top_journal' ? 'major' : 'minor',
        category: 'Reproduzierbarkeit',
        title: 'Fehlender Nachweis zu Daten- & Code-Verfügbarkeit',
        message: 'Für replizierbare Forschung sollte angegeben werden, wo Datensätze, Parameter und Auswerteskripte (z. B. Zenodo DOI oder GitHub) zugänglich sind.',
        start: Math.max(0, src.indexOf('\\end{document}') - 120),
        end: Math.max(0, src.indexOf('\\end{document}') - 60),
      });
    }
    if (level === 'top_journal' && !/\b(?:baseline|benchmark|ablation|comparison\s+with|compared\s+(?:to|with)|reference\s+(?:case|model|scenario)|vergleich\s+mit|referenzszenario|sensitivitätsanalyse)\b/i.test(body)) {
      findings.push({
        severity: 'major',
        category: 'Top-Journal-Strenge',
        title: 'Keine explizite Baseline-, Benchmark- oder Sensitivitätsprüfung erkannt',
        message: 'Top-Journals lehnen Manuskripte häufig ab, wenn Ergebnisse nicht gegen eine klare Baseline, Referenzmethode oder Sensitivitätsanalyse abgesichert sind.',
        start: resultsSections[0]?.start || offset,
        end: (resultsSections[0]?.start || offset) + 40,
      });
    }
  }

  // 5. Missing Abstract / Methods / Conclusion structure in strict modes
  if (level !== 'standard' && fullPlain.split(/\s+/).length >= 250) {
    const hasMethods = sections.some((s) => s.role === 'methods');
    const hasResults = sections.some((s) => s.role === 'results');
    const hasConcl = sections.some((s) => s.role === 'conclusion');
    if (!hasMethods) {
      findings.push({
        severity: 'major',
        category: 'Struktur & Nachvollziehbarkeit',
        title: 'Kein klar erkennbarer Methoden-/Daten-Abschnitt',
        message: 'Ein eigener Abschnitt (z. B. Methodology / Materials & Methods) ist für die Reproduzierbarkeit zwingend.',
        start: offset,
        end: offset + 40,
      });
    }
    if (!hasResults) {
      findings.push({
        severity: 'minor',
        category: 'Struktur & Nachvollziehbarkeit',
        title: 'Kein klar erkennbarer Ergebnis-Abschnitt',
        message: 'Ergebnisse sollten klar von Methodik und Diskussion abgegrenzt sein.',
        start: offset,
        end: offset + 40,
      });
    }
    if (!hasConcl) {
      findings.push({
        severity: 'minor',
        category: 'Struktur & Nachvollziehbarkeit',
        title: 'Kein explizites Fazit / Conclusion erkannt',
        message: 'Ein Abschlussabschnitt sollte Forschungsfragen direkt beantworten und den Mehrwert präzise zusammenfassen.',
        start: offset,
        end: offset + 40,
      });
    }
  }

  return findings;
}

export function auditNumericConsistency(latex = '') {
  const sections = splitSections(latex);
  const metricRe = /(?:\b[nN]\s*=\s*(\d+(?:[.,]\d+)*))|(\d+(?:[.,]\d+)?)\s*(?:\\[,;!]?\s*)?(€\/MWh|EUR\/MWh|USD\/MWh|MWh|GWh|kWh|TWh|MW|GW|kW|TW|MtCO2|tCO2|°C|GHz|Hz|km|kg|ms|GB|MB|K|percent|prozent|%)(?![\p{L}\d])/gu;

  const entries = [];
  for (const sec of sections) {
    let m;
    const raw=sec.raw.replace(/(?<!\\)%[^\n]*/g,line=>' '.repeat(line.length));
    const base=latex.indexOf(sec.raw,sec.start);
    while ((m = metricRe.exec(raw)) !== null) {
      const isSample = Boolean(m[1]);
      const rawVal = (isSample ? m[1] : m[2]).replace(',', '.');
      const numVal = Number(rawVal);
      if (!Number.isFinite(numVal)) continue;
      const unit = isSample ? 'n=' : m[3].replace(/^percent|prozent$/i, '%');
      const ctxStart = Math.max(0, m.index - 45);
      const ctxEnd = Math.min(raw.length, m.index + m[0].length + 65);
      const context = latexToPlainProse(raw.slice(ctxStart, ctxEnd)).trim();
      const qualifiers=[...context.matchAll(/\b(?:scenario|szenario|cohort|kohorte|group|gruppe|sample|stichprobe|baseline|basisjahr)\s+([\w-]+)/gi)].map(q=>q[0].toLowerCase()).sort().join('|');
      const population=[...context.matchAll(/\b(?:women|men|female|male|frauen|männer|households|haushalte|children|adults|municipal|regional)\b/gi)].map(q=>q[0].toLowerCase()).sort().join('|');
      const n=context.match(/\bn\s*=\s*(\d+)/i)?.[1]||'';
      const anchorWords = context
        .toLowerCase()
        .replace(/[^a-zäöüß\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 5 && !/^(?:about|around|between|during|under|across|total|average|percent|prozent|shows|results|study|model|using|based|where|which|these|their|unter|durch|während|zwischen|insgesamt|zeigt|zeigen|modell)$/i.test(w))
        .slice(0, 4);
      entries.push({
        sectionId: sec.id,
        sectionRole: sec.role,
        sectionTitle: sec.title,
        start: base + m.index, end: base + m.index + m[0].length, qualifiers, population, n,
        value: numVal,
        display: isSample ? `n = ${m[1]}` : `${m[2]} ${unit}`.replace(/\s+%/, '%'),
        unit,
        context,
        anchors: anchorWords,
      });
    }
  }

  const conflicts = [];
  const seenPairs = new Set();
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.sectionRole === b.sectionRole) continue;
      if (a.unit !== b.unit || a.qualifiers !== b.qualifiers || a.population !== b.population || (a.unit !== 'n=' && a.n !== b.n)) continue;
      if (Math.abs(a.value - b.value) < 1e-6) continue;
      const isKeyCrossSection =
        (a.sectionRole === 'abstract' || a.sectionRole === 'conclusion' || b.sectionRole === 'abstract' || b.sectionRole === 'conclusion');
      if (!isKeyCrossSection) continue;
      const sharedAnchors = a.anchors.filter((w) => b.anchors.includes(w));
      const sameSample = a.unit === 'n=';
      if (!sameSample && !a.qualifiers && sharedAnchors.length < 2) continue;
      const ratio = Math.max(a.value, b.value) / Math.max(1e-6, Math.min(a.value, b.value));
      if (!sameSample && ratio > 2.5) continue;
      const pairKey = [a.sectionTitle, b.sectionTitle, a.unit, Math.min(a.value, b.value), Math.max(a.value, b.value)].join('|');
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      conflicts.push({
        unit: a.unit,
        sharedContext: sameSample ? 'Stichprobengröße (n)' : sharedAnchors.join(', '),
        first: { section: a.sectionTitle, role: a.sectionRole, display: a.display, context: a.context, start: a.start, end: a.end },
        second: { section: b.sectionTitle, role: b.sectionRole, display: b.display, context: b.context, start: b.start, end: b.end },
        message: `Abweichende Kennzahl (${a.unit}): „${a.display}“ in ${a.sectionTitle} vs. „${b.display}“ in ${b.sectionTitle}${sharedAnchors.length ? ` (Kontext: ${sharedAnchors.join(', ')})` : ''}.`,
      });
      if (conflicts.length >= 15) break;
    }
    if (conflicts.length >= 15) break;
  }

  return {
    totalMetrics: entries.length,
    bySection: sections.map((s) => ({
      section: s.title,
      role: s.role,
      count: entries.filter((e) => e.sectionId === s.id).length,
      samples: entries.filter((e) => e.sectionId === s.id).slice(0, 6).map((e) => e.display),
    })),
    conflicts,
  };
}

export function buildRedThreadMatrix(latex = '') {
  const sections = splitSections(latex);
  const introAndAbs = sections.filter((s) => s.role === 'abstract' || s.role === 'introduction');
  const methodsSec = sections.filter((s) => s.role === 'methods');
  const resultsSec = sections.filter((s) => s.role === 'results' || s.role === 'discussion');
  const conclSec = sections.filter((s) => s.role === 'conclusion');

  const sourcePool = introAndAbs.length ? introAndAbs : sections.slice(0, 1);
  const questions = [];

  for (const sec of sourcePool) {
    const sentences = sec.text.split(/(?<=[.!?])\s+/).filter((s) => s.length >= 20);
    for (const s of sentences) {
      const isRQ =
        /\?$/.test(s.trim()) ||
        /\b(?:RQ\s*\d|H\d\s*:|research\s+question|forschungsfrage|hypothes[ie]s?|we\s+(?:ask|investigate|examine|evaluate|analyze|analyse|address|propose|assess|compare|explore|study)|(?:this|our)\s+(?:study|paper|work)\s+(?:aims|asks|compares|explores|investigates|examines|evaluates|addresses|proposes|analyzes|analyses)|ziel\s+(?:dieser|der)\s+(?:arbeit|studie)|wir\s+(?:fragen|untersuchen|analysieren|bewerten|entwickeln|prüfen|vergleichen))\b/i.test(s);
      if (!isRQ) continue;
      const keywords = s
        .toLowerCase()
        .replace(/[^a-zäöüß0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 5 && !/^(?:research|question|study|paper|investigate|examine|evaluate|analyze|analyse|address|propose|assess|whether|between|through|using|these|their|which|about|forschungsfrage|arbeit|studie|untersuchen|analysieren|bewerten|entwickeln|diese|dieser|dieses)$/i.test(w));
      const uniqueKw = [...new Set(keywords)].slice(0, 8);
      const scorePool = (pool) => {
        let best = { covered: false, hits: 0, section: null };
        for (const section of pool) {
          for (const sentence of section.text.split(/(?<=[.!?])\s+/)) {
            const words = new Set(sentence.toLowerCase().match(/[\p{L}\p{N}-]+/gu) || []);
            const matched = uniqueKw.filter(kw => words.has(kw));
            if (matched.length <= best.hits) continue;
            best = {
              covered: matched.length >= 2,
              hits: matched.length,
              matchedKeywords: matched.slice(0, 4),
              section: section.title,
              start: section.start,
              excerpt: sentence.slice(0, 220),
            };
          }
        }
        return best;
      };
      const methodsCov = scorePool(methodsSec);
      const resultsCov = scorePool(resultsSec);
      const conclCov = scorePool(conclSec);
      questions.push({
        id: `RQ${questions.length + 1}`,
        text: s.length > 220 ? s.slice(0, 217) + '…' : s,
        sourceSection: sec.title,
        start: sec.start,
        keywords: uniqueKw.slice(0, 5),
        methods: methodsCov,
        results: resultsCov,
        conclusion: conclCov,
        complete: methodsCov.covered && resultsCov.covered && conclCov.covered,
      });
      if (questions.length >= 8) break;
    }
    if (questions.length >= 8) break;
  }

  return {
    sectionsFound: {
      abstract: sections.some((s) => s.role === 'abstract'),
      introduction: sections.some((s) => s.role === 'introduction'),
      methods: methodsSec.length > 0,
      results: resultsSec.length > 0,
      conclusion: conclSec.length > 0,
    },
    items: questions,
    coveragePercent: questions.length
      ? Math.round((questions.filter((q) => q.complete).length / questions.length) * 100)
      : 0,
  };
}

const introPatterns = {
  relevance: /relevan|wichtig|herausforderung|challenge|important|critical|significan|notwendig|utmost|crucial|urgent|growing demand/i,
  prior: /\\(?:\w*cite\w*)|previous|prior work|bisher|frühere|forschungsstand|existing studies|literature/i,
  gap: /unklar|bislang|wenig bekannt|offen|forschungslücke|remains|gap|unknown|understudied|unresolved|limited|shortage|lack(?:s|ing)?|few studies|rarely|seldom|not yet|unaddressed|insufficient|must (?:therefore )?be (?:assessed|compared|evaluated|examined)|not necessarily|trade-?off|noch nicht|kaum erforscht|muss (?:daher |deshalb )?(?:untersucht|bewertet|verglichen)/i,
  aim: /forschungsfrage|ziel (?:ist|der|dieser)|wir (?:untersuchen|fragen)|research question|we (?:ask|examine|investigate|test)|\baims?\b|objective|\?/i,
  method: /method|survey|model|dataset|befrag|interview|experiment|review|analyse|analy[sz]|simulation|screening|synthes|algorithm|optimization|optimierung|surrogate/i,
  contribution: /(?:unser|eigenständige[rn]?|der) beitrag|wir (?:zeigen|liefern|entwickeln|modellieren|quantifizieren|präsentieren)|contribut|we (?:show|provide|introduce|develop|present|demonstrate|quantify|model|propose|advance|deliver)|this (?:paper|study|work) (?:models|develops|presents|demonstrates|offers|establishes|advances|examines|quantifies|evaluates|investigates|analy[sz]es)/i,
  scope: /\bscope\b|boundar|restrict|focus(?:es|ing)? on|delimitat|eingrenz|abgrenz|fokus|rahmen|umfang|zeitraum|case study|fallstudie|two scopes|municipal|region/i,
  reviewCriteria: /database|datenbank|prisma|screening|inclusion|exclusion|einschluss|ausschluss|search strateg|suchstrategie|systematic|scoping|synthes/i,
  roadmap: /^(?:in the following|the remainder of|this paper is (?:organized|structured)|section\s+\d|finally,\s*section|im folgenden|die arbeit gliedert sich|im nächsten abschnitt|abschließend (?:stellen|geben))/i,
  transition: /^(?:however|therefore|thus|in contrast|building on|to address|moreover|furthermore|additionally|extending|although|while|beyond|given|in addition|consequently|instead|this dependence|this creates|deshalb|daher|darauf aufbauend|allerdings|hingegen|um diese|darüber hinaus|zudem|weiterhin|stattdessen|obwohl|diese abhängigkeit)/i,
};
const introStopwords = new Set(('aber auch dafür dabei daher damit daraus deren diese dieser dieses durch eine einer einem einen eines frage fragen können lässt mittels unsere ihrer über wurden werden welche welchen zeigt zeigen arbeit studie bisher bislang besteht zwischen jedoch offen unklar dieser untersuchen forschungsfrage methode methodik ergebnis beitrag literatur vorarbeiten wichtig introduces introduce compared including research question study paper previous prior work their these those using with into results methods method whether which that this from have been however remain remains unknown about examine investigates investigate proposed propose provides provide contribution important analysis therefore evaluate assess measured following sections overview explain modeling approach').split(' '));
function topicWords(raw) {
  return new Set((latexToPlainProse(raw).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[])
    .filter(w=>w.length>=4 && !introStopwords.has(w)));
}
function topicStems(raw) {
  const stems = new Set();
  for (const w of topicWords(raw)) stems.add(w.length >= 7 ? w.slice(0, 6) : w);
  return stems;
}
function rawPassages(section, latex, paragraphs=false) {
  if(!section)return [];
  const offset=latex.indexOf(section.raw,section.start);
  const chunks=paragraphs ? /(?:[^\n]|\n(?!\s*\n))+/g : /[^.!?\n]+(?:[.!?]+|$)/gm;
  return [...section.raw.matchAll(chunks)].flatMap(hit=>{
    let rawChunk = hit[0];
    let leadShift = 0;
    if (paragraphs) {
      // Strip leading standalone \subsection/\subsubsection/\paragraph/\label/\mbox commands so prose anchors cleanly
      const leadRe = /^(?:\s*(?:\\(?:sub)*section\*?(?:\[[^\]]*\])?\{[^{}]*\}|\\paragraph\*?\{[^{}]*\}|\\label\{[^{}]*\}|\\mbox\{\})\s*)+/;
      const mLead = rawChunk.match(leadRe);
      if (mLead) {
        leadShift = mLead[0].length;
        rawChunk = rawChunk.slice(leadShift);
      }
    }
    const quote=rawChunk.trim();
    if(!quote)return [];
    const plain = latexToPlainProse(quote);
    if(!plain || (paragraphs && plain.length < 25))return [];
    if(!paragraphs && plain.length < 20)return [];
    const innerOffset = rawChunk.indexOf(quote);
    const start=offset+hit.index+leadShift+innerOffset;
    return [{quote,start,end:start+quote.length}];
  });
}
export function auditIntroduction(latex, kind='Fachartikel') {
  const sections=splitSections(latex);
  const intro=sections.find(s=>/einleitung|introduction/i.test(s.title)) || sections.find(s=>s.role==='introduction'||/forschungsfrage/i.test(s.title));
  const paragraphs=rawPassages(intro,latex,true);
  if(!paragraphs.length)return [];
  const findSignal=(pattern)=>paragraphs.find(p=>pattern.test(p.quote));
  const methodSections=sections.filter(s=>s.role==='methods'||/suchstrategie|screening|auswahl der studien/i.test(s.title));
  const later=sections.filter(s=>methodSections.includes(s)||['results','discussion','conclusion'].includes(s.role)||/synthese/i.test(s.title));
  const methods=methodSections.flatMap(s=>rawPassages(s,latex));
  const laterPassages=later.flatMap(s=>rawPassages(s,latex));
  const stages=[
    ['Gegenstand und Relevanz',introPatterns.relevance,'Weshalb ist der Gegenstand für diese Population oder dieses Fach wichtig?'],
    ['Forschungsstand',introPatterns.prior,'Welche Vorarbeit beschreibt den Stand, an den das Manuskript anknüpft?'],
    ['Forschungslücke',introPatterns.gap,'Welche Frage lassen diese Vorarbeiten offen?'],
    ['Ziel und Forschungsfrage',introPatterns.aim,'Welche Population, welches Merkmal und welchen Vergleich grenzt die Frage ein?'],
    ['Methode und Eingrenzung',introPatterns.method,'Welche Daten und welches Verfahren beantworten die Forschungsfrage?'],
    ['Erkenntnisbeitrag',introPatterns.contribution,'Welchen Beitrag kann die Untersuchung nachvollziehbar leisten?']
  ];
  const rows=[];let last=paragraphs[0];
  const add=(name,anchor,matched,question,advice='',other=null)=>rows.push({...anchor,name,matched,question,advice,other,paragraph:paragraphs.indexOf(anchor)+1});
  for(const [name,re,question] of stages){
    const hit=findSignal(re);if(hit)last=hit;
    add(name,last,!!hit,question,hit?'':'Ergänze an dieser Stelle einen Satz, der die Frage beantwortet.');
  }
  const gap=findSignal(introPatterns.gap),aim=findSignal(introPatterns.aim),contribution=findSignal(introPatterns.contribution);
  const snippet=(p,pattern)=>p.quote.split(/(?<=[.!?])\s+/).find(s=>pattern.test(s))||p.quote;
  const shared=(a,b)=>{const stems=topicStems(b);return [...topicStems(a)].filter(w=>stems.has(w));};
  const link=(name,p,signal,targets,question,advice)=>{
    if(!p)return;
    const source=snippet(p,signal);
    const minNeeded=topicStems(source).size>=4 ? 2 : 1;
    const matches=targets.map(t=>({t,score:shared(source,t.quote).length})).sort((a,b)=>b.score-a.score);
    const best=matches[0];
    const ok=!!best && best.score>=minNeeded;
    add(name,p,ok,question,ok?'':advice,ok?best.t:null);
  };
  if(gap && aim){
    const matches=shared(snippet(gap,introPatterns.gap),snippet(aim,introPatterns.aim));
    const ordered=gap.start<=aim.start;
    const ok=ordered && (matches.length>=1 || shared(gap.quote,aim.quote).length>=2);
    add('Von der Lücke zur Frage',aim,ok,
      'Welchen offenen Zusammenhang untersucht diese Frage?',
      ok?'':'Greife den Gegenstand der Forschungslücke in der Frage auf und benenne die Untersuchungseinheit.',gap);
  }
  const prompts={
    Bachelorarbeit:'Welche Frage lässt sich mit dem verfügbaren Material im Umfang der Bachelorarbeit beantworten?',
    Masterarbeit:'Welche methodische Entscheidung ermöglicht den eigenständigen Erkenntnisbeitrag?',
    Literaturreview:'Welche Suchstrategie und welche Einschlusskriterien grenzen die Forschungsfrage ein?',
    Fachartikel:'Welche Daten, Untersuchungseinheiten und Auswertung beantworten die Forschungsfrage?'
  };
  link('Frage und Methode',aim,introPatterns.aim,methods,prompts[kind]||prompts.Fachartikel,
    kind==='Literaturreview'?'Ordne der Frage die Suchbegriffe, Datenbanken und Auswahlkriterien der Synthese zu.':'Benenne bei der Forschungsfrage die Datenbasis, den Vergleich und das Auswertungsverfahren.');
  if(kind==='Bachelorarbeit' || kind==='Masterarbeit'){
    const scoped=findSignal(introPatterns.scope);
    add('Eingrenzung und Umfang',scoped||aim||last,!!scoped,
      kind==='Bachelorarbeit'?'Wie ist der Untersuchungsrahmen klar auf eine bearbeitbare Bachelorarbeit eingegrenzt?':'Wie grenzt die Einleitung den Rahmen klar auf einen eigenständigen Masterbeitrag ein?',
      scoped?'':'Benenne ausdrücklich Systemgrenze, Zeitraum, Fallgruppe oder was bewusst nicht untersucht wird.');
  }
  if(kind==='Literaturreview'){
    const revHit=findSignal(introPatterns.reviewCriteria);
    add('Review-Suchrahmen und Kriterien',revHit||aim||last,!!revHit,
      'Welche Suchstrategie, Datenbanken und Auswahlkriterien strukturieren das Review?',
      revHit?'':'Skizziere bereits in der Einleitung den Typ des Reviews sowie grobe Such- und Einschlusskriterien.');
  }
  if(aim && kind!=='Literaturreview' && /hypoth|experiment|confirmatory|konfirmator/i.test(intro.raw)){
    const hypothesis=findSignal(/\bH[1-9]\b|we (?:expect|hypothesize)|wir (?:erwarten|vermuten)|hypothes[ei]\s*[:\d]/i);
    add('Prüfbare Hypothese',hypothesis||aim,!!hypothesis,'Welche Beobachtung würde der erwarteten Beziehung widersprechen?',hypothesis?'':'Formuliere die erwartete Richtung und verknüpfe sie mit einer messbaren Größe.');
  }
  link('Angekündigter Beitrag im Manuskript',contribution,introPatterns.contribution,laterPassages,
    'Welche spätere Textstelle löst den angekündigten Beitrag ein?','Verweise auf die passende Methode oder das konkrete Ergebnis. Passe die Ankündigung an, wenn der Beitrag enger ausfällt.');
  // Check explicit promised deliverables in intro (contribution / roadmap) against later sections
  const laterBody=later.map(s=>s.text).join(' ');
  const promiseChecks=[
    ['Sensitivitätsanalyse',/\bsensitivity\s+analy[sz]is|\bsensitivitätsanalyse/i,/\bsensitivity|\bsensitivität/i],
    ['Fallstudie',/\bcase\s+study|\bfallstudie/i,/\bcase\s+study|\bfallstudie/i],
    ['Handlungsempfehlungen / Policy',/\bpolicy\s+recommendation|\bhandlungsempfehlung/i,/\bpolicy|\bempfehlung/i],
    ['Experimentelle Validierung',/\bexperimental\s+validation|\bexperimentelle\s+validierung/i,/\bvalidat|\bexperiment/i],
    ['Unsicherheitsanalyse',/\buncertainty\s+analy[sz]is|\bunsicherheitsanalyse/i,/\buncertaint|\bunsicherheit/i],
    ['Robustheitsprüfung',/\brobustness\s+(?:check|analy[sz]is|test)|\brobustheits(?:prüfung|analyse)/i,/\brobust/i],
  ];
  if(later.length){
    for(const [label,introRe,laterRe] of promiseChecks){
      const announced=findSignal(introRe);
      if(announced && !laterRe.test(laterBody)){
        add(`Angekündigter Beitrag fehlt später (${label})`,announced,false,
          `Wo in Methode, Ergebnissen oder Fazit wird „${label}“ tatsächlich eingelöst?`,
          `Füge einen entsprechenden Nachweis im Hauptteil hinzu oder streiche „${label}“ aus der Einleitungsankündigung.`);
      }
    }
  }
  for(let i=1;i<paragraphs.length;i++){
    const prev=paragraphs[i-1],p=paragraphs[i];
    if(introPatterns.roadmap.test(latexToPlainProse(p.quote))) continue;
    const prevStems=topicStems(prev.quote), curStems=topicStems(p.quote);
    const overlap=shared(prev.quote,p.quote);
    const unionSize=new Set([...prevStems,...curStems]).size||1;
    const jaccard=overlap.length/unionSize;
    if(p.quote.toLowerCase().replace(/\s+/g,' ')===prev.quote.toLowerCase().replace(/\s+/g,' ') ||
      (prevStems.size>=6 && curStems.size>=6 && jaccard>=0.75)){
      add('Wiederholter Absatz',p,false,'Welchen zusätzlichen Gedankenschritt enthält der zweite Absatz?','Fasse die gemeinsame Aussage einmal zusammen.',prev);
    }else if(prevStems.size>=5 && curStems.size>=5 && !overlap.length &&
      !introPatterns.transition.test(latexToPlainProse(p.quote))){
      add('Übergang zwischen Absätzen',p,false,'Wie leitet der vorhergehende Absatz zu diesem Thema über?','Benenne im ersten Satz, welchen offenen Punkt des vorhergehenden Absatzes du aufgreifst.',prev);
    }
  }
  return rows;
}

// Only an unambiguous original passage can become a clickable model finding.
export function anchorReviewQuestion(latex, finding) {
  const quote=String(finding.quote||'').trim(), question=String(finding.question||'').trim();
  if(!quote || !question.endsWith('?'))return null;
  const start=latex.indexOf(quote);
  if(start<0 || latex.indexOf(quote,start+1)>=0)return null;
  return {...finding,quote,question,start,end:start+quote.length};
}

export function runManuscriptQualityAudit({ latex = '', bibText = '', siLatex = '', project = null, strictness = 'strict', profileKind = 'Fachartikel' } = {}) {
  const level = ['standard', 'strict', 'top_journal'].includes(strictness) ? strictness : 'strict';
  const citations = auditCitationsAndRefs(latex, bibText, siLatex);
  const abbreviations = auditAbbreviations(latex, level);
  const evidence = auditClaimsWithoutEvidence(latex, level, { bibText, includeCited: true });
  const claims = evidence.filter(claim => claim.evidence === 'missing');
  const rigorFindings = auditScientificRigor(latex, level);
  const numbers = auditNumericConsistency(latex);
  const redThread = buildRedThreadMatrix(latex);

  // Build unified consistency issues that can also be surfaced directly in Schreibprüfung category 5
  const consistencyIssues = [];
  for (const m of citations.missingBibKeys) {
    consistencyIssues.push({ start: m.start, end: m.end, type: 'consistency', message: m.message, replacements: [] });
  }
  for (const b of citations.brokenRefs) {
    consistencyIssues.push({ start: b.start, end: b.end, type: 'consistency', message: b.message, replacements: [] });
  }
  for (const si of citations.brokenSiMentions) {
    consistencyIssues.push({ start: si.start, end: si.end, type: 'consistency', message: si.message, replacements: [] });
  }
  for (const ab of abbreviations.undefinedAbbrs.slice(0, 12)) {
    consistencyIssues.push({ start: ab.start, end: ab.end, type: 'consistency', message: ab.message, replacements: [] });
  }
  for (const ab of abbreviations.usedBeforeDefinition.slice(0, 8)) {
    consistencyIssues.push({ start: ab.start, end: ab.end, type: 'consistency', message: ab.message, replacements: [] });
  }

  let contextStats = null;
  if (project) {
    try {
      const ctx = resolveManuscriptContext({ mode: 'full', source: latex, projectName: String(project) });
      contextStats = {
        wordCount: ctx.wordCount || 0,
        sections: ctx.sections?.length || 0,
        crossProjects: ctx.crossProjectCount || 0,
      };
    } catch {
      contextStats = null;
    }
  }

  return {
    strictness: level,
    citations,
    abbreviations,
    claims,
    evidence,
    rigorFindings,
    numbers,
    redThread,
    introduction: auditIntroduction(latex, profileKind),
    consistencyIssues,
    contextStats,
    summary: {
      missingBib: citations.missingBibKeys.length,
      unusedBib: citations.unusedBibKeys.length,
      brokenRefs: citations.brokenRefs.length,
      brokenSi: citations.brokenSiMentions.length,
      undefinedAbbrs: abbreviations.undefinedAbbrs.length,
      unsupportedClaims: claims.length,
      rigorIssues: rigorFindings.length,
      rigorMajor: rigorFindings.filter((r) => r.severity === 'major').length,
      numberConflicts: numbers.conflicts.length,
      redThreadItems: redThread.items.length,
      redThreadCoverage: redThread.coveragePercent,
    },
  };
}
