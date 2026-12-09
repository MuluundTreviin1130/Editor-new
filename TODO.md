# Editor-new – Produkt-TODO

Die Liste hält Entscheidungen und offene Aufgaben für die Zusammenarbeit in Git fest. Die Reihenfolge ist ein Vorschlag.

## Abnahmestand nach dem aktuellen Gesamtauftrag

Die großen UX-Arbeiten sind umgesetzt. Dazu gehören die aufgabenorientierte Top-Navigation mit **Ansicht**, die klare Trennung von **Prüfen**, **Feedback bearbeiten** und **Einreichen**, kompaktere Untermenüs, die integrierte linke Seitenleiste, Recherche- und Review-Bereiche, der Graphical-Abstract-Editor sowie die getesteten LaTeX-, Word- und PDF-Exportwege.

Die folgenden vier Punkte (Paket A) wurden umgesetzt, getestet und in [WORKLOG.md](WORKLOG.md) dokumentiert:

- Vorlagenimport erkennt absichtlich fehlende TeX-Dateien, `.cls`/`.sty`-Pakete, `.bst`-Stile und `.otf`/`.ttf`-Schriften vor dem Build, blockiert den Build und erlaubt das direkte Nachladen im Importdialog (`/svc/template-supplement`).
- Recherchebenchmark über 6 Fächer und 4 Suchstrategien (`DOI`, `Titel`, `Fachbegriffe`, `Synonyme/DE`) ausgeführt und ausgewertet ([literature-benchmark.json](scripts/literature-benchmark.json)); Synonymerweiterung, arXiv-DOI-Auflösung, Dubletten-Zusammenführung und Mehr-Signal-Ranking geschärft.
- „Ähnliche Arbeiten & Belege beim Schreiben“ ausgebaut: Zitationsbeziehungen (`Thematisch verwandt`, `Wird zitiert von`, `Zitiert`) mit Crossref-Ausweichpfad, Quellenvergleich („Beziehung erklären“) und belegte Schreibantworten mit Passage + Seitenangabe aus der Leseliste.
- Einleitungsprüfung am realen MES-Manuskript abgenommen; Fehlalarme bei `\subsection`-Kopfzeilen, Roadmap-Absätzen und Beitragsaussagen behoben sowie Prüfung uneingelöster Beitragsankündigungen und Profilkriterien (`Bachelorarbeit`/`Masterarbeit`/`Literaturreview`) nachgeschärft.

Offen bleiben noch die drei Punkte mit externen Zugängen bzw. Live-Konten (Paket B). Der Editor auf `main` ist lauffähig; automatisierte Vorabnahme: `node scripts/accept-paket-b.mjs` → `scripts/paket-b-acceptance.json`. Anbieter-Matrix: `scripts/campus-access-matrix.json`.

Stand 9. Dezember 2026 (Security/Publish): Auth-Guards für KI-/Content-Routen, OAuth-Härtung und Publish-Sync ohne Secret-Leaks sind im Stack und gehen nach `main`. Grok-Preview live unter `https://manuscript-editor.apps.grok.bot` (privat, OPENAI gebunden). Startseite liegt abgegrenzt unter [`starting-page/`](starting-page/).

- Hochschulzugänge je Anbieter mit einem tatsächlich lizenzierten Konto prüfen. Den offiziellen Browserzugang und die integrierte Suche getrennt bewerten. (Matrix finalisiert in `scripts/campus-access-matrix.json`; freie Editor-Suchen verifiziert; Live-Uni-Login ausstehend.)
- PDF-Markierungen und projektweite Freigaben zusätzlich mit zwei echten angemeldeten Konten prüfen. Lokale Firestore-Rollenprüfung vorhanden; Live-Status `scripts/firebase-two-accounts-status.json` (blockiert ohne zweites Konto).
- Die KI-Tiefenprüfung mit einem verbundenen Modell ausführen. Zitatverankerung, konkrete Prüffrage, Bestätigen, Ausblenden und erneute Prüfung nach einer Überarbeitung kontrollieren. (UI fertig; lokale Stufe ok; OPENAI an published App gebunden — Live-Lauf auf der published App noch ausführen.)
- Repo-Rename `Editor-new` → `manuscript-editor` manuell in GitHub Settings (API 403).

