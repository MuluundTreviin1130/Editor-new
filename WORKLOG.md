# Manuskript-Editor – Worklog

## Übergabe am 9. Dezember 2026 (Multi-Platform, Startseite & Offline-Sync)

Auf Basis des abgeglichenen `main`-Standes (`089a94e`) wurden die getrennte Startseite (`starting-page/`), der Vorab-Anmeldefluss zum Editor (`/editor`), die Projektart-Auswahl für neue Projekte (9 Arbeitsarten inkl. Abschlussarbeit, Fachartikel, Literaturreview, Lehrveranstaltungsskript, Fachbuch/Lehrbuch, Förderantrag, Technischer Bericht, Seminararbeit/Exposé), die mobile 4-Tab-Touch-Oberfläche (`<= 768px`), PWA-Manifest + Service Worker + Icons, der Offline-Paket-Manager inkl. selektivem Offline-Pinning & 3-Wege-Sync-Konfliktschutz sowie die Electron- (Desktop inkl. Verlagsvorlagen & TinyTeX-Erkennung) und Capacitor-Konfigurationen (iOS/Android + GitHub Actions Workflows) umgesetzt und verifiziert (110/110 Tests + Live-Playwright-Browserprüfung).

## Übergabe am 9. Dezember 2026

Der aktuelle Zwischenstand ergänzt die Einleitungsprüfung um profilabhängige Fragen, prüft Übergänge von Forschungslücke zu Forschungsfrage und verankert KI-Tiefenbefunde nur bei eindeutigem Originalzitat und konkreter Prüffrage. Die Rollen- und Freigabeprüfung für PDF-Markierungen lief erfolgreich gegen den lokalen Firestore-Emulator. Der Browserlauf bleibt auf Geräten mit vorhandenem Chromium wiederholbar.

**Arbeitsbasis: Branch `main`** im Repository `MuluundTreviin1130/Editor-new` (actual version; Zielname `manuscript-editor`). Die Aufgaben und Abnahmekriterien stehen in [TODO.md](TODO.md). Feature-Branch `editor-roadmap-and-tex-fixes` ist Historie und liegt hinter `main`.

### Auf einem anderen Rechner einsteigen

Für einen neuen Checkout

~~~sh
git clone https://github.com/MuluundTreviin1130/Editor-new.git
cd Editor-new
git switch main
git log -3 --oneline
~~~

Für einen vorhandenen sauberen Checkout

~~~sh
git fetch origin
git switch main
git pull --ff-only origin main
~~~

Node 22 oder neuer. `npm ci` installiert die Projektabhängigkeiten. `npm start` startet den Editor. Die Konsole zeigt die Adresse an. Ein neues, leeres Testprojekt eignet sich für Schreib- und Importversuche. Die Vorgaben zur persönlichen Windows-/MiKTeX-Installation stehen im historischen Protokoll weiter unten.

### Implementierte Arbeitsabläufe und Einstiegspunkte

| Bereich | Einstieg in der App | Zuständiger Code |
| --- | --- | --- |
| Navigation und Projektleiste | Neun Reiter von Planen bis Einreichen. Prüfen, Feedback bearbeiten und Ansicht sind eigene Bereiche. | [Menü](manuscript_shell.mjs), [Gestaltung](manuscript_shell.css) |
| Schreiben und Planen | Planen → Material ordnen / Projektprofil. Prüfen → Stil überarbeiten zeigt Original, Vorschlag und mögliche Bedeutungsänderungen. | [Planung](manuscript_planning.mjs), [Textvergleich](manuscript_meaning.mjs) |
| Recherche und PDF-Lesen | Recherchieren → Literatur suchen / Leseliste. Lokale PDFs und private Anmerkungen liegen im jeweiligen Browser. | [Leseliste](manuscript_reading_list.mjs), [Suchdienste](server/services.js) |
| Systematisches Review | Suchtreffer bzw. Leseliste übernehmen, Screening und Evidenz bearbeiten, PRISMA und Bibliometrie öffnen. | [Review](manuscript_review_data.mjs) |
| Abbildungen | Einfügen → Graphical Abstract. Beschriften, verbinden und in Journalbreite exportieren oder ins Manuskript einsetzen. | [Grafikeditor](manuscript_graphics.mjs) |
| Wissenschaftliche Prüfung | Prüfen → Qualität & Konsistenz. Prüfliste, Einleitungsabsätze, Methodik, Belege und Zahlen. | [Manuskriptprüfung](server/manuscript_qa.js) |
| Eigene Vorlagen | Layout → Eigene Vorlagen. ZIP/TEX/CLS, DOCX/DOTX und PDF. Der Testdialog vergleicht Vorlage und Ausgabe. | [Importdialog](manuscript_layout_import.mjs), [Office/PDF](server/document_layouts.js), [LaTeX](server/templates.js) |

