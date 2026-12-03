// Official 28-Profile Authors' Guidelines & Submission Checklists Catalog
// Source: 4writing / Quellenkatalog (Stand 2026-12-03) — 26 catalog entries + 2 local templates
// Implements the 4-stage methodology:
//   1. Unambiguous Target (journal/conference, article type/track, year/vol, phase: initial|revision|final)
//   2. Official clickable sources + retrieval date (validAsOf)
//   3. Verifiable rules (id, source, section, scope, validAsOf, severity, checkType: auto|manual|open)
//   4. Honest separation of auto-measured checks, manual author confirmations, and open/unverified items

export const CATALOG_DATE = '2026-12-03';

export const AI_DECLARATION_PRESETS = [
  {
    id: 'elsevier',
    publisher: 'Elsevier',
    title: 'Declaration of Generative AI and AI-assisted technologies in the writing process',
    template: (tools, purpose) =>
      `\\section*{Declaration of generative AI and AI-assisted technologies in the writing process}\nDuring the preparation of this work the author(s) used ${tools} in order to ${purpose}. After using this tool/service, the author(s) reviewed and edited the content as needed and take(s) full responsibility for the content of the published article.`,
  },
  {
    id: 'springer-nature',
    publisher: 'Springer Nature',
    title: 'Use of Large Language Models and AI-assisted technologies',
    template: (tools, purpose) =>
      `\\section*{Use of AI-Assisted Technologies}\nIn preparing this manuscript, the authors used ${tools} exclusively to ${purpose}. All scientific analyses, interpretations, and final wording were verified by the authors, who remain fully accountable for the accuracy and integrity of the work.`,
  },
  {
    id: 'ieee',
    publisher: 'IEEE',
    title: 'Disclosure of AI-Generated Content (IEEE Policy)',
    template: (tools, purpose) =>
      `\\section*{Acknowledgment of AI-Assisted Tools}\nIn accordance with IEEE publication guidelines, the authors disclose that ${tools} was used during manuscript preparation to ${purpose}. All content generated or edited with AI assistance was critically reviewed and validated by the authors.`,
  },
  {
    id: 'nature',
    publisher: 'Nature Portfolio',
    title: 'AI-Assisted Copy Editing & Methodology Disclosure',
    template: (tools, purpose) =>
      `\\section*{AI Assistance Disclosure}\nNo LLM or generative AI tool is listed as an author. ${tools} was used solely for ${purpose}, and all resulting edits and outputs were verified by the authors.`,
  },
  {
    id: 'wiley',
    publisher: 'Wiley',
    title: 'Artificial Intelligence Generated Content (AIGC) Disclosure',
    template: (tools, purpose) =>
      `\\section*{AI Disclosure Statement}\nThe authors acknowledge the use of ${tools} to ${purpose}. In line with Wiley's AIGC guidelines, the authors reviewed, verified, and take full responsibility for all parts of the manuscript.`,
  },
  {
    id: 'acm',
    publisher: 'ACM',
    title: 'ACM Policy on Authorship & Generative AI Disclosure',
    template: (tools, purpose) =>
      `\\section*{Generative AI Disclosure}\nConsistent with the ACM Policy on Authorship, ${tools} was employed to ${purpose}. The authors remain solely responsible for the scientific claims, accuracy, and originality of this work.`,
  },
  {
    id: 'plos',
    publisher: 'PLOS ONE',
    title: 'PLOS Policy on Artificial Intelligence Tools and Technologies',
    template: (tools, purpose) =>
      `\\section*{Disclosure of AI-Assisted Tools}\nIn accordance with PLOS guidelines, the authors disclose the use of ${tools} for ${purpose}. No AI tool was used to fabricate or alter primary research data, and all text was reviewed and approved by the authors.`,
  },
  {
    id: 'acl',
    publisher: 'ACL / ARR',
    title: 'ACL Policy on AI Writing Assistance',
    template: (tools, purpose) =>
      `\\section*{AI Assistants Usage Statement}\nIn compliance with ACL/ARR policies, ${tools} was used exclusively for ${purpose}. All research ideas, experiments, and final text were conceived and verified by the human authors.`,
  },
  {
    id: 'none',
    publisher: 'Allgemein (Keine KI genutzt)',
    title: 'Statement of No Generative AI Usage',
    template: () =>
      `\\section*{AI Disclosure Statement}\nThe authors declare that no generative artificial intelligence or AI-assisted writing technologies were used in the preparation of this manuscript.`,
  },
];

function rule(id, title, { source = 'Offizielle Richtlinie', section = 'Allgemein', scope = 'Ersteinreichung', severity = 'warning', checkType = 'manual', autoKey = '', expected = '' } = {}) {
  return {
    id,
    title,
    source,
    section,
    scope,
    validAsOf: CATALOG_DATE,
    severity,
    checkType, // 'auto' | 'manual' | 'open'
    autoKey,
    expected,
  };
}

