# Manuskript-Editor – Worklog

Stand: 27.11.2026, 19:55. Dieses Protokoll reicht, um in einem neuen Chat nahtlos weiterzuarbeiten.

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
