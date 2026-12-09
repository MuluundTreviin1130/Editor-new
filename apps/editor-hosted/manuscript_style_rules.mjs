// Shared pure academic grammar, typo, readability, and style rules.
// Used by the Harper WASM worker, instant local rewrite fallback, and Node unit tests.

export const TECHNICAL_WORDS =
  /^(?:[gkmt]wh|[gkmt]w|kpt|bn|twh|soc|npi|unserved|biomethane|pypsa|energyplus|citiwatts|eurostat|ecoinvent|pymoo|brightway|decarbonis(?:ation|ed|ing)|fuel[- ]cell|spearman|terlouw|bahlawan|sr[in]+ivasan|baptista|groiss|technikum|wien|parma|philipp|tiago|pinto|kalogirou|evins|miettinen|aßen|assen|thunshirn|giefinggasse|vienna|austria|portugal|vilareal|inesc|utad|openalex|crossref|scopus|elsevier|springer|nature|wiley|ieee|mdpi|arxiv|pubmed|zenodo|overleaf|miktex|texlive|bibtex|biblatex|zotero|mendeley|jabref|endnote|citavi|github|google|openai|anthropic|claude|gemini|perplexity|ollama|openrouter|nsga|milp|minlp|nlp|shap|lstm|gru|cnn|gnn|mlp|svm|xgboost|lightgbm|optuna|scikit|tensorflow|pytorch|matlab|gurobi|cplex|highs|ipcc|irena|iea|entso|ghg|co2|bess|chp|hvac|lcoe|npv|capex|opex|rmse|mae|mape|anova|kpi|orcid|issn|isbn|doi|json|yaml|csv|svg|eps|pdf|html|mathml|wcag|latex|pdflatex|xelatex|lualatex)$/i;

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
  [/\boccuring\b/gi, 'occurring', 'Rechtschreibung: occurring (Doppel-r).'],
  [/\brecieve(d|s)?\b/gi, (_m, s = '') => 'receive' + s, 'Rechtschreibung: receive (ei statt ie).'],
  [/\bachive(d|s|ment)?\b/gi, (_m, s = '') => 'achieve' + s, 'Rechtschreibung: achieve.'],
  [/\bdefinately\b/gi, 'definitely', 'Rechtschreibung: definitely.'],
  [/\benviroment(al|s)?\b/gi, (_m, s = '') => 'environment' + s, 'Rechtschreibung: environment.'],
  [/\bgoverment(al|s)?\b/gi, (_m, s = '') => 'government' + s, 'Rechtschreibung: government.'],
  [/\bneccessar(y|ily)\b/gi, (_m, s) => 'necessar' + s, 'Rechtschreibung: necessary (ein c, zwei s).'],
  [/\baccross\b/gi, 'across', 'Rechtschreibung: across.'],
  [/\buntill\b/gi, 'until', 'Rechtschreibung: until.'],
  [/\bwich\b/gi, 'which', 'Rechtschreibung: which.'],
  [/\bteh\b/gi, 'the', 'Tippfehler: the.'],
  [/\bthier\b/gi, 'their', 'Rechtschreibung: their.'],
  [/\bindependant(ly)?\b/gi, (_m, s = '') => 'independent' + s, 'Rechtschreibung: independent.'],
  [/\bparamater(s)?\b/gi, (_m, s = '') => 'parameter' + s, 'Rechtschreibung: parameter.'],
  [/\bperformace\b/gi, 'performance', 'Rechtschreibung: performance.'],
  [/\bcoeffcient(s)?\b/gi, (_m, s = '') => 'coefficient' + s, 'Rechtschreibung: coefficient.'],
  [/\bsimualtion(s)?\b/gi, (_m, s = '') => 'simulation' + s, 'Rechtschreibung: simulation.'],
  [/\boptmization\b/gi, 'optimization', 'Rechtschreibung: optimization.'],
  [/\boptmisation\b/gi, 'optimisation', 'Rechtschreibung: optimisation.'],
  [/\balgorythm(s)?\b/gi, (_m, s = '') => 'algorithm' + s, 'Rechtschreibung: algorithm.'],
  [/\bconculsion(s)?\b/gi, (_m, s = '') => 'conclusion' + s, 'Rechtschreibung: conclusion.'],
  [/\bliteratur(?=\s+(?:review|survey|study)\b)/gi, 'literature', 'Rechtschreibung: literature.'],
  [/\bexpierment(al|s)?\b/gi, (_m, s = '') => 'experiment' + s, 'Rechtschreibung: experiment.'],
  [/\bsignficant(ly)?\b/gi, (_m, s = '') => 'significant' + s, 'Rechtschreibung: significant.'],
  // German frequent academic typos
  [/\bStandart(s|en|isierung)?\b/g, (_m, s = '') => 'Standard' + s, 'Rechtschreibung: Standard mit d.'],
  [/\bstandart(mäßig|isiert|isierte|isierten)?\b/gi, (_m, s = '') => 'standard' + s, 'Rechtschreibung: standard… mit d.'],
  [/\bMaschiene(n)?\b/g, (_m, s = '') => 'Maschine' + s, 'Rechtschreibung: Maschine ohne ie.'],
  [/\bReflektion(en)?\b/g, (_m, s = '') => 'Reflexion' + s, 'Rechtschreibung: Reflexion mit x.'],
  [/\bRythmus\b/g, 'Rhythmus', 'Rechtschreibung: Rhythmus.'],
  [/\bSytem(e|s|en|atisch|atische)?\b/g, (_m, s = '') => 'System' + s, 'Rechtschreibung: System.'],
  [/\bErgebniss(?!e|en)\b/g, 'Ergebnis', 'Rechtschreibung: Ergebnis (ein s im Singular).'],
  [/\bVerhältniss(?!e|en)\b/g, 'Verhältnis', 'Rechtschreibung: Verhältnis (ein s im Singular).'],
  [/\bKenntniss(?!e|en)\b/g, 'Kenntnis', 'Rechtschreibung: Kenntnis (ein s im Singular).'],
  [/\bprozentuell(e|en|er|es)?\b/gi, (_m, s = '') => 'prozentual' + s, 'Standardsprache: prozentual.'],
];

