import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, BorderStyle } from 'docx';
import { projectMetaDir } from './projects.js';
import { createSnapshot, getSnapshotById } from './snapshots.js';

function reviewStoreFile(sourcePath) {
  return path.join(projectMetaDir(sourcePath), 'peer_review.json');
}

function readReviewStore(sourcePath) {
  try {
    const file = reviewStoreFile(sourcePath);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed && Array.isArray(parsed.rounds)) return parsed;
    }
  } catch {
    // ignore corrupt
  }
  return { activeRoundId: '', frozenSnapshotId: '', frozenCloudRevId: '', rounds: [] };
}

function writeReviewStore(sourcePath, data) {
  const file = reviewStoreFile(sourcePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

export function listReviewRounds(sourcePath) {
  return readReviewStore(sourcePath);
}

export function freezeSubmissionBaseline(sourcePath, text, { label = '', cloudRevId = '' } = {}) {
  const store = readReviewStore(sourcePath);
  const roundNum = (store.rounds || []).length + 1;
  const snapLabel = String(label || `Eingereicht · Runde ${roundNum}`).trim().slice(0, 80);
  const snapRes = createSnapshot(sourcePath, text, {
    label: snapLabel,
    reason: 'submission-freeze',
  });
  store.frozenSnapshotId = snapRes.snapshot.id;
  if (cloudRevId) store.frozenCloudRevId = String(cloudRevId);
  writeReviewStore(sourcePath, store);
  return {
    ok: true,
    snapshot: snapRes.snapshot,
    frozenSnapshotId: store.frozenSnapshotId,
    frozenCloudRevId: store.frozenCloudRevId,
  };
}

export function parseReviewerEmailLocal(rawEmail = '') {
  const text = String(rawEmail || '').replace(/\r\n/g, '\n').trim();
  if (!text) return [];

  const lines = text.split('\n');
  let currentReviewer = 'Editor';
  let currentCodePrefix = 'E';
  const buckets = [];
  let buffer = [];

  const flushBuffer = () => {
    const joined = buffer.join('\n').trim();
    buffer = [];
    if (!joined || joined.length < 12) return;
    // Split numbered points or bullet items within a reviewer block
    const subItems = joined
      .split(/\n(?=\s*(?:\d{1,2}[.)]\s+|[-*•]\s+|(?:Major|Minor)\s+(?:comment|point|issue)\s*\d*[:.-]?\s+))/i)
      .map((s) => s.replace(/^\s*(?:\d{1,2}[.)]\s+|[-*•]\s+)/, '').trim())
      .filter((s) => s.length >= 12);

    const parts = subItems.length ? subItems : joined.split(/\n{2,}/).map((s) => s.trim()).filter((s) => s.length >= 20);
    for (const part of parts) {
      if (/^(?:dear\s+|sincerely|best regards|kind regards|with kind regards|thank you for submitting|we look forward)/i.test(part) && part.length < 180) {
        continue;
      }
      const lower = part.toLowerCase();
      let severity = 'minor';
      if (/\b(?:major|fundamental|serious|critical|flaw|methodolog|invalid|re-?run|re-?analy|missing control|not supported|overclaim|substantive|essential|must be revised)\b/i.test(lower)) {
        severity = 'major';
      } else if (/\b(?:typo|spelling|grammar|formatting|caption|comma|punctuation|style|phrasing|readability|editorial|wording|reference format)\b/i.test(lower)) {
        severity = 'editorial';
      }
      buckets.push({
        reviewer: currentReviewer,
        prefix: currentCodePrefix,
        severity,
        quote: part.slice(0, 4000),
      });
    }
  };

  for (const line of lines) {
    const revHeader = /^\s*(?:#+\s*)?(?:Reviewer|Referee|Gutachter)\s*#?\s*(\d+)\b/i.exec(line);
    const edHeader = /^\s*(?:#+\s*)?(?:Editor(?:'s)?|Associate Editor|Handling Editor|Action Editor|Decision Letter)\b/i.exec(line);
    if (revHeader) {
      flushBuffer();
      const num = revHeader[1];
      currentReviewer = `Reviewer ${num}`;
      currentCodePrefix = `R${num}.`;
      continue;
    }
    if (edHeader) {
      flushBuffer();
      currentReviewer = 'Editor';
      currentCodePrefix = 'E';
      continue;
    }
    buffer.push(line);
  }
  flushBuffer();

  const counters = new Map();
  return buckets.map((b) => {
    const nextNum = (counters.get(b.prefix) || 0) + 1;
    counters.set(b.prefix, nextNum);
    const code = b.prefix.endsWith('.') ? `${b.prefix}${nextNum}` : `${b.prefix}${nextNum}`;
    return {
      id: `ri-${crypto.randomBytes(4).toString('hex')}`,
      code,
      reviewer: b.reviewer,
      severity: b.severity,
      quote: b.quote,
      status: 'open',
      assigneeName: '',
      anchorRevId: '',
      anchorQuote: '',
      changedExcerpt: '',
      response: '',
      updatedAt: new Date().toISOString(),
    };
  });
}

export function createReviewRound(sourcePath, { label = '', rawEmail = '', baselineSnapshotId = '', baselineRevId = '', items = null } = {}) {
  const store = readReviewStore(sourcePath);
  const parsedItems = Array.isArray(items) && items.length
    ? items.map((it, idx) => ({
        id: it.id || `ri-${crypto.randomBytes(4).toString('hex')}`,
        code: String(it.code || `R1.${idx + 1}`).slice(0, 24),
        reviewer: String(it.reviewer || 'Reviewer 1').slice(0, 80),
        severity: ['major', 'minor', 'editorial'].includes(it.severity) ? it.severity : 'minor',
        quote: String(it.quote || '').slice(0, 8000),
        status: ['open', 'in_progress', 'answered', 'verified'].includes(it.status) ? it.status : 'open',
        assigneeName: String(it.assigneeName || '').slice(0, 120),
        anchorRevId: String(it.anchorRevId || baselineRevId || store.frozenCloudRevId || '').slice(0, 128),
        anchorQuote: String(it.anchorQuote || '').slice(0, 600),
        changedExcerpt: String(it.changedExcerpt || '').slice(0, 8000),
        response: String(it.response || '').slice(0, 12000),
        updatedAt: new Date().toISOString(),
      }))
    : parseReviewerEmailLocal(rawEmail);

  const roundNum = store.rounds.length + 1;
  const round = {
    id: `round-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    label: String(label || `Runde ${roundNum} – Revision`).trim().slice(0, 160),
    baselineSnapshotId: String(baselineSnapshotId || store.frozenSnapshotId || ''),
    baselineRevId: String(baselineRevId || store.frozenCloudRevId || ''),
    rawEmail: String(rawEmail || '').slice(0, 120000),
    status: 'open',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    items: parsedItems,
  };
  store.rounds.unshift(round);
  store.activeRoundId = round.id;
  writeReviewStore(sourcePath, store);
  return { ok: true, round, store };
}

export function updateReviewRound(sourcePath, roundId, patch = {}) {
  const store = readReviewStore(sourcePath);
  const idx = store.rounds.findIndex((r) => r.id === String(roundId || ''));
  if (idx < 0) throw new Error('Review-Runde nicht gefunden.');
  const round = store.rounds[idx];
  if (typeof patch.label === 'string' && patch.label.trim()) round.label = patch.label.trim().slice(0, 160);
  if (typeof patch.status === 'string' && ['open', 'in_progress', 'submitted'].includes(patch.status)) round.status = patch.status;
  if (typeof patch.baselineSnapshotId === 'string') round.baselineSnapshotId = patch.baselineSnapshotId;
  if (typeof patch.baselineRevId === 'string') round.baselineRevId = patch.baselineRevId;
  if (Array.isArray(patch.items)) round.items = patch.items;
  round.updatedAt = new Date().toISOString();
  writeReviewStore(sourcePath, store);
  return { ok: true, round, store };
}

export function upsertReviewItem(sourcePath, roundId, itemPatch = {}) {
  const store = readReviewStore(sourcePath);
  const round = store.rounds.find((r) => r.id === String(roundId || ''));
  if (!round) throw new Error('Review-Runde nicht gefunden.');
  const itemId = String(itemPatch.id || '');
  const idx = round.items.findIndex((i) => i.id === itemId);
  const now = new Date().toISOString();
  if (idx >= 0) {
    const cur = round.items[idx];
    round.items[idx] = {
      ...cur,
      ...(typeof itemPatch.code === 'string' ? { code: itemPatch.code.slice(0, 24) } : {}),
      ...(typeof itemPatch.reviewer === 'string' ? { reviewer: itemPatch.reviewer.slice(0, 80) } : {}),
      ...(typeof itemPatch.severity === 'string' && ['major', 'minor', 'editorial'].includes(itemPatch.severity) ? { severity: itemPatch.severity } : {}),
      ...(typeof itemPatch.quote === 'string' ? { quote: itemPatch.quote.slice(0, 8000) } : {}),
      ...(typeof itemPatch.status === 'string' && ['open', 'in_progress', 'answered', 'verified'].includes(itemPatch.status) ? { status: itemPatch.status } : {}),
      ...(typeof itemPatch.assigneeName === 'string' ? { assigneeName: itemPatch.assigneeName.slice(0, 120) } : {}),
      ...(typeof itemPatch.anchorRevId === 'string' ? { anchorRevId: itemPatch.anchorRevId.slice(0, 128) } : {}),
      ...(typeof itemPatch.anchorQuote === 'string' ? { anchorQuote: itemPatch.anchorQuote.slice(0, 600) } : {}),
      ...(typeof itemPatch.changedExcerpt === 'string' ? { changedExcerpt: itemPatch.changedExcerpt.slice(0, 8000) } : {}),
      ...(typeof itemPatch.response === 'string' ? { response: itemPatch.response.slice(0, 12000) } : {}),
      updatedAt: now,
    };
  } else {
    round.items.push({
      id: itemId || `ri-${crypto.randomBytes(4).toString('hex')}`,
      code: String(itemPatch.code || `R1.${round.items.length + 1}`).slice(0, 24),
      reviewer: String(itemPatch.reviewer || 'Reviewer 1').slice(0, 80),
      severity: ['major', 'minor', 'editorial'].includes(itemPatch.severity) ? itemPatch.severity : 'minor',
      quote: String(itemPatch.quote || '').slice(0, 8000),
      status: ['open', 'in_progress', 'answered', 'verified'].includes(itemPatch.status) ? itemPatch.status : 'open',
      assigneeName: String(itemPatch.assigneeName || '').slice(0, 120),
      anchorRevId: String(itemPatch.anchorRevId || round.baselineRevId || '').slice(0, 128),
      anchorQuote: String(itemPatch.anchorQuote || '').slice(0, 600),
      changedExcerpt: String(itemPatch.changedExcerpt || '').slice(0, 8000),
      response: String(itemPatch.response || '').slice(0, 12000),
      updatedAt: now,
    });
  }
  round.updatedAt = now;
  writeReviewStore(sourcePath, store);
  return { ok: true, round, store };
}

export function deleteReviewRound(sourcePath, roundId) {
  const store = readReviewStore(sourcePath);
  store.rounds = store.rounds.filter((r) => r.id !== String(roundId || ''));
  if (store.activeRoundId === roundId) store.activeRoundId = store.rounds[0]?.id || '';
  writeReviewStore(sourcePath, store);
  return { ok: true, store };
}

// ---------------- Line & Word-Level Tracked-Changes Diff Engine ----------------

function diffTokens(oldTokens, newTokens) {
  const n = oldTokens.length;
  const m = newTokens.length;
  // Guard large paragraphs with fast prefix/suffix trim
  let prefix = 0;
  while (prefix < n && prefix < m && oldTokens[prefix] === newTokens[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && oldTokens[n - 1 - suffix] === newTokens[m - 1 - suffix]) suffix++;

  const a = oldTokens.slice(prefix, n - suffix);
  const b = newTokens.slice(prefix, m - suffix);
  const out = [];
  if (prefix) out.push({ type: 'eq', text: oldTokens.slice(0, prefix).join('') });

  if (a.length * b.length <= 160_000) {
    const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        out.push({ type: 'eq', text: a[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        out.push({ type: 'del', text: a[i] });
        i++;
      } else {
        out.push({ type: 'ins', text: b[j] });
        j++;
      }
    }
    while (i < a.length) out.push({ type: 'del', text: a[i++] });
    while (j < b.length) out.push({ type: 'ins', text: b[j++] });
  } else {
    if (a.length) out.push({ type: 'del', text: a.join('') });
    if (b.length) out.push({ type: 'ins', text: b.join('') });
  }

  if (suffix) out.push({ type: 'eq', text: oldTokens.slice(n - suffix).join('') });

  // Coalesce adjacent runs of same type
  const merged = [];
  for (const seg of out) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) prev.text += seg.text;
    else merged.push({ ...seg });
  }
  return merged;
}

export function computeManuscriptDiff(oldText = '', newText = '') {
  const oldParas = String(oldText || '').split(/\n{2,}/);
  const newParas = String(newText || '').split(/\n{2,}/);
  const maxLen = Math.max(oldParas.length, newParas.length);
  const hunks = [];
  let addedWords = 0;
  let removedWords = 0;

  for (let i = 0; i < maxLen; i++) {
    const op = oldParas[i] ?? '';
    const np = newParas[i] ?? '';
    if (op === np) continue;
    const oldTokens = op.match(/\S+|\s+/g) || [];
    const newTokens = np.match(/\S+|\s+/g) || [];
    const segments = diffTokens(oldTokens, newTokens);
    for (const s of segments) {
      const wc = (s.text.trim().match(/\S+/g) || []).length;
      if (s.type === 'ins') addedWords += wc;
      if (s.type === 'del') removedWords += wc;
    }
    hunks.push({
      paragraphIndex: i + 1,
      oldText: op,
      newText: np,
      segments,
    });
  }

  return {
    changedParagraphs: hunks.length,
    addedWords,
    removedWords,
    hunks: hunks.slice(0, 80),
  };
}

export function getRoundBaselineText(sourcePath, round) {
  if (round?.baselineSnapshotId) {
    const snap = getSnapshotById(sourcePath, round.baselineSnapshotId);
    if (snap?.text) return { text: snap.text, label: snap.label, createdAt: snap.createdAt };
  }
  return { text: '', label: 'Kein eingefrorener Stand gewählt', createdAt: '' };
}

// ---------------- Response Letter Exporters (.docx, .tex, Tracked-Changes HTML) ----------------

function escapeTex(str) {
  return String(str || '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([#$%&_{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildResponseLetterTex(round, { manuscriptTitle = 'Manuscript', authors = '' } = {}) {
  const groups = new Map();
  for (const item of round.items || []) {
    const key = item.reviewer || 'Reviewer';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const lines = [
    '\\documentclass[11pt,a4paper]{article}',
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage[T1]{fontenc}',
    '\\usepackage[margin=2.4cm]{geometry}',
    '\\usepackage{xcolor}',
    '\\usepackage{parskip}',
    '\\definecolor{revgray}{HTML}{4B5563}',
    '\\definecolor{ansgreen}{HTML}{16665B}',
    '\\begin{document}',
    `\\section*{Point-by-Point Response to Reviewers — ${escapeTex(round.label || 'Revision')}}`,
    `\\textbf{Manuscript:} ${escapeTex(manuscriptTitle)}\\\\`,
    ...(authors ? [`\\textbf{Authors:} ${escapeTex(authors)}\\\\`] : []),
    `\\textbf{Date:} ${new Date().toISOString().slice(0, 10)}`,
    '',
    'We thank the Editor and all Reviewers for their thorough and constructive comments. Below we address every point individually; changes made in the revised manuscript are quoted directly.',
    '',
  ];

  for (const [reviewer, items] of groups.entries()) {
    lines.push(`\\subsection*{${escapeTex(reviewer)}}`);
    for (const item of items) {
      lines.push(`\\paragraph{[${escapeTex(item.code)}] (${escapeTex(item.severity.toUpperCase())})}`);
      lines.push(`{\\color{revgray}\\textit{Reviewer Comment:} ${escapeTex(item.quote)}}`);
      lines.push('');
      lines.push(`{\\color{ansgreen}\\textbf{Response:}} ${escapeTex(item.response || '(Pending response)')}`);
      if (item.changedExcerpt) {
        lines.push('');
        lines.push(`\\begin{quote}\\small\\textbf{Revised Manuscript Passage:} ${escapeTex(item.changedExcerpt)}\\end{quote}`);
      }
      lines.push('');
    }
  }

  lines.push('\\end{document}');
  return lines.join('\n');
}

export async function buildResponseLetterDocx(round, { manuscriptTitle = 'Manuscript', authors = '' } = {}) {
  const groups = new Map();
  for (const item of round.items || []) {
    const key = item.reviewer || 'Reviewer';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const children = [
    new Paragraph({
      text: `Point-by-Point Response to Reviewers — ${round.label || 'Revision'}`,
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph({
      children: [
        new TextRun({ text: 'Manuscript: ', bold: true }),
        new TextRun({ text: manuscriptTitle }),
      ],
    }),
    ...(authors
      ? [
          new Paragraph({
            children: [
              new TextRun({ text: 'Authors: ', bold: true }),
              new TextRun({ text: authors }),
            ],
          }),
        ]
      : []),
    new Paragraph({
      children: [
        new TextRun({ text: 'Date: ', bold: true }),
        new TextRun({ text: new Date().toISOString().slice(0, 10) }),
      ],
      spacing: { after: 200 },
    }),
    new Paragraph({
      text: 'We sincerely thank the Editor and Reviewers for their valuable feedback. Below we provide a detailed point-by-point response along with the corresponding revised passages from the manuscript.',
      spacing: { after: 240 },
    }),
  ];

  for (const [reviewer, items] of groups.entries()) {
    children.push(
      new Paragraph({
        text: reviewer,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 120 },
      })
    );
    for (const item of items) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `[${item.code}] `, bold: true, color: '16665B' }),
            new TextRun({ text: `(${String(item.severity || 'minor').toUpperCase()}) `, bold: true, color: '5B6F6C' }),
            new TextRun({ text: item.quote || '', italics: true, color: '374151' }),
          ],
          spacing: { before: 140, after: 80 },
        })
      );
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: 'Author Response: ', bold: true }),
            new TextRun({ text: item.response || '(Pending response)' }),
          ],
          spacing: { after: item.changedExcerpt ? 80 : 180 },
        })
      );
      if (item.changedExcerpt) {
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: 'Revised Passage: ', bold: true, color: '16665B' }),
              new TextRun({ text: item.changedExcerpt, color: '1F2937' }),
            ],
            border: {
              left: { style: BorderStyle.SINGLE, size: 6, color: '16665B', space: 8 },
            },
            indent: { left: 320 },
            spacing: { after: 180 },
          })
        );
      }
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });
  return Packer.toBuffer(doc);
}

export function buildTrackedChangesHtml(round, oldText, newText, { manuscriptTitle = 'Manuscript' } = {}) {
  const diff = computeManuscriptDiff(oldText, newText);
  const blocks = diff.hunks.map((h) => {
    const rendered = h.segments
      .map((s) => {
        const safe = escapeHtml(s.text);
        if (s.type === 'ins') return `<ins style="background:#dcfce7;color:#14532d;text-decoration:none;padding:0 2px">${safe}</ins>`;
        if (s.type === 'del') return `<del style="background:#fee2e2;color:#991b1b;text-decoration:line-through;padding:0 2px">${safe}</del>`;
        return safe;
      })
      .join('');
    return `<section style="margin:14px 0;padding:12px 14px;border:1px solid #d5dedb;border-radius:6px;background:#fff"><div style="font-size:12px;color:#5b6f6c;margin-bottom:6px">Absatz ${h.paragraphIndex}</div><div style="white-space:pre-wrap;line-height:1.6">${rendered}</div></section>`;
  });

  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Tracked Changes — ${escapeHtml(manuscriptTitle)}</title></head><body style="font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:28px auto;padding:0 20px;color:#142321;background:#f8faf9"><h1 style="font-size:20px;margin:0 0 6px">Änderungsvergleich (Tracked Changes)</h1><p style="color:#5b6f6c;margin:0 0 18px">${escapeHtml(manuscriptTitle)} · ${escapeHtml(round?.label || 'Revision')} · +${diff.addedWords} / −${diff.removedWords} Wörter in ${diff.changedParagraphs} Absätzen</p>${blocks.length ? blocks.join('\n') : '<p>Keine Textabweichungen zum eingefrorenen Stand gefunden.</p>'}</body></html>`;
}
