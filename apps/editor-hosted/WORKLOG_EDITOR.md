# Manuskript-Editor Worklog

Stand: 29.11.2026, mittags. Weiterentwicklung der Oberfläche, **nicht** am echten Vienna-Paper schreiben.

## 2026-11-29 mittags — Acht-Punkte-Check auf der Testkopie

Browser-Durchklick auf `?doc=bf2d932438bc2f3d669482ff&mode=word`. Echtes Vienna-`main.tex` und Surrogat-Training unberührt. Testkopie danach wieder im Ausgangszustand.

### Prüfpunkte

1. **Beschriftungen:** ok — `Figure N:` / `Table N:`, Tabelle oben, Abbildung unten, Objektleiste mit Beschriftungsposition.
2. **Bild hochladen:** ok — Ordner `Figures\Word`, acht Einträge „im Text“, „Nur hochladen“, GitHub-Umschalten ohne Absturz.
3. **Team:** ok — lesbar, leeres Gespräch.
4. **Inhaltsverzeichnis:** ok — Nummern 1 / 1.1 / ohne Nr. für `\section*`; ↑↓ verschiebt den Abschnitt im Quelltext und zurück.
5. **Prüfung:** ok — Karten mit Übernehmen/Ignorieren/Zeigen ohne LanguageTool-Vordergrund; Rechtsklick „Satz überarbeiten“ legt eine Karte in denselben Kasten.
6. **Literatur suchen:** ok — echte OpenAlex-Treffer; Scopus-Feld ohne Schlüssel sichtbar.
7. **PDF:** ok — Ansicht hat „PDF erstellen“ und „PDF-Protokoll“; Status „PDF: aktuell“ bzw. „wird erstellt“.
8. **Kommentar:** ok nach Fix — genau eine Sprechblase.

### Fixes

- **Speichern während PDF-Build:** `pdflatex` arbeitete bisher auf der Live-`main.tex` und sperrte sie unter Windows (`Windows verweigert das Schreiben`). Compile läuft jetzt auf einer Kopie im Build-Ordner (`manuscript_projects.py`). Zusätzlich längere `PermissionError`-Retries in `manuscript_storage.py`.
- **Word-Kommentare:** `getAnchor` in `latex_split.html` nahm in der Word-Ansicht die LaTeX-Textarea-Auswahl. Jetzt die Word-Markierung / `shared.currentSelection`, mit `source_text` für die Randblase.
- **Abbildungsbeschriftung:** `figcaption` hängt am `<figure>`-Element (`manuscript_shared.mjs`).
- **TOC-Dialog:** `paint()` läuft nach dem Verschieben auch dann (`manuscript_shell.mjs`).

Server auf Port 18763 nach den Python-Änderungen neu gestartet.

## 28.11. abends — Bilder, Chat, Team, Verzeichnis, Stil, Beschriftung

- **Bilder:** Einfügen › „Bild hochladen“. Der Dialog öffnet sich auch ohne Cursorstelle. Zuerst die Dateiauswahl (ein oder mehrere PNG/JPEG) und „Nur hochladen“. Danach Ordner oder Repository. Der Dialog ist vorher abgestürzt, weil ein nicht eingehängtes GitHub-Feld gelesen wurde.
- **KI:** Rechte Leiste › KI. Blasen wie im Chat, die letzten Runden gehen mit. Titel und Abstract gehen als Kontext mit. Schlüsselzeile nur, wenn das gewählte Modell einen braucht.
- **Ollama** ist das lokale llama3.2:1b über Ollama auf diesem PC, ohne Schlüssel. Es ist kein trainiertes Paper-Modell. Ein eigenes Sprachmodell trainieren lohnt hier nicht.
- **Team:** Rechte Leiste › Team. Nachrichten liegen in `<manuskript>.review.json` unter `talk`. Wer denselben Ordner öffnet, sieht sie.
- **Inhaltsverzeichnis:** Im Verzeichnis „Einrichten“, oder Einfügen › Inhaltsverzeichnis, wenn schon eines da ist. Tiefe, Haken pro Überschrift, Umbenennen, Hoch/Runter verschiebt den Abschnitt.
- **Stil:** Karten mit Übernehmen / Ignorieren / Zeigen, mehr Füllfloskeln. „Stelle prüfen“ schickt die Markierung an das gewählte Modell. LanguageTool optional, nur lokal Port 8081, Haken in der Prüfung.
- **Beschriftung:** Unter Abbildung und Tabelle ein Feld „Beschriftung hier eintippen“. Schreibt `\caption` zurück.

## Sofort öffnen

- Editor: http://127.0.0.1:18763/?ansicht=manuskript&mode=word
- Testkopie (versteckt in der Leiste): `tmp\editing-qa-review\main.tex` Key `bf2d932438bc2f3d669482ff`
- Worklog: diese Datei
- Prüfbericht-Canvas: `canvases\manuskript-editor-pruefbericht.canvas.tsx`