export const GRAMMAR_RULES = [
  // English subject-verb agreement & determiners
  [/(?<=\b(?:these|both|the two|the minimum-ENS and knee) designs\s+)is\b/gi, 'are', 'Pluralverb nach „designs“ verwenden.'],
  [/(?<=\b(?:these|the|our|their|such)\s+(?:results|findings|analyses|methods|models|studies|scenarios|experiments|measurements|simulations|observations|parameters|values|metrics|approaches|data)\s+)(?:is|was|has|shows|indicates|demonstrates|suggests|confirms|reveals)\b/gi,
    (m) => ({ is: 'are', was: 'were', has: 'have', shows: 'show', indicates: 'indicate', demonstrates: 'demonstrate', suggests: 'suggest', confirms: 'confirm', reveals: 'reveal' }[m.toLowerCase()] || m),
    'Pluralverb mit Plural-Subjekt abstimmen.'],
  [/(?<!\b(?:of|in|from|for|with|within|by|to|on|at|about|through|across|throughout|between|among|during|after|before)\s+)(?<=\b(?:this|the present|our)\s+(?:study|paper|analysis|method|model|approach|result|finding|figure|table|section|chapter)\s+)(?:are|were|have|show|indicate|demonstrate|suggest|confirm|reveal)\b/gi,
    (m) => ({ are: 'is', were: 'was', have: 'has', show: 'shows', indicate: 'indicates', demonstrate: 'demonstrates', suggest: 'suggests', confirm: 'confirms', reveal: 'reveals' }[m.toLowerCase()] || m),
    'Singularverb mit Singular-Subjekt abstimmen.'],
  [/\b(the|a|an|in|of|to|for|with|and|on|by|is|are|was|were|der|die|das|ein|eine|und|oder|in|von|zu|mit|für|auf|ist|sind)\s+\1\b/gi, (_m, w) => w, 'Wortwiederholung entfernen.'],
  // English a / an article accuracy
  [/\ba\s+(?=(?:hour|hours|honest|honor|honour|heir|analysis|approach|algorithm|architecture|assumption|average|effect|efficient|empirical|energy|equation|error|estimate|evaluation|example|experiment|impact|important|improved|increase|independent|index|indicator|input|integrated|interval|issue|object|objective|observation|optimal|optimization|optimisation|option|order|outcome|output|overview|urban|uncertainty|upper)\b)/gi, 'an ', 'Vor Vokal- oder stummem h-Laut steht „an“.'],
  [/\ban\s+(?=(?:unit|units|uniform|unique|universal|university|user|users|useful|usage|european|one-way|one-sided|single|model|method|study|system|scenario|result|value|table|figure|paper|section|network|factor|grid|load|heat|power|cost|rate|level|range|number|set|case|series)\b)/gi, 'a ', 'Vor Konsonantenlaut (auch „u“ wie /juː/) steht „a“.'],
  // English quantifiers, comparatives, and common confusables
  [/\bless\s+(?=(?:studies|papers|scenarios|cases|samples|iterations|nodes|constraints|variables|hours|epochs|layers|parameters|observations|participants|errors)\b)/gi, 'fewer ', 'Für zählbare Nomen „fewer“ statt „less“ verwenden.'],
  [/\bamount of\s+(?=(?:studies|papers|scenarios|cases|samples|iterations|nodes|constraints|variables|participants|observations|errors)\b)/gi, 'number of ', 'Für zählbare Nomen „number of“ statt „amount of“ verwenden.'],
  [/\b(higher|lower|greater|larger|smaller|more|less|fewer|better|worse|faster|slower|stronger|weaker|longer|shorter|earlier|later|rather|other)\s+then\b/gi, (_m, comp) => `${comp} than`, 'Nach Komparativ steht „than“ statt „then“.'],
  [/\bdifferent\s+than\b/gi, 'different from', 'Im akademischen Englisch ist „different from“ Standard.'],
  [/\bconsists?\s+from\b/gi, (m) => m.replace(/from$/i, 'of'), 'Präposition: „consist of“.'],
  [/\bdepends?\s+from\b/gi, (m) => m.replace(/from$/i, 'on'), 'Präposition: „depend on“.'],
  [/\bresults?\s+into\b/gi, (m) => m.replace(/into$/i, 'in'), 'Präposition: „result in“.'],
  [/\bfocus(?:es|ed|ing)?\s+in\s+(?=(?:the|this|these|our)\b)/gi, (m) => m.replace(/\bin\b/i, 'on'), 'Präposition: „focus on“.'],
  [/\bhas\s+lead\s+to\b/gi, 'has led to', 'Partizip von „lead“ ist „led“.'],
  [/\bhave\s+lead\s+to\b/gi, 'have led to', 'Partizip von „lead“ ist „led“.'],
  [/\bwas\s+lead\s+by\b/gi, 'was led by', 'Partizip von „lead“ ist „led“.'],
  [/\bwhich\s+lead\s+to\b/gi, 'which led to', 'Vergangenheitsform „led“ oder Präsens „leads“ prüfen.'],
  [/\bdoes\s+not\s+(shows|reduces|increases|requires|provides|allows|improves|includes|affects|depends|contains|indicates)\b/gi, (_m, v) => `does not ${v.replace(/s$/i, '')}`, 'Nach „does not“ steht der Infinitiv ohne -s.'],
  [/\bcan\s+(shows|reduces|increases|requires|provides|allows|improves|includes|affects|depends|contains|indicates)\b/gi, (_m, v) => `can ${v.replace(/s$/i, '')}`, 'Nach Modalverb „can“ steht der Infinitiv.'],
  [/\bcould\s+of\b/gi, 'could have', 'Standardsprache: „could have“ statt „could of“.'],
  [/\bshould\s+of\b/gi, 'should have', 'Standardsprache: „should have“ statt „should of“.'],
  [/\bwould\s+of\b/gi, 'would have', 'Standardsprache: „would have“ statt „would of“.'],
  [/\bin\s+contrast\s+of\b/gi, 'in contrast to', 'Präposition: „in contrast to“.'],
  [/\baccording\s+with\b/gi, 'according to', 'Präposition: „according to“.'],
  [/\bcompared\s+than\b/gi, 'compared with', 'Präposition: „compared with“ / „compared to“.'],
  [/\bdespite\s+of\b/gi, 'despite', 'Nach „despite“ steht kein „of“.'],
  [/\bcomprises?\s+of\b/gi, (m) => m.replace(/\s+of$/i, ''), 'Nach „comprise“ steht kein „of“.'],
  // German grammar (Komparativ, seit/seid, das/dass, Kasus)
  [/\b(höher|niedriger|größer|kleiner|besser|schlechter|schneller|langsamer|stärker|schwächer|mehr|weniger|länger|kürzer|früher|später|anders)\s+wie\b/gi, (_m, comp) => `${comp} als`, 'Nach einem Komparativ oder „anders“ steht im Deutschen „als“ statt „wie“.'],
  [/\bseid\s+(?=(?:\d{4}|einem|einer|vielen|einigen|mehreren|Jahren|Monaten|Wochen|Tagen|Jahrzehnten|Beginn|dem|der)\b)/gi, 'seit ', 'Zeitangaben werden mit „seit“ (mit t) geschrieben.'],
  [/(?<=\b(?:zeigt|zeigen|zeigte|belegt|belegen|bedeutet|bedeuten|erklärt|verdeutlicht|impliziert|bestätigt|weist\s+darauf\s+hin|ergibt\s+sich),\s+)das\s+(?=(?:die|der|das|ein|eine|es|sie|wir|viele|alle|diese|dieser|dieses|sich|keine|kein|weitere|höhere|niedrigere)\b)/gi, 'dass ', 'Konjunktion „dass“ nach Aussagesatz-Komma statt Artikel „das“.'],
  [/\bwegen\s+dem\s+(?=(?:hohen|niedrigen|starken|geringen|Anstieg|Rückgang|Bedarf|Verbrauch|Einfluss|Effekt|Ausfall|Wetter|Aufwand|Kostenfaktor|Modell|System|Verfahren)\b)/gi, 'wegen des ', 'Nach „wegen“ steht im Wissenschaftsstil der Genitiv („wegen des“).'],
  [/\bin\s+Bezug\s+auf\s+dem\b/gi, 'in Bezug auf den', 'Nach „in Bezug auf“ steht der Akkusativ.'],
  [/\s+([,;:.!?])(?=\s|$)/g, '$1', 'Kein Leerzeichen vor Satzzeichen (Plenk).'],
  [/,,/g, ',', 'Doppeltes Komma entfernen.'],
  [/(?<![.0-9])\.\.(?!\.)/g, '.', 'Doppelten Punkt entfernen.'],
  [/(?<=[a-zäöüß]{2})([,;:])(?=[A-Za-zÄÖÜäöüß]{2})/g, '$1 ', 'Leerzeichen nach Satzzeichen ergänzen.'],
  [/(?<=[.!?]\s+)(?!(?:e\.g\.|i\.e\.|et\s+al\.|vs\.|cf\.|fig\.|eq\.|sec\.|tab\.|no\.|dr\.|prof\.))([a-zäöü])(?=[a-zäöüß]{2,}\b)/g, (m) => m.toUpperCase(), 'Satzanfang großschreiben.'],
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

const EN_SUBJECT_START_RE = /^(?:the|a|an|this|these|that|those|it|they|we|he|she|our|their|its|such|each|both|most|many|some|all|several|further|additional|other|another|no|one|two|three|local|regional|municipal|urban|national|global|annual|seasonal|total|overall|average|peak|net|final|initial|current|future|existing|proposed|selected|empirical|numerical|experimental|[A-Z][a-z]+)\b/;
const EN_NON_SUBJECT_VERB_RE = /^(?:is|are|was|were|be|been|being|has|have|had|can|could|may|might|must|shall|should|will|would|do|does|did|shows?|reduces?|increases?|decreases?|improves?|enables?|allows?|provides?|requires?|leads?|results?|indicates?|demonstrates?|confirms?|suggests?|limits?|prevents?|ensures?|lowers?|raises?|remains?|varies?|differs?|uses?|employs?|achieves?|attains?|performs?|evaluates?|compares?|minimizes?|maximizes?|balancing|reducing|increasing|providing|leading|resulting|showing|using|allowing|enabling|improving|requiring)\b/i;
const EN_HAS_FINITE_VERB_RE = /\b(?:is|are|was|were|has|have|had|can|could|may|might|must|will|would|should|does|do|did|[a-z]{3,}(?:s|ed|es))\b/i;
const EN_WHICH_SINGULAR_VERB_RE = /^(?:is|was|has|can|could|may|might|must|will|would|should|does|shows|reduces|increases|decreases|improves|enables|allows|provides|requires|leads|results|indicates|demonstrates|confirms|suggests|limits|prevents|ensures|lowers|raises|remains|varies|differs|uses|employs|achieves|attains|highlights|reflects|explains|means|supports|yields|drives|causes|creates|mitigates|enhances|reduces|lowers|elevates|reduced|increased|improved|enabled|allowed|provided|led|resulted|indicated|demonstrated|confirmed|suggested|lowered|raised)\b/i;
const EN_WHICH_PLURAL_VERB_RE = /^(?:are|were|have|do|show|reduce|increase|decrease|improve|enable|allow|provide|require|lead|result|indicate|demonstrate|confirm|suggest|limit|prevent|ensure|lower|raise|remain|vary|differ|use|employ|achieve|highlight|reflect|explain|mean|support|yield|drive|cause|create)\b/i;

const DE_V2_VERB_RE = /^(?:ist|sind|war|waren|wird|werden|wurde|wurden|hat|haben|hatte|hatten|kann|können|konnte|konnten|muss|müssen|musste|mussten|soll|sollen|sollte|darf|dürfen|bleibt|bleiben|steigt|steigen|sinkt|sinken|zeigt|zeigen|lässt|lassen|führt|führen|ermöglicht|ermöglichen|reduziert|reduzieren|erhöht|erhöhen|erfordert|erfordern|gilt|gelten|ergibt|ergeben|liefert|liefern|weist|weisen|tritt|treten|besteht|bestehen|nimmt|nehmen|spielt|spielen|hängt|hängen|wirkt|wirken|stellt|stellen|bildet|bilden|bietet|bieten|liegt|liegen|reicht|reichen|senkt|senken|verringert|verringern|verbessert|verbessern|verursacht|verursachen|ermittelt|ermitteln|entspricht|entsprechen|übersteigt|übersteigen)\b/i;
const DE_SUBJECT_START_RE = /^(?:der|die|das|ein|eine|einer|einem|einen|dies|diese|dieser|dieses|es|sie|er|wir|man|viele|einige|alle|beide|keine|kein|weitere|zusätzliche|lokale|regionale|städtische|kommunale|[A-ZÄÖÜ][a-zäöüß]{2,})\b/;

function capitalizeSentenceStart(str) {
  const s = String(str || '').trim();
  if (!s) return '';
  return s.replace(/^([a-zäöü])/, (_, c) => c.toUpperCase());
}

function lowerFirstIfNotNoun(str, isGerman = false) {
  const s = String(str || '').trim();
  if (!s) return '';
  if (isGerman) return s; // Never lowercase German nouns
  if (/^[A-Z]{2,}/.test(s)) return s; // Keep acronyms
  return s.replace(/^([A-Z])(?=[a-z])/, (_, c) => c.toLowerCase());
}

// Grammar-safe EN/DE sentence splitter: only emits a 2-sentence replacement when the follow-up sentence
// is guaranteed to be a complete, grammatically valid independent clause (never "While ...", "Wobei ...", "And reduces ...").
export function splitSentenceGrammatically(sentence) {
  const clean = String(sentence || '').trim();
  if (!clean || clean.split(/\s+/).length < 10) return '';

  const minIdx = Math.floor(clean.length * 0.25);
  const maxIdx = Math.floor(clean.length * 0.80);
  const slice = clean.slice(minIdx, maxIdx);
  const isGerman = /[äöüß]|(?:\b(?:und|der|die|das|nicht|wird|werden|jedoch|allerdings|dennoch|daher|folglich|zudem|außerdem|wobei|während|obwohl|sodass)\b)/i.test(clean);

  const finish = (beforeRaw, nextSentenceRaw) => {
    const before = beforeRaw.replace(/[,;:\s]+$/, '').trim();
    const after = nextSentenceRaw.trim();
    if (before.split(/\s+/).length < 4 || after.split(/\s+/).length < 4) return '';
    return `${before}. ${after}`;
  };

  // 1. Semicolon always joins two independent clauses in both EN and DE
  const semi = /\s*;\s+/.exec(slice);
  if (semi) {
    const cut = minIdx + semi.index;
    const before = clean.slice(0, cut);
    const rest = clean.slice(cut + semi[0].length).trim();
    // Avoid splitting after semicolon inside list-like fragments without a verb
    if (rest.split(/\s+/).length >= 4 && (isGerman || EN_HAS_FINITE_VERB_RE.test(rest))) {
      return finish(before, capitalizeSentenceStart(rest));
    }
  }

  // 2. German V2-safe adverbial connectors: ", jedoch <Verb ...>" -> ". Jedoch <Verb ...>"
  const deAdv = /,\s+(jedoch|allerdings|dennoch|daher|folglich|deshalb|darum|außerdem|zudem)\s+/i.exec(slice);
  if (deAdv) {
    const cut = minIdx + deAdv.index;
    const before = clean.slice(0, cut);
    const adv = capitalizeSentenceStart(deAdv[1].toLowerCase());
    const rest = clean.slice(cut + deAdv[0].length).trim();
    const firstWord = rest.split(/\s+/)[0] || '';
    if (DE_V2_VERB_RE.test(firstWord)) {
      return finish(before, `${adv} ${rest}`);
    }
  }

  // 3. German ", und <Subjekt + V2-Verb>" (only when explicit subject + finite verb exist in Hauptsatz order)
  const deUnd = /,\s+und\s+/i.exec(slice);
  if (deUnd && isGerman) {
    const cut = minIdx + deUnd.index;
    const before = clean.slice(0, cut);
    const rest = clean.slice(cut + deUnd[0].length).trim();
    const words = rest.split(/\s+/);
    const firstWord = words[0] || '';
    const hasEarlyVerb = words.slice(1, 5).some((w) => DE_V2_VERB_RE.test(w.replace(/[,;:.!?]+$/, '')));
    if (DE_SUBJECT_START_RE.test(firstWord) && !DE_V2_VERB_RE.test(firstWord) && hasEarlyVerb) {
      return finish(before, capitalizeSentenceStart(rest));
    }
  }

  // 4. English conjunctive adverbs: ", however, ..." / ", therefore, ..." / ", thus, ..." / ", consequently, ..."
  const enAdv = /,\s+(however|therefore|thus|consequently|nevertheless|nonetheless|moreover|furthermore),?\s+/i.exec(slice);
  if (enAdv && !isGerman) {
    const cut = minIdx + enAdv.index;
    const before = clean.slice(0, cut);
    const adv = capitalizeSentenceStart(enAdv[1].toLowerCase());
    const rest = clean.slice(cut + enAdv[0].length).trim();
    if (EN_HAS_FINITE_VERB_RE.test(rest) && !EN_NON_SUBJECT_VERB_RE.test(rest)) {
      return finish(before, `${adv}, ${lowerFirstIfNotNoun(rest, false)}`);
    }
  }

  // 5. English subordinating contrast/parallel clauses converted to true independent-clause adverbials
  //    (NEVER emit "While ...", "Whereas ...", or "Although ..." as a standalone sentence!)
  const enSub = /,\s+(while|whereas|although|though)\s+/i.exec(slice);
  if (enSub && !isGerman) {
    const cut = minIdx + enSub.index;
    const before = clean.slice(0, cut);
    const conj = enSub[1].toLowerCase();
    const rest = clean.slice(cut + enSub[0].length).trim();
    const firstWord = rest.split(/\s+/)[0] || '';
    const isBlockedStart =
      /^(?:to|for|in|on|at|by|with|from|without|as|if|when|where|that|which|who|whom|whose|or|and|but|nor|so|yet|not|never|still|also|only|even|[a-z]+ing)\b/i.test(firstWord);
    // Require a clear clause with subject + finite verb (reject participles like "while maintaining ...", bare verbs, or prepositional phrases)
    if (
      /^[A-Za-z]/.test(firstWord) &&
      !isBlockedStart &&
      !EN_NON_SUBJECT_VERB_RE.test(firstWord) &&
      EN_HAS_FINITE_VERB_RE.test(rest)
    ) {
      const lead = conj === 'whereas' ? 'By contrast' : conj === 'while' ? 'Meanwhile' : 'However';
      return finish(before, `${lead}, ${lowerFirstIfNotNoun(rest, false)}`);
    }
  }

  // 6. English ", and <Subject + Finite Verb>" (drop "and" so sentence starts cleanly with Subject)
  const enAnd = /,\s+and\s+/i.exec(slice);
  if (enAnd && !isGerman) {
    const cut = minIdx + enAnd.index;
    const before = clean.slice(0, cut);
    const rest = clean.slice(cut + enAnd[0].length).trim();
    const firstWord = rest.split(/\s+/)[0] || '';
    if (EN_SUBJECT_START_RE.test(firstWord) && !EN_NON_SUBJECT_VERB_RE.test(firstWord) && EN_HAS_FINITE_VERB_RE.test(rest)) {
      return finish(before, capitalizeSentenceStart(rest));
    }
  }

  // 7. English non-restrictive ", which <finite verb ...>" -> ". This/These <verb ...>"
  const enWhich = /,\s+which\s+/i.exec(slice);
  if (enWhich && !isGerman) {
    const cut = minIdx + enWhich.index;
    const before = clean.slice(0, cut);
    const rest = clean.slice(cut + enWhich[0].length).trim();
    const firstWord = rest.split(/\s+/)[0] || '';
    if (EN_WHICH_SINGULAR_VERB_RE.test(firstWord)) {
      return finish(before, `This ${rest}`);
    }
    if (EN_WHICH_PLURAL_VERB_RE.test(firstWord)) {
      return finish(before, `These ${rest}`);
    }
  }

  // Note: German verb-final subordinate clauses (wobei, während, obwohl, sodass, weil, da, indem)
  // are intentionally NOT mechanically split because turning a German Nebensatz into a Hauptsatz
  // requires syntactic V2 verb movement. Flag the sentence without a broken replacement instead.
  return '';
}

const ABBREV_END_RE = /(?:\b(?:Fig|Figs|Tab|Eq|Eqs|Sec|Ref|No|Vol|vs|Dr|Prof|al|ca|bzw|Abb|Abschn|Gl|Nr|S|St|Mr|Ms|Mrs|Inc|Ltd|etc)|(?:e\.g|i\.e|z\.B|u\.a|d\.h))\.$/i;

function iterSentences(text, minLen = 18) {
  const out = [];
  const src = String(text || '');
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\n') {
      if (src[i + 1] === '\n') {
        const seg = src.slice(start, i);
        if (seg.trim().length >= minLen) out.push({ raw: seg, index: start });
        start = i + 2;
        i++;
      }
      continue;
    }
    if (ch === '.' || ch === '!' || ch === '?') {
      const prev = src[i - 1] || '';
      const next = src[i + 1] || '';
      // Never split inside decimal numbers (e.g. 3.1), ellipses (...), or mid-word dots
      if (ch === '.' && /\d/.test(prev) && /\d/.test(next)) continue;
      if (ch === '.' && (prev === '.' || next === '.')) continue;
      if (next && !/[\s)\]"'»“]/.test(next)) continue;
      const candidate = src.slice(start, i + 1);
      if (ch === '.' && ABBREV_END_RE.test(candidate.trimEnd())) continue;
      if (candidate.trim().length >= minLen) {
        out.push({ raw: candidate, index: start });
      }
      start = i + 1;
    }
  }
  return out;
}