### Work-Log

| Stand | Änderungen und Prüfergebnisse |
| --- | --- |
| 0c0f951 | Aufgabenorientierte Navigation, Materialkarten, Projektprofile und Bedeutungsvergleich. Fehler beim lokalen Umschreiben und der Browserwahl für den PDF-Export korrigiert. |
| a0d2040 | Recherche-Reiter, Datenbankherkunft, PDF-Lesewerkzeuge und Bibliografiewarnungen. Im Browser den Reiterwechsel mit erhaltenem Suchbegriff geprüft. |
| 76673eb | Review, Evidenztabelle, PRISMA, Bibliometrie, Grafikeditor und Qualitätsprüfung ergänzt. 90 von 90 bestehenden Tests bestanden. Im Browser einen Treffer eingeschlossen, die PRISMA-Anzahl und die Länderkarte geprüft, eine Grafik als PDF exportiert und ins Manuskript eingesetzt. Geprüfte Breiten 1440 und 390 Pixel. Die Review-Browserprüfung verwendete einen festen Suchtreffer. |
| Vorlagen und Übergabe, 9. Dezember | Unter TeX Live 2026 durchliefen 42 Katalogvorlagen dasselbe Testdokument, 15 weitere Läufe verwendeten die MES-Testkopie. Alle 57 Läufe erzeugten ein lesbares PDF. Die 42 Referenzläufe prüften Gleichung, Tabelleninhalt, eingebettetes Bild, Beschriftung sowie zwei Bibliografieeinträge. Der REVTeX-Modus für das Journal of Rheology lädt den Stil aipauth4-2. Der aktuelle Stand enthält zusätzlich den mehrformatigen Vorlagenimport. |
| Paket A (Vorlagen-Nachladen, Benchmark, Ähnliche Arbeiten, Einleitung), 9. Dezember | 98 von 98 automatisierten Tests bestanden. Fehlende `.tex`/`.cls`/`.sty`/`.bst`/`.otf`-Dateien in Vorlagen-ZIPs werden vor dem Build gemeldet und im Dialog über `/svc/template-supplement` nachgeladen (im Browser gegen 5 fehlende Ressourcen getestet). Recherchebenchmark auf 6 Fächer × 4 Strategien ausgebaut (`scripts/literature-benchmark.json`): 6/6 DOIs auf Rang 1, 5/6 Titel auf Rang 1, Statistik-Fachbegriffe von Rang 33 auf Rang 1, Psychologie-Fachbegriffe und deutsche Synonyme auf Rang 4, 0 DOI-Dublettenverstöße. „Ähnliche Arbeiten & Belege beim Schreiben“ mit 3-Wege-Zitationsnetzwerk, Crossref-Ausweichpfad, Quellenvergleich (`/literature/explain-relation`) und belegten Antworten mit Passage + Seitenzahl (`/literature/grounded-answer`) umgesetzt und bei 1440 px / 768 px im Browser geprüft. Einleitungsprüfung (`auditIntroduction`) am echten MES-Manuskript abgenommen (0 Fehlalarme bei Fachartikel/Masterarbeit, Profilprüfung bei Literaturreview, Erkennung uneingelöster Beitragsankündigungen). |

Die [Ergebnisse je Vorlage](scripts/template-validation.json) enthalten Engine, Klasse, Bibliografiestil, Seitenzahl, geprüfte Inhalte und Warnungen. Zur Wiederholung mit nativen TeX-Engines, BibTeX bzw. Biber und Poppler

