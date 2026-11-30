// Shared pure academic grammar, typo, readability, and style rules.
// Used by the Harper WASM worker, instant local rewrite fallback, and Node unit tests.

export const TECHNICAL_WORDS =
  /^(?:[gkmt]wh|[gkmt]w|kpt|bn|twh|soc|npi|unserved|biomethane|pypsa|energyplus|citiwatts|eurostat|ecoinvent|pymoo|brightway|decarbonis(?:ation|ed|ing)|fuel[- ]cell|spearman|terlouw|bahlawan|sr[in]+ivasan|baptista|groiss|technikum|wien|parma|philipp)$/i;

export const CLEAR_TYPOS = [
  [/\bwheather-dependent\b/gi, 'weather-dependent', 'Rechtschreibung: weather-dependent.'],
  [/\bupmost(?=\s+importance\b)/gi, 'utmost', 'Standardausdruck: utmost importance.'],
  [/\buppgrading\b/gi, 'upgrading', 'Rechtschreibung: upgrading.'],
  [/\bvalidatio(?=\s+(?:metric|metrics|results?)\b)/gi, 'validation', 'Fehlender Schlussbuchstabe: validation.'],
  [/\bmethodolocial\b/gi, 'methodological', 'Rechtschreibung: methodological.'],
  [/\bcuvre\b/gi, 'curve', 'Rechtschreibung: curve.'],
  [/\ban(?=\s+the modeling implementation\b)/gi, 'and', 'Tippen: and statt an.'],
  [/\bseperat(?:e|ed|ely|ion)\b/gi, (m) => m.replace(/e(?=p)/i, 'e').replace(/perat/i, 'parat'), 'Rechtschreibung: separate.'],
  [/\boccured\b/gi, 'occurred', 'Rechtschreibung: occurred (Doppel-r).'],
  [/\brecieve\b/gi, 'receive', 'Rechtschreibung: receive (ei statt ie).'],
];

export const GRAMMAR_RULES = [
  [/(?<=\b(?:these|both|the two|the minimum-ENS and knee) designs\s+)is\b/gi, 'are', 'Pluralverb nach „designs“ verwenden.'],
  [/\b(the|a|an|in|of|to|for|with|and|on|by|is|are|was|were)\s+\1\b/gi, (_m, w) => w, 'Wortwiederholung entfernen.'],
  [/\ba\s+(?=(?:hour|honest|honor|heir)\b)/gi, 'an ', 'Vor stummem h steht „an“.'],
  [/\bless\s+(?=(?:studies|papers|scenarios|cases|samples|iterations|nodes|constraints|variables|hours)\b)/gi, 'fewer ', 'Für zählbare Nomen „fewer“ statt „less“ verwenden.'],
  [/\bamount of\s+(?=(?:studies|papers|scenarios|cases|samples|iterations|nodes|constraints|variables)\b)/gi, 'number of ', 'Für zählbare Nomen „number of“ statt „amount of“ verwenden.'],
];

