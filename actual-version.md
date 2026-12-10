# Actual Version — Manuskript-Editor

**Dieses Repository auf Branch `main` ist die einzige aktuelle Arbeitsbasis („actual version“) des Editors.**

| | |
|---|---|
| Repository (aktuell) | `MuluundTreviin1130/Editor-new` |
| Zielname | `MuluundTreviin1130/manuscript-editor` |
| Default-Branch | `main` |
| Commit-Stand (Marker) | siehe `git rev-parse origin/main` |
| Rolle | Editor / Manuskript-Oberfläche (Desktop + Web) **und** Startseite unter `starting-page/` |
| Vorlagen im Produkt | `latex-publisher-packages/` — Pflicht im ausgelieferten Produkt (Docker/Desktop/Web) |
| Startseite | Ordner [`starting-page/`](starting-page/) — Landing, klar vom Editor-Root getrennt |
| Design-Referenz | `MuluWrites-Startseite-Tour` (kein Ersatz für `starting-page/`) |
| Nicht das Produkt | Slim-Preview `apps/editor-hosted` (nur Grok-Build-Größenlimit, ohne Vorlagenbaum) |
| Live-Preview | `https://manuscript-editor.apps.grok.bot` (privat) |

## Verbindliche Regeln

1. **Nur auf `main` weiterarbeiten.** Feature-Branches (`editor-roadmap-and-tex-fixes`, `codex/*`) sind Historie bzw. Experimente — nicht die Arbeitsbasis.
2. **Keine parallelen „Wahrheiten“.** Änderungen aus verschiedenen Systemen immer nach `main` mergen, damit alle dieselbe Version nutzen. Google AI Studio und andere Modelle lesen nur `main`.
3. **Kein Force-Push auf `main`.** Keine Commits löschen, um Divergenz zu „bereinigen“.
4. Die Startseite liegt unter **`starting-page/`** und muss als Landing erkennbar bleiben (Ribbon/README); Editor-Logik gehört nicht dorthin.
5. **Verlagsvorlagen gehören ins Produkt** (Desktop- und Web-Auslieferung). In reinen Dev-/Preview-Pfaden dürfen sie fehlen; aus `main`, Docker und Produkt-Builds nicht entfernen.

Stand der Zusammenführung (10.12.2026): `main` enthält den Abnahmestand inkl. nativer Verlags-PDFs, 4writing-Startseite, Cloud-Import (Nextcloud/Dropbox/OneDrive) beim neuen Projekt, Security-/Publish-Härtung und `starting-page/`.