~~~sh
npm test
node scripts/check-publisher-templates.mjs ../vorlagen-test editing-qa-review/main.tex
node scripts/check-literature-search.mjs ../literatur-test.json
~~~

Für die browserbasierten PDF-Tests muss ein ausführbares Chromium vorhanden sein. Ein abweichender Installationspfad lässt sich über `CHROMIUM_PATH` setzen. Die TeX-Matrix schreibt PDFs und Logs in das angegebene Ausgabeverzeichnis. Die Live-Recherche verwendet öffentliche Literaturabfragen. Sie protokolliert Trefferposition und Status pro Dienst.

### Nachprüfung des Vorlagenimports

Bei der Abnahme fiel eine veraltete Testannahme auf. Sie erwartete weiterhin sieben offene Vorlagen. Der Katalog und der zugehörige Test verwenden jetzt die Ergebnisse der 42 Referenzläufe. Alle 94 automatisierten Tests bestanden. Vier gezielte Regressionstests decken verschachtelte LaTeX-Pakete, die XML-Beziehungen im Word-Export, PDF-Felder und exakte Textpositionen bei Zahlenbefunden ab. [Regressionstests](tests/roadmap.test.js)

Im Browser wurden der native Katalog-Test samt echtem PDF-Download, DOTX-Import und Word-Export mit Kopfzeile, ein ausgefülltes PDF-Formular und der gerenderte Vergleich eines statischen PDF-Hintergrunds getestet. Für diesen Lauf waren TeX Live, Chromium, Poppler und LibreOffice Writer verfügbar. Der Test legt ein eigenes temporäres Projektverzeichnis an.

~~~sh
node scripts/check-editor-workflows.mjs
node scripts/check-editor-workflows.mjs --layouts
~~~

### Wiedereinstieg und offene Abnahme

Paket A (Vorlagen-Vervollständigung, Recherchebenchmark, „Ähnliche Arbeiten & Belege“ und Einleitungsprüfung am MES-Manuskript) ist abgeschlossen und über `tests/roadmap.test.js` sowie Playwright-Browserläufe abgesichert:

1. **Vorlagenimport mit fehlenden Dateien:** `detectMissingTemplateResources()` und `POST /svc/template-supplement` melden fehlende `.tex`, `.cls`, `.sty`, `.bst` und `.otf`/`.ttf`-Ressourcen vor dem Build, blockieren den Build bis zur Vervollständigung und ordnen nachgeladene Dateien automatisch den erwarteten relativen Pfaden im Vorlagenordner zu.
2. **Recherchebenchmark (`scripts/literature-benchmark.json`):** 24 Anfragen über 6 Fächer (`Informationstheorie`, `Psychologie`, `Statistik`, `Biomedizin`, `Informatik / KI`, `Biotechnologie`) × 4 Strategien (`DOI`, `Titel`, `Fachbegriffe`, `Synonyme/DE`). Ergebnis: 6/6 DOIs auf Rang 1 (inkl. arXiv-DataCite-DOI), 5/6 exakte Titel auf Rang 1, 0 DOI-Dublettenverstöße. Engpass bei anonymem Dauerbetrieb bleibt das OpenAlex-/Semantic-Scholar-429-Limit (mit optionalem kostenlosem OpenAlex-API-Key behebbar); Crossref, Europe PMC, arXiv, DOAJ und HAL liefern auch bei OpenAlex-Limit stabile Treffer.
3. **Ähnliche Arbeiten & Belege beim Schreiben:** Einstieg über `Recherchieren → Ähnliche & Belege`, in jedem Suchtreffer sowie in der Leseliste. Lädt verwandte Arbeiten, Vorwärtszitationen und Referenzen (OpenAlex mit Crossref-Ausweichpfad), erklärt die Beziehung zweier Quellen (`/literature/explain-relation`) und erstellt belegte Antworten mit exaktem Zitat + Seitenangabe aus PDF-Markierungen/Notizen (`/literature/grounded-answer`) inkl. Direktübernahme (`\cite[S. X]{key}`).
4. **Einleitungsprüfung (`server/manuscript_qa.js`):** Am realen MES-Manuskript (`editing-qa-review/main.tex`) ohne Fehlalarme abgenommen (`Fachartikel`: 9/9, `Masterarbeit`: 10/10, `Literaturreview`: erkennt fehlenden Review-Suchrahmen); erkennt außerdem angekündigte, aber später nicht eingelöste Beiträge (`Sensitivitätsanalyse`, `Handlungsempfehlungen`, `Fallstudie`, `Experimentelle Validierung`, `Unsicherheitsanalyse`, `Robustheitsprüfung`).