export function findLongSentences(prose, maxWords = 38) {
  const alerts = [];
  const text = String(prose || '');
  for (const hit of iterSentences(text, 24)) {
    const raw = hit.raw;
    const clean = raw.trim();
    if (!/[.!?]$/.test(clean)) continue;
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length <= maxWords) continue;
    const trimmedStart = raw.length - raw.trimStart().length;
    const start = hit.index + trimmedStart;
    const end = hit.index + raw.trimEnd().length;
    const splitSuggestion = splitSentenceGrammatically(clean);
    const replacements = splitSuggestion && splitSuggestion !== clean ? [splitSuggestion] : [];
    const hintText = replacements.length
      ? `Langer Satz (${words.length} Wörter) – Teilung in zwei vollständige Sätze empfohlen:`
      : `Schwer lesbarer, langer Satz (${words.length} Wörter). Empfehlung: in zwei Hauptsätze teilen oder „Satz überarbeiten“ nutzen.`;
    alerts.push({
      start,
      end,
      type: 'style',
      sentenceLevel: true,
      message: hintText,
      replacements,
    });
  }
  return alerts;
}

export function findHardSentences(prose) {
  const alerts = [];
  const text = String(prose || '');
  for (const hit of iterSentences(text, 18)) {
    const raw = hit.raw;
    const clean = raw.trim();
    if (!clean || !/[.!?]$/.test(clean) || /^\\/.test(clean)) continue;
    const words = clean.split(/\s+/).filter((w) => /[A-Za-zÄÖÜäöüß]/.test(w));
    if (words.length < 6) continue;
    const trimmedStart = raw.length - raw.trimStart().length;
    const start = hit.index + trimmedStart;
    const end = hit.index + raw.trimEnd().length;

    const commas = (clean.match(/[,;:]/g) || []).length;
    const parens = (clean.match(/\([^)]{3,}\)/g) || []).length;
    const passiveHits = (clean.match(/\b(?:is|are|was|were|be|been|being)\s+[a-z]+(?:ed|en)\b/gi) || []).length;
    const nominalHits = (clean.match(/\b[a-z]{5,}(?:tion|sion|ment|ance|ence|ity|ung|keit|heit)\b/gi) || []).length;
    const repeatWord = /\b([A-Za-zÄÖÜäöüß]{5,})\b(?:\s+\S+){1,6}\s+\1\b/i.exec(clean);
    const brokenPunct = /,\s*,|\.\s*\.(?!\.)|;\s*,/.test(clean);
    const unbalancedParens = (clean.match(/\(/g) || []).length !== (clean.match(/\)/g) || []).length;

    let reason = '';
    if (brokenPunct || unbalancedParens) {
      reason = 'Satzzeichen oder Klammern in diesem Satz wirken fehlerhaft oder unvollständig.';
    } else if (words.length >= 26 && (commas >= 4 || parens >= 2)) {
      reason = `Verschachtelter Satz (${words.length} Wörter, ${commas} Nebensatz-Trenner). Schwer lesbar – besser entzerren.`;
    } else if (passiveHits >= 2 && words.length >= 18) {
      reason = `Mehrfaches Passiv (${passiveHits}×) erschwert die Lesbarkeit. Aktiv formulieren.`;
    } else if (nominalHits >= 4 && words.length >= 16) {
      reason = `Stark nominalisierter Satz (${nominalHits} Substantivierungen). Mit klaren Verben verständlicher machen.`;
    } else if (repeatWord && words.length <= 28) {
      reason = `Wortwiederholung („${repeatWord[1]}“) im selben Satz – stilistisch glätten.`;
    }
    if (reason) {
      alerts.push({
        start,
        end,
        type: brokenPunct || unbalancedParens ? 'grammar' : 'style',
        sentenceLevel: true,
        message: reason,
        replacements: [],
      });
    }
  }
  return alerts;
}