export const STYLE_RULES = [
  // Verbose academic expressions & nominalizations
  [/\bwith respect to the (cost|capacity|demand) of\b/gi, (_m, metric) => 'for the ' + metric + ' of', 'Prägnanter: Größe direkt nennen.'],
  [/\bin (?:the )?order for\b/gi, 'for', 'Kürzer formulieren.'],
  [/\bis dependent (?:on|upon)\b/gi, 'depends on', 'Direktes Verb statt Nominalkonstruktion verwenden.'],
  [/\bare dependent (?:on|upon)\b/gi, 'depend on', 'Direktes Verb statt Nominalkonstruktion verwenden.'],
  [/\bunder the assumption that\b/gi, 'assuming that', 'Kürzere Bedingungsform.'],
  [/\b(?:in the case that|under the condition that)\b/gi, 'if', 'Kürzere Bedingung („if“).'],
  [/\bwith the aim of(?=\s+\w+ing\b)/gi, 'for', 'Prägnanter Zweckbezug.'],
  [/\bmake use of\b/gi, 'use', 'Direktes Verb „use“.'],
  [/\bmakes use of\b/gi, 'uses', 'Direktes Verb „uses“.'],
  [/\bmade use of\b/gi, 'used', 'Direktes Verb „used“.'],
  [/\bconduct(?:ed|s|ing)? an analysis of\b/gi, (m) => (/ed/i.test(m) ? 'analysed' : /ing/i.test(m) ? 'analysing' : 'analyse'), 'Nominalisierung auflösen: direktes Verb „analyse“.'],
  [/\bperform(?:ed|s|ing)? an evaluation of\b/gi, (m) => (/ed/i.test(m) ? 'evaluated' : /ing/i.test(m) ? 'evaluating' : 'evaluate'), 'Nominalisierung auflösen: direktes Verb „evaluate“.'],
  [/\bmake a comparison (?:of|between)\b/gi, 'compare', 'Nominalisierung auflösen: „compare“.'],
  [/\b(?:reach|draw) a conclusion\b/gi, 'conclude', 'Nominalisierung auflösen: „conclude“.'],
  [/\bgive an explanation of\b/gi, 'explain', 'Nominalisierung auflösen: „explain“.'],
  [/\btake into consideration\b/gi, 'consider', 'Nominalisierung auflösen: „consider“.'],
  [/\bprovide a description of\b/gi, 'describe', 'Nominalisierung auflösen: „describe“.'],
  [/\bcarry out an investigation of\b/gi, 'investigate', 'Nominalisierung auflösen: „investigate“.'],
  [/\bhas an impact on\b/gi, 'affects', 'Direktes Verb „affects“ statt „has an impact on“.'],
  [/\bhave an impact on\b/gi, 'affect', 'Direktes Verb „affect“.'],
  [/\bis indicative of\b/gi, 'indicates', 'Direktes Verb „indicates“.'],
  [/\bis representative of\b/gi, 'represents', 'Direktes Verb „represents“.'],

  // Passive & indirect phrasing
  [/\bwere found to be (?=(?:higher|lower|similar|equal|larger|smaller)\b)/gi, 'were ', 'Vergleich direkt berichten.'],
  [/\bit was found that\b/gi, 'the results show that', 'Aktiv formulieren statt unpersönlichem Passiv.'],
  [/\bit is shown that\b/gi, 'this demonstrates that', 'Aktiv formulieren statt unpersönlichem Passiv.'],
  [/\bit can be seen (?:in|from) (Fig(?:ure)?\.?~? ?\\ref\{[^{}]+\}) that\b/g, (_m, fig) => fig + ' shows that', 'Abbildung direkt als Subjekt setzen.'],
  [/\bcan be used to\b/gi, 'can', 'Direktere Verbkette („can“).'],
  [/\bit should be noted that (?=[a-z])/gi, '', 'Füllkonstruktion streichen und Aussage direkt beginnen.'],
  [/\bit is (?:important|worthwhile|worth noting|worth mentioning) to? (?:note )?that (?=[a-z])/gi, '', 'Aussage direkt formulieren.'],
  [/\bit goes without saying that\b/gi, '', 'Füllfloskel streichen.'],
  [/\bas a matter of fact,?\s*/gi, '', 'Füllfloskel streichen.'],
  [/\bneedless to say,?\s*/gi, '', 'Füllfloskel streichen.'],
  [/\bin actual fact,?\s*/gi, '', 'Füllfloskel streichen.'],

  // Conciseness & precision
  [/\bfor all of the\b/gi, 'for all the', 'Überflüssige Präposition streichen.'],
  [/\bthe (?:main )?reason for this is that\b/gi, 'this is because', 'Erklärung kürzen.'],
  [/\bthe results of (?:this|the present) study (show|indicate|suggest) that\b/gi, (_m, verb) => 'the results ' + verb + ' that', 'Kürzerer Verweis auf eigene Ergebnisse.'],
  [/\bin order to(?=\s+[a-z])/gi, 'to', '„to“ statt „in order to“.'],
  [/\bdue to the fact that\b/gi, 'because', 'Kürzer: „because“.'],
  [/\bdespite the fact that\b/gi, 'although', 'Kürzer: „although“.'],
  [/\bin spite of the fact that\b/gi, 'although', 'Kürzer: „although“.'],
  [/\bgiven the fact that\b/gi, 'because', 'Kürzer: „because“.'],
  [/\bin light of the fact that\b/gi, 'because', 'Kürzer: „because“.'],
  [/\bon the basis of\b/gi, 'based on', 'Prägnanter: „based on“.'],
  [/\bat this point in time\b/gi, 'now', 'Kürzer: „now“.'],
  [/\bat the present time\b/gi, 'now', 'Kürzer: „now“.'],
  [/\bin the near future\b/gi, 'soon', 'Kürzer: „soon“.'],
  [/\bfor the purpose of(?=\s+[a-z]+ing\b)/gi, 'for', 'Kürzer: „for“.'],
  [/\ba total of[ \t]+(?=\d)/gi, '', 'Die Zahl nennt das Total bereits direkt.'],
  [/\bdue the reason that\b/gi, 'because', 'Korrekte, kürzere Begründung: „because“.'],
  [/\bfor the reason that\b/gi, 'because', 'Kürzer: „because“.'],
  [/\bis(?:\s+(?:therefore|thus|also|accordingly|indeed))?\s+of utmost importance\b/gi, (m) => m.replace(/\bof utmost importance\b/i, 'essential'), 'Präziser: „essential“.'],
  [/\bhas the ability to\b/gi, 'can', 'Direkt: „can“.'],
  [/\bwas able to\b/gi, 'could', 'Direkt: „could“.'],
  [/\bis able to\b/gi, 'can', 'Direkt: „can“.'],
  [/\bare able to\b/gi, 'can', 'Direkt: „can“.'],
  [/\bwe are able to\b/gi, 'we can', 'Direkt: „we can“.'],
  [/\bin the event that\b/gi, 'if', 'Kürzer: „if“.'],
  [/\bon a yearly basis\b/gi, 'annually', 'Präziser: „annually“.'],
  [/\bon an hourly basis\b/gi, 'hourly', 'Präziser: „hourly“.'],
  [/\bwith the exception of\b/gi, 'except for', 'Kürzer: „except for“.'],
  [/\ba number of different\b/gi, 'several', 'Prägnanter: „several“.'],
  [/\ba large number of\b/gi, 'many', 'Kürzer und konkreter.'],
  [/\ba wide range of\b/gi, 'various', 'Kürzer, wenn keine quantitative Spannweite folgt.'],
  [/\ba significant number of\b/gi, 'many', 'Im Wissenschaftsstil „significant“ für Statistik reservieren.'],
  [/\bthe vast majority of\b/gi, 'most', 'Kürzer: „most“.'],
  [/\bfor each individual\b/gi, 'for each', '„Individual“ ist nach „each“ redundant.'],
  [/\bin close proximity to\b/gi, 'near', 'Kürzer: „near“.'],
  [/\bin the vicinity of\b/gi, 'near', 'Kürzer: „near“.'],
  [/\bprior to(?=\s+(?:the|each)\b)/gi, 'before', 'Schlichter: „before“.'],
  [/\bsubsequent to(?=\s+(?:the|each)\b)/gi, 'after', 'Schlichter: „after“.'],
  [/\bprovides an overview on\b/gi, 'provides an overview of', 'Präposition: overview of.'],
  [/\bgives an illustration of\b/gi, 'illustrates', 'Direktes Verb: „illustrates“.'],
  [/\bcan be seen from(?=\s+(?:the figure|the table|these results)\b)/gi, 'is evident from', 'Kürzerer Verweis auf Evidenz.'],
  [/\breach a value of(?=\s+\d)/gi, 'reach', 'Zahl folgt direkt.'],
  [/\breaches a value of(?=\s+\d)/gi, 'reaches', 'Zahl folgt direkt.'],
  [/\bmore cost-expensive\b/gi, 'more expensive', 'Redundantes Wort entfernen.'],
  [/\bare carried out\b/gi, 'are performed', 'Üblicheres wissenschaftliches Verb.'],
  [/\bwas carried out\b/gi, 'was performed', 'Üblicheres wissenschaftliches Verb.'],
  [/\bwithin the framework of\b/gi, 'within', 'Kürzer: „within“.'],
  [/\bplays an important role in\b/gi, 'is central to', 'Prägnanter formulieren.'],
  [/\bthe results obtained\b/gi, 'the results', 'Redundanz streichen.'],
  [/\bthe calculated results show that\b/gi, 'the results show that', 'Redundanz streichen.'],
  [/\bis comprised of\b/gi, 'comprises', 'Aktiv & standardsprachlich: „comprises“.'],
  [/\bare comprised of\b/gi, 'comprise', 'Aktiv & standardsprachlich: „comprise“.'],
  [/\butilize\b/gi, 'use', 'Schlichteres wissenschaftliches Verb: „use“.'],
  [/\butilizes\b/gi, 'uses', 'Schlichteres Verb: „uses“.'],
  [/\butilized\b/gi, 'used', 'Schlichteres Verb: „used“.'],
  [/\butilizing\b/gi, 'using', 'Schlichteres Verb: „using“.'],

  // Weak qualifiers & redundancies
  [/\b(?:very|quite|really|extremely) (significant|important|clear|effective|accurate|large|small)\b/gi, (_m, adj) => adj, 'Schwaches Verstärkungswort im Wissenschaftstext streichen.'],
  [/\babsolutely essential\b/gi, 'essential', 'Steigerung von „essential“ ist redundant.'],
  [/\bcompletely eliminate\b/gi, 'eliminate', 'Redundantes Adverb entfernen.'],
  [/\bbasic fundamentals\b/gi, 'fundamentals', 'Doppelung streichen.'],
  [/\bpast history\b/gi, 'history', 'Doppelung streichen.'],
  [/\bfuture plans\b/gi, 'plans', 'Doppelung streichen.'],
  [/\bend result\b/gi, 'result', 'Doppelung streichen.'],
  [/\beach and every\b/gi, 'every', 'Doppelung streichen.'],
  [/\bvarious different\b/gi, 'various', 'Doppelung streichen.'],
  [/\bexact same\b/gi, 'same', 'Redundant: „same“.'],
  [/\b(?:quite|very) unique\b/gi, 'unique', '„Unique“ ist absolut und braucht kein Verstärkungswort.'],
  [/\bperiod of time\b/gi, 'period', 'Kürzer: „period“.'],
  [/\bwhether or not\b/gi, 'whether', '„Or not“ ist meist entbehrlich.'],
  [/\bwith regard to\b/gi, 'about', 'Kürzer: „about“ / „regarding“.'],
  [/\bin regard to\b/gi, 'about', 'Kürzer: „about“ / „regarding“.'],
  [/\bfor all intents and purposes\b/gi, 'effectively', 'Präziser: „effectively“.'],
  [/\bthe reason why\b/gi, 'the reason', '„Why“ nach „reason“ ist redundant.'],
];