### Paket B – Zwischenstand Abnahme (9. Dezember 2026, Cloud-Agent)

Arbeitsbasis: GitHub `main` in `MuluundTreviin1130/Editor-new` (actual version). App lokal gestartet (`STANDALONE=1 node server.js`): `/health` ok, Literatursuche liefert Treffer aus freien Quellen, `/api/qa/deep-review` liefert lokale Befunde ohne Modell.

| Check | Ergebnis |
| --- | --- |
| App / GitHub main | Lauffähig; Stack Cleanup → Slim → Security/Publish nach `main` |
| KI-Tiefenprüfung lokal | ok; UI zeigt Prüffrage, Bestätigen/Ausblenden, „Erneut prüfen“ |
| KI-Tiefenprüfung live | OPENAI an published App gebunden; Lauf auf Live-URL noch offen |
| Firestore Rules (lokal) | bestehendes Skript `scripts/check-reading-permissions.mjs` |
| 2 echte Konten Freigabe | blockiert — Status `scripts/firebase-two-accounts-status.json` |
| Hochschulzugang Browser vs API | Matrix finalisiert (`scripts/campus-access-matrix.json`); freie APIs ok; Live-Uni-Login + lizenzierte Keys offen |
| Harness | `scripts/accept-paket-b.mjs` |
| Security/Publish | Auth für KI-/Content-Routen; OAuth-Allowlist + Callback-Origin; Sync scrubt Secrets; Preview live |
| Startseite | Ordner `starting-page/` (Landing, klar vom Editor-Root getrennt) |
| Repo-Sauberkeit | `main` = sole actual; Sample-PDFs/AI-Studio-Dump aus Git entfernt; Slim-Publish `apps/editor-hosted` |

**Published Preview:** https://manuscript-editor.apps.grok.bot (privat). Weitere Provider-Secrets bewusst optional; Fallback lokal.

**Offen für Paket B (mit externen Konten / Live-Modellen):**

1. Projektfreigaben und PDF-Markierungen mit zwei echten angemeldeten Konten gegen Firebase Auth / Firestore prüfen (`scripts/firebase-two-accounts-status.json`).
2. Hochschulzugänge je Anbieter mit einem real lizenzierten Konto: Browser-Volltext je Verlag (Editor-Suche freier Anbieter ist verifiziert).
3. KI-Tiefenprüfung auf der published App mit gebundenem OPENAI ausführen (Zitat, Prüffrage, Bestätigen, Ausblenden, Erneut prüfen).
4. Manuelles Repo-Rename `Editor-new` → `manuscript-editor` in GitHub Settings.

## Historischer Arbeitsstand vom 27. November 2026


## Wo alles liegt

- Ordner: `C:\Users\Philipp Thunshirn\Documents\ChatGPT\PhD\tmp`
- Server: `latex_split.py` (Port 18763), liefert `latex_split.html`. HTML und `.mjs` werden bei jedem Seitenaufruf frisch gelesen. Python-Module brauchen einen Neustart.
- Start: im Ordner `tmp` ausführen
  `& "C:\Users\Philipp Thunshirn\AppData\Local\Programs\Python\Python312\python.exe" -B -u latex_split.py`
  Vorher den alten Prozess auf Port 18763 beenden. Nicht `Start-Process -WindowStyle Hidden`.
