# AGENTS — Startseite

- Arbeit an der **Landing/Startseite** nur unter `starting-page/`.
- Quelle: öffentliches Repo `MuluundTreviin1130/muluwrites` (4writing).
- Homepage bleibt in `src/components/four` und wird in `src/pages/Index.tsx` zusammengesetzt — getrennt von Auth/Admin.
- Der **Editor** lebt im Repo-Root; hier keine Editor-Dateien ändern.
- Keine Secrets, keine API-Keys, keine `.env` in diesem Ordner.
- Sichtbarer Hinweis in `index.html` und `README.md` muss bleiben: dies ist die Startseite, nicht der Editor.
- Funktionsverbindung: `/editor?from=start` und Desktop-Releases auf GitHub.