export function matchCaseReplacement(originalMatch, rawReplacement) {
  const upper = /^[A-Z]/.test(originalMatch);
  if (!upper) return rawReplacement;
  return rawReplacement.replace(/^[a-z]/, (c) => c.toUpperCase());
}

export function findLongSentences(prose, maxWords = 42) {
  const alerts = [];
  const text = String(prose || '');
  const sentenceRe = /[^.!?\n]{20,}[.!?]/g;
  for (const hit of text.matchAll(sentenceRe)) {
    const raw = hit[0];
    const words = raw.trim().split(/\s+/).filter(Boolean);
    if (words.length <= maxWords) continue;
    const trimmedStart = raw.length - raw.trimStart().length;
    const start = hit.index + trimmedStart;
    const end = hit.index + raw.trimEnd().length;
    // Suggest splitting around a middle comma/conjunction if possible
    const splitHit = /,\s+(?:which|while|whereas|and|although)\s+/i.exec(raw.slice(Math.floor(raw.length * 0.35), Math.floor(raw.length * 0.75)));
    let hintText = `Langer Satz (${words.length} Wörter). Zur besseren Lesbarkeit ggf. in zwei Sätze teilen.`;
    const replacements = [];
    if (splitHit) {
      const cutAt = Math.floor(raw.length * 0.35) + splitHit.index - trimmedStart;
      const before = raw.trim().slice(0, cutAt).trim();
      const afterWord = splitHit[0].replace(/^,\s+/, '').trim();
      const rest = raw.trim().slice(cutAt + splitHit[0].length - trimmedStart).trim();
      if (before && rest && afterWord.toLowerCase() !== 'which') {
        const capAfter = afterWord[0].toUpperCase() + afterWord.slice(1);
        replacements.push(`${before}. ${capAfter} ${rest}`);
        hintText = `Langer Satz (${words.length} Wörter) – Vorschlag zur Teilung in zwei Sätze:`;
      }
    }
    if (replacements.length) {
      alerts.push({ start, end, type: 'style', message: hintText, replacements });
    }
  }
  return alerts;
}