- Zweiter Prozess auf 18762 (`live_latex_preview.py`) baut das PDF des Vienna-Standardprojekts.
- Adresse: `http://127.0.0.1:18763/?ansicht=manuskript&mode=word`
- Syntaxprüfung JS: `C:\Users\Philipp Thunshirn\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe --check datei.mjs`
- Syntaxprüfung Python: `python -m py_compile datei.py`

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `latex_split.html` | Seite, Dialoge, Hauptskript |
| `manuscript_shell.mjs` | NEU: Oberfläche (Reiter, Seitenleiste, Statuszeile, Suche, Kontextwerkzeuge) |
| `manuscript_shared.mjs` | Word-Ansicht: Zeichnen der Blöcke, Tippen, Tabellen, Listen, Formeln |
| `manuscript_word_tools.mjs` | Werkzeuge der Word-Ansicht (Bild, Tabelle, Formel, Format) |
| `manuscript_comments.mjs` | Kommentare |
| `manuscript_authoring.mjs` | Zotero, Stil, Übersetzen |
| `manuscript_projects.py` | Projekte, Layout für Word-Ansicht, PDF-Build, Team |
| `manuscript_integrations.py` | GitHub, Zotero |
| `manuscript_language.py` | KI-Modelle, Übersetzer |
| `manuscript_templates.py` | Layoutvorschau je Zeitschriftenklasse |
| `manuscript_thesaurus.py` | Thesaurus (WordNet lokal) |
| `manuscript_services.py` | NEU: Zeitschriften, Einrichtungen, ORCID, Autorenliste, Cloud-Ordner, Online-Thesaurus |

## Testen ohne das echte Paper

- Versteckte Kopie: `tmp\editing-qa-review\main.tex`, Projekt-Schlüssel `bf2d932438bc2f3d669482ff`.
  Adresse: `http://127.0.0.1:18763/?ansicht=manuskript&doc=bf2d932438bc2f3d669482ff&mode=word`
- Kopie zurücksetzen: `python -B review_fixture.py` im Ordner `tmp`. Danach im Browser die Entwürfe der Kopie aus localStorage löschen (Schlüssel enthalten `editing-qa-review`).
- Das echte `main.tex` (Vienna-Paper) nie für Tests verwenden.

## Regeln

- Antworten auf Deutsch.
- Jede Funktion, die LaTeX zurückschreibt, darf nur die betroffene Stelle ändern. Was der Editor nicht versteht, bleibt wörtlich stehen.
- Rundlauftest: öffnen, unverändert übernehmen, Quelltext muss gleich sein.
- Keine API-Schlüssel sind gesetzt. Codex-Kontingent ist bis 1.12.2026 11:51 aufgebraucht.
- Keine TeX-Pakete ohne Rückfrage installieren. Dazu gehört: `kpsewhich.exe` von MiKTeX NIE zum Nachschlagen verwenden. Bei eingeschalteter automatischer Installation (hier `[MPM]AutoInstall=1`) lädt und installiert schon die bloße Frage nach einer fehlenden Datei das Paket. Ob eine Klasse da ist, prüft `services.kpsewhich()` nur noch im Dateisystem. PDF-Läufe laufen immer mit `-disable-installer`.

## Vorfall 27.11.2026: Pakete ohne Rückfrage installiert

Trotz der Vorgabe „keine TeX-Pakete still installieren“ sind heute über `kpsewhich`-Abfragen des Assistenten Pakete installiert worden (Beleg: `%LOCALAPPDATA%\MiKTeX\miktex\log\kpsewhich.log`):

| Uhrzeit | Paket | Auslöser |
| --- | --- | --- |
| 14:20 | `revtex`, `acmart`, `amscls` | Abfrage nach `revtex4-2.cls`, `acmart.cls`, `amsart.cls` |
| 20:09 | `orcidlink` | Abfrage nach `orcidlink.sty` |
| 20:31 | `textcase`, `xstring` | Aufruf von `/svc/templates` (Vorlagenliste fragte nach `textcase.sty`, `xstring.sty`) |

Ursache behoben (siehe Regel oben, geprüft mit `texfiles_probe.py`: Protokoll bleibt unberührt). Die Pakete sind klein und stehen noch auf dem Rechner. Entfernen, falls gewünscht: MiKTeX Console › Pakete, oder `miktex packages remove <name>`. Entscheidung liegt bei Philipp; nichts wurde von selbst wieder entfernt.

## Befunde der Prüfung vom 27.11. (vor dem Umbau)