export const CLARITY_RULES = [
  // Academic clarity: vague hedging, filler words, weak passive chains, German fillers
  [/\b(?:very|extremely|really|quite)\s+(?:important|interesting|good|bad|big|small|high|low|many|few)\b/gi, (_m, adj) => adj, 'Klarheit: Vages Verstärkungswort im Wissenschaftstext streichen und präzisieren.'],
  [/\b(?:a\s+lot\s+of|lots\s+of|plenty\s+of)\b/gi, 'numerous', 'Klarheit: Umgangssprachliche Mengenangabe durch präzisen Fachausdruck ersetzen.'],
  [/\b(?:kind\s+of|sort\s+of)\b/gi, '', 'Klarheit: Vage Abschwächung streichen.'],
  [/\b(?:basically|actually|obviously|clearly|undoubtedly|evidently),?\s+/gi, '', 'Klarheit: Subjektive Fülladverbien vermeiden – Belege sprechen lassen.'],
  [/\b(?:in\s+general|generally\s+speaking),?\s+/gi, '', 'Klarheit: Pauschalisierende Einleitung straffen.'],
  [/\b(?:it\s+is\s+interesting\s+to\s+note\s+that|it\s+is\s+worth\s+pointing\s+out\s+that)\s+/gi, '', 'Klarheit: Direkten Satzbeginn wählen statt Meta-Floskel.'],
  [/\b(?:thing|things|stuff)\b/gi, 'aspect', 'Klarheit: Unspezifisches Nomen konkret benennen.'],
  [/\b(?:sozusagen|gewissermaßen|irgendwie|eigentlich|bekanntlich|offensichtlich|selbstverständlich|natürlich),?\s+/gi, '', 'Klarheit: Umgangssprachliches oder subjektives Füllwort im Fachtext vermeiden.'],
  [/\b(?:sehr\s+viel|sehr\s+viele|extrem\s+hoch|extrem\s+niedrig)\b/gi, (m) => (/viele/i.test(m) ? 'zahlreiche' : /hoch/i.test(m) ? 'ausgeprägt hoch' : /niedrig/i.test(m) ? 'sehr gering' : 'erheblich'), 'Klarheit: Präziser und quantifizierbar formulieren.'],
  [/\b(?:es\s+lässt\s+sich\s+feststellen,?\s+dass|man\s+kann\s+sagen,?\s+dass)\s+/gi, '', 'Klarheit: Unpersönliche Füllkonstruktion streichen und Kernaussage direkt starten.'],
];

