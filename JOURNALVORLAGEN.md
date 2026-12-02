# Journalvorlagen im Manuskript-Editor

Die Auswahl im Feld **LaTeX-Vorlage** oder über **Verlagsvorlagen** übernimmt den vorhandenen Text. Der Editor prüft die Umstellung mit dem LaTeX-Compiler und übernimmt sie nach einem erfolgreichen Lauf. Die Live-Ansicht bleibt zum Schreiben verfügbar. Der PDF-Knopf und der PDF-Download verwenden den LaTeX-Compiler.

## Vorlagen und Compiler bereitstellen

- Das Verzeichnis `LaTeX-Vorlagen/Originalpakete` kann im Editor-Ordner oder daneben liegen. Für andere Pfade setzt der Server `MANUSCRIPT_TEMPLATE_DIR`. Docker Compose bindet dieses Verzeichnis schreibgeschützt ein.
- Die Zuordnung von Originalpaket und Einstiegspunkt steht in `server/journal_catalog.js`. Der Server prüft beim Einlesen den SHA-256-Hash. Die Auswahl kennzeichnet allgemeine LaTeX-Stile gesondert.
- Der Vorlagenimport übernimmt .zip-, .tex- und .cls-Dateien. Ein ZIP mit mehreren LaTeX-Einstiegsdateien erscheint als mehrere auswählbare Varianten.
- Der Server benötigt den LaTeX-Compiler der Variante sowie ihre TeX-Pakete. Für Literaturverzeichnisse kann zusätzlich BibTeX oder Biber nötig sein. Docker Compose installiert TeX Live mit Verlagspaketen und Biber. Unter Windows muss die verwendete TeX-Installation die jeweiligen Abhängigkeiten enthalten.
- Ein erfolgreich gesetztes PDF bestätigt den technischen LaTeX-Lauf. Redaktionelle Anforderungen wie Artikeltyp, Pflichtangaben, Anonymisierung und Abbildungsdateien ergeben sich aus der Anleitung des Zieljournals.

## Vor dem Launch

Der Einreichungsexport im Exportdialog setzt ein PDF aus dem aktuellen Quelltext. Für einen ZIP-Export werden die beim nativen LaTeX-Lauf verwendeten Projekt- und Paketdateien aufgenommen. Der Editor entpackt das ZIP in einen leeren Ordner und kompiliert den enthaltenen Quelltext erneut. Der Export vergleicht die gerenderten Seiten beider PDFs und stoppt bei Abweichungen. Das separate Projekt-ZIP dient weiterhin der internen Weiterarbeit.

Die anonymen Review-Profile für ACL, ICML, UAI und COLT liefern ein PDF. Der Export prüft Danksagungen, bekannte Autorendaten und das Autor-Feld im PDF. Die redaktionelle Prüfung umfasst darüber hinaus identifizierende Verweise im Text, Links, Ergänzungsmaterial und die Phasenvorgaben des Veranstalters. PLOS ONE liefert ein Manuskript mit Bildlegenden und separate TIFF- oder EPS-Dateien. Die Bildauflösung und die Position der Bildlegenden müssen gegen die PLOS-Vorgaben geprüft werden.

Ein Profil ist für den Launch freigabefähig, sobald Zieljournal oder Konferenz, Artikeltyp, Phase und Paketversion eindeutig feststehen und der realistische Test samt Export und Layoutvergleich bestanden ist. Technisch kompilierbare Standardstile brauchen für eine solche Freigabe eine konkrete Zielzuordnung.

Der Launch-Check ist mit `npm run check:submission-release` ausführbar. Er vergleicht den veröffentlichten Katalog mit dem lokalen Paketbestand und einer Prüfliste. Die Prüfliste und der native Exporttestbericht können als erster und zweiter Dateipfad übergeben werden. Der Exporttestbericht muss zur aktuellen Exportimplementierung und Paketversion passen. Die Prüfliste erfasst je Vorlagen-ID das konkrete Ziel, Artikeltyp, Phase, die offizielle Anleitung, den Paket-Hash und die Ergebnisse für nativen PDF-Lauf, Upload-Dateien, Layoutvergleich und realistisches Manuskript. Anonyme Einreichungen benötigen den zusätzlichen Anonymisierungstest. Ein offener Eintrag führt zu einem Fehlerstatus.

Die nativen Exporttests für den installierten Originalkatalog starten mit `npm run test:submission-exports`. Optional lassen sich Vorlagen-IDs als Argumente übergeben. Die Tests verwenden synthetische Manuskripte und schreiben ihre Ergebnisse in einen temporären Ordner.
