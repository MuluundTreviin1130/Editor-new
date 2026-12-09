# Manuskript-Editor

**Actual version:** Branch **`main`** in diesem Repository ist die einzige aktuelle Editor-Arbeitsbasis.

- Aktuelles GitHub-Repo: [`MuluundTreviin1130/Editor-new`](https://github.com/MuluundTreviin1130/Editor-new)
- Zielname (Rename): `manuscript-editor` → dann `https://github.com/MuluundTreviin1130/manuscript-editor`
- **Startseite (4writing Landing):** Ordner [`starting-page/`](starting-page/) — klar vom Editor-Root getrennt (siehe Ribbon in `starting-page/index.html`). Design-Tour nur Referenz: `MuluWrites-Startseite-Tour`.
- Live-Preview (privat): https://manuscript-editor.apps.grok.bot

## Für Mitarbeit / KI-Agenten

- Weiterentwicklung nur hier auf `main` — siehe `actual-version.md` und `AGENTS.md`.
- Branches wie `editor-roadmap-and-tex-fixes` und `codex/*` **nicht löschen**, aber **nicht** als Arbeitsbasis nutzen; sie sind Historie bzw. Nebenlinien.
- Kein Force-Push auf `main`.
- **Produkt** (Desktop + Web) liefert Verlagsvorlagen aus `latex-publisher-packages/` mit. Der Slim-Pfad `apps/editor-hosted` ist nur eine Größen-Preview für Grok Build, nicht die Produktauslieferung.
- Landing-Änderungen nur unter `starting-page/`; Editor-Änderungen nur im Repo-Root / `server/` / `manuscript_*.mjs`.

## Kurzstart

```bash
git clone https://github.com/MuluundTreviin1130/Editor-new.git
cd Editor-new
git checkout main
npm install
STANDALONE=1 APP_PORT=3000 node server.js
# Editor: http://127.0.0.1:3000
# Startseite (statisch): python3 -m http.server 4173 --bind 127.0.0.1 --directory starting-page
```

## Abnahme Paket B (externe Konten / Live-Modell)

```bash
# Server muss laufen
node scripts/accept-paket-b.mjs
# Ergebnis: scripts/paket-b-acceptance.json
# Hochschulzugang Browser vs API: scripts/campus-access-matrix.json
# Firebase 2-Konten Status: scripts/firebase-two-accounts-status.json
```

Live-Schritte (KI-Tiefenprüfung auf published App mit OPENAI, 2 Firebase-Konten, Uni-Login) brauchen echte Zugänge — Secrets nicht in den Chat, sondern in die Cursor-App-Secrets. OPENAI ist an die published App gebunden; weitere Keys optional später.
