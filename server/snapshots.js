import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { projectMetaDir } from './projects.js';

const MAX_SNAPSHOTS = 30;

function snapshotsFile(sourcePath) {
  return path.join(projectMetaDir(sourcePath), 'snapshots.json');
}

function countWords(text) {
  const clean = String(text || '')
    .replace(/%[^\n]*/g, ' ')
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/[{}[\]$\\]/g, ' ');
  return clean.split(/\s+/).filter((w) => /[A-Za-zÄÖÜäöüß0-9]/.test(w)).length;
}

function readSnapshotsRaw(sourcePath) {
  try {
    const file = snapshotsFile(sourcePath);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore corrupt
  }
  return [];
}

function writeSnapshotsRaw(sourcePath, list) {
  const file = snapshotsFile(sourcePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(list.slice(0, MAX_SNAPSHOTS), null, 2), 'utf8');
}

export function listSnapshots(sourcePath) {
  return readSnapshotsRaw(sourcePath).map(({ text, ...meta }) => ({
    ...meta,
    preview: String(text || '').slice(0, 160),
  }));
}

export function getSnapshotById(sourcePath, snapshotId) {
  return readSnapshotsRaw(sourcePath).find((s) => s.id === String(snapshotId || '')) || null;
}

export function createSnapshot(sourcePath, text, { label = '', reason = 'auto' } = {}) {
  const content = String(text || '');
  const hash = crypto.createHash('sha1').update(content).digest('hex').slice(0, 12);
  const list = readSnapshotsRaw(sourcePath);
  if (list[0] && list[0].hash === hash && reason === 'auto') {
    return { created: false, snapshot: { ...list[0], text: undefined } };
  }
  const entry = {
    id: `snap-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    createdAt: new Date().toISOString(),
    reason: String(reason || 'auto').slice(0, 32),
    label: String(label || (reason === 'manual' ? 'Manueller Snapshot' : reason === 'template' ? 'Vor Vorlagenwechsel' : 'Automatischer Stand')).slice(0, 80),
    words: countWords(content),
    chars: content.length,
    hash,
    text: content,
  };
  list.unshift(entry);
  writeSnapshotsRaw(sourcePath, list);
  return { created: true, snapshot: { ...entry, text: undefined } };
}

export function deleteSnapshot(sourcePath, snapshotId) {
  const list = readSnapshotsRaw(sourcePath).filter((s) => s.id !== String(snapshotId || ''));
  writeSnapshotsRaw(sourcePath, list);
  return { ok: true, count: list.length };
}

function cleanReadableCaption(raw = '') {
  return String(raw || '')
    .replace(/\\(?:textbf|textit|emph|texttt|textrm|mathrm|text)\{([^{}]*)\}/g, '$1')
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function runPreFlightCheck(sourceText, bibKeys = [], figureFiles = []) {
  const src = String(sourceText || '');
  const knownBib = new Set((Array.isArray(bibKeys) ? bibKeys : []).map((k) => String(k || '').trim()));
  const knownFigs = new Set((Array.isArray(figureFiles) ? figureFiles : []).map((f) => String(f || '').trim()));
  const issues = [];

  // 1. Missing citation keys
  const citeRe = /\\(?:[a-zA-Z]*cite[a-zA-Z]*)\*?(?:\[[^\]]*\])*\{([^{}]+)\}/g;
  const seenMissingCite = new Set();
  let m;
  while ((m = citeRe.exec(src))) {
    const keys = m[1].split(',').map((k) => k.trim()).filter(Boolean);
    for (const key of keys) {
      if (knownBib.size > 0 && !knownBib.has(key) && !seenMissingCite.has(key)) {
        seenMissingCite.add(key);
        issues.push({
          id: `cite-${key}`,
          severity: 'error',
          category: 'Zitate',
          title: `Fehlender Literatur-Eintrag: „${key}“`,
          detail: 'Dieser Zitationsschlüssel fehlt in der Literaturdatenbank (.bib) und erscheint im PDF als [?].',
          offset: m.index,
          endOffset: m.index + m[0].length,
          excerpt: key,
          searchToken: m[0],
        });
      }
    }
  }

  // 2. Collect all \label{...} and verify \ref / \eqref / \autoref / \cref
  const labels = new Map();
  const labelRe = /\\label\{([^{}]+)\}/g;
  while ((m = labelRe.exec(src))) {
    const key = m[1].trim();
    if (key) labels.set(key, m.index);
  }
  const refRe = /\\(?:eq|auto|page|c|C)?ref\*?\{([^{}]+)\}/g;
  const referencedLabels = new Set();
  const seenBrokenRef = new Set();
  while ((m = refRe.exec(src))) {
    const keys = m[1].split(',').map((k) => k.trim()).filter(Boolean);
    for (const key of keys) {
      referencedLabels.add(key);
      if (!labels.has(key) && !seenBrokenRef.has(key)) {
        seenBrokenRef.add(key);
        issues.push({
          id: `ref-${key}`,
          severity: 'error',
          category: 'Querverweise',
          title: `Offener Querverweis: „${key}“`,
          detail: `Im Manuskript wurde kein passendes Ziel-Element für den Verweis „${key}“ gefunden.`,
          offset: m.index,
          endOffset: m.index + m[0].length,
          excerpt: key,
          searchToken: m[0],
        });
      }
    }
  }

  // 3. Figures & Tables: check missing captions, unreferenced labels, missing image files (NO raw LaTeX in user-facing text!)
  const floatRe = /\\begin\{(figure|table)\*?\}([\s\S]*?)\\end\{\1\*?\}/g;
  let figIdx = 0;
  let tabIdx = 0;
  while ((m = floatRe.exec(src))) {
    const kind = m[1];
    const body = m[2];
    const num = kind === 'figure' ? ++figIdx : ++tabIdx;
    const labelName = kind === 'figure' ? `Abbildung ${num}` : `Tabelle ${num}`;
    const capM = /\\caption(?:\[[^\]]*\])?\{([\s\S]*?)\}(?=\s*(?:\\label|\\end|\\centering|\\includegraphics|\\begin|\n\n|$))/.exec(body) || /\\caption(?:\[[^\]]*\])?\{([^{}]*)\}/.exec(body);
    const capClean = capM ? cleanReadableCaption(capM[1]) : '';
    const capShort = capClean ? ` („${capClean.slice(0, 68)}${capClean.length > 68 ? '…' : ''}“)` : '';
    const jumpOffset = capM ? m.index + capM.index : m.index;
    const jumpExcerpt = capClean ? capClean.slice(0, 60) : labelName;

    if (!capClean) {
      issues.push({
        id: `cap-${kind}-${num}`,
        severity: 'warning',
        category: 'Abbildungen & Tabellen',
        title: `${labelName} hat noch keine Beschriftung`,
        detail: 'Wissenschaftliche Journals erwarten eine aussagekräftige Beschriftung (Caption) für jede Abbildung und Tabelle.',
        offset: m.index,
        endOffset: Math.min(src.length, m.index + 80),
        excerpt: labelName,
        searchToken: m[0].slice(0, 60),
      });
    }
    const lblM = /\\label\{([^{}]+)\}/.exec(body);
    if (lblM) {
      const lbl = lblM[1].trim();
      if (!referencedLabels.has(lbl)) {
        issues.push({
          id: `unref-${lbl}`,
          severity: 'warning',
          category: 'Abbildungen & Tabellen',
          title: `${labelName}${capShort} wird im Fließtext noch nicht erwähnt`,
          detail: `Verweise im Fließtext mindestens einmal auf ${labelName} (Kennung: ${lbl}).`,
          offset: jumpOffset,
          endOffset: jumpOffset + Math.max(24, (capM?.[0]?.length || 30)),
          excerpt: jumpExcerpt,
          searchToken: capM ? capM[0].slice(0, 60) : lblM[0],
        });
      }
    } else {
      issues.push({
        id: `nolbl-${kind}-${num}`,
        severity: 'info',
        category: 'Abbildungen & Tabellen',
        title: `${labelName}${capShort} hat noch keine Sprungmarke`,
        detail: `Ohne eindeutige Kennung (Label) kann im Fließtext kein automatischer Querverweis auf ${labelName} gesetzt werden.`,
        offset: jumpOffset,
        endOffset: jumpOffset + Math.max(24, (capM?.[0]?.length || 30)),
        excerpt: jumpExcerpt,
        searchToken: capM ? capM[0].slice(0, 60) : m[0].slice(0, 60),
      });
    }
    if (kind === 'figure' && knownFigs.size > 0) {
      const imgM = /\\includegraphics(?:\[[^\]]*\])?\{([^{}]+)\}/.exec(body);
      if (imgM) {
        const fname = imgM[1].trim();
        const base = path.basename(fname);
        if (!knownFigs.has(fname) && !knownFigs.has(base) && !/\.(png|jpe?g|pdf|svg)$/i.test(fname)) {
          const found = [...knownFigs].some((f) => f.startsWith(`${fname}.`) || path.basename(f).startsWith(`${base}.`));
          if (!found) {
            issues.push({
              id: `img-${fname}`,
              severity: 'error',
              category: 'Abbildungen & Tabellen',
              title: `${labelName}: Grafikdatei „${base}“ nicht gefunden`,
              detail: `Die verknüpfte Bilddatei „${fname}“ liegt nicht im Projektordner. Bitte hochladen oder Dateinamen prüfen.`,
              offset: m.index + imgM.index,
              endOffset: m.index + imgM.index + imgM[0].length,
              excerpt: base,
              searchToken: imgM[0],
            });
          }
        }
      }
    }
  }

  // 4. Abstract presence check (no fabricated word limit here — limits are checked against the selected journal profile!)
  const absM = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/.exec(src);
  const abstractWords = absM ? countWords(absM[1]) : 0;
  if (!absM || abstractWords < 20) {
    issues.push({
      id: 'abstract-short',
      severity: 'warning',
      category: 'Struktur',
      title: abstractWords ? `Abstract sehr kurz (${abstractWords} Wörter)` : 'Kein Abstract gefunden',
      detail: 'Ein wissenschaftliches Manuskript sollte einen eigenständigen, klar strukturierten Abstract enthalten.',
      offset: absM ? absM.index : 0,
      endOffset: absM ? absM.index + Math.min(80, absM[0].length) : 20,
      excerpt: absM ? cleanReadableCaption(absM[1]).slice(0, 60) : 'Abstract',
      searchToken: absM ? absM[0].slice(0, 50) : '',
    });
  }

  // 5. Leftover TODO / FIXME / ??? markers
  const todoRe = /\b(TODO|FIXME|XXX|\?\?\?)\b/g;
  let todoCount = 0;
  while ((m = todoRe.exec(src)) && todoCount < 5) {
    todoCount++;
    issues.push({
      id: `todo-${m.index}`,
      severity: 'warning',
      category: 'Offene Stellen',
      title: `Offener Platzhalter „${m[1]}“ im Text`,
      detail: 'Vor der Einreichung entfernen oder ausformulieren.',
      offset: m.index,
      excerpt: src.slice(Math.max(0, m.index - 20), m.index + 40).trim(),
    });
  }

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  const score = Math.max(0, Math.min(100, 100 - errors * 18 - warnings * 6));

  return {
    checkedAt: new Date().toISOString(),
    readinessScore: score,
    totalWords: countWords(src),
    abstractWords,
    figures: figIdx,
    tables: tabIdx,
    errors,
    warnings,
    issues,
  };
}
