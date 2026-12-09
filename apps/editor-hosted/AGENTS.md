# AGENTS — Manuskript-Editor

## Wo arbeiten

- **Editor-Arbeit ausschließlich in diesem Repo** auf Branch **`main`**.
- Dieses Repo ist die **actual version** des Editors (`actual-version.md`).
- Aktueller GitHub-Name: `Editor-new` (Ziel-Rename: `manuscript-editor`; Agent-API liefert 403 — Rename manuell in GitHub Settings).
- Die **Startseite / Landing (4writing)** ist ein **separates Repo**: Zielname `starting-page`. Vorläufig existiert Design-Tour unter `MuluWrites-Startseite-Tour`. Dort keine Editor-Logik; hier keine Landing-Page pflegen.

## Produkt vs. Entwicklungs-Hilfen

- **Produkt** (Desktop-App und Web-App): voller Funktionsumfang inkl. **Verlagsvorlagen** in `latex-publisher-packages/` (Docker-Image prüft `SHA256SUMS`). Vorlagen gehören ins ausgelieferte Produkt.
- **Entwicklung**: Vorlagen müssen nicht in jedem lokalen/Preview-Pfad mitlaufen (z. B. schlanker Grok-Build-Baum), dürfen aber **nie** aus dem Produkt-Checkout/`main`/Docker entfernt werden.
- `apps/editor-hosted` / `scripts/sync-editor-hosted.mjs` = nur Größen-Preview für Grok Build (built-in PDF), **kein** Produkt-Ersatz.

## Nicht tun

- Nicht auf `editor-roadmap-and-tex-fixes` oder `codex/*` als Arbeitsbasis aufsetzen.
- Keine zweite Editor-Kopie in einem anderen Repo als „aktuelle Version“ führen.
- Kein `git push --force` auf `main` / geschützte Branches.
- Keine Secrets committen.
- Verlagsvorlagen nicht aus dem Produktpfad streichen.

## Bei Unklarheit

Wenn mehrere Stände existieren: `main` in diesem Repo ist maßgeblich. Andere Branches nur mergen, nicht ersetzen.
