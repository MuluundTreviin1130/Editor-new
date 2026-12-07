# Editor-new – Produkt-TODO

Die Liste hält Entscheidungen und offene Aufgaben für die Zusammenarbeit in Git fest. Die Reihenfolge ist ein Vorschlag.

## 1. Native PDF-Kompilierung

- [ ] Alle im Editor angebotenen Vorlagen mit demselben Testmanuskript prüfen. Formel, Tabelle, Abbildung, Zitat und Literaturverzeichnis müssen im erzeugten PDF überprüfbar sein.
- [ ] Zusätzlich ein realistisches Bestandsmanuskript und je eine typische Vorlage pro Verlag mit dessen vorgesehenem TeX-Engine prüfen. Automatisierte Ergebnisse sollen Vorlage, Engine, erste konkrete Fehlermeldung und den Status des PDF-Downloads zeigen.
- [ ] Fehlende TeX-Pakete und Schriftdateien in der Laufzeitumgebung reproduzierbar installieren. Bei importierten Vorlagen fehlende Dateien vor dem Build melden und den Import vervollständigen lassen.
- [ ] Für die ältere Society-of-Rheology-Vorlage den originalen Bibliografiestil `sornum4-2.bst` beschaffen oder die aktuelle offizielle Vorlage des Journal of Rheology prüfen. Erst nach einem Test mit Literaturverzeichnis als funktionsfähig markieren.
- [ ] Bibliografiefehler bei erfolgreicher PDF-Erzeugung im Editor sichtbar machen. Mit dem Beispielmanuskript die betroffenen Konferenzberichte in Nature und die optionalen Felder in Wiley prüfen. Fehlende Angaben gezielt ergänzen, sobald sie aus der Quelle belegt sind.

## 2. Leseliste und Recherche

- [ ] Projektbezogene Leseliste mit „Vorgemerkt“, „In Arbeit“ und „Gelesen“, Tags, Priorität und Notizen. Quellen aus der Suche, aus der Bibliografie und per DOI oder BibTeX hinzufügen. Mit einer Quelle verknüpfte Notizen beim Zitieren wiederfinden.
- [ ] DOI und weitere stabile IDs zur Deduplizierung nutzen. Lesestatus unabhängig davon speichern, ob eine Quelle bereits im Manuskript zitiert wurde. Angeschlossene Literaturverwaltungen für den Import wiederverwenden.
- [ ] Einen Einstieg „Ähnliche Arbeiten“ anbieten. Zitationsbeziehungen im Stil von ResearchRabbit erkunden, belegte Antworten wie bei Consensus mit Fundstellen verknüpfen und Literatur beim Schreiben ähnlich wie bei Jenni AI verfügbar machen. Die Beziehung zwischen zwei Quellen soll sich erklären lassen.

## 3. KI in der rechten Seitenleiste

- [ ] Zwei kompakte Reiter einführen. **KI-Assistent** zeigt kontextbezogene Aktionen zur markierten Passage und zum Projekt. **Chat** enthält freie Eingabe, Gesprächsverlauf und Quellenbelege.
- [ ] Anbieterwahl und erweiterte Optionen im Menü unterbringen. Den verwendeten Kontext sichtbar machen und Vorschläge erst nach einer Aktion des Nutzers in den Text übernehmen.
- [ ] Beim Wechsel zwischen Reitern Eingaben und Verlauf erhalten. Tastaturbedienung und schmale Fenster prüfen.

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