export function applyRuleSet(prose, original = prose, existingIssues = []) {
  const issues = existingIssues.map((i) => ({ ...i }));
  for (const [type, rules] of [
    ['spelling', CLEAR_TYPOS],
    ['grammar', GRAMMAR_RULES],
    ['style', STYLE_RULES],
  ]) {
    for (const [pattern, replacement, message] of rules) {
      for (const hit of prose.matchAll(pattern)) {
        const start = hit.index;
        const end = start + hit[0].length;
        if (original.slice(start, end) !== hit[0]) continue;
        if (type === 'style' && issues.some((issue) => issue.type !== 'style' && issue.start < end && issue.end > start)) {
          continue;
        }
        for (let i = issues.length - 1; i >= 0; i--) {
          if (issues[i].start < end && issues[i].end > start) issues.splice(i, 1);
        }
        const next = original.slice(end, end + 1);
        const upper = /^[A-Z]/.test(hit[0]);
        const changed = typeof replacement === 'function' ? replacement(...hit) : replacement;
        const text = matchCaseReplacement(hit[0], changed);
        if (!text && upper && /[a-z]/.test(next)) {
          issues.push({ start, end: end + 1, type, message, replacements: [next.toUpperCase()] });
        } else {
          issues.push({ start, end, type, message, replacements: [text] });
        }
      }
    }
  }
  for (const alert of findLongSentences(prose)) {
    if (!issues.some((i) => i.start < alert.end && i.end > alert.start)) {
      issues.push(alert);
    }
  }
  return issues.sort((a, b) => a.start - b.start);
}