## 1. Native PDF-Kompilierung

- [x] Alle im Editor angebotenen Vorlagen mit demselben Testmanuskript prüfen. Formel, Tabelle, Abbildung, Zitat und Literaturverzeichnis müssen im erzeugten PDF überprüfbar sein.
- [x] Zusätzlich ein realistisches Bestandsmanuskript und je eine typische Vorlage pro Verlag mit dessen vorgesehenem TeX-Engine prüfen. Automatisierte Ergebnisse sollen Vorlage, Engine, erste konkrete Fehlermeldung und den Status des PDF-Downloads zeigen.
- [x] Fehlende TeX-Pakete und Schriftdateien in der Laufzeitumgebung reproduzierbar installieren. Bei importierten Vorlagen fehlende Dateien vor dem Build melden und den Import vervollständigen lassen.
- [x] Für die ältere Society-of-Rheology-Vorlage den originalen Bibliografiestil `sornum4-2.bst` beschaffen oder die aktuelle offizielle Vorlage des Journal of Rheology prüfen. Erst nach einem Test mit Literaturverzeichnis als funktionsfähig markieren.
- [x] BibTeX-Fehler bei erfolgreicher PDF-Erzeugung im Editor anzeigen. Die Korrekturen für fehlende Herausgeber in Nature und optionale Felder in Wiley mit weiteren Literaturbeständen prüfen.

Prüflauf vom 9. Dezember 2026: 42 Katalogvorlagen mit derselben Testdatei und 15 zusätzliche Varianten mit dem MES-Manuskript. Ergebnisse pro Vorlage in [template-validation.json](scripts/template-validation.json).

### Importierte Vorlagen – Vorschlag

- [x] Vorlagenpakete mit einer Vorschau importieren. Für LaTeX aus dem ZIP die Hauptdatei, Engine, Klasse, Stil- und Bibliografiedateien sowie Schriften und Assets erkennen. Ausgewählte Einstellungen und relative Pfade im Projekt speichern. Vor dem Anwenden ein Testdokument kompilieren und fehlende Dateien mit Pfad melden.
- [x] Den Inhalt genau einmal aufbereiten und über getrennte Exportwege ausgeben. LaTeX aus der nativen Vorlage kompilieren. Für Word eine DOCX-/DOTX-Vorlage öffnen und Manuskriptfelder auf deren Formatvorlagen für Titel, Überschriften, Fließtext, Beschriftungen und Zitate abbilden. Kopf-/Fußzeilen, Seitenränder und Abschnittswechsel aus der Vorlage übernehmen.
- [x] Bei PDF-Import zuerst unterscheiden, ob die Datei ausfüllbare Formularfelder enthält. Solche Felder zuordnen und befüllen. Statische PDF-Seiten als visuellen Vergleich oder Hintergrund für feste Layouts anbieten. Für frei umbrechenden Text eine geeignete Word- oder LaTeX-Vorlage als Layoutquelle nutzen.
- [x] Einen Preview-Test für jede Vorlage mit Titel, Tabelle, Abbildung, Gleichung und Literaturverzeichnis anbieten. Native Engine, geladene Klasse und Stil, Seitenzahl sowie fehlende Ressourcen pro Lauf anzeigen. Bei Konvertierungen den ersten sichtbaren Unterschied in einem Vergleich anzeigen.

## 2. Leseliste und Recherche

### Suchqualität und Hochschulzugang

