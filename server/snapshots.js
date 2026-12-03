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
          title: `Fehlender Literatur-Eintrag: ${key}`,
          detail: 'Dieser Zitationsschlüssel fehlt in der .bib-Datei und erscheint im PDF als [?].',
          offset: m.index,
          excerpt: m[0],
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
          title: `Kaputter Querverweis: ${key}`,
          detail: `Kein zugehöriges \\label{${key}} im Manuskript gefunden.`,
          offset: m.index,
          excerpt: m[0],
        });
      }
    }
  }

  // 3. Figures & Tables: check missing captions, unreferenced labels, missing image files
  const floatRe = /\\begin\{(figure|table)\*?\}([\s\S]*?)\\end\{\1\*?\}/g;
  let figIdx = 0;
  let tabIdx = 0;
  while ((m = floatRe.exec(src))) {
    const kind = m[1];
    const body = m[2];
    const num = kind === 'figure' ? ++figIdx : ++tabIdx;
    const labelName = kind === 'figure' ? `Abbildung ${num}` : `Tabelle ${num}`;
    const capM = /\\caption(?:\[[^\]]*\])?\{([^{}]*)\}/.exec(body);
    if (!capM || !capM[1].trim()) {
      issues.push({
        id: `cap-${kind}-${num}`,
        severity: 'warning',
        category: 'Abbildungen & Tabellen',
        title: `${labelName} ohne Beschriftung`,
        detail: 'Wissenschaftliche Journals verlangen eine aussagekräftige Caption.',
        offset: m.index,
        excerpt: labelName,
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
          title: `${labelName} (${lbl}) wird im Fließtext nicht erwähnt`,
          detail: `Füge im Text einen Querverweis wie \\ref{${lbl}} ein.`,
          offset: m.index,
          excerpt: lblM[0],
        });
      }
    } else {
      issues.push({
        id: `nolbl-${kind}-${num}`,
        severity: 'info',
        category: 'Abbildungen & Tabellen',
        title: `${labelName} hat noch kein \\label`,
        detail: 'Ohne Label kann im Fließtext kein automatischer Querverweis gesetzt werden.',
        offset: m.index,
        excerpt: labelName,
      });
    }
    if (kind === 'figure' && knownFigs.size > 0) {
      const imgM = /\\includegraphics(?:\[[^\]]*\])?\{([^{}]+)\}/.exec(body);
      if (imgM) {
        const fname = imgM[1].trim();
        const base = path.basename(fname);
        if (!knownFigs.has(fname) && !knownFigs.has(base) && !/\.(png|jpe?g|pdf|svg)$/i.test(fname)) {
          // check with common extensions
          const found = [...knownFigs].some((f) => f.startsWith(`${fname}.`) || path.basename(f).startsWith(`${base}.`));
          if (!found) {
            issues.push({
              id: `img-${fname}`,
              severity: 'error',
              category: 'Abbildungen & Tabellen',
              title: `Bilddatei nicht gefunden: ${fname}`,
              detail: 'Bitte Grafik in den Projektordner hochladen oder Pfad prüfen.',
              offset: m.index,
              excerpt: imgM[0],
            });
          }
        }
      }
    }
  }

  // 4. Abstract word count check
  const absM = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/.exec(src);
  const abstractWords = absM ? countWords(absM[1]) : 0;
  if (!absM || abstractWords < 20) {
    issues.push({
      id: 'abstract-short',
      severity: 'warning',
      category: 'Struktur',
      title: abstractWords ? `Abstract sehr kurz (${abstractWords} Wörter)` : 'Kein Abstract gefunden',
      detail: 'Die meisten Journals erwarten einen strukturierten Abstract zwischen 120 und 250 Wörtern.',
      offset: absM ? absM.index : 0,
      excerpt: '\\begin{abstract}',
    });
  } else if (abstractWords > 300) {
    issues.push({
      id: 'abstract-long',
      severity: 'warning',
      category: 'Struktur',
      title: `Abstract überschreitet 300 Wörter (${abstractWords} Wörter)`,
      detail: 'Viele Journals begrenzen den Abstract auf 200–250 Wörter.',
      offset: absM.index,
      excerpt: '\\begin{abstract}',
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