function protectLatex(text) {
  const tokens = [];
  const pattern = /\\begin\{[^}]+\}(?:\[[^\]]*\])?|\\end\{[^}]+\}|\\[A-Za-z*]+(?:\[[^\]]*\])*\{[^{}]*\}|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\[A-Za-z]+\b/g;
  const masked = String(text || '').replace(pattern, (match) => {
    const id = `@@TEX${tokens.length}@@`;
    tokens.push(match);
    return id;
  });
  return { masked, tokens };
}

function restoreLatex(text, tokens) {
  return String(text || '').replace(/@@TEX(\d+)@@/g, (full, idx) => {
    const n = Number(idx);
    return Number.isInteger(n) && tokens[n] !== undefined ? tokens[n] : full;
  });
}

function applyPairs(maskedText, pairs) {
  let out = maskedText;
  for (const [re, rep] of pairs) {
    out = out.replace(re, (...args) => {
      const m = args[0];
      const next = typeof rep === 'function' ? rep(...args) : rep;
      return matchCaseReplacement(m, next);
    });
  }
  return out
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/^\s*([a-zäöü])/, (_, c) => c.toUpperCase())
    .trim();
}

const EXTRA_CONCISE_PAIRS = [
  // English conciseness
  [/\b(?:moreover|furthermore|additionally|nevertheless|consequently),\s+/gi, ''],
  [/\bit can be observed that\s+/gi, ''],
  [/\bwe can see that\s+/gi, ''],
  [/\bthere is (?:a )?(?:need|tendency) to\b/gi, 'we must'],
  [/\bin the context of\b/gi, 'within'],
  [/\bthrough the use of\b/gi, 'using'],
  [/\bby means of\b/gi, 'via'],
  [/\b(?:for|on) the basis of\b/gi, 'based on'],
  [/\ba (?:considerable|large|substantial) (?:amount|share|number) of\b/gi, 'many'],
  [/\b(?:can|could|may) be (?:used|applied) to\b/gi, (m) => `${m.split(/\s+/)[0]} `],
  [/\b(?:is|are) evaluated (?:with|using)\b/gi, (m) => (/^are/i.test(m) ? 'use' : 'uses')],
  [/\b(?:present|current) (?:paper|work|study)\b/gi, 'this study'],
  [/\bwhich (?:are|is) (?:shown|presented|modeled|evaluated|analyzed|analysed|obtained)\b/gi, (_m) => ''],
  // German conciseness
  [/\b(?:darüber hinaus|des Weiteren|zudem|allerdings),?\s+/gi, ''],
  [/\baufgrund der Tatsache,?\s+dass\b/gi, 'weil'],
  [/\bin der Lage (?:sind|ist|zu sein)\b/gi, 'können'],
  [/\beine Vielzahl von\b/gi, 'viele'],
  [/\bim Rahmen (?:von|der|des)\b/gi, 'bei'],
  [/\bmit Hilfe (?:von|einer|eines)\b/gi, 'über'],
  [/\bmithilfe (?:von|der|des)\b/gi, 'über'],
  [/\bwird eine Analyse durchgeführt\b/gi, 'wird analysiert'],
  [/\bstellen? (?:eine|einen) .*? dar\b/gi, (m) => (m.startsWith('stell') ? m : m)],
];

