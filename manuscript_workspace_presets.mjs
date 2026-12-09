// Shared Workspace Presets for 4writing (Browser + Node tests)
// Defines academic work profiles shown ONLY when creating a new project (or first empty start).

export const WORKSPACE_PRESET_VERSION = 1;

export const WORKSPACE_PRESETS = Object.freeze([
  {
    id: 'thesis',
    label: 'Abschlussarbeit',
    shortLabel: 'Abschlussarbeit',
    summary: 'Bachelorarbeit, Masterarbeit oder Dissertation mit Meilensteinen und Hochschulvorgaben.',
    planningKind: 'Masterarbeit',
    auditKind: 'Masterarbeit',
    subTypes: ['Bachelorarbeit', 'Masterarbeit', 'Dissertation / PhD'],
    defaultSubType: 'Masterarbeit',
    documentClass: 'article',
    defaultLanguage: 'de',
    chapters: {
      de: ['Einleitung', 'Theoretischer Rahmen', 'Forschungsfragen', 'Methodik', 'Ergebnisse', 'Diskussion', 'Fazit'],
      en: ['Introduction', 'Theoretical Framework', 'Research Questions', 'Methodology', 'Results', 'Discussion', 'Conclusion'],
    },
    milestones: [
      'Forschungsfrage & Exposé abstimmen',
      'Literaturstand & Methodik festlegen',
      'Empirie / Auswertung & Kapitel ausarbeiten',
      'Endredaktion, Eigenständigkeitserklärung & Abgabe',
    ],
    guide: 'Grenze deine Forschungsfrage klar ein, leite sie aus dem Forschungsstand ab und prüfe frühzeitig die formalen Vorgaben deiner Hochschule.',
    highlightedTools: ['planning', 'guidelines', 'intro-audit', 'citations'],
  },
  {
    id: 'paper',
    label: 'Fachartikel / Paper',
    shortLabel: 'Fachartikel',
    summary: 'Journal-Artikel oder Konferenzbeitrag mit Verlagsvorlagen, Reviewer-Check & Submission-Kit.',
    planningKind: 'Fachartikel',
    auditKind: 'Fachartikel',
    subTypes: ['Journal-Artikel', 'Konferenzbeitrag', 'Short Communication'],
    defaultSubType: 'Journal-Artikel',
    documentClass: 'article',
    defaultLanguage: 'en',
    chapters: {
      de: ['Einleitung', 'Methodik', 'Ergebnisse', 'Diskussion', 'Schlussfolgerungen'],
      en: ['Introduction', 'Methods', 'Results', 'Discussion', 'Conclusions'],
    },
    milestones: [
      'Ziel-Journal & Verlagsvorlage festlegen',
      'Kernbeitrag, Methoden & Abbildungen erstellen',
      'Volltext & Literaturverzeichnis fertigstellen',
      'Pre-Flight, Reviewer-#2-Check & Submission-Kit',
    ],
    guide: 'Formuliere Forschungsfrage, Methode und neuen Beitrag in je einem klaren Satz und orientiere dich an den Richtlinien deines Ziel-Journals.',
    highlightedTools: ['templates', 'submission-kit', 'reviewer2', 'guidelines'],
  },
  {
    id: 'review',
    label: 'Literaturreview',
    shortLabel: 'Literaturreview',
    summary: 'Systematisches Review, Scoping Review oder Meta-Analyse mit Screening & PRISMA-2020.',
    planningKind: 'Literaturreview',
    auditKind: 'Literaturreview',
    subTypes: ['Systematisches Review', 'Scoping Review', 'Meta-Analyse'],
    defaultSubType: 'Systematisches Review',
    documentClass: 'article',
    defaultLanguage: 'de',
    chapters: {
      de: ['Forschungsfrage', 'Suchstrategie', 'Auswahl der Studien', 'Synthese', 'Limitationen', 'Fazit'],
      en: ['Research Question', 'Search Strategy', 'Study Selection', 'Synthesis', 'Limitations', 'Conclusion'],
    },
    milestones: [
      'Suchprotokoll, Datenbanken & Einschlusskriterien festlegen',
      'Titel-, Abstract- & Volltext-Screening (PRISMA)',
      'Evidenztabelle & Synthese ausarbeiten',
      'Limitationen prüfen & Review finalisieren',
    ],
    guide: 'Dokumentiere Datenbanken, Suchstrings, Stichtag und Ein-/Ausschlusskriterien vorab, damit dein PRISMA-Flussdiagramm lückenlos bleibt.',
    highlightedTools: ['prisma', 'screening', 'literature', 'reading-list'],
  },
  {
    id: 'lecture_notes',
    label: 'Lehrveranstaltungsskript',
    shortLabel: 'Skript',
    summary: 'Vorlesungsskript, Übungsblätter oder Handout mit Lernzielen, Beispielen & klarem Drucklayout.',
    planningKind: 'Lehrveranstaltungsskript',
    auditKind: 'Lehrveranstaltungsskript',
    subTypes: ['Vorlesungsskript', 'Übungsblätter', 'Handout / Leitfaden'],
    defaultSubType: 'Vorlesungsskript',
    documentClass: 'article',
    defaultLanguage: 'de',
    chapters: {
      de: ['Lernziele und Überblick', 'Grundlagen und Definitionen', 'Zentrale Konzepte', 'Anwendungsbeispiele', 'Übungsaufgaben', 'Weiterführende Literatur'],
      en: ['Learning Objectives', 'Fundamentals and Definitions', 'Core Concepts', 'Worked Examples', 'Exercises', 'Further Reading'],
    },
    milestones: [
      'Lernziele & Modulstruktur festlegen',
      'Kerneinheiten mit Beispielen & Definitionen schreiben',
      'Übungsaufgaben & Musterlösungen ergänzen',
      'Druck- & PDF-Layout für Studierende prüfen',
    ],
    guide: 'Gliedere jede Einheit nach Lernziel, Kerndefinition, anschaulichem Beispiel und kurzer Selbstkontroll-Aufgabe.',
    highlightedTools: ['outline', 'pdf-export', 'graphics', 'citations'],
  },
  {
    id: 'book',
    label: 'Fachbuch / Lehrbuch',
    shortLabel: 'Fachbuch',
    summary: 'Monografie, Lehrbuch oder Sammelband mit Kapitelstruktur, Verzeichnissen & Langtext-Navigation.',
    planningKind: 'Fachbuch / Lehrbuch',
    auditKind: 'Fachbuch / Lehrbuch',
    subTypes: ['Lehrbuch', 'Monografie', 'Sammelband'],
    defaultSubType: 'Lehrbuch',
    documentClass: 'book',
    defaultLanguage: 'de',
    chapters: {
      de: ['Vorwort', 'Grundlagen', 'Vertiefung und Methoden', 'Praxis und Fallstudien', 'Ausblick'],
      en: ['Preface', 'Foundations', 'Methods and Theory', 'Case Studies', 'Outlook'],
    },
    milestones: [
      'Buchkonzept & Kapitelgliederung abstimmen',
      'Rohfassungen der Hauptkapitel schreiben',
      'Abbildungen, Querverweise & Verzeichnisse abgleichen',
      'Gesamtlektorat & Satz-PDF für den Verlag',
    ],
    guide: 'Halte Terminologie, Querverweise und Abbildungsnummerierungen über alle Kapitel hinweg konsistent.',
    highlightedTools: ['outline', 'consistency', 'templates', 'snapshots'],
  },
  {
    id: 'grant',
    label: 'Forschungs- / Förderantrag',
    shortLabel: 'Förderantrag',
    summary: 'Grant Proposal (DFG, FWF, FFG, Horizon Europe) mit Arbeitspaketen, Zeitplan & Seitenbudget.',
    planningKind: 'Förderantrag',
    auditKind: 'Förderantrag',
    subTypes: ['DFG', 'FWF / FFG', 'Horizon Europe', 'Allgemeiner Förderantrag'],
    defaultSubType: 'DFG',
    documentClass: 'article',
    defaultLanguage: 'en',
    chapters: {
      de: ['Zusammenfassung', 'Stand der Forschung und eigene Vorarbeiten', 'Ziele und Arbeitspakete', 'Zeit- und Ressourcenplan', 'Risikomanagement und Verwertung'],
      en: ['Executive Summary', 'State of the Art and Preliminary Work', 'Objectives and Work Packages', 'Timeline and Resources', 'Risk Management and Impact'],
    },
    milestones: [
      'Ausschreibung & formale Seiten-/Wortlimits prüfen',
      'State of the Art & Forschungsziele schärfen',
      'Arbeitspakete (WPs), Meilensteine & Budget ausarbeiten',
      'Impact-, Konsistenz- & Formalprüfung vor Einreichung',
    ],
    guide: 'Verknüpfe jedes Ziel explizit mit einem messbaren Arbeitspaket, einem Meilenstein und einer Risikomitigation innerhalb des Seitenbudgets.',
    highlightedTools: ['word-budget', 'planning', 'citations', 'preflight'],
  },
  {
    id: 'report',
    label: 'Technischer Bericht / Whitepaper',
    shortLabel: 'Bericht',
    summary: 'Forschungsbericht, Industriebericht oder Policy Brief mit Executive Summary & klaren Kennzahlen.',
    planningKind: 'Technischer Bericht',
    auditKind: 'Technischer Bericht',
    subTypes: ['Forschungsbericht', 'Industriebericht', 'Policy Brief'],
    defaultSubType: 'Forschungsbericht',
    documentClass: 'article',
    defaultLanguage: 'de',
    chapters: {
      de: ['Executive Summary', 'Ausgangslage und Zielsetzung', 'Methodik und Datengrundlage', 'Ergebnisse und Kennzahlen', 'Handlungsempfehlungen'],
      en: ['Executive Summary', 'Context and Objectives', 'Methodology and Data', 'Key Findings', 'Recommendations'],
    },
    milestones: [
      'Zielgruppe & Kernbotschaften festlegen',
      'Daten, Tabellen & Abbildungen zusammenstellen',
      'Executive Summary & Handlungsempfehlungen schärfen',
      'Word- & PDF-Export für Auftraggebende prüfen',
    ],
    guide: 'Stelle die wichtigsten Befunde und Handlungsempfehlungen bereits in der Executive Summary präzise und nachprüfbar voran.',
    highlightedTools: ['graphics', 'word-export', 'pdf-export', 'consistency'],
  },
  {
    id: 'expose',
    label: 'Seminararbeit / Exposé',
    shortLabel: 'Seminararbeit',
    summary: 'Kompakter, aufgeräumter Einstieg für Hausarbeiten, Proseminararbeiten und Promotions-Exposés.',
    planningKind: 'Bachelorarbeit',
    auditKind: 'Bachelorarbeit',
    subTypes: ['Seminararbeit / Hausarbeit', 'Promotions-Exposé', 'Proseminararbeit'],
    defaultSubType: 'Seminararbeit / Hausarbeit',
    documentClass: 'article',
    defaultLanguage: 'de',
    chapters: {
      de: ['Einleitung und Fragestellung', 'Theoretischer Hintergrund', 'Analyse', 'Fazit'],
      en: ['Introduction and Question', 'Background', 'Analysis', 'Conclusion'],
    },
    milestones: [
      'Thema & Fragestellung abstimmen',
      'Kernliteratur lesen & strukturieren',
      'Entwurf schreiben & Zitate prüfen',
      'Korrekturlesen & abgeben',
    ],
    guide: 'Konzentriere dich auf eine präzise Fragestellung, eine klare Gliederung und sauber belegte Kernaussagen.',
    highlightedTools: ['outline', 'citations', 'writing-review'],
  },
  {
    id: 'custom',
    label: 'Freies Dokument / Eigene Vorlage',
    shortLabel: 'Freies Dokument',
    summary: 'Neutrale Standardansicht mit vollem Zugriff auf alle Werkzeuge oder eigene importierte Vorlagen.',
    planningKind: 'Fachartikel',
    auditKind: 'Fachartikel',
    subTypes: ['Freies Manuskript', 'Eigene Vorlage'],
    defaultSubType: 'Freies Manuskript',
    documentClass: 'article',
    defaultLanguage: 'de',
    chapters: {
      de: ['Einleitung', 'Hauptteil', 'Schluss'],
      en: ['Introduction', 'Main Part', 'Conclusion'],
    },
    milestones: [
      'Struktur anlegen',
      'Entwurf schreiben',
      'Überarbeiten und exportieren',
    ],
    guide: 'Alle Werkzeuge von 4writing stehen dir uneingeschränkt zur Verfügung — du kannst jederzeit eine Arbeitsart oder Vorlage wählen.',
    highlightedTools: ['templates', 'citations', 'writing-review'],
  },
]);