export const CONSISTENCY_RULES = [
  // Mixed figure/table notation or raw unresolved placeholders
  [/\b(?:TODO|TBD|FIXME|XXX|CITE\s*HERE|INSERT\s+REF|REF\s*\?\?)\b/g, '', 'Konsistenz: Offener Platzhalter vor Einreichung auflösen.'],
  [/\b(?:Figure|Fig\.)\s+S(\d+)\b/g, (m) => m, 'Konsistenz (SI): Prüfen, ob diese Supplementary-Abbildung im SI-Dokument definiert ist.'],
  [/\b(?:Table|Tab\.)\s+S(\d+)\b/g, (m) => m, 'Konsistenz (SI): Prüfen, ob diese Supplementary-Tabelle im SI-Dokument definiert ist.'],
];

const ISSUE_TYPE_PRIORITY = { spelling: 5, grammar: 4, consistency: 3, clarity: 2, style: 1 };

export function deduplicateIssues(rawIssues = []) {
  const cleaned = [];
  for (const item of Array.isArray(rawIssues) ? rawIssues : []) {
    if (!item || typeof item.start !== 'number' || typeof item.end !== 'number' || item.end <= item.start) continue;
    const reps = [];
    const seenRep = new Set();
    for (const r of Array.isArray(item.replacements) ? item.replacements : []) {
      const s = String(r ?? '');
      const key = s.trim().toLowerCase();
      if (seenRep.has(key)) continue;
      seenRep.add(key);
      reps.push(s);
    }
    cleaned.push({
      ...item,
      type: ISSUE_TYPE_PRIORITY[item.type] ? item.type : 'style',
      message: String(item.message || '').trim(),
      replacements: reps,
    });
  }

  // Sort by highest priority first so overlapping duplicates always keep the best actionable fix:
  // 1) spelling > grammar > consistency > clarity > style, 2) word/phrase fix > sentence-level hint, 3) has replacements, 4) narrower span
  const ranked = cleaned.slice().sort((a, b) => {
    const pa = ISSUE_TYPE_PRIORITY[a.type] || 1;
    const pb = ISSUE_TYPE_PRIORITY[b.type] || 1;
    if (pa !== pb) return pb - pa;
    const sa = a.sentenceLevel ? 0 : 1;
    const sb = b.sentenceLevel ? 0 : 1;
    if (sa !== sb) return sb - sa;
    const ra = a.replacements.length ? 1 : 0;
    const rb = b.replacements.length ? 1 : 0;
    if (ra !== rb) return rb - ra;
    const lenA = a.end - a.start;
    const lenB = b.end - b.start;
    if (lenA !== lenB) return lenA - lenB;
    return a.start - b.start;
  });

  const kept = [];
  const exactSeen = new Set();
  const sentenceMessageSeen = new Set();
  for (const cand of ranked) {
    const exactKey = `${cand.start}:${cand.end}:${cand.replacements.join('|').toLowerCase()}`;
    if (exactSeen.has(exactKey)) continue;
    const msgNorm = String(cand.message || '').trim().toLowerCase();
    // Collapse duplicate sentence-level hints within the same neighborhood (<= 16 chars offset drift)
    if (cand.sentenceLevel) {
      const nearSame = kept.find(
        (k) =>
          k.sentenceLevel &&
          Math.abs(k.start - cand.start) <= 16 &&
          (Math.abs(k.end - cand.end) <= 24 || String(k.message || '').trim().toLowerCase() === msgNorm)
      );
      if (nearSame) continue;
      const sentKey = `${Math.floor(cand.start / 20)}:${msgNorm}`;
      if (sentenceMessageSeen.has(sentKey)) continue;
      sentenceMessageSeen.add(sentKey);
    }
    const overlapping = kept.find((k) => cand.start < k.end && cand.end > k.start);
    if (overlapping) {
      // If exact same span and same category, merge any unique replacement options into the kept card (up to 4)
      if (overlapping.start === cand.start && overlapping.end === cand.end && overlapping.type === cand.type && !overlapping.sentenceLevel && !cand.sentenceLevel) {
        const have = new Set(overlapping.replacements.map((r) => r.trim().toLowerCase()));
        for (const r of cand.replacements) {
          if (overlapping.replacements.length >= 4) break;
          const k = r.trim().toLowerCase();
          if (!have.has(k)) {
            have.add(k);
            overlapping.replacements.push(r);
          }
        }
      }
      continue;
    }
    exactSeen.add(exactKey);
    kept.push(cand);
  }
  return kept.sort((a, b) => a.start - b.start || a.end - b.end);
}