const PLAIN_PAIRS = [
  [/\butiliz(?:e|es|ed|ing)\b/gi, (m) => (/ed$/i.test(m) ? 'used' : /ing$/i.test(m) ? 'using' : /es$/i.test(m) ? 'uses' : 'use')],
  [/\bdemonstrat(?:e|es|ed|ing)\b/gi, (m) => (/ed$/i.test(m) ? 'showed' : /ing$/i.test(m) ? 'showing' : /es$/i.test(m) ? 'shows' : 'show')],
  [/\bfacilitat(?:e|es|ed|ing)\b/gi, (m) => (/ed$/i.test(m) ? 'enabled' : /ing$/i.test(m) ? 'enabling' : /es$/i.test(m) ? 'enables' : 'enable')],
  [/\bmitigat(?:e|es|ed|ing)\b/gi, (m) => (/ed$/i.test(m) ? 'reduced' : /ing$/i.test(m) ? 'reducing' : /es$/i.test(m) ? 'reduces' : 'reduce')],
  [/\bsubstantiat(?:e|es|ed|ing)\b/gi, (m) => (/ed$/i.test(m) ? 'supported' : /ing$/i.test(m) ? 'supporting' : /es$/i.test(m) ? 'supports' : 'support')],
  [/\bapproximately\b/gi, 'about'],
  [/\bconsequently\b/gi, 'thus'],
  [/\bsubsequently\b/gi, 'then'],
  [/\badditionally\b/gi, 'also'],
  [/\bfurthermore\b/gi, 'also'],
  [/\bmoreover\b/gi, 'also'],
  [/\bin order to\b/gi, 'to'],
  [/\bvariable\b/gi, 'fluctuating'],
  [/\bacross\b/gi, 'throughout'],
  [/\bsubstantial\b/gi, 'large'],
  [/\bmethodological\b/gi, 'analytical'],
  [/\bcomprehensive\b/gi, 'thorough'],
  [/\bdarüber hinaus\b/gi, 'zudem'],
  [/\bentsprechend\b/gi, 'daher'],
  [/\bapproximativ\b/gi, 'etwa'],
  [/\bhinsichtlich\b/gi, 'bei'],
  [/\banhand\b/gi, 'über'],
  [/\btäglich(?:e|en|er|es)?\b/gi, 'jeden Tag'],
];

const ACADEMIC_PAIRS = [
  [/\bshows\b/gi, 'demonstrates'],
  [/\bshow\b/gi, 'demonstrate'],
  [/\buses\b/gi, 'employs'],
  [/\buse\b/gi, 'employ'],
  [/\bused\b/gi, 'employed'],
  [/\bhelps\b/gi, 'supports'],
  [/\bhelp\b/gi, 'support'],
  [/\bmakes\b/gi, 'produces'],
  [/\bgets\b/gi, 'obtains'],
  [/\bget\b/gi, 'obtain'],
  [/\bfinds\b/gi, 'identifies'],
  [/\bfind\b/gi, 'identify'],
  [/\bbalances\b/gi, 'stabilizes'],
  [/\bbalance\b/gi, 'stabilize'],
  [/\bimprov(?:e|es|ed|ing)\b/gi, (m) => (/ed$/i.test(m) ? 'enhanced' : /ing$/i.test(m) ? 'enhancing' : /es$/i.test(m) ? 'enhances' : 'enhance')],
  [/\bmaintain(?:s|ed|ing)?\b/gi, (m) => (/ed$/i.test(m) ? 'preserved' : /ing$/i.test(m) ? 'preserving' : /s$/i.test(m) ? 'preserves' : 'preserve')],
  [/\bensur(?:e|es|ed|ing)\b/gi, (m) => (/ed$/i.test(m) ? 'guaranteed' : /ing$/i.test(m) ? 'guaranteeing' : /es$/i.test(m) ? 'guarantees' : 'guarantee')],
  [/\blooks at\b/gi, 'examines'],
  [/\ba lot of\b/gi, 'considerable'],
  [/\bbig\b/gi, 'substantial'],
  [/\bresults\b/gi, 'findings'],
  [/\bapproach\b/gi, 'methodology'],
  [/\bmethod\b/gi, 'methodology'],
  [/\bframework\b/gi, 'architecture'],
  [/\bin this paper\b/gi, 'in this study'],
  [/\bzeigt\b/gi, 'verdeutlicht'],
  [/\bzeigen\b/gi, 'verdeutlichen'],
  [/\bberechnet\b/gi, 'ermittelt'],
  [/\bberechnen\b/gi, 'ermitteln'],
  [/\bnutzt\b/gi, 'verwendet'],
  [/\bnutzen\b/gi, 'verwenden'],
  [/\bmacht\b/gi, 'bewirkt'],
  [/\bgibt\b/gi, 'liefert'],
  [/\bErgebnisse\b/g, 'Resultate'],
  [/\bAnsatz\b/g, 'Methodik'],
  [/\bUntersuchung\b/g, 'Analyse'],
];

