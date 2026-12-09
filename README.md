# Manuskript-Editor

**Actual version:** Branch **`main`** in diesem Repository ist die einzige aktuelle Editor-Arbeitsbasis.

- Aktuelles GitHub-Repo: [`MuluundTreviin1130/Editor-new`](https://github.com/MuluundTreviin1130/Editor-new)
- Zielname (Rename): `manuscript-editor` → dann `https://github.com/MuluundTreviin1130/manuscript-editor`
- Die Startseite (4writing Landing) gehört in `starting-page` (eigenes Repo; Übergang: `MuluWrites-Startseite-Tour`).

## Für Mitarbeit / KI-Agenten

- Weiterentwicklung nur hier auf `main` — siehe `actual-version.md` und `AGENTS.md`.
- Branches wie `editor-roadmap-and-tex-fixes` und `codex/*` **nicht löschen**, aber **nicht** als Arbeitsbasis nutzen; sie sind Historie bzw. Nebenlinien.
- Kein Force-Push auf `main`.
- **Produkt** (Desktop + Web) liefert Verlagsvorlagen aus `latex-publisher-packages/` mit. Der Slim-Pfad `apps/editor-hosted` ist nur eine Größen-Preview für Grok Build, nicht die Produktauslieferung.

## Kurzstart

```bash
git clone https://github.com/MuluundTreviin1130/Editor-new.git
cd Editor-new
git checkout main
npm install
STANDALONE=1 APP_PORT=3000 node server.js
# App: http://127.0.0.1:3000
```

## Abnahme Paket B (externe Konten / Live-Modell)

```bash
# Server muss laufen
node scripts/accept-paket-b.mjs
# Ergebnis: scripts/paket-b-acceptance.json
# Hochschulzugang Browser vs API: scripts/campus-access-matrix.json
# Firebase 2-Konten Status: scripts/firebase-two-accounts-status.json
```

Live-Schritte (KI-Modell auf published App mit OPENAI, 2 Firebase-Konten, Uni-Login) brauchen echte Zugänge — Secrets nicht in den Chat, sondern in die Cursor-App-Secrets.