export const OFFICIAL_JOURNAL_PROFILES = [
  {
    id: 'plos-one',
    name: 'PLOS ONE',
    publisher: 'PLOS',
    category: 'journal',
    summary: 'LaTeX-Ersteinreichung. Titelseite mit Autoren und Affiliations, separates Anschreiben und Abstract im Manuskript prüfen. Abbildungen als separate TIFF- oder EPS-Dateien mit 300–600 dpi. Angaben zur Finanzierung gehören ins Portalfeld.',
    validAsOf: CATALOG_DATE,
    templateHints: ['plos', 'plos2015', 'plos_latex_template'],
    columns: 1,
    citationStyle: 'vancouver',
    anonymization: 'single-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 300, totalMax: 10000 },
    submissionKit: { separateTitlePage: false, separateAbstract: false, separateFigures: true, figureFormat: 'TIFF/EPS (300–600 dpi)', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Submission Guidelines', url: 'https://journals.plos.org/plosone/s/submission-guidelines' },
      { kind: 'Richtlinie', label: 'LaTeX', url: 'https://journals.plos.org/plosone/s/latex' },
      { kind: 'Checkliste', label: 'Quick Checklist', url: 'https://journals.plos.org/plosone/s/getting-started' },
      { kind: 'Weitere offizielle Quelle', label: 'Abbildungsvorgaben', url: 'https://journals.plos.org/plosone/s/figures' },
    ],
    rules: [
      rule('PLOS-01', 'Titelseite mit Autoren und Affiliations vorhanden', { section: 'Title Page', severity: 'error', checkType: 'auto', autoKey: 'has_title_authors', expected: '\\title & \\author vorhanden' }),
      rule('PLOS-02', 'Abstract im Manuskript (max. 300 Wörter)', { section: 'Abstract', severity: 'error', checkType: 'auto', autoKey: 'abstract_max_300', expected: '≤ 300 Wörter' }),
      rule('PLOS-03', 'Bildlegenden und Verweise passen zu separaten TIFF/EPS-Dateien (300–600 dpi)', { section: 'Figures', severity: 'error', checkType: 'manual', expected: 'Separate TIFF/EPS 300–600 dpi' }),
      rule('PLOS-04', 'Separates Anschreiben (Cover Letter) beigelegt', { section: 'Cover Letter', severity: 'warning', checkType: 'manual', expected: 'Separates Cover Letter' }),
      rule('PLOS-05', 'Angaben zur Finanzierung im Portalfeld (nicht nur im Manuskript)', { section: 'Funding', severity: 'warning', checkType: 'manual', expected: 'Portalfeld ausgefüllt' }),
      rule('PLOS-06', 'Studiendesignabhängige Nachweise (Ethics/CONSORT/ARRIVE) separat geprüft', { section: 'Reporting', severity: 'info', checkType: 'open', expected: 'Studiendesign-spezifisch' }),
    ],
  },
  {
    id: 'aas-journals',
    name: 'AAS Journals',
    publisher: 'American Astronomical Society',
    category: 'journal',
    summary: 'Abstract unter 250 Wörtern, korrekte Referenzen, Übereinstimmung der Autorenreihenfolge mit dem PDF. Datensätze zitieren. Anonymisierung richtet sich nach gewählter Review-Option.',
    validAsOf: CATALOG_DATE,
    templateHints: ['aastex', 'aastex631', 'aastex7'],
    columns: 2,
    citationStyle: 'author-year',
    anonymization: 'optional-dual-anonymous',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 12000 },
    submissionKit: { separateTitlePage: false, separateAbstract: false, separateFigures: true, figureFormat: 'PDF/EPS/PNG', coverLetter: false, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Manuscript Preparation', url: 'https://journals.aas.org/manuscript-preparation/' },
      { kind: 'Richtlinie', label: 'Submission', url: 'https://journals.aas.org/submission/' },
      { kind: 'Checkliste', label: 'Pre-Submission Checklist', url: 'https://journals.aas.org/pre-submission-checklist-for-aas-journal-authors/' },
      { kind: 'Weitere offizielle Quelle', label: 'AASTeX-Paketseite', url: 'https://journals.aas.org/aastex-package-for-manuscript-preparation/' },
    ],
    rules: [
      rule('AAS-01', 'Abstract mit weniger als 250 Wörtern', { section: 'Abstract', severity: 'error', checkType: 'auto', autoKey: 'abstract_max_250', expected: '< 250 Wörter' }),
      rule('AAS-02', 'Referenzen vollständig und syntaktisch korrekt', { section: 'References', severity: 'error', checkType: 'auto', autoKey: 'citations_resolved', expected: '0 fehlende Zitierschlüssel' }),
      rule('AAS-03', 'Übereinstimmung der Autorenreihenfolge mit Portal & PDF bestätigt', { section: 'Authors', severity: 'warning', checkType: 'manual', expected: 'Reihenfolge identisch' }),
      rule('AAS-04', 'Datensätze und Software explizit zitiert', { section: 'Data & Software', severity: 'info', checkType: 'manual', expected: 'Data/Software Citations' }),
      rule('AAS-05', 'Anonymisierung gemäß gewählter Review-Option (Dual-Anonymous vs. Single)', { section: 'Review Option', severity: 'warning', checkType: 'open', expected: 'Review-Option festlegen' }),
    ],
  },
  {
    id: 'mdpi',
    name: 'MDPI',
    publisher: 'MDPI',
    category: 'journal',
    summary: 'Zieljournal und Artikeltyp über Journalliste auflösen. Bei LaTeX ZIP mit Quelltext und Bildern. Zustimmung aller Autoren manuell bestätigen. Pflichtabschnitte am Ende.',
    validAsOf: CATALOG_DATE,
    templateHints: ['mdpi'],
    columns: 1,
    citationStyle: 'numeric',
    anonymization: 'single-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 200, totalMax: 10000 },
    submissionKit: { separateTitlePage: false, separateAbstract: false, separateFigures: false, figureFormat: 'ZIP mit LaTeX + Bildern', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Autorenrichtlinien', url: 'https://www.mdpi.com/authors' },
      { kind: 'Richtlinie', label: 'Journalliste', url: 'https://www.mdpi.com/about/journals/' },
      { kind: 'Checkliste', label: 'Publications · Submission Checklist (Beispieljournal)', url: 'https://www.mdpi.com/journal/publications/instructions' },
    ],
    rules: [
      rule('MDPI-01', 'Unnummerierter Abstract unter 200 Wörtern', { section: 'Abstract', severity: 'error', checkType: 'auto', autoKey: 'abstract_max_200', expected: '≤ 200 Wörter' }),
      rule('MDPI-02', 'Pflichtabschnitte (Author Contributions, Funding, Data Availability, COI)', { section: 'Backmatter', severity: 'error', checkType: 'auto', autoKey: 'has_statements', expected: 'Statements vorhanden' }),
      rule('MDPI-03', 'LaTeX-ZIP enthält kompletten Quelltext inkl. aller Bilder & .bib', { section: 'Upload', severity: 'warning', checkType: 'manual', expected: 'Vollständiges LaTeX-ZIP' }),
      rule('MDPI-04', 'Zustimmung aller Koautoren zur Einreichung liegt vor', { section: 'Authorship', severity: 'error', checkType: 'manual', expected: 'Alle Autoren bestätigt' }),
    ],
  },
  {
    id: 'oxford-university-press',
    name: 'Oxford University Press',
    publisher: 'Oxford University Press',
    category: 'publisher',
    summary: 'Konkrete Zeitschrift und ihre „Instructions to Authors“ ermitteln. Längen, Manuskriptstruktur, geforderte Erklärungen und Upload-Dateien prüfen.',
    validAsOf: CATALOG_DATE,
    templateHints: ['oup', 'oxford'],
    columns: 1,
    citationStyle: 'author-year',
    anonymization: 'journal-dependent',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 8000 },
    submissionKit: { separateTitlePage: true, separateAbstract: false, separateFigures: true, figureFormat: 'High-Res EPS/TIFF/PDF', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Preparing and Submitting Your Manuscript', url: 'https://academic.oup.com/pages/for-authors/journals/preparing-and-submitting-your-manuscript' },
      { kind: 'Checkliste', label: 'Checkliste in der OUP-Anleitung', url: 'https://academic.oup.com/pages/for-authors/journals/preparing-and-submitting-your-manuscript' },
    ],
    rules: [
      rule('OUP-01', 'Konkretes Zieljournal und Instructions to Authors zugeordnet', { section: 'Zielprofil', severity: 'warning', checkType: 'open', expected: 'Zieljournal benannt' }),
      rule('OUP-02', 'Abstract & Keywords vorhanden', { section: 'Frontmatter', severity: 'warning', checkType: 'auto', autoKey: 'has_abstract', expected: 'Abstract vorhanden' }),
      rule('OUP-03', 'Funding, COI & Data Availability Statements enthalten', { section: 'Statements', severity: 'warning', checkType: 'auto', autoKey: 'has_statements', expected: 'Statements vorhanden' }),
    ],
  },
  {
    id: 'acs',
    name: 'ACS',
    publisher: 'American Chemical Society',
    category: 'publisher',
    summary: 'ACS-Journal und Artikeltyp auswählen. Anforderungen an Dateien, Abbildungen, Supporting Information (SI) und Erklärungen aus jeweiliger Anleitung ableiten.',
    validAsOf: CATALOG_DATE,
    templateHints: ['achemso', 'acs'],
    columns: 2,
    citationStyle: 'numeric',
    anonymization: 'single-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 8000 },
    submissionKit: { separateTitlePage: false, separateAbstract: false, separateFigures: false, figureFormat: 'TOC Graphic + High-Res Figs', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Journal Manuscript Submission', url: 'https://pubs.acs.org/pages/manuscript-submission' },
      { kind: 'Richtlinie', label: 'Journalbezogene Author Guidelines', url: 'https://researcher-resources.acs.org/publish/' },
      { kind: 'Checkliste', label: 'ACS Bio & Med Chem Au · Checkliste (Beispieljournal)', url: 'https://researcher-resources.acs.org/publish/author_guidelines?coden=abmcb8' },
    ],
    rules: [
      rule('ACS-01', 'Abstract vorhanden (≤ 250 Wörter)', { section: 'Abstract', severity: 'warning', checkType: 'auto', autoKey: 'abstract_max_250', expected: '≤ 250 Wörter' }),
      rule('ACS-02', 'Supporting Information (SI) als separates PDF vorbereitet', { section: 'SI', severity: 'info', checkType: 'manual', expected: 'Separates SI-PDF' }),
      rule('ACS-03', 'Table-of-Contents (TOC) Graphic beigefügt', { section: 'Graphics', severity: 'warning', checkType: 'manual', expected: 'TOC Graphic vorhanden' }),
    ],
  },
  {
    id: 'ieee-journals',
    name: 'IEEE Journals und Transactions',
    publisher: 'IEEE',
    category: 'journal',
    summary: 'Journal-/Transactions-Titel und Artikeltyp festlegen. Peer-Review- und Produktionscheckliste getrennt anwenden. Nummerierte Referenzen (IEEEtran).',
    validAsOf: CATALOG_DATE,
    templateHints: ['ieeetran', 'ieee', 'ieee-journal'],
    columns: 2,
    citationStyle: 'ieee',
    anonymization: 'single-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 9000 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: true, figureFormat: 'EPS/PDF/TIFF ≥ 300 dpi', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Submission Process', url: 'https://journals.ieeeauthorcenter.ieee.org/submit-your-article-for-peer-review/the-ieee-article-submission-process/' },
      { kind: 'Checkliste', label: 'Peer Review', url: 'https://journals.ieeeauthorcenter.ieee.org/submit-your-article-for-peer-review/checklist-for-submitting-your-article-for-peer-review/' },
      { kind: 'Checkliste', label: 'Produktion', url: 'https://journals.ieeeauthorcenter.ieee.org/your-role-in-article-production/checklist-for-article-production/' },
    ],
    rules: [
      rule('IEEEJ-01', 'Abstract 150–250 Wörter ohne Zitate und abgesetzte Formeln', { section: 'Abstract', severity: 'error', checkType: 'auto', autoKey: 'abstract_max_250', expected: '≤ 250 Wörter' }),
      rule('IEEEJ-02', 'Index Terms / Keywords nach dem Abstract vorhanden', { section: 'Keywords', severity: 'warning', checkType: 'auto', autoKey: 'has_keywords', expected: 'Index Terms / Keywords' }),
      rule('IEEEJ-03', 'Alle Abbildungen, Tabellen und Gleichungen im Text referenziert', { section: 'Cross-Refs', severity: 'error', checkType: 'auto', autoKey: 'refs_resolved', expected: '0 defekte \\ref' }),
      rule('IEEEJ-04', 'Peer-Review- vs. Produktionsphase getrennt geprüft (Autorenbiografien erst bei Final)', { section: 'Phase', severity: 'info', checkType: 'manual', expected: 'Phase bestätigt' }),
    ],
  },
  {
    id: 'ieee-conferences',
    name: 'IEEE-Konferenzen',
    publisher: 'IEEE',
    category: 'conference',
    summary: 'Veranstaltung, Jahr und Track festlegen. Vorlage, Seitenlimit, Anonymisierung und Upload-Format aus dem konkreten Call beziehen. PDF-Validierung (PDF eXpress) für Finalabgabe.',
    validAsOf: CATALOG_DATE,
    templateHints: ['ieeetran-conf', 'ieeeconf'],
    columns: 2,
    citationStyle: 'ieee',
    anonymization: 'call-dependent',
    siMode: 'optional',
    pageLimit: { initial: 6, final: 6, excludesReferences: false },
    wordBudget: { abstractMax: 200, totalMax: 5500 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: false, figureFormat: 'PDF eXpress (Camera-Ready)', coverLetter: false, highlights: false, suggestedReviewers: false, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Conference Authors', url: 'https://events.ieee.org/planning-basics/ieee-conference-publications/publishing-information-for-ieee-conference-authors/' },
    ],
    rules: [
      rule('IEEEC-01', 'Veranstaltung, Jahrgang und Track-Seitenlimit aus Call abgeglichen', { section: 'Call for Papers', severity: 'warning', checkType: 'open', expected: 'Seitenlimit gemäß Call' }),
      rule('IEEEC-02', 'Abstract vorhanden', { section: 'Abstract', severity: 'error', checkType: 'auto', autoKey: 'has_abstract', expected: 'Abstract vorhanden' }),
      rule('IEEEC-03', 'PDF eXpress Validierung für finale Abgabe durchgeführt', { section: 'Camera-Ready', scope: 'Finale Abgabe', severity: 'warning', checkType: 'manual', expected: 'PDF eXpress bestanden' }),
    ],
  },
  {
    id: 'ieee-computer-society',
    name: 'IEEE Computer Society',
    publisher: 'IEEE Computer Society',
    category: 'publisher',
    summary: 'Trennt Journal- und Konferenzvorgaben. Checkliste zur finalen Abgabe nur für die entsprechende Phase anwenden.',
    validAsOf: CATALOG_DATE,
    templateHints: ['ieee-cs', 'compsoc'],
    columns: 2,
    citationStyle: 'ieee',
    anonymization: 'single-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 9000 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: false, figureFormat: 'PDF / EPS', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Author Resources', url: 'https://www.computer.org/publications/author-resources' },
      { kind: 'Checkliste', label: 'Checkliste für die finale Abgabe', url: 'https://www.computer.org/publications/author-resources' },
    ],
    rules: [
      rule('IEEECS-01', 'Journal- vs. Konferenzvorgabe eindeutig gewählt', { section: 'Scope', severity: 'warning', checkType: 'open', expected: 'Track festgelegt' }),
      rule('IEEECS-02', 'Abstract ≤ 250 Wörter & Keywords vorhanden', { section: 'Frontmatter', severity: 'warning', checkType: 'auto', autoKey: 'abstract_max_250', expected: '≤ 250 Wörter' }),
      rule('IEEECS-03', 'Checkliste für finale Abgabe erst bei Camera-Ready anwenden', { section: 'Final', scope: 'Finale Abgabe', severity: 'info', checkType: 'manual', expected: 'Final-Checkliste geprüft' }),
    ],
  },
  {
    id: 'elsevier-cas',
    name: 'Elsevier · CAS und elsarticle',
    publisher: 'Elsevier',
    category: 'publisher',
    summary: 'CAS und elsarticle sind Vorlagenfamilien. Der „Guide for Authors“ des Zieltitels legt Vorlage, Zitierweise, Formatflexibilität und Pflichterklärungen (Highlights, CRediT, COI, AI-Statement) fest.',
    validAsOf: CATALOG_DATE,
    templateHints: ['elsarticle', 'cas-dc', 'cas-sc', 'elsevier'],
    columns: 2,
    citationStyle: 'elsevier-num',
    anonymization: 'journal-dependent',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 8500 },
    submissionKit: { separateTitlePage: true, separateAbstract: true, separateFigures: true, figureFormat: 'EPS/TIFF/PDF (300–500 dpi)', coverLetter: true, highlights: true, highlightsMaxChars: 85, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Autorenrichtlinien', url: 'https://www.elsevier.com/en-gb/researcher/author/policies-and-guidelines' },
      { kind: 'Richtlinie', label: 'LaTeX Instructions', url: 'https://www.elsevier.com/en-in/researcher/author/policies-and-guidelines/latex-instructions' },
    ],
    rules: [
      rule('ELS-01', 'Abstract vorhanden (Richtwert ≤ 250 Wörter)', { section: 'Abstract', severity: 'warning', checkType: 'auto', autoKey: 'abstract_max_250', expected: '≤ 250 Wörter' }),
      rule('ELS-02', 'Keywords / Schlüsselwörter vorhanden', { section: 'Keywords', severity: 'warning', checkType: 'auto', autoKey: 'has_keywords', expected: '4–6 Keywords' }),
      rule('ELS-03', 'CRediT Author Contribution, COI, Funding & AI Declaration Statement', { section: 'Declarations', severity: 'error', checkType: 'auto', autoKey: 'has_statements', expected: 'Pflichterklärungen vorhanden' }),
      rule('ELS-04', 'Highlights (3–5 Punkte, je max. 85 Zeichen inkl. Leerzeichen)', { section: 'Highlights', severity: 'warning', checkType: 'manual', expected: '3–5 Highlights ≤ 85 Zeichen' }),
      rule('ELS-05', 'Guide for Authors des konkreten Zieljournals auf Formatflexibilität & Double-Blind geprüft', { section: 'Guide for Authors', severity: 'info', checkType: 'open', expected: 'Zieljournal geprüft' }),
    ],
  },
  {
    id: 'acm-acmart',
    name: 'ACM · acmart und SIGCONF',
    publisher: 'ACM',
    category: 'conference',
    summary: 'Konferenz-Track-Anleitung für Review-Fassung beachten. Bei finaler Abgabe über TAPS geforderte Quelldateien, Barrierefreiheit (Alt-Texte) und erzeugte Ausgabe prüfen.',
    validAsOf: CATALOG_DATE,
    templateHints: ['acmart', 'sigconf', 'acm'],
    columns: 2,
    citationStyle: 'acm',
    anonymization: 'double-blind',
    siMode: 'separate_zip',
    wordBudget: { abstractMax: 250, totalMax: 10000 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: false, figureFormat: 'TAPS-kompatibles LaTeX + Alt-Text', coverLetter: false, highlights: false, suggestedReviewers: false, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Proceedings-Format', url: 'https://www.acm.org/publications/proceedings-template' },
      { kind: 'Richtlinie', label: 'TAPS-Anleitung (PDF)', url: 'https://authors.acm.org/binaries/content/assets/publications/taps/acm_taps.pdf' },
    ],
    rules: [
      rule('ACM-01', 'Double-Blind-Anonymisierung für Review-Fassung geprüft', { section: 'Anonymization', scope: 'Ersteinreichung', severity: 'error', checkType: 'auto', autoKey: 'double_blind_clean', expected: 'Keine Autoren/Institutionen' }),
      rule('ACM-02', 'CCS Concepts und Keywords definiert', { section: 'Metadata', severity: 'warning', checkType: 'auto', autoKey: 'has_keywords', expected: 'CCS + Keywords' }),
      rule('ACM-03', 'TAPS-Quellpaket inkl. Alt-Texten für Abbildungen bei Finalabgabe', { section: 'TAPS', scope: 'Finale Abgabe', severity: 'warning', checkType: 'manual', expected: 'TAPS-konform' }),
    ],
  },
  {
    id: 'springer-nature',
    name: 'Springer Nature Journals',
    publisher: 'Springer Nature',
    category: 'publisher',
    summary: 'Journal und Artikeltyp bestimmen. Allgemeines sn-jnl LaTeX-Paket liefert Satzoptionen; Pflichtabschnitte, Längen, Zitierweise und Anonymisierung aus Journalanleitung beziehen.',
    validAsOf: CATALOG_DATE,
    templateHints: ['sn-jnl', 'springer', 'svjour3'],
    columns: 1,
    citationStyle: 'springer',
    anonymization: 'journal-dependent',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 8000 },
    submissionKit: { separateTitlePage: true, separateAbstract: true, separateFigures: true, figureFormat: 'EPS/PDF/TIFF ≥ 300 dpi', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Richtlinien des Zieljournals finden', url: 'https://support.springernature.com/en/support/solutions/articles/6000083753-locate-submission-instructions-for-a-springer-journal' },
      { kind: 'Richtlinie', label: 'LaTeX Support', url: 'https://www.springernature.com/gp/authors/campaigns/latex-author-support' },
    ],
    rules: [
      rule('SN-01', 'Abstract (150–250 Wörter) und 4–6 Keywords vorhanden', { section: 'Frontmatter', severity: 'warning', checkType: 'auto', autoKey: 'abstract_max_250', expected: '≤ 250 Wörter' }),
      rule('SN-02', 'Statements: Funding, Competing Interests, Data Availability, Author Contributions', { section: 'Declarations', severity: 'error', checkType: 'auto', autoKey: 'has_statements', expected: 'Declarations vorhanden' }),
      rule('SN-03', 'Konkrete Richtlinien des Zieljournals abgerufen', { section: 'Zieljournal', severity: 'info', checkType: 'open', expected: 'Zieljournal-Regeln geprüft' }),
    ],
  },
  {
    id: 'springer-lncs',
    name: 'Springer LNCS',
    publisher: 'Springer',
    category: 'conference',
    summary: 'Proceedings-Anleitung für LNCS. Seitenlimit, Anonymisierung und Einreichungsdateien anhand von Veranstaltung und Phase bestimmen.',
    validAsOf: CATALOG_DATE,
    templateHints: ['llncs', 'lncs'],
    columns: 1,
    citationStyle: 'lncs',
    anonymization: 'call-dependent',
    siMode: 'optional',
    pageLimit: { initial: 15, final: 15, excludesReferences: false },
    wordBudget: { abstractMax: 250, totalMax: 7000 },
    submissionKit: { separateTitlePage: false, separateAbstract: false, separateFigures: false, figureFormat: 'LNCS LaTeX ZIP + Consent to Publish', coverLetter: false, highlights: false, suggestedReviewers: false, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Proceedings Author Guidelines', url: 'https://link.springer.com/series/558/information-for-authors-and-editors' },
    ],
    rules: [
      rule('LNCS-01', 'Abstract (150–250 Wörter) und Keywords gesetzt', { section: 'Frontmatter', severity: 'warning', checkType: 'auto', autoKey: 'abstract_max_250', expected: '≤ 250 Wörter' }),
      rule('LNCS-02', 'Veranstaltungsspezifisches Seitenlimit & Anonymisierung geprüft', { section: 'Call', severity: 'warning', checkType: 'open', expected: 'Gemäß Konferenz-Call' }),
      rule('LNCS-03', 'Unterschriebene Springer-Lizenzunterlagen für Finalabgabe', { section: 'Production', scope: 'Finale Abgabe', severity: 'warning', checkType: 'manual', expected: 'Consent to Publish' }),
    ],
  },
  {
    id: 'nature-portfolio',
    name: 'Nature Portfolio',
    publisher: 'Nature Portfolio',
    category: 'journal',
    summary: 'Erst- und Finalabgabe getrennt beschrieben. Ersteinreichung lässt Formatspielraum; finale Abgabe verlangt Reporting Summary, Data/Code Availability und separate hochauflösende Figures.',
    validAsOf: CATALOG_DATE,
    templateHints: ['nature', 'sn-nature'],
    columns: 2,
    citationStyle: 'nature',
    anonymization: 'optional-double-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 200, totalMax: 5000 },
    submissionKit: { separateTitlePage: true, separateAbstract: true, separateFigures: true, figureFormat: 'Editable Vector PDF/EPS + Source Data', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Nature · Ersteinreichung (Beispieljournal)', url: 'https://www.nature.com/nature/for-authors/initial-submission' },
      { kind: 'Richtlinie', label: 'Nature · Finale Abgabe (Beispieljournal)', url: 'https://www.nature.com/nature/for-authors/final-submission' },
    ],
    rules: [
      rule('NAT-01', 'Kompakte Summary / Abstract (≤ 200 Wörter)', { section: 'Abstract', severity: 'warning', checkType: 'auto', autoKey: 'abstract_max_200', expected: '≤ 200 Wörter' }),
      rule('NAT-02', 'Data Availability, Code Availability & Competing Interests enthalten', { section: 'Declarations', severity: 'error', checkType: 'auto', autoKey: 'has_statements', expected: 'Pflichtstatements vorhanden' }),
      rule('NAT-03', 'Reporting Summary & Source Data für Finalabgabe vorbereitet', { section: 'Final Submission', scope: 'Finale Abgabe', severity: 'warning', checkType: 'manual', expected: 'Reporting Summary ausgefüllt' }),
      rule('NAT-04', 'Separates Supplementary Information PDF (S-Nummerierung)', { section: 'SI', severity: 'info', checkType: 'manual', expected: 'SI als separates PDF' }),
    ],
  },
  {
    id: 'aps-physical-review',
    name: 'APS · Physical Review',
    publisher: 'American Physical Society',
    category: 'journal',
    summary: 'Physical-Review-Zeitschrift und Artikeltyp bestimmen (PRL 3750 Wörter, PRX/PRA/PRB etc.). REVTeX-Optionen für Review- und Drucklayout wählen.',
    validAsOf: CATALOG_DATE,
    templateHints: ['revtex4-2', 'revtex', 'aps'],
    columns: 2,
    citationStyle: 'aps',
    anonymization: 'single-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 3750 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: true, figureFormat: 'EPS/PDF', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Web Submission Guidelines', url: 'https://journals.aps.org/authors/web-submission-guidelines-physical-review' },
      { kind: 'Richtlinie', label: 'Längenlimits nach Artikeltyp', url: 'https://journals.aps.org/authors/length-guide' },
    ],
    rules: [
      rule('APS-01', 'Artikeltyp-spezifisches Wortlimit (z. B. PRL 3.750 Wörter inkl. Gleichungs-/Bildäquivalent)', { section: 'Length Guide', severity: 'warning', checkType: 'open', expected: 'Gemäß APS Length Guide' }),
      rule('APS-02', 'Abstract prägnant (≤ 250 Wörter) und eigenständig', { section: 'Abstract', severity: 'warning', checkType: 'auto', autoKey: 'abstract_max_250', expected: '≤ 250 Wörter' }),
      rule('APS-03', 'REVTeX-Klassenoptionen für gewähltes Zieljournal gesetzt', { section: 'REVTeX', severity: 'info', checkType: 'manual', expected: 'REVTeX-Optionen geprüft' }),
    ],
  },
  {
    id: 'aip-publishing',
    name: 'AIP Publishing',
    publisher: 'AIP Publishing',
    category: 'publisher',
    summary: 'Allgemeine AIP-Anleitung nennt ein einziges kompiliertes Manuskript-PDF für Ersteinreichung. Vorgaben für Abbildungen, Alternativtexte und Produktionsdateien des Zieljournals ergänzen.',
    validAsOf: CATALOG_DATE,
    templateHints: ['aip', 'revtex-aip'],
    columns: 2,
    citationStyle: 'aip',
    anonymization: 'single-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 8000 },
    submissionKit: { separateTitlePage: false, separateAbstract: false, separateFigures: false, figureFormat: 'Einzel-PDF (Erst) / EPS-TIFF (Final)', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Author Instructions', url: 'https://pubs.aip.org/pages/author-instructions/' },
      { kind: 'Checkliste', label: 'POMA · Checkliste (Beispielpublikation)', url: 'https://pubs.aip.org/DocumentLibrary/files/publications/pma/POMA_Submission_Checklist.pdf' },
    ],
    rules: [
      rule('AIP-01', 'Einzelnes kompiliertes Manuskript-PDF für Ersteinreichung bereit', { section: 'Initial Submission', severity: 'warning', checkType: 'manual', expected: 'Einzelnes PDF' }),
      rule('AIP-02', 'Data Availability Statement enthalten', { section: 'Data', severity: 'warning', checkType: 'auto', autoKey: 'has_statements', expected: 'Data Availability vorhanden' }),
    ],
  },
  {
    id: 'wiley',
    name: 'Wiley',
    publisher: 'Wiley',
    category: 'publisher',
    summary: 'Je Journal prüfen, ob formatfreie Ersteinreichung erlaubt ist. NJD-Layout und Beispielcheckliste (Advanced Materials) gelten nur im passenden Geltungsbereich.',
    validAsOf: CATALOG_DATE,
    templateHints: ['wiley', 'wiley-njd', 'advmat'],
    columns: 2,
    citationStyle: 'wiley',
    anonymization: 'journal-dependent',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 8000 },
    submissionKit: { separateTitlePage: true, separateAbstract: true, separateFigures: true, figureFormat: 'EPS/TIFF/PDF ≥ 300 dpi', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Manuscript Preparation', url: 'https://authors.wiley.com/author-resources/Journal-Authors/Prepare/manuscript-preparation-guidelines.html' },
      { kind: 'Richtlinie', label: 'Submission & Peer Review', url: 'https://authors.wiley.com/author-resources/Journal-Authors/submission-peer-review/index.html' },
      { kind: 'Checkliste', label: 'Advanced Materials · Checkliste (Beispieljournal)', url: 'https://advanced.onlinelibrary.wiley.com/pb-assets/assets/vch/msp/Manuscript-Preparation-Checklist-1749710740523.pdf' },
    ],
    rules: [
      rule('WIL-01', 'Abstract & Keywords gemäß Zieljournal-Artikeltyp', { section: 'Frontmatter', severity: 'warning', checkType: 'auto', autoKey: 'has_abstract', expected: 'Abstract vorhanden' }),
      rule('WIL-02', 'Conflict of Interest, Funding & Data Availability Statement vorhanden', { section: 'Declarations', severity: 'warning', checkType: 'auto', autoKey: 'has_statements', expected: 'Erklärungen enthalten' }),
      rule('WIL-03', 'Formatfreie Ersteinreichung vs. NJD-Layout im Zieljournal geprüft', { section: 'Scope', severity: 'info', checkType: 'open', expected: 'Zieljournal geprüft' }),
    ],
  },
  {
    id: 'taylor-francis',
    name: 'Taylor & Francis',
    publisher: 'Taylor & Francis',
    category: 'publisher',
    summary: 'Allgemeine Checkliste mit den „Instructions for Authors“ des konkreten Journals kombinieren. Dateiarten, Längen, Begleitmaterial und Review-Format übernehmen.',
    validAsOf: CATALOG_DATE,
    templateHints: ['interact', 'tandf'],
    columns: 1,
    citationStyle: 'author-year',
    anonymization: 'double-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 8000 },
    submissionKit: { separateTitlePage: true, separateAbstract: true, separateFigures: true, figureFormat: 'EPS/TIFF/PDF', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Instructions for Authors finden', url: 'https://authorservices.taylorandfrancis.com/publishing-your-research/making-your-submission/get-familiar-with-the-instructions-for-authors/' },
      { kind: 'Checkliste', label: 'Allgemeine Einreichungscheckliste', url: 'https://authorservices.taylorandfrancis.com/publishing-your-research/making-your-submission/article-submission-checklist/' },
    ],
    rules: [
      rule('TF-01', 'Separate Titelseite für Double-Blind-Review vorbereitet', { section: 'Title Page', severity: 'warning', checkType: 'manual', expected: 'Separate Titelseite' }),
      rule('TF-02', 'Abstract ≤ 250 Wörter & Keywords vorhanden', { section: 'Frontmatter', severity: 'warning', checkType: 'auto', autoKey: 'abstract_max_250', expected: '≤ 250 Wörter' }),
      rule('TF-03', 'Disclosure Statement & Data Availability enthalten', { section: 'Declarations', severity: 'warning', checkType: 'auto', autoKey: 'has_statements', expected: 'Declarations enthalten' }),
    ],
  },
  {
    id: 'iop-publishing',
    name: 'IOP Publishing',
    publisher: 'IOP Publishing',
    category: 'publisher',
    summary: 'Allgemeine IOP-Checkliste für Vorbereitung nutzen. Ergänzende Anforderungen an Manuskript, Abbildungen und Zusatzmaterial aus Anleitung des Zieljournals ableiten.',
    validAsOf: CATALOG_DATE,
    templateHints: ['iopart', 'iop'],
    columns: 1,
    citationStyle: 'numeric',
    anonymization: 'optional-double-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 8500 },
    submissionKit: { separateTitlePage: false, separateAbstract: false, separateFigures: true, figureFormat: 'EPS/PDF', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Submitting Your Manuscript', url: 'https://publishingsupport.iopscience.iop.org/questions/submitting-your-typescript/' },
      { kind: 'Checkliste', label: 'Submission Checklist', url: 'https://publishingsupport.iopscience.iop.org/submission-checklist/' },
    ],
    rules: [
      rule('IOP-01', 'Abstract vorhanden (≤ 250 Wörter)', { section: 'Abstract', severity: 'warning', checkType: 'auto', autoKey: 'abstract_max_250', expected: '≤ 250 Wörter' }),
      rule('IOP-02', 'Data Availability Statement und Ethics/COI vorhanden', { section: 'Declarations', severity: 'warning', checkType: 'auto', autoKey: 'has_statements', expected: 'Statements vorhanden' }),
    ],
  },
  {
    id: 'sage',
    name: 'SAGE',
    publisher: 'SAGE Publications',
    category: 'publisher',
    summary: 'SAGE-Checkliste für Vorbereitung nutzen. Journalanleitung bestimmt Artikeltypen, Abstimmungen zur anonymisierten Fassung und Dateivorgaben.',
    validAsOf: CATALOG_DATE,
    templateHints: ['sagej', 'sage'],
    columns: 2,
    citationStyle: 'sage',
    anonymization: 'double-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 8000 },
    submissionKit: { separateTitlePage: true, separateAbstract: true, separateFigures: true, figureFormat: 'EPS/TIFF/PDF', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Preparing Your Manuscript', url: 'https://www.sagepub.com/journals/information-for-authors/preparing-your-manuscript' },
      { kind: 'Richtlinie', label: 'Submission', url: 'https://www.sagepub.com/journals/information-for-authors/submitting-your-manuscript' },
      { kind: 'Checkliste', label: 'SAGE Submission Checklist (PDF)', url: 'https://www.sagepub.com/docs/default-source/rp-pages/info-for-authors/submission_checklist.pdf' },
    ],
    rules: [
      rule('SAGE-01', 'Anonymisiertes Hauptmanuskript + separate Titelseite (Double-Blind)', { section: 'Anonymization', severity: 'warning', checkType: 'auto', autoKey: 'double_blind_clean', expected: 'Anonymisiert' }),
      rule('SAGE-02', 'Conflict of Interest & Funding Statements enthalten', { section: 'Declarations', severity: 'warning', checkType: 'auto', autoKey: 'has_statements', expected: 'Statements vorhanden' }),
    ],
  },
  {
    id: 'cambridge-university-press',
    name: 'Cambridge University Press',
    publisher: 'Cambridge University Press',
    category: 'publisher',
    summary: 'Auf der Cambridge-Core-Seite des Journals „Author Instructions“ und „Submitting your materials“ verwenden.',
    validAsOf: CATALOG_DATE,
    templateHints: ['cup', 'cambridge'],
    columns: 1,
    citationStyle: 'author-year',
    anonymization: 'journal-dependent',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 250, totalMax: 8500 },
    submissionKit: { separateTitlePage: true, separateAbstract: false, separateFigures: true, figureFormat: 'EPS/TIFF/PDF', coverLetter: true, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Preparing and Submitting Your Paper', url: 'https://www.cambridge.org/core/services/authors/preparing-and-submitting-your-paper' },
      { kind: 'Checkliste', label: 'Journal of Navigation · Checkliste (Beispieljournal)', url: 'https://www.cambridge.org/core/journals/journal-of-navigation/information/author-instructions/submitting-your-materials' },
    ],
    rules: [
      rule('CUP-01', 'Abstract & Keywords vorhanden', { section: 'Frontmatter', severity: 'warning', checkType: 'auto', autoKey: 'has_abstract', expected: 'Abstract vorhanden' }),
      rule('CUP-02', 'Competing Interests, Funding & Data Availability Statement', { section: 'Declarations', severity: 'warning', checkType: 'auto', autoKey: 'has_statements', expected: 'Statements vorhanden' }),
    ],
  },
  {
    id: 'frontiers',
    name: 'Frontiers',
    publisher: 'Frontiers',
    category: 'publisher',
    summary: 'Vorgaben nach Journal und Artikeltyp bestimmen. Abstract, Haupttext, Erklärungen und Abbildungen gemäß Artikeltyp prüfen.',
    validAsOf: CATALOG_DATE,
    templateHints: ['frontiers', 'frontiersin'],
    columns: 1,
    citationStyle: 'author-year',
    anonymization: 'single-blind',
    siMode: 'separate_pdf',
    wordBudget: { abstractMax: 350, totalMax: 12000 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: true, figureFormat: 'TIFF/JPEG ≥ 300 dpi (RGB)', coverLetter: false, highlights: false, suggestedReviewers: true, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Author Guidelines', url: 'https://www.frontiersin.org/guidelines/author-guidelines' },
      { kind: 'Richtlinie', label: 'Einreichung', url: 'https://www.frontiersin.org/for-authors/submitting-research/how-to-submit-an-article-to-our-journals' },
      { kind: 'Checkliste', label: 'Frontiers in Science · Checkliste (Beispieljournal)', url: 'https://www.frontiersin.org/journals/science/for-authors/submission-checklist' },
    ],
    rules: [
      rule('FRT-01', 'Abstract (≤ 350 Wörter) und 5–8 Keywords', { section: 'Frontmatter', severity: 'warning', checkType: 'auto', autoKey: 'abstract_max_350', expected: '≤ 350 Wörter' }),
      rule('FRT-02', 'Conflict of Interest, Author Contributions, Funding & Data Availability', { section: 'Declarations', severity: 'error', checkType: 'auto', autoKey: 'has_statements', expected: 'Pflichtstatements vorhanden' }),
    ],
  },
  {
    id: 'acl-arr-2026',
    name: 'ACL / ACL Rolling Review (2026)',
    publisher: 'ACL',
    category: 'conference',
    summary: 'ARR-Einreichung von Conference Commitment unterscheiden. 8 Inhaltsseiten Long / 4 Short. Separater Abschnitt „Limitations“ erforderlich (zählt nicht zum Limit). Anonymität in Text, Anhang & Links + Responsible NLP Checklist.',
    validAsOf: CATALOG_DATE,
    templateHints: ['acl', 'acl_latex', 'arr'],
    columns: 2,
    citationStyle: 'acl',
    anonymization: 'double-blind',
    siMode: 'appended',
    pageLimit: { initial: 8, short: 4, final: 9, excludesReferences: true, excludesLimitations: true },
    wordBudget: { abstractMax: 200, totalMax: 6500 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: false, figureFormat: 'Single PDF inkl. Appendix', coverLetter: false, highlights: false, suggestedReviewers: false, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'ACL 2026 Main Conference', url: 'https://2026.aclweb.org/calls/main_conference_papers/' },
      { kind: 'Richtlinie', label: 'ACL Rolling Review Author Guidelines', url: 'https://aclrollingreview.org/authors' },
      { kind: 'Checkliste', label: 'Häufige Einreichungsfehler', url: 'https://aclrollingreview.org/authorchecklist' },
      { kind: 'Checkliste', label: 'Responsible NLP Checklist', url: 'https://aclrollingreview.org/responsibleNLPresearch/' },
      { kind: 'Weitere offizielle Quelle', label: 'ARR Call for Papers und Formatregeln', url: 'https://aclrollingreview.org/cfp' },
    ],
    rules: [
      rule('ACL-01', 'Separater Pflichtabschnitt „Limitations“ vorhanden (zählt nicht zum Seitenlimit)', { section: 'Limitations', severity: 'error', checkType: 'auto', autoKey: 'has_limitations', expected: '\\section{Limitations} vorhanden' }),
      rule('ACL-02', 'Double-Blind-Anonymität im Manuskript, Anhang und GitHub/Repo-Links geprüft', { section: 'Anonymization', scope: 'Ersteinreichung', severity: 'error', checkType: 'auto', autoKey: 'double_blind_clean', expected: 'Keine de-anonymisierenden Angaben' }),
      rule('ACL-03', 'Seitenlimit: 8 Inhaltsseiten (Long) bzw. 4 (Short) exkl. Limitations & Referenzen', { section: 'Page Limit', severity: 'error', checkType: 'open', expected: '8 / 4 Inhaltsseiten im PDF prüfen' }),
      rule('ACL-04', 'Responsible NLP Checklist vollständig beantwortet', { section: 'Checklist', severity: 'error', checkType: 'manual', expected: 'Responsible NLP Checklist ausgefüllt' }),
      rule('ACL-05', 'Anhänge im selben PDF nach Referenzen eingebunden', { section: 'Appendix', severity: 'info', checkType: 'manual', expected: 'Appended im selben PDF' }),
    ],
  },
  {
    id: 'icml-2026',
    name: 'ICML 2026',
    publisher: 'ICML',
    category: 'conference',
    summary: 'Ersteinreichung mit offizieller LaTeX-Vorlage als anonymes PDF bis 50 MB. Hauptteil max. 8 Seiten; Referenzen und Anhänge im selben PDF. Finale Fassung: +1 Inhaltsseite und max. 20 MB.',
    validAsOf: CATALOG_DATE,
    templateHints: ['icml2026', 'icml'],
    columns: 2,
    citationStyle: 'icml',
    anonymization: 'double-blind',
    siMode: 'appended',
    pageLimit: { initial: 8, final: 9, excludesReferences: true, maxPdfMbInitial: 50, maxPdfMbFinal: 20 },
    wordBudget: { abstractMax: 250, totalMax: 6500 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: false, figureFormat: 'Single Anonymous PDF ≤ 50 MB', coverLetter: false, highlights: false, suggestedReviewers: false, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Author Instructions', url: 'https://icml.cc/Conferences/2026/AuthorInstructions' },
      { kind: 'Richtlinie', label: 'Call for Papers', url: 'https://icml.cc/Conferences/2026/CallForPapers' },
    ],
    rules: [
      rule('ICML-01', 'Anonymes PDF (Double-Blind) ohne Autoren/Acknowledgments', { section: 'Anonymization', scope: 'Ersteinreichung', severity: 'error', checkType: 'auto', autoKey: 'double_blind_clean', expected: 'Anonymisiert' }),
      rule('ICML-02', 'Impact Statement vorhanden (ICML-Vorgabe)', { section: 'Impact Statement', severity: 'warning', checkType: 'auto', autoKey: 'has_impact_or_ethics', expected: 'Impact Statement' }),
      rule('ICML-03', 'Hauptteil maximal 8 Seiten (Ersteinreichung) / 9 Seiten (Final), Referenzen & Anhänge im selben PDF', { section: 'Page Limit', severity: 'error', checkType: 'open', expected: '≤ 8 Seiten Hauptteil, ≤ 50 MB' }),
    ],
  },
  {
    id: 'uai-2026',
    name: 'UAI 2026',
    publisher: 'AUAI',
    category: 'conference',
    summary: 'Ersteinreichung mit UAI-LaTeX-Vorlage als anonymes PDF bis 15 MB, Hauptteil max. 8 Seiten. Referenzen und Anhänge im selben PDF; zusätzliches Supplement-ZIP bis 50 MB optional. Camera-ready: 9 Seiten + Quell-ZIP + PMLR-Lizenz.',
    validAsOf: CATALOG_DATE,
    templateHints: ['uai2026', 'uai'],
    columns: 2,
    citationStyle: 'author-year',
    anonymization: 'double-blind',
    siMode: 'separate_zip',
    pageLimit: { initial: 8, final: 9, excludesReferences: true, maxPdfMbInitial: 15, maxSupplementMb: 50 },
    wordBudget: { abstractMax: 250, totalMax: 6500 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: false, figureFormat: 'PDF ≤ 15 MB + optional Supplement-ZIP ≤ 50 MB', coverLetter: false, highlights: false, suggestedReviewers: false, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Submission Instructions', url: 'https://www.auai.org/uai2026/submission_instructions' },
      { kind: 'Richtlinie', label: 'Camera-ready Instructions', url: 'https://auai.org/uai2026/camera-ready_instructions' },
    ],
    rules: [
      rule('UAI-01', 'Anonymes PDF (Double-Blind) mit UAI-Vorlage', { section: 'Anonymization', scope: 'Ersteinreichung', severity: 'error', checkType: 'auto', autoKey: 'double_blind_clean', expected: 'Anonymisiert' }),
      rule('UAI-02', 'Hauptteil höchstens 8 Seiten (Final: 9 Seiten) und PDF ≤ 15 MB', { section: 'Page Limit', severity: 'error', checkType: 'open', expected: '≤ 8 Seiten, ≤ 15 MB' }),
      rule('UAI-03', 'Camera-ready: LaTeX-Quell-ZIP + unterschriebene PMLR-Lizenz', { section: 'Camera-ready', scope: 'Finale Abgabe', severity: 'error', checkType: 'manual', expected: 'Quell-ZIP + PMLR-Lizenz' }),
    ],
  },
  {
    id: 'colt-2026',
    name: 'COLT 2026',
    publisher: 'COLT',
    category: 'conference',
    summary: 'Erstfassung nach „Formatting and Anonymization“ mit offizieller COLT-Vorlage. Autoren & identifizierende Infos entfernen; Selbstzitate in der dritten Person.',
    validAsOf: CATALOG_DATE,
    templateHints: ['colt2026', 'colt', 'jmlr'],
    columns: 1,
    citationStyle: 'author-year',
    anonymization: 'double-blind',
    siMode: 'appended',
    pageLimit: { initial: 12, excludesReferences: true },
    wordBudget: { abstractMax: 250, totalMax: 9000 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: false, figureFormat: 'Anonymes COLT-PDF', coverLetter: false, highlights: false, suggestedReviewers: false, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Call for Papers und Formatvorgaben', url: 'https://learningtheory.org/colt2026/cfp.html' },
    ],
    rules: [
      rule('COLT-01', 'Autoren und direkt identifizierende Informationen entfernt', { section: 'Anonymization', severity: 'error', checkType: 'auto', autoKey: 'double_blind_clean', expected: 'Anonymisiert' }),
      rule('COLT-02', 'Selbstzitate in der dritten Person formuliert', { section: 'Self-Citations', severity: 'warning', checkType: 'manual', expected: '3. Person geprüft' }),
    ],
  },
  {
    id: 'pvldb-vol20',
    name: 'PVLDB Volume 20',
    publisher: 'VLDB Endowment',
    category: 'journal',
    summary: 'Research Track, Volume 20. Single-Blind: Autoren & Affiliations stehen auf Seite 1. Höchstlängen ohne Referenzen: 12 Seiten (Regular / EAB), 8 (Scalable Data Science), 6 (Vision). Anhänge & Danksagungen zählen mit.',
    validAsOf: CATALOG_DATE,
    templateHints: ['vldb', 'pvldb', 'acmart-vldb'],
    columns: 2,
    citationStyle: 'numeric',
    anonymization: 'single-blind',
    siMode: 'appended',
    pageLimit: { initial: 12, scalable: 8, vision: 6, excludesReferences: true, includesAppendixAndAck: true },
    wordBudget: { abstractMax: 250, totalMax: 10000 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: false, figureFormat: 'Single-Blind PDF (Autoren auf S. 1)', coverLetter: false, highlights: false, suggestedReviewers: false, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Submission Guidelines', url: 'https://vldb.org/2027/submission-guidelines.html' },
    ],
    rules: [
      rule('VLDB-01', 'Single-Blind: Autoren und Affiliations stehen auf Seite 1', { section: 'Title Page', severity: 'error', checkType: 'auto', autoKey: 'has_title_authors', expected: 'Autoren sichtbar' }),
      rule('VLDB-02', 'Track-Seitenlimit (12 / 8 / 6 Seiten ohne Referenzen; Anhänge & Ack zählen mit)', { section: 'Page Limit', severity: 'error', checkType: 'open', expected: 'Track-Limit am PDF prüfen' }),
      rule('VLDB-03', 'Verpflichtender separater Abstract-Termin für den gewählten Monat berücksichtigt', { section: 'Deadlines', severity: 'warning', checkType: 'manual', expected: 'Abstract-Termin beachtet' }),
    ],
  },
  {
    id: 'rss-2026',
    name: 'RSS 2026 (Lokale Vorlage)',
    publisher: 'Robotics: Science and Systems',
    category: 'conference',
    isLocalTemplate: true,
    summary: 'Lokale Vorlage. Hauptmanuskript als anonymes PDF, maximal 8 Seiten ohne Referenzen. Anhänge als separates Supplement. Unveränderte Vorlage und eingebettete Schriften kontrollieren.',
    validAsOf: CATALOG_DATE,
    templateHints: ['rss', 'ieeeconf-rss'],
    columns: 2,
    citationStyle: 'author-year',
    anonymization: 'double-blind',
    siMode: 'separate_pdf',
    pageLimit: { initial: 8, excludesReferences: true },
    wordBudget: { abstractMax: 250, totalMax: 6500 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: false, figureFormat: 'Anonymes PDF ≤ 8 S. + Separates Supplement', coverLetter: false, highlights: false, suggestedReviewers: false, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Call for Papers', url: 'https://roboticsconference.org/2026/information/cfp/' },
    ],
    rules: [
      rule('RSS-01', 'Anonymes Hauptmanuskript (Double-Blind)', { section: 'Anonymization', severity: 'error', checkType: 'auto', autoKey: 'double_blind_clean', expected: 'Anonymisiert' }),
      rule('RSS-02', 'Maximal 8 Seiten ohne Referenzen; Anhänge als separates Supplement', { section: 'Page Limit & SI', severity: 'error', checkType: 'open', expected: '≤ 8 Seiten + separates SI' }),
      rule('RSS-03', 'Unveränderte Vorlage und eingebettete Schriften im PDF kontrolliert', { section: 'Fonts', severity: 'warning', checkType: 'manual', expected: 'Embedded Fonts' }),
    ],
  },
  {
    id: 'usenix',
    name: 'USENIX (Lokale Vorlage)',
    publisher: 'USENIX',
    category: 'conference',
    isLocalTemplate: true,
    summary: 'Lokale Vorlage. Anonymisierung, Seitenlimit und Einreichungsdateien aus dem Call des konkreten USENIX-Events, Jahrgangs und Tracks beziehen.',
    validAsOf: CATALOG_DATE,
    templateHints: ['usenix', 'usenix2019_v3'],
    columns: 2,
    citationStyle: 'numeric',
    anonymization: 'double-blind',
    siMode: 'appended',
    pageLimit: { initial: 12, excludesReferences: true },
    wordBudget: { abstractMax: 250, totalMax: 10000 },
    submissionKit: { separateTitlePage: false, separateAbstract: true, separateFigures: false, figureFormat: 'USENIX-LaTeX PDF', coverLetter: false, highlights: false, suggestedReviewers: false, aiDeclaration: true },
    sources: [
      { kind: 'Richtlinie', label: 'Author Resources', url: 'https://www.usenix.org/conferences/author-resources' },
      { kind: 'Richtlinie', label: 'Paper Templates', url: 'https://www.usenix.org/conferences/author-resources/paper-templates' },
    ],
    rules: [
      rule('USX-01', 'Konkretes USENIX-Event, Jahrgang und Track-Seitenlimit zugeordnet', { section: 'Call', severity: 'warning', checkType: 'open', expected: 'Event & Track definiert' }),
      rule('USX-02', 'Anonymisierung gemäß Event-Call geprüft', { section: 'Anonymization', severity: 'error', checkType: 'auto', autoKey: 'double_blind_clean', expected: 'Anonymisiert' }),
    ],
  },
];