- [x] Die Trefferqualität mit typischen Recherchefragen aus mehreren Fächern prüfen. Exakte Titel und DOIs zuverlässig finden, Suchbegriffe um Fachsynonyme erweitern, Treffer nach Relevanz ordnen und Dubletten zusammenführen. An bekannten relevanten Arbeiten messen, welche Trefferquellen und Suchstrategien die besten Ergebnisse liefern. Ergebnisse in [literature-benchmark.json](scripts/literature-benchmark.json).
- [x] Pro Suche anzeigen, welche Datenbanken tatsächlich abgefragt wurden und welche Treffer beigetragen haben. Offene Suche, erforderliche Anmeldung, fehlende Berechtigung und technische Fehler unterscheidbar machen. Bei jedem Treffer kenntlich machen, ob Metadaten, Abstract oder Volltext verfügbar sind. Die Herkunft auch bei zusammengeführten Treffern erhalten.
- [x] „Über Hochschule anmelden“ anbieten. Die Hochschule auswählen und zur offiziellen Anmeldung des Verlags oder der Bibliothek weiterleiten, etwa über Shibboleth, OpenAthens oder den von der Bibliothek vorgesehenen Proxy. Zugangsdaten ausschließlich auf der offiziellen Anmeldeseite eingeben. Für diesen Ablauf sollen Forschende keinen API-Schlüssel suchen müssen.
- [ ] Je Anbieter getrennt prüfen, ob der Hochschulzugang den Volltext im Browser öffnet und ob eine lizenzierte Schnittstelle die Suche im Editor erlaubt. Bei reinem Browserzugang den offiziellen Link und, falls unterstützt, den Import über DOI, RIS oder BibTeX anbieten. Falls für die integrierte Suche ein institutioneller API-Zugang nötig ist, soll ihn die Bibliothek oder Administration einmalig einrichten.

### Aufbau der Literatursuche

- [x] Die Literatursuche mit Reitern am oberen Rand gliedern. Vorschlag: **Suche & Treffer** als Standardansicht, **Erweiterte Suche** für komplexe Abfragen und **Datenbanken & Zugang** für Quellenauswahl, Hochschulanmeldung und Zugriffsstatus. Suchfeld und wichtigste Filter in der Standardansicht belassen.
- [x] Suchbegriff, angewendete Filter und Treffer beim Reiterwechsel erhalten. Aus einem Treffer weiterhin direkt die Quelle öffnen, zitieren oder zur Leseliste hinzufügen können.

### Leseliste

- [x] Erste gerätebezogene Leseliste je Projekt. Quellen aus der Suche und dem Quellenfenster speichern und vorhandene PDFs lesen. Notizen, PDF-Markierungen, Seitenfortschritt und Schlagwörter lokal sichern. Zur markierten Passage einen Chat-Entwurf öffnen oder die Quelle an der Cursorstelle zitieren.

- [x] In Literaturdatenbank und Literatursuche „Zur Leseliste“ direkt am Treffer anbieten. DOI und andere stabile IDs zur Deduplizierung nutzen und den vorhandenen Eintrag anzeigen, wenn die Quelle bereits gespeichert ist. Zugängliche PDFs direkt übernehmen. Bei Paywall oder Link ohne PDF den Eintrag mit Link speichern und einen späteren Upload ermöglichen.
- [x] Eine ruhige PDF-Leseansicht mit Inhaltsverzeichnis, Seitenwechsel, Suche, Zoom und Lesefortschritt anbieten. Lesestatus „Vorgemerkt“, „In Arbeit“ oder „Gelesen“ und Priorität pro Projekt speichern.
- [ ] Textstellen im PDF markieren und Notizen sowie Schlagwörter an Markierung oder Quelle hängen. Markierungen mit Seitenzahl und Textzitat speichern. Für Freigaben „Privat“ oder „Im Projekt sichtbar“ anbieten und die vorhandenen Projektberechtigungen übernehmen. PDF-Zugriff und Freigabe von Notizen getrennt behandeln.
- [x] In der Leseansicht eine markierte Passage erklären lassen oder Fragen zum Paper stellen. Im Chat die verwendete Passage samt Seite zeigen. Eine Quelle oder einzelne Textstelle direkt zitieren und bei Bedarf denselben BibTeX-Eintrag der Projektbibliografie hinzufügen.
- [x] Einen Einstieg „Ähnliche Arbeiten“ anbieten. Zitationsbeziehungen im Stil von ResearchRabbit erkunden, belegte Antworten wie bei Consensus mit Fundstellen verknüpfen und Literatur beim Schreiben ähnlich wie bei Jenni AI verfügbar machen. Die Beziehung zwischen zwei Quellen soll sich erklären lassen.

### Material für den ersten Entwurf ordnen