Siehe Prüfbericht-Canvas `manuskript-editor-pruefbericht.canvas.tsx`. Kurz:
Tabellenwerkzeuge, Titelblatt, Formelausrichtung und Listen zerstörten LaTeX. Liste per „-“, „Danach weiter“, Kommentarblasen, Suche, Abkürzungserkennung, Thesaurus, Zeitschriftensuche und ORCID funktionierten nicht wie gedacht.

## Stand des Umbaus

### Erledigt und mit Node getestet (`node test_latexsource.mjs`, alle Prüfungen grün)

- `manuscript_latexsource.mjs`: verlustfreie Bausteine. Tabelle (Zelle, Zeile, Spalte, Linie, Ausrichtung, Beschriftung), Formelausrichtung, Listen (Enter, leeres Element, Rücktaste, Listenzeichen), Titelblatt (`readFront`, `writeFront`), Abkürzungen (`findAbbreviations`, Verfahren nach Schwartz und Hearst).
- Rundlauf an den 6 Tabellen der Testkopie: unverändert übernehmen ergibt denselben Quelltext. Zitate und Formeln bleiben bei Zeile, Spalte, Linie, Ausrichtung erhalten.
- Titelblatt: unverändert übernehmen ist identisch. Geteilte Einrichtung bleibt geteilt. `José` wird lesbar gezeigt, im Quelltext bleibt `Jos\'{e}`. ORCID wird als `\orcidlink{}` geschrieben (Paket ist installiert).

### Eingebaut, im Browser noch zu prüfen

- `manuscript_shared.mjs`: Tabelleneditor neu (arbeitet auf dem LaTeX), Linien per Klick, Formelausrichtung über `flalign`, Listen als echte Zeilen (`kind: item`), „- “, „* “, „-> “, „1. “, „a) “ startet eine Liste, Enter auf Tabelle/Bild/Formel legt darunter einen Absatz an.
- `manuscript_projection.py` `expand_lists`, Aufruf in `manuscript_projects.py` `layout()`.
- Toter Code, später entfernen: `legacyTableEditor`, `tableToLatex`, die zwei mit `if(false&&…)` abgeschalteten Listeneditoren in `draw()`.

### Server

- `manuscript_services.py` und Routen `/svc/...` in `latex_split.py` (GET: journals, institutions, orcid, people, synonyms, cloud, templates, review. POST mit Kopfzeile `X-Editor-Action: svc`: people, sync, sync-now, pick-folder, template-pick, template-import, template-apply, template-reset, key, review).
- Geprüft: „Applied En“ findet Applied Energy. „TU Wien“ findet TU Wien, Vienna, Austria. ORCID liefert eine Liste. Synonyme: robust → strong, sturdy, hardy. annual → yearly. Deutsch über OpenThesaurus. OneDrive-Ordner wird erkannt.
- Zotero: Ursache gefunden. Die Suche dauert bei dieser Bibliothek 5 bis 6 Sekunden, der Editor brach nach 3 Sekunden ab und meldete „nicht erreichbar“. Zeitlimit jetzt 30 Sekunden. PDF wird über den Dateipfad geholt.
- KI: neue Wege in `manuscript_language.py`: `ollama` (lokal, kostenlos), `gemini` und `groq` (kostenlose Stufe mit eigenem Schlüssel), `cursor` (Cursor-API-Schlüssel und Paket `cursor-sdk`). Schlüssel liegen in `manuscript_keys.json`. Ohne Schlüssel nicht getestet.
- Vorlagen: `import_template` (Ordner, zip, cls, tex), `apply_template` mit Sicherung in `manuscript_projects/<key>/template-backup.tex`.

### Offen (Reihenfolge)

1. `manuscript_shell.mjs` und `manuscript_shell.css`: Reiter, Seitenleiste rechts, Statuszeile, Suche.
2. Titelblatt-Dialog und Abkürzungsdialog auf die neuen Bausteine umstellen.
3. Server neu starten, alles an der Testkopie im Browser prüfen, auch mit echter Maus und Tastatur.
4. GitHub-Anmeldung ausprobieren.
5. LaTeX-Ansicht auf CodeMirror 6 umstellen (noch nicht begonnen).
