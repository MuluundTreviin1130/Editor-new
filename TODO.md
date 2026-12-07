# Editor-new – Produkt-TODO

Die Liste hält Entscheidungen und offene Aufgaben für die Zusammenarbeit in Git fest. Die Reihenfolge ist ein Vorschlag.

## 1. Native PDF-Kompilierung

- [ ] Alle im Editor angebotenen Vorlagen mit demselben Testmanuskript prüfen. Formel, Tabelle, Abbildung, Zitat und Literaturverzeichnis müssen im erzeugten PDF überprüfbar sein.
- [ ] Zusätzlich ein realistisches Bestandsmanuskript und je eine typische Vorlage pro Verlag mit dessen vorgesehenem TeX-Engine prüfen. Automatisierte Ergebnisse sollen Vorlage, Engine, erste konkrete Fehlermeldung und den Status des PDF-Downloads zeigen.
- [ ] Fehlende TeX-Pakete und Schriftdateien in der Laufzeitumgebung reproduzierbar installieren. Bei importierten Vorlagen fehlende Dateien vor dem Build melden und den Import vervollständigen lassen.
- [ ] Für die ältere Society-of-Rheology-Vorlage den originalen Bibliografiestil `sornum4-2.bst` beschaffen oder die aktuelle offizielle Vorlage des Journal of Rheology prüfen. Erst nach einem Test mit Literaturverzeichnis als funktionsfähig markieren.
- [ ] BibTeX-Fehler bei erfolgreicher PDF-Erzeugung im Editor anzeigen. Die Korrekturen für fehlende Herausgeber in Nature und optionale Felder in Wiley mit weiteren Literaturbeständen prüfen.

## 2. Leseliste und Recherche

- [ ] In Literaturdatenbank und Literatursuche „Zur Leseliste“ direkt am Treffer anbieten. DOI und andere stabile IDs zur Deduplizierung nutzen und den vorhandenen Eintrag anzeigen, wenn die Quelle bereits gespeichert ist. Zugängliche PDFs direkt übernehmen. Bei Paywall oder Link ohne PDF den Eintrag mit Link speichern und einen späteren Upload ermöglichen.
- [ ] Eine ruhige PDF-Leseansicht mit Inhaltsverzeichnis, Seitenwechsel, Suche, Zoom und Lesefortschritt anbieten. Lesestatus „Vorgemerkt“, „In Arbeit“ oder „Gelesen“ und Priorität pro Projekt speichern.
- [ ] Textstellen im PDF markieren und Notizen sowie Schlagwörter an Markierung oder Quelle hängen. Markierungen mit Seitenzahl und Textzitat speichern. Für Freigaben „Privat“ oder „Im Projekt sichtbar“ anbieten und die vorhandenen Projektberechtigungen übernehmen. PDF-Zugriff und Freigabe von Notizen getrennt behandeln.
- [ ] In der Leseansicht eine markierte Passage erklären lassen oder Fragen zum Paper stellen. Im Chat die verwendete Passage samt Seite zeigen. Eine Quelle oder einzelne Textstelle direkt zitieren und bei Bedarf denselben BibTeX-Eintrag der Projektbibliografie hinzufügen.
- [ ] Einen Einstieg „Ähnliche Arbeiten“ anbieten. Zitationsbeziehungen im Stil von ResearchRabbit erkunden, belegte Antworten wie bei Consensus mit Fundstellen verknüpfen und Literatur beim Schreiben ähnlich wie bei Jenni AI verfügbar machen. Die Beziehung zwischen zwei Quellen soll sich erklären lassen.

## 3. KI in der rechten Seitenleiste

- [x] Zwei kompakte Reiter einführen. **KI-Assistent** bündelt die proaktiven Hinweise und die Manuskriptanalyse. **Chat** enthält freie Eingabe, Gesprächsverlauf und Quellenbelege.
- [ ] Im Assistenten kontextbezogene Aktionen für die aktuell markierte Passage anbieten.
- [ ] Anbieterwahl und erweiterte Optionen im Menü unterbringen. Den verwendeten Kontext sichtbar machen und Vorschläge erst nach einer Aktion des Nutzers in den Text übernehmen.
- [x] Beim Wechsel zwischen Reitern Eingaben und Verlauf erhalten und den Wechsel über die Tastatur unterstützen.
- [x] Reiterwechsel, Tastaturbedienung und Erhalt des Entwurfs bei 768 und 1440 Pixeln Fensterbreite prüfen.

## 4. Einstieg für Bachelor- und Masterarbeiten

- [ ] Bei einem neuen Projekt freiwillig nach dem Ziel fragen. Auswahl zwischen Bachelorarbeit, Masterarbeit, Fachartikel und Literaturreview. Hochschule oder Fach, Sprache, Zitierstil, Methode und Abgabedatum optional erfassen.
- [ ] Aus der Auswahl eine editierbare Gliederung, einen Meilensteinplan und kurze Anleitungen zu Forschungsfrage, Methodik, Argumentation und Zitieren ableiten. Vorgaben der Hochschule sollen Vorrang haben.
- [ ] Den Fortschritt je Kapitel und offene Quellenbelege anzeigen. Das Projektprofil nachträglich änderbar machen.

## 5. Literaturreviews und Bibliometrie

- [ ] Suchprotokoll, Dubletten, Titel-/Abstract-Screening, Volltextprüfung und Ausschlussgründe erfassen. Das PRISMA-2020-Flussdiagramm aus diesen Entscheidungen erzeugen und die Zählungen gegen die Liste der Studien prüfen.
- [ ] Eine Evidenztabelle pro Studie für Population, Methode, Ergebnisse und Limitationen anbieten. Zusammenfassungen und Aussagen zur Evidenz mit konkreten Quellen verknüpfen.
- [ ] Mit Jahresverlauf, Balkendiagrammen für Zeitschriften oder Themen, einer Länder-Weltkarte und einer Keyword-Übersicht beginnen. Zählregeln, Zeitraum, Datenquelle und fehlende Metadaten direkt an der Grafik ausweisen.
- [ ] Interaktive Zitations-, Koautorenschafts- und Keyword-Ko-Okkurrenz-Netzwerke ergänzen. Cluster filterbar machen und beim Anklicken von Knoten oder Kanten die zugehörigen Publikationen anzeigen.
- [ ] Diagramme als SVG und PDF sowie zugrunde liegende Daten als CSV exportieren. Ergebnisse aus einem gespeicherten Datenstand und denselben Filtern reproduzieren können.