- [x] Eine Arbeitsfläche für frei sortierbare Karten mit eigenen Beobachtungen, Abbildungen und Fundstellen aus der Leseliste oder Zotero anbieten. Karten zu einem Argument gruppieren, ihre Reihenfolge ausprobieren und die Gruppe als Absatzentwurf in einen gewählten Manuskriptabschnitt übernehmen. Zitate, Seitenangaben und Abbildungsverweise dabei erhalten.

## 3. KI in der rechten Seitenleiste

- [x] Zwei kompakte Reiter einführen. **KI-Assistent** bündelt die proaktiven Hinweise und die Manuskriptanalyse. **Chat** enthält freie Eingabe, Gesprächsverlauf und Quellenbelege.
- [x] Im Assistenten kontextbezogene Aktionen für die aktuell markierte Passage anbieten.
- [x] Modell, Kontext und eine einzige Schaltfläche „Verbinden“ im Kopf des KI-Bereichs anzeigen. Die Team-Reiter gehören in den Bereich für Zusammenarbeit.
- [x] Erweiterte Optionen bei Bedarf anbieten. Vorschläge erst nach einer Aktion der Nutzerin oder des Nutzers in den Text übernehmen.
- [x] Im Dialog für Formulierungsvarianten Original und KI-Vorschlag nebeneinander zeigen. Vor dem Übernehmen die Wörter markieren, an denen sich die wissenschaftliche Aussage ändern könnte, und den Unterschied kurz benennen. Aus „hängt mit höherer Beitrittsabsicht zusammen“ kann etwa „erhöht die Teilnahme“ werden. Hier ändern sich sowohl die behauptete Ursache als auch das untersuchte Merkmal. Die vorgeschlagene Formulierung lässt sich anpassen, übernehmen oder verwerfen.
- [x] Beim Wechsel zwischen Reitern Eingaben und Verlauf erhalten und den Wechsel über die Tastatur unterstützen.
- [x] Reiterwechsel, Tastaturbedienung und Erhalt des Entwurfs bei 768 und 1440 Pixeln Fensterbreite prüfen.

## 4. Einstieg für Bachelor- und Masterarbeiten

- [x] Bei einem neuen Projekt freiwillig nach dem Ziel fragen. Auswahl zwischen Bachelorarbeit, Masterarbeit, Fachartikel und Literaturreview. Hochschule oder Fach, Sprache, Zitierstil, Methode und Abgabedatum optional erfassen.
- [x] Aus der Auswahl eine editierbare Gliederung, einen Meilensteinplan und kurze Anleitungen zu Forschungsfrage, Methodik, Argumentation und Zitieren ableiten. Vorgaben der Hochschule sollen Vorrang haben.
- [x] Den Fortschritt je Kapitel und offene Quellenbelege anzeigen. Das Projektprofil nachträglich änderbar machen.

## 5. Literaturreviews und Bibliometrie

- [x] Suchprotokoll, Dubletten, Titel-/Abstract-Screening, Volltextprüfung und Ausschlussgründe erfassen. Das PRISMA-2020-Flussdiagramm aus diesen Entscheidungen erzeugen und die Zählungen gegen die Liste der Studien prüfen.
- [x] Eine Evidenztabelle pro Studie für Population, Methode, Ergebnisse und Limitationen anbieten. Zusammenfassungen und Aussagen zur Evidenz mit konkreten Quellen verknüpfen.
- [x] Mit Jahresverlauf, Balkendiagrammen für Zeitschriften oder Themen, einer Länder-Weltkarte und einer Keyword-Übersicht beginnen. Zählregeln, Zeitraum, Datenquelle und fehlende Metadaten direkt an der Grafik ausweisen.
- [x] Interaktive Zitations-, Koautorenschafts- und Keyword-Ko-Okkurrenz-Netzwerke ergänzen. Cluster filterbar machen und beim Anklicken von Knoten oder Kanten die zugehörigen Publikationen anzeigen.
- [x] Diagramme als SVG und PDF sowie zugrunde liegende Daten als CSV exportieren. Ergebnisse aus einem gespeicherten Datenstand und denselben Filtern reproduzieren können.

## 6. Wissenschaftliche Qualität und Konsistenz – Vorschläge zur Diskussion

### Roter Faden in der Einleitung