function splitClauseSoftly(masked) {
  const clean = masked.trim();
  if (clean.split(/\s+/).length < 10) return '';
  const connectors = [
    [/(,\s+(?:while|whereas|although|wobei|während|obwohl)\s+)/i, (con) => con.replace(/^,\s+/, '')],
    [/(\s*;\s+)/, () => 'Moreover, '],
    [/(\s+—\s+|\s+--\s+)/, () => ''],
  ];
  for (const [re, leadFn] of connectors) {
    const m = re.exec(clean);
    if (!m) continue;
    const before = clean.slice(0, m.index).trim();
    const after = clean.slice(m.index + m[0].length).trim();
    if (before.split(/\s+/).length < 4 || after.split(/\s+/).length < 4) continue;
    const rawLead = leadFn(m[1]);
    const sep = rawLead ? `${rawLead.charAt(0).toUpperCase()}${rawLead.slice(1)}${after.charAt(0).toLowerCase()}${after.slice(1)}` : `${after.charAt(0).toUpperCase()}${after.slice(1)}`;
    return `${before.replace(/[,;:\s]+$/, '')}. ${sep}`;
  }
  return '';
}

function conciseSentenceTrim(masked) {
  const clean = masked.trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length < 4) return '';
  const withoutParens = clean.replace(/\s*\([^()]{4,60}\)/g, '').replace(/\s{2,}/g, ' ').trim();
  if (withoutParens !== clean && withoutParens.split(/\s+/).length >= 4) return withoutParens;
  const trimmedIntro = clean.replace(/^(?:Overall|Typically|Specifically|Generally|Notably|In summary|Insgesamt|Grundsätzlich|Dabei|Hierbei),?\s+([a-zäöüA-ZÄÖÜ])/u, (_, c) => c.toUpperCase());
  if (trimmedIntro !== clean && trimmedIntro.split(/\s+/).length >= 4) return trimmedIntro;
  const tight = clean
    .replace(/\bas well as\b/gi, 'and')
    .replace(/\band also\b/gi, 'and')
    .replace(/\bund auch\b/gi, 'sowie');
  if (tight !== clean) return tight;
  const split = clean.match(/^(.{15,}?),\s+(and|which)\s+(.{12,}[.!?])$/i);
  if (split) {
    return `${split[1].trim()}.`;
  }
  return '';
}

const FALLBACK_LEXICON = [
  [/\bhowever\b/gi, 'nevertheless'],
  [/\btherefore\b/gi, 'consequently'],
  [/\bfurthermore\b/gi, 'moreover'],
  [/\badditionally\b/gi, 'furthermore'],
  [/\bdiffer(?:s|ed)?\b/gi, (m) => (/ed$/i.test(m) ? 'varied' : /s$/i.test(m) ? 'varies' : 'vary')],
  [/\breduce(?:s|d)?\b/gi, (m) => (/d$/i.test(m) ? 'lowered' : /s$/i.test(m) ? 'lowers' : 'lower')],
  [/\bincrease(?:s|d)?\b/gi, (m) => (/d$/i.test(m) ? 'raised' : /s$/i.test(m) ? 'raises' : 'raise')],
  [/\bhigher\b/gi, 'elevated'],
  [/\blower\b/gi, 'reduced'],
  [/\bsignificant\b/gi, 'marked'],
  [/\bseveral\b/gi, 'multiple'],
  [/\bvarious\b/gi, 'diverse'],
  [/\bdifferent\b/gi, 'distinct'],
  [/\bimportant\b/gi, 'essential'],
  [/\bprovide(?:s|d)?\b/gi, (m) => (/d$/i.test(m) ? 'delivered' : /s$/i.test(m) ? 'delivers' : 'deliver')],
  [/\bdetermine(?:s|d)?\b/gi, (m) => (/d$/i.test(m) ? 'identified' : /s$/i.test(m) ? 'identifies' : 'identify')],
  [/\bindicate(?:s|d)?\b/gi, (m) => (/d$/i.test(m) ? 'suggested' : /s$/i.test(m) ? 'suggests' : 'suggest')],
  [/\bobserve(?:s|d)?\b/gi, (m) => (/d$/i.test(m) ? 'noted' : /s$/i.test(m) ? 'notes' : 'note')],
  [/\bgeneration\b/gi, 'supply'],
  [/\bdemand\b/gi, 'load'],
  [/\bnetwork\b/gi, 'system'],
  [/\bmodel\b/gi, 'formulation'],
  [/\bverringert\b/gi, 'reduziert'],
  [/\berhöht\b/gi, 'steigert'],
  [/\bverschiedene\b/gi, 'unterschiedliche'],
  [/\bwesentliche\b/gi, 'zentrale'],
  [/\bVerfahren\b/g, 'Methode'],
  [/\bAnalyse\b/g, 'Auswertung'],
];