export function findOfficialProfile(queryOrId = '') {
  const q = String(queryOrId || '').trim().toLowerCase();
  if (!q) return OFFICIAL_JOURNAL_PROFILES.find((p) => p.id === 'elsevier-cas') || OFFICIAL_JOURNAL_PROFILES[0];
  const exact = OFFICIAL_JOURNAL_PROFILES.find((p) => p.id === q);
  if (exact) return exact;
  return (
    OFFICIAL_JOURNAL_PROFILES.find((p) =>
      p.name.toLowerCase().includes(q) ||
      p.publisher.toLowerCase().includes(q) ||
      (p.templateHints || []).some((h) => q.includes(h) || h.includes(q))
    ) || null
  );
}

export function evaluateOfficialProfile(profile, latex = '', { phase = 'initial', bibKeys = [], manualConfirmed = {} } = {}) {
  const p = typeof profile === 'string' ? (findOfficialProfile(profile) || OFFICIAL_JOURNAL_PROFILES[0]) : (profile || OFFICIAL_JOURNAL_PROFILES[0]);
  const src = String(latex || '');
  const absMatch = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/i.exec(src);
  const absText = absMatch ? absMatch[1].replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?(\{[^}]*\})?/g, ' ').replace(/[{}]/g, ' ').trim() : '';
  const absWords = absText ? absText.split(/\s+/).filter(Boolean).length : 0;

  const hasTitle = /\\title\*?\s*\{/.test(src);
  const hasAuthor = /\\author\*?\s*\{/.test(src);
  const hasKeywords = /\\(?:keywords|begin\{keyword\}|begin\{IEEEkeywords\}|indexterms|subjclass)/i.test(src) || /\\section\*?\{[^}]*keywords/i.test(src);
  const hasStatements = /(?:conflict\s+of\s+interest|competing\s+interest|funding|data\s+availability|author\s+contribution|credit|ai\s+disclosure|generative\s+ai)/i.test(src);
  const hasLimitations = /\\section\*?\{[^}]*limitations[^}]*\}/i.test(src);
  const hasImpactOrEthics = /\\section\*?\{[^}]*(?:impact\s+statement|broader\s+impact|ethic)/i.test(src);

  const labels = new Set([...src.matchAll(/\\label\{([^}]+)\}/g)].map((m) => m[1].trim()));
  const brokenRefs = [...src.matchAll(/\\(?:ref|eqref|autoref|cref)\{([^}]+)\}/g)].filter((m) => !labels.has(m[1].trim()));
  const citedKeys = [...src.matchAll(/\\(?:[a-zA-Z]*cite[a-zA-Z]*)\*?(?:\[[^\]]*\])*\{([^}]*)\}/g)]
    .flatMap((m) => m[1].split(',').map((k) => k.trim()).filter(Boolean));
  const bibSet = new Set(bibKeys || []);
  const missingCites = bibSet.size ? citedKeys.filter((k) => !bibSet.has(k)) : [];

  const deAnonLeaks = [];
  if (/\\author\s*\{(?![^}]*anonymous)[^}]{3,}\}/i.test(src)) deAnonLeaks.push('\\author enthält Namen');
  if (/\\(?:affiliation|affil|institute|address)\s*\{(?![^}]*anonymous)[^}]{3,}\}/i.test(src)) deAnonLeaks.push('Affiliation sichtbar');
  if (/github\.com\/(?!anonymous)[a-z0-9_-]+/i.test(src)) deAnonLeaks.push('Nicht-anonymer GitHub-Link');

  const results = (p.rules || []).map((r) => {
    // Rules scoped only to final submission are marked N/A during initial submission
    if (r.scope === 'Finale Abgabe' && phase === 'initial') {
      return { ...r, status: 'not_applicable', measured: 'Erst relevant in Phase „Finale Abgabe“' };
    }
    if (r.checkType === 'manual') {
      const done = Boolean(manualConfirmed[r.id]);
      return {
        ...r,
        status: done ? 'manual_confirmed' : 'manual_pending',
        measured: done ? 'Vom Autor manuell bestätigt' : 'Manuelle Bestätigung durch Autor erforderlich',
      };
    }
    if (r.checkType === 'open') {
      return {
        ...r,
        status: 'open',
        measured: 'Nicht automatisch verifiziert – direkt am finalen PDF / Call prüfen',
      };
    }
    // Honest automated checks measured directly on manuscript text
    let passed = false;
    let measured = '';
    switch (r.autoKey) {
      case 'has_title_authors':
        passed = hasTitle && hasAuthor;
        measured = `Titel: ${hasTitle ? 'ja' : 'fehlt'}, Autoren: ${hasAuthor ? 'ja' : 'fehlen'}`;
        break;
      case 'has_abstract':
        passed = absWords > 20;
        measured = absWords ? `${absWords} Wörter im Abstract` : 'Kein Abstract gefunden';
        break;
      case 'abstract_max_200':
        passed = absWords > 0 && absWords <= 200;
        measured = absWords ? `${absWords} / 200 Wörter` : 'Kein Abstract gefunden';
        break;
      case 'abstract_max_250':
        passed = absWords > 0 && absWords <= 250;
        measured = absWords ? `${absWords} / 250 Wörter` : 'Kein Abstract gefunden';
        break;
      case 'abstract_max_300':
        passed = absWords > 0 && absWords <= 300;
        measured = absWords ? `${absWords} / 300 Wörter` : 'Kein Abstract gefunden';
        break;
      case 'abstract_max_350':
        passed = absWords > 0 && absWords <= 350;
        measured = absWords ? `${absWords} / 350 Wörter` : 'Kein Abstract gefunden';
        break;
      case 'has_keywords':
        passed = hasKeywords;
        measured = hasKeywords ? 'Keywords / Index Terms erkannt' : 'Keine Keywords erkannt';
        break;
      case 'has_statements':
        passed = hasStatements;
        measured = hasStatements ? 'Pflichterklärungen erkannt' : 'Funding / COI / Data Availability fehlt im Text';
        break;
      case 'has_limitations':
        passed = hasLimitations;
        measured = hasLimitations ? 'Abschnitt „Limitations“ gefunden' : 'Kein \\section{Limitations} gefunden';
        break;
      case 'has_impact_or_ethics':
        passed = hasImpactOrEthics;
        measured = hasImpactOrEthics ? 'Impact/Ethics-Abschnitt gefunden' : 'Kein Impact Statement gefunden';
        break;
      case 'citations_resolved':
        passed = missingCites.length === 0;
        measured = missingCites.length ? `${missingCites.length} fehlende Schlüssel (${missingCites.slice(0, 3).join(', ')})` : `${citedKeys.length} Zitate geprüft`;
        break;
      case 'refs_resolved':
        passed = brokenRefs.length === 0;
        measured = brokenRefs.length ? `${brokenRefs.length} defekte Querverweise` : 'Alle \\ref-Ziele aufgelöst';
        break;
      case 'double_blind_clean':
        passed = phase === 'final' ? true : deAnonLeaks.length === 0;
        measured = phase === 'final' ? 'Finale Fassung (Autoren erlaubt)' : (deAnonLeaks.length ? deAnonLeaks.join('; ') : 'Keine offensichtlichen Autoren-Leaks gefunden');
        break;
      default:
        return { ...r, status: 'open', measured: 'Nicht automatisch prüfbar' };
    }
    return { ...r, status: passed ? 'pass' : 'fail', measured };
  });

  const autoChecks = results.filter((r) => r.checkType === 'auto' && r.status !== 'not_applicable');
  const autoPassed = autoChecks.filter((r) => r.status === 'pass').length;
  const manualPending = results.filter((r) => r.status === 'manual_pending').length;
  const openCount = results.filter((r) => r.status === 'open').length;

  return {
    profile: p,
    phase,
    validAsOf: p.validAsOf,
    rules: results,
    summary: {
      autoTotal: autoChecks.length,
      autoPassed,
      autoFailed: autoChecks.length - autoPassed,
      manualPending,
      openCount,
    },
  };
}