export function findConsistencyIssuesInSource(original = '', targetDialect = '') {
  const src = String(original || '');
  const found = [];
  const labels = new Set();
  for (const m of src.matchAll(/\\label\{([^}]+)\}/g)) labels.add(m[1].trim());
  for (const m of src.matchAll(/\\(?:ref|eqref|autoref|cref|Cref)\{([^}]+)\}/g)) {
    const lbl = m[1].trim();
    if (lbl && !labels.has(lbl)) {
      found.push({
        start: m.index,
        end: m.index + m[0].length,
        type: 'consistency',
        sentenceLevel: true,
        message: `Querverweis auf „${lbl}“ ohne passendes Ziel-Label im Hauptmanuskript (ggf. im SI prüfen).`,
        replacements: [],
      });
    }
  }
  // Check mixed Fig. / Figure or Tab. / Table notation when both appear in the same document
  const figShort = [...src.matchAll(/\bFig\.\s*(?:~|\s)*\\ref\{/g)];
  const figLong = [...src.matchAll(/\bFigure\s*(?:~|\s)*\\ref\{/g)];
  if (figShort.length > 0 && figLong.length > 0) {
    const minority = figShort.length < figLong.length ? figShort : figLong;
    const preferred = figShort.length < figLong.length ? 'Figure' : 'Fig.';
    for (const m of minority.slice(0, 6)) {
      const tokenLen = m[0].startsWith('Figure') ? 6 : 4;
      found.push({
        start: m.index,
        end: m.index + tokenLen,
        type: 'consistency',
        message: `Uneinheitliche Abbildungs-Bezeichnung: Im Manuskript überwiegt „${preferred}“.`,
        replacements: [preferred],
      });
    }
  }
  // Check UK / US English spelling pairs (bidirectional when targetDialect is chosen, else flag mixed usage)
  const wantUS = targetDialect === 'en-US' || targetDialect === 'us';
  const wantUK = targetDialect === 'en-GB' || targetDialect === 'uk';
  const UK_US_PAIRS = [
    [/\b(analyse|analysed|analysing|analyses)\b/gi, /\b(analyze|analyzed|analyzing|analyzes)\b/gi, 'analyse/analyze'],
    [/\b(optimise|optimised|optimising|optimises|optimisation|optimisations)\b/gi, /\b(optimize|optimized|optimizing|optimizes|optimization|optimizations)\b/gi, 'optimise/optimize'],
    [/\b(minimise|minimised|minimising|minimises|maximise|maximised|maximising|maximises)\b/gi, /\b(minimize|minimized|minimizing|minimizes|maximize|maximized|maximizing|maximizes)\b/gi, 'minimise/minimize'],
    [/\b(colour|colours|coloured)\b/gi, /\b(color|colors|colored)\b/gi, 'colour/color'],
    [/\b(behaviour|behaviours|behavioural)\b/gi, /\b(behavior|behaviors|behavioral)\b/gi, 'behaviour/behavior'],
    [/\b(modelling|modelled)\b/gi, /\b(modeling|modeled)\b/gi, 'modelling/modeling'],
    [/\b(centre|centres|centred)\b/gi, /\b(center|centers|centered)\b/gi, 'centre/center'],
    [/\b(characterise|characterised|characterising|characterisation)\b/gi, /\b(characterize|characterized|characterizing|characterization)\b/gi, 'characterise/characterize'],
    [/\b(normalise|normalised|normalising|normalisation)\b/gi, /\b(normalize|normalized|normalizing|normalization)\b/gi, 'normalise/normalize'],
    [/\b(utilise|utilised|utilising)\b/gi, /\b(utilize|utilized|utilizing)\b/gi, 'utilise/utilize'],
  ];
  const pairLookup = new Map();
  for (const [uk, us] of ENGLISH_DIALECT_PAIRS) {
    pairLookup.set(uk.toLowerCase(), { uk, us });
    pairLookup.set(us.toLowerCase(), { uk, us });
  }
  for (const [ukRe, usRe, label] of UK_US_PAIRS) {
    const ukHits = [...src.matchAll(ukRe)];
    const usHits = [...src.matchAll(usRe)];
    if (wantUS || wantUK) {
      const wrongHits = wantUS ? ukHits : usHits;
      const targetStyle = wantUS ? 'American English (US)' : 'British English (UK)';
      for (const m of wrongHits.slice(0, 6)) {
        const entry = pairLookup.get(m[0].toLowerCase());
        const rep = entry ? matchCaseReplacement(m[0], wantUS ? entry.us : entry.uk) : '';
        found.push({
          start: m.index,
          end: m.index + m[0].length,
          type: 'consistency',
          categoryGroup: 'dialect',
          message: `Sprachvariante (${targetStyle}): „${m[0]}“${rep ? ` → „${rep}“` : ''} angleichen.`,
          replacements: rep && rep !== m[0] ? [rep] : [],
        });
      }
    } else if (ukHits.length > 0 && usHits.length > 0) {
      const toUS = ukHits.length < usHits.length;
      const minority = toUS ? ukHits : usHits;
      const targetStyle = toUS ? 'US-Englisch' : 'UK-Englisch';
      for (const m of minority.slice(0, 4)) {
        const entry = pairLookup.get(m[0].toLowerCase());
        const rep = entry ? matchCaseReplacement(m[0], toUS ? entry.us : entry.uk) : '';
        found.push({
          start: m.index,
          end: m.index + m[0].length,
          type: 'consistency',
          categoryGroup: 'dialect',
          message: `Konsistenz (UK/US-Schreibweise): Mischform „${label}“ erkannt – einheitlich auf ${targetStyle} angleichen.`,
          replacements: rep && rep !== m[0] ? [rep] : [],
        });
      }
    }
  }
  return found;
}

export function applyRuleSet(prose, original = prose, existingIssues = [], targetDialect = '') {
  const issues = deduplicateIssues(existingIssues);
  for (const [type, rules] of [
    ['spelling', CLEAR_TYPOS],
    ['grammar', GRAMMAR_RULES],
    ['consistency', CONSISTENCY_RULES],
    ['clarity', CLARITY_RULES],
    ['style', STYLE_RULES],
  ]) {
    for (const [pattern, replacement, message] of rules) {
      for (const hit of prose.matchAll(pattern)) {
        const start = hit.index;
        const end = start + hit[0].length;
        if (original.slice(start, end) !== hit[0]) continue;
        if ((type === 'style' || type === 'clarity') && issues.some((issue) => (issue.type === 'spelling' || issue.type === 'grammar' || issue.type === 'consistency') && issue.start < end && issue.end > start)) {
          continue;
        }
        if (type === 'consistency' && /Supplementary/.test(message)) {
          issues.push({ start, end, type, sentenceLevel: true, message, replacements: [] });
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
          issues.push({ start, end, type, message, replacements: text === hit[0] ? [] : [text] });
        }
      }
    }
  }
  for (const cIssue of findConsistencyIssuesInSource(original, targetDialect)) {
    if (!issues.some((i) => i.start < cIssue.end && i.end > cIssue.start)) {
      issues.push(cIssue);
    }
  }
  const sentenceAlerts = [...findLongSentences(prose), ...findHardSentences(prose)];
  for (const alert of sentenceAlerts) {
    if (!issues.some((i) => i.start < alert.end && i.end > alert.start)) {
      // Passive / nominalization / convoluted sentences belong to Clarity; long sentences keep style for readability
      const mapped = /Passiv|nominalisiert|Verschachtelt/i.test(alert.message) ? { ...alert, type: 'clarity' } : alert;
      issues.push(mapped);
    }
  }
  return deduplicateIssues(issues);
}

export function sanitizeStyleVariantText(raw = '', original = '') {
  let out = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:latex|tex|text|json)?\s*|\s*```$/gi, '')
    .trim();
  if (!out || /^(?:null|undefined|nullnull)$/i.test(out)) return '';
  // Repair accidental JSON control-character escapes of LaTeX commands (\t -> TAB in \text, \textbf, \times, \to)
  out = out
    .replace(/\t+ext\{%\}/g, '\\%')
    .replace(/\t+ext%/g, '\\%')
    .replace(/\\text\{\\?%\}/g, '\\%')
    .replace(/(\d+(?:[.,]\d+)?)\s*ext\{?\\?%\}?/g, '$1\\%')
    .replace(/\t+ext\{([^{}]*)\}/g, '$1')
    .replace(/\t+extbf\{([^{}]*)\}/g, '\\textbf{$1}')
    .replace(/\t+extit\{([^{}]*)\}/g, '\\textit{$1}')
    .replace(/\t+(imes|heta|au|o)\b/g, '\\t$1')
    .replace(/\x0c(rac)\b/g, '\\f$1')
    .replace(/\x08(eta|egin)\b/g, '\\b$1');
  // If original used \% and candidate emitted unescaped % after a digit, normalize back to \%
  const origHadEscapedPct = /\\%/.test(String(original || ''));
  if (origHadEscapedPct) {
    out = out.replace(/(\d)(?<!\\)%/g, '$1\\%');
  }
  // Remove stray nullnull / null tokens injected by broken serialization
  out = out.replace(/\bnullnull\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  return out;
}

function protectLatex(text) {
  const tokens = [];
  const pattern = /\\begin\{[^}]+\}(?:\[[^\]]*\])?|\\end\{[^}]+\}|\\[A-Za-z*]+(?:\[[^\]]*\])*\{[^{}]*\}|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\[%&#_$~^]|\\[A-Za-z]+\b/g;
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
  return splitSentenceGrammatically(masked);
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

const ACADEMIC_SYNONYMS = {
  environmental: ['ecological', 'sustainability-related', 'climate-related'],
  economic: ['financial', 'cost-related', 'monetary'],
  energy: ['power', 'thermal-electric', 'supply'],
  system: ['framework', 'architecture', 'configuration'],
  systems: ['frameworks', 'networks', 'architectures'],
  model: ['formulation', 'representation', 'framework'],
  models: ['formulations', 'representations', 'frameworks'],
  analysis: ['assessment', 'evaluation', 'examination'],
  analyses: ['assessments', 'evaluations'],
  result: ['finding', 'outcome'],
  results: ['findings', 'outcomes'],
  method: ['approach', 'procedure', 'technique'],
  methods: ['approaches', 'procedures', 'techniques'],
  impact: ['effect', 'influence', 'consequence'],
  impacts: ['effects', 'influences', 'consequences'],
  performance: ['efficiency', 'effectiveness', 'behavior'],
  optimization: ['refinement', 'improvement', 'optimal design'],
  optimisation: ['refinement', 'improvement', 'optimal design'],
  demand: ['load', 'requirement', 'consumption'],
  supply: ['provision', 'generation', 'delivery'],
  potential: ['capacity', 'capability', 'prospect'],
  scenario: ['pathway', 'case', 'configuration'],
  scenarios: ['pathways', 'cases', 'configurations'],
  sector: ['domain', 'segment', 'branch'],
  sectors: ['domains', 'segments', 'branches'],
  emission: ['discharge', 'output'],
  emissions: ['carbon output', 'greenhouse gas releases', 'discharges'],
  significant: ['substantial', 'notable', 'pronounced'],
  significantly: ['substantially', 'markedly', 'notably'],
  different: ['distinct', 'divergent', 'varying'],
  important: ['essential', 'critical', 'pivotal'],
  current: ['present', 'existing', 'prevailing'],
  existing: ['current', 'established', 'prevailing'],
  approach: ['methodology', 'strategy', 'framework'],
  study: ['investigation', 'work', 'analysis'],
  data: ['records', 'measurements', 'observations'],
  network: ['grid', 'infrastructure', 'topology'],
  grid: ['network', 'distribution system'],
  thermal: ['heat', 'caloric'],
  electric: ['electrical', 'power'],
  electrical: ['electric', 'power'],
  storage: ['buffering', 'accumulation', 'reservoir'],
  capacity: ['capability', 'throughput', 'headroom'],
  cost: ['expenditure', 'expense'],
  costs: ['expenditures', 'expenses'],
  power: ['electricity', 'output', 'capacity'],
  heat: ['thermal energy', 'warmth'],
  heating: ['thermal supply', 'space heating'],
  cooling: ['chilling', 'thermal cooling'],
  building: ['structure', 'facility'],
  buildings: ['structures', 'facilities', 'building stock'],
  urban: ['municipal', 'city-scale', 'metropolitan'],
  district: ['local', 'neighborhood', 'municipal'],
  renewable: ['clean', 'low-carbon', 'non-fossil'],
  carbon: ['CO2', 'greenhouse gas'],
  efficiency: ['effectiveness', 'performance', 'yield'],
  effective: ['efficacious', 'capable', 'productive'],
  reduction: ['decrease', 'decline', 'cut'],
  increase: ['rise', 'growth', 'expansion'],
  higher: ['elevated', 'greater', 'increased'],
  lower: ['reduced', 'smaller', 'decreased'],
  design: ['configuration', 'layout', 'architecture'],
  operation: ['dispatch', 'functioning', 'execution'],
  operational: ['dispatch', 'operating', 'running'],
  level: ['tier', 'degree', 'magnitude'],
  levels: ['tiers', 'degrees', 'magnitudes'],
  value: ['metric', 'figure', 'estimate'],
  values: ['metrics', 'figures', 'estimates'],
  local: ['regional', 'site-specific', 'localized'],
  global: ['worldwide', 'overall', 'aggregate'],
  total: ['overall', 'aggregate', 'cumulative'],
  annual: ['yearly', 'per-year'],
  daily: ['day-to-day', 'per-day'],
  hourly: ['hour-by-hour', 'per-hour'],
  spatial: ['geographic', 'locational'],
  temporal: ['time-dependent', 'chronological'],
  ergebnis: ['Befund', 'Resultat'],
  ergebnisse: ['Befunde', 'Resultate'],
  systeme: ['Strukturen', 'Netzwerke'],
  analyse: ['Auswertung', 'Untersuchung'],
  methode: ['Verfahren', 'Ansatz'],
  potenzial: ['Kapazität', 'Spielraum'],
  energie: ['Leistung', 'Versorgung'],
  umwelt: ['Ökologie', 'Klima'],
  wirkung: ['Effekt', 'Einfluss'],
  modell: ['Ansatz', 'Formulierung'],
  szenario: ['Pfad', 'Fall'],
  kosten: ['Ausgaben', 'Aufwendungen'],
  bedarf: ['Nachfrage', 'Last'],
  einfluss: ['Wirkung', 'Effekt'],
};

export function normalizeStyleComparable(text) {
  return String(text || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[„“”]/g, '"')
    .replace(/[‚‘’]/g, "'")
    .trim()
    .toLowerCase();
}

export function extractRepeatedWord(reason = '', text = '') {
  const msg = String(reason || '');
  const quoted = /Wortwiederholung\s*\(\s*[„"']([A-Za-zÄÖÜäöüß-]{3,})[“"']\s*\)/i.exec(msg)
    || /repetition\s*(?:of|:)?\s*[„"']([A-Za-zÄÖÜäöüß-]{3,})[“"']/i.exec(msg);
  if (quoted?.[1]) return quoted[1];
  if (/Wortwiederholung|wiederholt|repeat/i.test(msg)) {
    const clean = String(text || '').replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?(?:\{[^{}]*\})?/g, ' ');
    const hit = /\b([A-Za-zÄÖÜäöüß]{5,})\b(?:\s+\S+){1,8}\s+\1\b/i.exec(clean);
    if (hit?.[1]) return hit[1];
  }
  return '';
}

export function countWordOccurrences(text, word) {
  if (!word) return 0;
  const esc = String(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\b${esc}\\b`, 'gi');
  return (String(text || '').match(re) || []).length;
}

