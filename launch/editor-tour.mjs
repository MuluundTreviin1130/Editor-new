import { installTour } from './tour-overlay.mjs';

const chapters = [
  ['Manuskript', [
    ['Datei', '[data-file="open"]', 'Manuskript öffnen und sichern', 'Öffne eine TeX-Datei oder lege ein Manuskript an. Im selben Reiter kannst du Word-Dateien öffnen, speichern und dein Projekt exportieren.'],
    ['Start', '.editor-mode', 'Manuskript und LaTeX', 'Wechsle zwischen der formatierten Manuskriptansicht und dem LaTeX-Quelltext. Beide Ansichten bearbeiten dieselbe Quelle.'],
    ['Start', '#word-block-style', 'Absätze und Überschriften', 'Setze hier die Absatzebene. Die Überschriften strukturieren das Manuskript und werden für Gliederung und Inhaltsverzeichnis verwendet.'],
    ['Ansicht', '#word-outline-toggle', 'In langen Texten navigieren', 'Die Gliederung bringt dich zu einem Abschnitt. „Suchen“ oben findet Begriffe im Text und bietet Ersetzen an.'],
  ]],
  ['Schreibprüfung und KI', [
    ['Überprüfen', '#spelling', 'Englischen Fachtext prüfen', 'Die Schreibprüfung hebt Rechtschreibung, Grammatik und Stil hervor. Bei „These designs is suitable“ lässt sich „are“ als Korrektur wählen. LaTeX-Formeln und Zitierschlüssel werden beim Prüfen ausgespart.'],
    ['Überprüfen', '#side .side-body', 'Fundstellen rechts durchgehen', 'Unter „Prüfung“ siehst du die Fundstellen mit einer kurzen Begründung. Spring im Text zur Stelle, übernimm den Vorschlag oder ignoriere ihn.', 'review'],
    ['Überprüfen', '#word-thesaurus', 'Alternativen für ein Wort finden', 'Markiere ein Wort, um Synonyme im Satzkontext zu prüfen. Wähle die Alternative, die deine fachliche Aussage erhält.'],
    ['Überprüfen', '#open-style', 'Sätze und Absätze überarbeiten', 'Markiere einen Satz oder Absatz und vergleiche die Stilvorschläge mit dem Original. „Stelle prüfen“ bietet zusätzlich eine gezielte Anfrage an das gewählte Modell.'],
    ['Überprüfen', '#translate-tools', 'Ausgewählten Text übersetzen', 'Öffne die Übersetzung für einen Textausschnitt. Sieh dir die Fassung an, bevor du sie in den Entwurf übernimmst.'],
    ['Überprüfen', '#ai-model', 'KI-Modell auswählen', 'Rechts unter „KI“ wählst du ein verfügbares Modell. Je nach Dienst wird ein eigener Schlüssel benötigt. Ein laufendes Ollama-Modell kann lokal verwendet werden.', 'chat'],
    ['Überprüfen', '#ai-chat-text', 'Am Manuskript weiterdenken', 'Frage das gewählte Modell beispielsweise, ob dein Abstract die Forschungsfrage klar ausdrückt. Im Chat kannst du die Antwort prüfen und nachfragen.', 'chat'],
  ]],
  ['Rechte Seitenleiste', [
    ['Überprüfen', '#side .side-tabs', 'Die Werkzeuge rechts im Blick', 'Hier wechselst du zwischen Kommentaren, Aufgaben, Team, Änderungen, Prüfung und KI. Mit dem Pfeil lässt sich die Leiste einklappen.', 'notes'],
    ['Überprüfen', '#side .side-body', 'Eine Stelle kommentieren', 'Markiere einen Text und nutze „Neuer Kommentar“. Die Seitenleiste zeigt die Anmerkung und ihre Textstelle, damit du sie beim Überarbeiten wiederfindest.', 'notes'],
    ['Überprüfen', '#side .side-body', 'Aufgaben für die nächste Runde', 'Halte konkrete Arbeit fest, etwa „Einheit in Tabelle 2 prüfen“. Erledigte Aufgaben bleiben als Teil der Überarbeitung sichtbar.', 'tasks'],
    ['Überprüfen', '#side .side-body', 'Absprachen im Team', 'Im Team-Reiter stehen Nachrichten zum Manuskript. Die Zusammenarbeit hängt von der Einrichtung des jeweiligen Projekts ab.', 'talk'],
    ['Überprüfen', '#track-toggle', 'Änderungen verfolgen', 'Aktiviere die Verfolgung vor der Überarbeitung. Der Editor merkt sich die Ausgangsfassung und zeigt Ergänzungen und Löschungen.'],
    ['Überprüfen', '#side .side-body', 'Änderungen einzeln prüfen', 'Rechts unter „Änderungen“ entscheidest du pro Fundstelle, ob du die neue Fassung annimmst oder zur ursprünglichen zurückkehrst.', 'changes'],
  ]],
  ['Referenzen und Recherche', [
    ['Referenzen', '#open-zotero', 'Aus Zotero zitieren', 'Setze den Cursor an die Zitierstelle. Suche in der verbundenen Zotero-Bibliothek und füge die passende Quelle samt Zitierschlüssel ein.'],
    ['Referenzen', '#cite-style', 'Zitate und Literaturverzeichnis', 'Wähle den Zitierstil, prüfe die zitierten Quellen und aktualisiere das Literaturverzeichnis aus den Referenzen des Manuskripts.'],
    ['Referenzen', '#ribbon button[title="Verweis auf Abbildung, Tabelle, Formel oder Abschnitt"]', 'Querverweise einsetzen', 'Verknüpfe eine Textstelle mit einer Tabelle, Abbildung, Formel oder einem Abschnitt. Der Verweis folgt der Nummerierung im Manuskript.'],
    ['Referenzen', '#ribbon button[title="Markierten Satz mit Perplexity nach Quellen durchsuchen"]', 'Aussagen und Literatur recherchieren', '„Quelle suchen“ prüft eine markierte Aussage über Perplexity, wenn der Dienst eingerichtet ist. „Literatur suchen“ findet Fachartikel über die verfügbaren Datenbanken.'],
  ]],
  ['Einfügen und Layout', [
    ['Einfügen', '#word-draw-table', 'Tabellen für Ergebnisse', 'Lege die Größe der Tabelle fest und trage die Ergebnisse zeilenweise ein. Beschriftung und Daten bleiben Teil des LaTeX-Manuskripts.'],
    ['Einfügen', '[data-word-insert="image"]', 'Abbildungen mit Beschriftung', 'Wähle ein Bild aus deinem Projekt oder lade eines hoch. Ergänze die Beschriftung direkt beim Einfügen.'],
    ['Einfügen', '#word-formula', 'Formeln lesbar einsetzen', 'Gib einen mathematischen Ausdruck ein und prüfe die Vorschau. Füge ihn im Satz oder als eigene Gleichung ein.'],
    ['Einfügen', '#abbr-open', 'Abkürzungen sammeln', 'Der Editor sucht Kürzel im Manuskript. Ergänze die Langformen und wähle, wo das Verzeichnis stehen soll.'],
    ['Einfügen', '[data-word-insert="contents"]', 'Verzeichnisse und Manuskriptteile', 'Ergänze aus demselben Reiter Inhaltsverzeichnis, Fußnoten, Danksagung oder Titelblatt. Das Inhaltsverzeichnis richtet sich nach den Überschriften.'],
    ['Layout', '#word-page-layout', 'Zeitschriftenlayout einstellen', 'Prüfe eine Vorlage und wähle ein ein- oder zweispaltiges Layout. So siehst du früh, wie Tabellen und Abbildungen ins Paper passen.'],
    ['Layout', '#update', 'PDF-Vorschau aktualisieren', 'Erzeuge das PDF mit dem verfügbaren LaTeX-Compiler. Das Build-Protokoll zeigt Fehler, falls eine Datei oder ein Paket fehlt. Im Reiter „Ansicht“ stellst du Text und PDF nebeneinander.'],
  ]],
];

const steps = chapters.flatMap(([chapter, items]) => items.map(([tab,selector,title,copy,side]) =>
  ({chapter,tab,selector,title,copy,side})));

function startTour() {
  const shell = window.manuscriptShell;
  const initialTab = document.querySelector('#tab-row [aria-selected="true"]')?.dataset.tab;
  const initialSide = shell.side.current;
  const savedSide = ['shell-side','shell-side-open'].map(key => [key,localStorage.getItem(key)]);
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Tour starten';
  document.getElementById('title-row').append(button);
  const tour = installTour({
    trigger: button, steps,
    prepare(stop) {
      shell.openTab(stop.tab);
      if (stop.side && shell.side.current !== stop.side) shell.side.show(stop.side);
    },
    restore() {
      if (initialTab) shell.openTab(initialTab);
      if (initialSide) shell.side.show(initialSide);
      else if (shell.side.current) shell.side.toggle();
      for (const [key,value] of savedSide) {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key,value);
      }
      tour.destroy();
      button.remove();
      history.replaceState(null, '', '/editor' + location.search);
    },
  });
  tour.start();
}

if (window.manuscriptShell) startTour();
else document.addEventListener('shell-ready', startTour, {once:true});