// Offline deterministic multi-variant style rewrite fallback so 1-click suggestions always appear even without AI keys.
export function buildLocalStyleVariants(excerpt) {
  const clean = String(excerpt || '').trim();
  if (!clean) return {};
  const hits = applyRuleSet(clean, clean, []);
  const applyNonOverlapping = (filterFn) => {
    const chosen = [];
    for (const h of hits) {
      if (!filterFn(h) || !h.replacements?.length) continue;
      if (chosen.some((c) => h.start < c.end && h.end > c.start)) continue;
      chosen.push(h);
    }
    if (!chosen.length) return '';
    return chosen
      .slice()
      .sort((a, b) => b.start - a.start)
      .reduce((acc, h) => acc.slice(0, h.start) + h.replacements[0] + acc.slice(h.end), clean)
      .replace(/ {2,}/g, ' ')
      .trim();
  };

  const { masked, tokens } = protectLatex(clean);

  let concise = applyNonOverlapping(() => true);
  if (!concise || concise === clean) {
    const passConcise = restoreLatex(applyPairs(masked, EXTRA_CONCISE_PAIRS), tokens);
    if (passConcise && passConcise !== clean) concise = passConcise;
  }
  if (!concise || concise === clean) {
    const trimmed = restoreLatex(conciseSentenceTrim(masked), tokens);
    if (trimmed && trimmed !== clean) concise = trimmed;
  }

  let plain = findLongSentences(clean, 24)[0]?.replacements?.[0] || '';
  if (!plain || plain === clean || plain === concise) {
    const splitClause = restoreLatex(splitClauseSoftly(masked), tokens);
    if (splitClause && splitClause !== clean && splitClause !== concise) plain = splitClause;
  }
  if (!plain || plain === clean || plain === concise) {
    const passPlain = restoreLatex(applyPairs(masked, PLAIN_PAIRS), tokens);
    if (passPlain && passPlain !== clean && passPlain !== concise) plain = passPlain;
  }

  let academic = applyNonOverlapping((h) => h.type === 'style' || h.type === 'grammar');
  if (!academic || academic === clean || academic === concise || academic === plain) {
    const passAcad = restoreLatex(applyPairs(masked, ACADEMIC_PAIRS), tokens);
    if (passAcad && passAcad !== clean && passAcad !== concise) academic = passAcad;
  }
  if (!academic || academic === clean || (academic === concise && !plain)) {
    const formal = clean
      .replace(/^We ([a-z]+)\b/, (_, v) => `This work ${v.endsWith('s') ? v : v + 's'}`)
      .replace(/^This paper\b/i, 'This study')
      .replace(/^Wir ([a-zäöü]+)\b/i, 'Die vorliegende Untersuchung $1')
      .replace(/\bis performed (?:with|using)\b/gi, 'employs')
      .replace(/\bpresents\b/gi, 'introduces')
      .replace(/\bevaluates\b/gi, 'assesses')
      .replace(/\bcompares\b/gi, 'contrasts')
      .replace(/\bachieves\b/gi, 'attains')
      .replace(/\bprovides\b/gi, 'delivers')
      .replace(/\brequires\b/gi, 'entails')
      .replace(/\buntersucht\b/gi, 'analysiert')
      .replace(/\bermöglicht\b/gi, 'erlaubt');
    if (formal && formal !== clean && formal !== concise) academic = formal;
  }

  if ((!concise || !plain) && masked.split(/\s+/).length >= 5) {
    const alt = restoreLatex(applyPairs(masked, FALLBACK_LEXICON), tokens);
    if (alt && alt !== clean && alt !== concise && alt !== academic && !plain) plain = alt;
  }

  const result = {};
  if (concise && concise !== clean) result.concise = concise;
  if (plain && plain !== clean && plain !== concise) result.plain = plain;
  if (academic && academic !== clean && academic !== concise && academic !== plain) result.academic = academic;
  return result;
}