function matchWordCase(original, replacement) {
  if (!original || !replacement) return replacement;
  if (original === original.toUpperCase() && original.length > 1) return replacement.toUpperCase();
  if (original[0] === original[0].toUpperCase()) return replacement[0].toUpperCase() + replacement.slice(1);
  return replacement;
}

function replaceSecondOccurrence(text, word, replacement) {
  if (!word || !replacement) return '';
  const esc = String(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\b(${esc})\\b`, 'gi');
  let seen = 0;
  let changed = false;
  const out = String(text || '').replace(re, (match) => {
    seen++;
    if (seen >= 2) {
      changed = true;
      return matchWordCase(match, replacement);
    }
    return match;
  });
  return changed ? out : '';
}

// Offline deterministic multi-variant style rewrite fallback so 1-click suggestions resolve the actual issue and never echo the original.
export function buildLocalStyleVariants(excerpt, reason = '') {
  const clean = String(excerpt || '').trim();
  if (!clean) return {};
  const cleanNorm = normalizeStyleComparable(clean);
  const repeatedWord = extractRepeatedWord(reason, clean);
  const origRepeatCount = repeatedWord ? countWordOccurrences(clean, repeatedWord) : 0;

  const isAcceptable = (candidate, seenNorms) => {
    if (!candidate) return false;
    const norm = normalizeStyleComparable(candidate);
    if (!norm || norm === cleanNorm || seenNorms.has(norm)) return false;
    if (repeatedWord && origRepeatCount >= 2 && countWordOccurrences(candidate, repeatedWord) >= origRepeatCount) {
      return false;
    }
    return true;
  };

  const { masked, tokens } = protectLatex(clean);
  const result = {};
  const seenNorms = new Set([cleanNorm]);

  // 1. If the critique specifically flagged a word repetition, resolve it directly first!
  if (repeatedWord && origRepeatCount >= 2) {
    const syns = ACADEMIC_SYNONYMS[repeatedWord.toLowerCase()] || [];
    const repVariants = [];
    for (const syn of syns) {
      const fixedMasked = replaceSecondOccurrence(masked, repeatedWord, syn);
      if (fixedMasked) {
        repVariants.push(sanitizeStyleVariantText(restoreLatex(fixedMasked, tokens), clean));
      }
    }
    if (repVariants[0] && isAcceptable(repVariants[0], seenNorms)) {
      result.concise = repVariants[0];
      seenNorms.add(normalizeStyleComparable(repVariants[0]));
    }
    if (repVariants[1] && isAcceptable(repVariants[1], seenNorms)) {
      result.plain = repVariants[1];
      seenNorms.add(normalizeStyleComparable(repVariants[1]));
    }
    if (repVariants[0]) {
      const formalMasked = applyPairs(replaceSecondOccurrence(masked, repeatedWord, syns[0]) || masked, ACADEMIC_PAIRS);
      const formalOut = sanitizeStyleVariantText(restoreLatex(formalMasked, tokens), clean);
      if (isAcceptable(formalOut, seenNorms)) {
        result.academic = formalOut;
        seenNorms.add(normalizeStyleComparable(formalOut));
      } else if (repVariants[2] && isAcceptable(repVariants[2], seenNorms)) {
        result.academic = repVariants[2];
        seenNorms.add(normalizeStyleComparable(repVariants[2]));
      }
    }
    return result;
  }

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

  let concise = applyNonOverlapping(() => true);
  if (!isAcceptable(concise, seenNorms)) {
    const passConcise = restoreLatex(applyPairs(masked, EXTRA_CONCISE_PAIRS), tokens);
    if (isAcceptable(passConcise, seenNorms)) concise = passConcise;
  }
  if (!isAcceptable(concise, seenNorms)) {
    const trimmed = restoreLatex(conciseSentenceTrim(masked), tokens);
    if (isAcceptable(trimmed, seenNorms)) concise = trimmed;
  }
  const cleanConcise = sanitizeStyleVariantText(concise, clean);
  if (isAcceptable(cleanConcise, seenNorms)) {
    result.concise = cleanConcise;
    seenNorms.add(normalizeStyleComparable(cleanConcise));
  }

  let plain = findLongSentences(clean, 24)[0]?.replacements?.[0] || '';
  if (!isAcceptable(plain, seenNorms)) {
    const splitClause = restoreLatex(splitClauseSoftly(masked), tokens);
    if (isAcceptable(splitClause, seenNorms)) plain = splitClause;
  }
  if (!isAcceptable(plain, seenNorms)) {
    const passPlain = restoreLatex(applyPairs(masked, PLAIN_PAIRS), tokens);
    if (isAcceptable(passPlain, seenNorms)) plain = passPlain;
  }
  const cleanPlain = sanitizeStyleVariantText(plain, clean);
  if (isAcceptable(cleanPlain, seenNorms)) {
    result.plain = cleanPlain;
    seenNorms.add(normalizeStyleComparable(cleanPlain));
  }

  let academic = applyNonOverlapping((h) => h.type === 'style' || h.type === 'grammar');
  if (!isAcceptable(academic, seenNorms)) {
    const passAcad = restoreLatex(applyPairs(masked, ACADEMIC_PAIRS), tokens);
    if (isAcceptable(passAcad, seenNorms)) academic = passAcad;
  }
  if (!isAcceptable(academic, seenNorms)) {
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
    if (isAcceptable(formal, seenNorms)) academic = formal;
  }
  const cleanAcademic = sanitizeStyleVariantText(academic, clean);
  if (isAcceptable(cleanAcademic, seenNorms)) {
    result.academic = cleanAcademic;
    seenNorms.add(normalizeStyleComparable(cleanAcademic));
  }

  if ((!result.concise || !result.plain) && masked.split(/\s+/).length >= 5) {
    const alt = sanitizeStyleVariantText(restoreLatex(applyPairs(masked, FALLBACK_LEXICON), tokens), clean);
    if (isAcceptable(alt, seenNorms)) {
      if (!result.plain) result.plain = alt;
      else if (!result.concise) result.concise = alt;
    }
  }

  return result;
}

// ---------------- Academic American ↔ British English Batch Converter ----------------
export const ENGLISH_DIALECT_PAIRS = [
  ['analyse', 'analyze'],
  ['analyses', 'analyzes'],
  ['analysed', 'analyzed'],
  ['analysing', 'analyzing'],
  ['optimise', 'optimize'],
  ['optimises', 'optimizes'],
  ['optimised', 'optimized'],
  ['optimising', 'optimizing'],
  ['optimisation', 'optimization'],
  ['optimisations', 'optimizations'],
  ['minimise', 'minimize'],
  ['minimises', 'minimizes'],
  ['minimised', 'minimized'],
  ['minimising', 'minimizing'],
  ['maximise', 'maximize'],
  ['maximises', 'maximizes'],
  ['maximised', 'maximized'],
  ['maximising', 'maximizing'],
  ['characterise', 'characterize'],
  ['characterises', 'characterizes'],
  ['characterised', 'characterized'],
  ['characterising', 'characterizing'],
  ['characterisation', 'characterization'],
  ['normalise', 'normalize'],
  ['normalised', 'normalized'],
  ['normalising', 'normalizing'],
  ['normalisation', 'normalization'],
  ['standardise', 'standardize'],
  ['standardised', 'standardized'],
  ['standardising', 'standardizing'],
  ['standardisation', 'standardization'],
  ['decarbonise', 'decarbonize'],
  ['decarbonised', 'decarbonized'],
  ['decarbonising', 'decarbonizing'],
  ['decarbonisation', 'decarbonization'],
  ['visualise', 'visualize'],
  ['visualised', 'visualized'],
  ['visualising', 'visualizing'],
  ['visualisation', 'visualization'],
  ['parameterise', 'parameterize'],
  ['parameterised', 'parameterized'],
  ['parameterisation', 'parameterization'],
  ['utilised', 'utilized'],
  ['utilising', 'utilizing'],
  ['utilise', 'utilize'],
  ['recognise', 'recognize'],
  ['recognised', 'recognized'],
  ['summarised', 'summarized'],
  ['summarise', 'summarize'],
  ['prioritise', 'prioritize'],
  ['prioritised', 'prioritized'],
  ['modelling', 'modeling'],
  ['modelled', 'modeled'],
  ['labelling', 'labeling'],
  ['labelled', 'labeled'],
  ['travelling', 'traveling'],
  ['travelled', 'traveled'],
  ['behaviour', 'behavior'],
  ['behaviours', 'behaviors'],
  ['behavioural', 'behavioral'],
  ['colour', 'color'],
  ['colours', 'colors'],
  ['coloured', 'colored'],
  ['favour', 'favor'],
  ['favours', 'favors'],
  ['favoured', 'favored'],
  ['favourable', 'favorable'],
  ['neighbour', 'neighbor'],
  ['neighbours', 'neighbors'],
  ['neighbouring', 'neighboring'],
  ['neighbourhood', 'neighborhood'],
  ['centre', 'center'],
  ['centres', 'centers'],
  ['centred', 'centered'],
  ['metre', 'meter'],
  ['metres', 'meters'],
  ['kilometre', 'kilometer'],
  ['kilometres', 'kilometers'],
  ['litre', 'liter'],
  ['litres', 'liters'],
  ['fibre', 'fiber'],
  ['fibres', 'fibers'],
  ['catalogue', 'catalog'],
  ['catalogues', 'catalogs'],
  ['dialogue', 'dialog'],
  ['analogue', 'analog'],
  ['programme', 'program'],
  ['programmes', 'programs'],
  ['defence', 'defense'],
  ['offence', 'offense'],
  ['licence', 'license'],
  ['grey', 'gray'],
  ['fulfil', 'fulfill'],
  ['fulfilment', 'fulfillment'],
  ['enrolment', 'enrollment'],
  ['artefact', 'artifact'],
  ['artefacts', 'artifacts'],
  ['manoeuvre', 'maneuver'],
  ['sulphur', 'sulfur'],
  ['aluminium', 'aluminum'],
];

export function convertEnglishDialect(source = '', targetDialect = 'en-US') {
  const input = String(source || '');
  if (!input) return { text: input, changes: 0, examples: [] };
  const toUS = targetDialect === 'en-US' || targetDialect === 'us';
  // Protect LaTeX commands, environments, citations, labels, refs, urls, and math spans
  const tokens = [];
  const protectRe = /\\(?:begin|end)\{[^}]+\}(?:\[[^\]]*\])?|\\(?:cite[a-zA-Z*]*|ref|eqref|autoref|cref|Cref|label|includegraphics|input|include|bibliography|bibliographystyle|documentclass|usepackage|url|href|newcommand|renewcommand)(?:\[[^\]]*\])*\{[^{}]*\}(?:\{[^{}]*\})?|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\[a-zA-Z@]+/g;
  const masked = input.replace(protectRe, (m) => {
    const id = `@@DLX${tokens.length}@@`;
    tokens.push(m);
    return id;
  });

  // Only convert inside document body if \begin{document} exists so preamble stays untouched
  const docStartMatch = /\\begin\{document\}/.exec(input);
  let head = '';
  let body = masked;
  if (docStartMatch) {
    const markerIdx = masked.indexOf('@@DLX');
    const bodyTokenIdx = tokens.findIndex((t) => /^\\begin\{document\}/.test(t));
    if (bodyTokenIdx >= 0) {
      const splitToken = `@@DLX${bodyTokenIdx}@@`;
      const pos = masked.indexOf(splitToken);
      if (pos >= 0 && markerIdx >= 0) {
        head = masked.slice(0, pos + splitToken.length);
        body = masked.slice(pos + splitToken.length);
      }
    }
  }

  let changes = 0;
  const examples = [];
  for (const [uk, us] of ENGLISH_DIALECT_PAIRS) {
    const fromWord = toUS ? uk : us;
    const toWord = toUS ? us : uk;
    const re = new RegExp(`\\b${fromWord}\\b`, 'gi');
    body = body.replace(re, (match) => {
      let rep = toWord;
      if (match === match.toUpperCase()) rep = toWord.toUpperCase();
      else if (/^[A-Z]/.test(match)) rep = toWord[0].toUpperCase() + toWord.slice(1);
      changes++;
      if (examples.length < 8) examples.push(`${match} → ${rep}`);
      return rep;
    });
  }

  const restored = (head + body).replace(/@@DLX(\d+)@@/g, (full, idx) => {
    const n = Number(idx);
    return Number.isInteger(n) && tokens[n] !== undefined ? tokens[n] : full;
  });

  return { text: restored, changes, examples, dialect: toUS ? 'en-US' : 'en-GB' };
}