export function getWorkspacePreset(idOrKind) {
  const raw = String(idOrKind || '').trim();
  if (!raw) return WORKSPACE_PRESETS[0];
  const lower = raw.toLowerCase();
  const byId = WORKSPACE_PRESETS.find((p) => p.id === lower);
  if (byId) return byId;
  const byLabel = WORKSPACE_PRESETS.find(
    (p) =>
      p.label.toLowerCase() === lower ||
      p.shortLabel.toLowerCase() === lower ||
      p.planningKind.toLowerCase() === lower ||
      p.subTypes.some((s) => s.toLowerCase() === lower)
  );
  return byLabel || WORKSPACE_PRESETS[WORKSPACE_PRESETS.length - 1];
}

function escapeTexTitle(text) {
  return String(text || 'Neues Manuskript')
    .replace(/[\\{}%$#&_~^]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140) || 'Neues Manuskript';
}

export function buildPresetStarterTex({ title = 'Neues Manuskript', presetId = 'paper', subType = '', language = '' } = {}) {
  const preset = getWorkspacePreset(presetId);
  const lang = String(language || preset.defaultLanguage || 'de').toLowerCase().startsWith('en') ? 'en' : 'de';
  const safeTitle = escapeTexTitle(title);
  const headingCmd = preset.documentClass === 'book' ? '\\chapter' : '\\section';
  const chapterList = (preset.chapters[lang] || preset.chapters.de || ['Einleitung']).map(
    (ch) => `${headingCmd}{${escapeTexTitle(ch)}}\n${lang === 'en' ? 'Draft text for this section.' : 'Entwurfstext für diesen Abschnitt.'}\n`
  );
  const abstractText =
    lang === 'en'
      ? `Working draft (${subType || preset.label}). Summarize the main objective and key findings here.`
      : `Arbeitsentwurf (${subType || preset.label}). Fasse hier Zielsetzung und zentrale Ergebnisse kurz zusammen.`;

  const lines = [
    `\\documentclass[11pt,a4paper]{${preset.documentClass || 'article'}}`,
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage[T1]{fontenc}',
    lang === 'de' ? '\\usepackage[ngerman]{babel}' : '\\usepackage[english]{babel}',
    '\\usepackage{graphicx}',
    '\\usepackage{booktabs}',
    `\\title{${safeTitle}}`,
    '\\author{}',
    '\\date{\\today}',
    '\\begin{document}',
    '\\maketitle',
    '',
  ];

  if (preset.documentClass !== 'book') {
    lines.push('\\begin{abstract}', abstractText, '\\end{abstract}', '');
  }

  lines.push(...chapterList);
  lines.push('\\bibliographystyle{plain}', '\\bibliography{references}', '\\end{document}', '');
  return lines.join('\n');
}

/**
 * Strict onboarding gate:
 * Prompts "Woran möchtest du arbeiten?" ONLY when explicitly creating a new project
 * OR on the very first empty start without any existing project/profile.
 * NEVER prompts when reloading or opening an existing project.
 */
export function shouldPromptProjectPurpose({
  isNewProjectFlow = false,
  hasActiveProject = false,
  hasStoredProfile = false,
  hasSeenOnboarding = false,
  isExistingDocDeepLink = false,
} = {}) {
  if (isNewProjectFlow) return true;
  if (isExistingDocDeepLink) return false;
  if (hasActiveProject || hasStoredProfile || hasSeenOnboarding) return false;
  return true;
}