## Was schon steht (Disk + laufender Server)

### Oberfläche (Shell)
- `manuscript_shell.mjs` + `manuscript_shell.css` + `manuscript_shell_dialogs.mjs`
- Reiter: Datei | Start | Einfügen | Referenzen | Überprüfen | Layout | Ansicht
- Rechts: Seitenleiste Kommentare / Änderungen / Schreibprüfung / KI-Chat
- Suche mit Treffer-Zähler (Strg+F), Zoom, Nur-Text / Text+PDF / Nur-PDF
- Statuszeile: PDF, Wörter, Sprache, Zitierstil, Vorlage, Cloud, GitHub
- Im Browser verifiziert: `body.shell`, alle 7 Reiter, Seitenleiste, Find-Bar

### Inhaltssichere LaTeX-Routinen
- `manuscript_latexsource.mjs` + Unit-Test `test_latexsource.mjs` → **all passed**
- Tabellen: Alignment/Zellen behalten Zitate und Formeln
- Titelblatt: unverändertes Übernehmen ist byte-identisch; José wird dekodiert; gemeinsame Affiliations bleiben
- Formeln: left/right/center über flalign/equation, Körper bleibt
- Listen: Split/Exit/Join/Restyle in Unit-Tests grün

### Browser-Checks (Testkopie)
- Titelblatt unverändert übernehmen: OK
- Tabelle „Links“: 8/8 Zitate behalten: OK
- Formel Rechts/Links: Math bleibt sichtbar: OK
- Liste per „- Text“: Quelltext bekommt itemize: OK (teilweise)
- **Listen-Writeback:** Nach Enter entscheidet die Schreibmarke, nicht die vorige Zeile. Leere Listenzeilen werden nicht als `\mbox{}` gespeichert, Zitate in bestehenden Punkten bleiben über `readRow` erhalten. Layout-Umstellung ieee/lncs/ams/article auf der Testkopie: jeweils 57 von 57 `\cite` bleiben. Ollama-Installation läuft (winget, Ollama 0.40.18).

### Integrationen
- Zotero: API antwortet (`/zotero?q=…` liefert Treffer). Prozess läuft.
- Zeitschriften: OpenAlex/Crossref, „Applied Energy“ kommt zuerst
- Institutionen: ROR, „Technikum Wien“ gefunden
- ORCID: Suche nach „Thunshirn“ findet Philipp Thunshirn; „Philipp Groiss“ oft leer (kein Treffer in der öffentlichen API). Dialog lässt auswählen.
- Autoren-Autofill: `manuscript_people.json` über `/svc/people`
- Cloud-Ordner / Sync: `manuscript_services.py` + Dialog „Cloud-Abgleich“
- Layout-Vorlagen: Installiert ieee, lncs, ams, aps, acm, article, twocolumn. Apply/Import-Dialoge existieren.
- GitHub: Login gestartet. Einmalcode war `21A4-23DE` → https://github.com/login/device  
  **Noch nicht abgeschlossen** (`gh auth status` = not logged in). Code kann abgelaufen sein → in Datei → GitHub verbinden erneut klicken.

## KI / Cursor (ehrlich)

- Cursor gibt dem Editor **keine** Model-API.
- Codex CLI: Kontingent bis 1.12.2026 11:51 aufgebraucht.
- Kostenlose Optionen bereits in `/authoring/capabilities`:
  - **Ollama** (lokal, kostenlos, ohne Konto)
  - **Gemini** (kostenloser Key von aistudio.google.com)
  - **Groq** (kostenloser Key)
- ChatGPT „gratis“ über chatgpt.com: **keine** offizielle API. Braucht `OPENAI_API_KEY` (kostenpflichtig ab Nutzung). Im KI-Chat der Seitenleiste kann man Keys eintragen (`/svc/key`).

## Noch zu tun (Priorität)

1. **Listen-Writeback** leerer Items final im Browser bestätigen (acceptRow-Fix in `manuscript_shared.mjs`).
2. **Echte Tastatur/Maus** im Cursor-Browser oder lokal: Enter, `- `, Liste, Titelblatt, Tabelle.
3. **GitHub** Anmeldung zu Ende führen (Code im Dialog).
4. **Layout „Übernehmen“** einmal auf der Testkopie (ieee) und PDF prüfen; fehlende sty für APS/ACM soft melden.
5. **Abkürzungs-Dialog** + Description-Liste im Word (falsche Langformen nur in Testkopie korrigieren; echtes `main.tex` Zeilen 86–94 nur auf Wunsch).
6. **Änderungen Annehmen/Ablehnen** in der Seitenleiste verdrahten (`tex.textChanges` ist getestet).
7. **Export / Cloud-Sync** einmal mit lokalem Ordner durchklicken.
8. Optional: CodeMirror für LaTeX-Ansicht.

## 2026-11-27 abends — Perplexity, Slack, Aufgaben, Leisten