- [x] Eine eigene Einleitungsprüfung anbieten. Absatz für Absatz prüfen, ob der Text den Gegenstand und seine Relevanz einführt, den Forschungsstand einordnet und daraus eine konkrete Forschungslücke oder ein ungelöstes Problem ableitet.
- [x] Prüfen, ob Ziel und Forschungsfrage aus dieser Lücke folgen, klar eingegrenzt und mit der gewählten Methode beantwortbar sind. Bei passenden Arbeitsarten auch Hypothesen und erwarteten Erkenntnisbeitrag prüfen. Die Kriterien an Abschlussarbeit, Fachartikel oder Review anpassen.
- [x] Für jede Lücke, Wiederholung oder abrupte Überleitung die konkrete Textstelle, die fehlende Verbindung und eine umsetzbare Überarbeitung zeigen. Auch markieren, wenn die Einleitung einen Beitrag ankündigt, der in Methode, Ergebnissen oder Fazit nicht wieder aufgenommen wird.

### Weitere Qualitätsprüfungen

- [x] Mit einem nachvollziehbaren Beleg- und Konsistenzcheck beginnen. Die vorhandenen Befunde zu Belegen, Zahlen, Abkürzungen und Querverweisen in einer priorisierten Prüfliste bündeln. Pro Befund beide Fundstellen oder die fehlende Quelle zeigen, mit Sprung ins Manuskript.
- [x] Harte Befunde wie einen kaputten Querverweis getrennt von Hinweisen zum Prüfen anzeigen. Bei widersprüchlichen Zahlen erst Einheiten, Bezugsgröße, Stichprobe und Szenario vergleichen. Beispiel: „27 % in den Ergebnissen, 31 % im Abstract, jeweils für Szenario A.“
- [x] Beleg-Audit ausbauen. Von der Aussage zur konkreten Publikation und zur Seite oder markierten Passage in der Leseliste springen. „Kein Beleg angegeben“, „Quelle vorhanden“ und „Aussage durch Fundstelle geprüft“ als unterschiedliche Zustände darstellen.
- [x] Methodikprofile für Bachelor-/Masterarbeit, empirischen Artikel und Literaturreview diskutieren. Gemeinsame Prüfungen beibehalten, profilspezifische Fragen ergänzen. Für ein Review etwa Auswahlkriterien und Screening, für eine empirische Arbeit Stichprobe, Datenbasis und Auswertung.
- [ ] KI-Tiefenprüfung als zweite Stufe anbieten. Jede Rückfrage mit einem Zitat aus dem Manuskript und einer konkreten Prüffrage begründen. Befunde bestätigbar, ausblendbar und nach einer Überarbeitung erneut prüfbar machen.

  Umsetzung in der UI vorhanden (Zitat, Prüffrage, Bestätigen, Ausblenden, „Erneut prüfen“ inkl. Entfernen erledigter Zitate). Live-Abnahme mit verbundenem Modell noch offen.

**Vorschlag für die erste Ausbaustufe:** Zahlenkonsistenz und Beleg-Audit mit Fundstellen. An einem echten Manuskript gemeinsam prüfen, welche Hinweise eine Überarbeitung auslösen und welche als Fehlalarm ausgeblendet werden. Danach entscheiden, welche Methodikprofile zuerst gebraucht werden.

## 7. Graphical Abstracts und schematische Grafiken

- [x] Einen Editor für Graphical Abstracts anbieten. Aus Forschungsfrage, Methode und belegtem Hauptergebnis einen bearbeitbaren visuellen Entwurf erzeugen. Das Layout auch manuell aus Vorlagen, eigenen Abbildungen und Textelementen zusammenstellen können.
- [x] Schematische Grafiken für Studienabläufe, Versuchsaufbauten, Systemgrenzen und methodische Workflows erstellen oder aus einer Beschreibung generieren. Beschriftungen, Pfeile, Legende und Gruppierung nachträglich bearbeiten können.
- [x] Zahlen und Aussagen im Entwurf mit Manuskriptstellen oder Quellen verknüpfen. Vor dem Export eine Vorschau in der Zielgröße des Journals zeigen. Grafiken im Manuskript einfügen und als SVG, PDF und PNG exportieren können.
