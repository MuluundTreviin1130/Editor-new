# Startseite (Landing) — 4writing

**Dies ist die Marketing-/Einstiegs-Startseite**, nicht der Manuskript-Editor.

| | |
|---|---|
| Ordner | `starting-page/` in diesem Repo auf Branch `main` |
| Einstieg | [`index.html`](index.html) |
| Editor | Repo-Root (`latex_split.html`, `server.js`, …) — getrennt von diesem Ordner |
| Design-Referenz | privates Tour-Repo `MuluWrites-Startseite-Tour` (nur Inspiration; Quelle der Wahrheit für die ausgelieferte Startseite ist dieser Ordner) |

## Abgrenzung

- Keine Editor-Logik, keine LaTeX-/KI-Routen, keine `server/`-Imports hier.
- Änderungen an der App gehören **nicht** hierher, sondern in den Editor-Root.
- Der Slim-Publish-Baum `apps/editor-hosted` ist der Editor-Preview und enthält die Startseite nicht als Produkt-Landing.

## Lokal ansehen

Statisch öffnen oder kurz ausliefern:

```bash
python3 -m http.server 4173 --bind 127.0.0.1 --directory starting-page
# http://127.0.0.1:4173/
```
