# Cloud-Agent Prompt — Editor auf main als actual version

Ziel: eine klare actual version auf dem Default-Branch `main`, ohne Datenverlust und ohne Force-Push.

## Kontext / Absicht

Eine einzige gültige Version mit den aktuellen Änderungen der letzten Tage. Vermeiden, dass mehrere verschiedene Versionen existieren, wenn auf unterschiedlichen Systemen gearbeitet wird. `main` ist die einzige Editor-Arbeitsbasis.

## Verbindliche Regeln

- Kein `git push --force` und kein Force auf `main` / geschützte Branches.
- Keine Commits löschen, nichts von `editor-roadmap-and-tex-fixes` verwerfen.
- `main` soll den vollständigen aktuellen Stand enthalten: alles von `editor-roadmap-and-tex-fixes` (mindestens Tip `2209d3d` / Abnahmestand 9.12.2026) plus was auf `main` einzigartig ist (Reading-Marks/Docker-Commit `0e18271`), sauber gemerged.
- Default-Branch bleibt / wird `main`.

## Schritte A–E

### A — Editor auf main bringen

1. Repo klonen/checkouten, `git fetch --all`.
2. Divergence prüfen: `main` vs `editor-roadmap-and-tex-fixes`.
3. PR oder Merge-Commit: `editor-roadmap-and-tex-fixes` → `main`.
4. Konflikte so lösen, dass kein Feature von 8.–9.12. verloren geht (vollständigerer Stand behalten; Reading-Marks-Rules / Docker von `main` behalten).
5. Nach `main` mergen und verifizieren (TODO-Abnahmestand, Ribbon/Literature/PRISMA/Templates).
6. Marker anlegen/aktualisieren: `actual-version.md`, `AGENTS.md`, kurzes `README.md`-Update; committen + pushen.

### B — Repo umbenennen

`Editor-new` → `manuscript-editor`. URL `https://github.com/MuluundTreviin1130/manuscript-editor` prüfen. Marker/README anpassen.

### C — Startseite im selben Repo, klar abgrenzen

Ordner `starting-page/` auf `main` (Landing `index.html` + README/AGENTS). Sichtbar als Startseite kennzeichnen; keine Editor-Logik. Design-Tour `MuluWrites-Startseite-Tour` nur Referenz.

### D — Aufräumen

`editor-roadmap-and-tex-fixes` / `codex/*` nicht löschen; in README: nicht mehr Arbeitsbasis — nur `main`. Keine Secrets committen.

### E — Nachweis

URL `manuscript-editor` + SHA von `main`; Bestätigung 8.–9.12.-Arbeit; URL `starting-page` + Status; was ggf. blockiert war.