- **Perplexity:** Reiter Referenzen › „Quelle suchen“. Markierten Satz in den KI-Chat schicken, Modell Perplexity, Auftrag `sources` (nur wirklich gefundene Quellen, Titel und URL). Ohne Schlüssel Hinweis und Schlüsselfeld im Chat. Schlüssel von perplexity.ai/settings/api.
- **Slack:** PDF-Fehler wird nicht gemeldet. Kommentare nur über „An Slack“. Neue Aufgabe und erledigte Aufgabe gehen an Slack, sobald ein Webhook liegt. Ohne Webhook bleibt es still.
- **Lokales Modell:** Rechte Leiste › KI. Beim ersten Öffnen wird Ollama gewählt, wenn es bereit ist. Frage eintippen, Eingabe sendet, Umschalt+Eingabe neue Zeile.
- **Aufgaben:** Rechte Leiste › Aufgaben. Liegt in `<manuskript>.review.json` unter `tasks`, zusammen mit Kommentaren und Änderungen. Offene Zahl als Badge.
- **Design:** Linke Projektleiste und die Reiter der rechten Leiste dunkelgrün, aktiver Reiter mit goldener Kante, Symbolleiste als helle Karten auf einem Band.

## 2026-11-28 abends — Beschriftungen, Team, Verzeichnis, Prüfung, Literatur, PDF, Word

- **Bilder:** Dialog Einfügen › „Bild hochladen“ nennt den Ordner `Figures/Word` neben der TeX-Datei und listet Bilder aus dem Ordner und Bilder, die schon im Text stehen (`im Text`). Nur hochladen und Mehrfachauswahl bleiben. Testkopie: `...\editing-qa-review\Figures\Word`. Ein normales Manuskript: `<Ordner der tex>\Figures\Word`.
- **Beschriftungen:** Sichtbar „Figure N:“ bzw. „Table N:“ plus Text, direkt anklickbar, volle Breite, Umbruch. Tabelle darüber, Abbildung darunter. Gleitumgebung und Beschriftung oben/unten in der vorhandenen Objektleiste. `\caption` wird zurückgeschrieben; Backslashes in der Beschriftung bleiben.
- **Team:** Die sechs Reiter umbrechen in der 370-px-Leiste. Gespräch bleibt in `.review.json` unter `talk`.
- **Verzeichnis:** Nummern 1, 1.1, 1.1.1; `\section*` ohne Nummer. Pfeile im Word-Verzeichnis verschieben den Abschnitt und wieder zurück.
- **Prüfung:** LanguageTool-Haken und der Erklärungstext sind aus dem Vordergrund. Karten kommen von Harper und den Stilregeln, LanguageTool nur still, wenn 127.0.0.1:8081 antwortet. Rechtsklick: „Satz überarbeiten“, „Absatz überarbeiten“, „Mit dem gewählten Modell fragen“.
- **Kommentare:** Eine Sprechblase am Rand nur, wenn ein Kommentar da ist. Klick öffnet ihn in der Leiste.
- **Literatur:** Referenzen › „Literatur suchen“ neben „Quelle suchen“. OpenAlex und Crossref ohne Schlüssel, Scopus nur mit Schlüssel `scopus`. „In Zotero“ über den bestehenden Save.
- **PDF:** Ansicht › „PDF erstellen“ und „PDF-Protokoll“. Die Statuszeile bleibt. Über einem Rohlog steht eine deutsche Zeile.
- **429:** Chat und Satz überarbeiten sagen „Das Kontingent dieses Modells ist aufgebraucht.“ und hängen den gekürzten Diensttext an, ohne den Schlüssel.
- **Word:** Export der Testkopie schreibt Zitate als Zahl oder Autor-Jahr, Captions mit Figure/Table und Nummer, Überschriften als Word-Überschriften, Formeln als OMML (`oMath`).
- **Nicht angefasst:** echtes Vienna-`main.tex`, Surrogat-Training, `STOP.request`.

## Start / Restart

```powershell
# cwd = Documents\ChatGPT\PhD\tmp
Get-NetTCPConnection -LocalPort 18763 -State Listen | % { Stop-Process -Id $_.OwningProcess -Force }
& "C:\Users\Philipp Thunshirn\AppData\Local\Programs\Python\Python312\python.exe" -B -u latex_split.py
```

Syntax:

```powershell
python -m py_compile latex_split.py manuscript_*.py
& "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" --check manuscript_shared.mjs
& "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" test_latexsource.mjs
```

Testkopie neu:

```powershell
python -B review_fixture.py
# dann Browser: ?doc=bf2d932438bc2f3d669482ff&mode=word
# localStorage-Keys mit editing-qa-review / bf2d932 vorher löschen
```

## Regeln

- Keine Testedits in das echte Vienna `main.tex`.
- HTML/JS: Reload reicht. Python-Module: Prozess neu starten.
- Nicht `Start-Process -WindowStyle Hidden` für den Editor.
- Team-Link bleibt lokal (127.0.0.1).
