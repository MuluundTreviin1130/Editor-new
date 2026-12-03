import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { closeBrace } from './projection.js';
import { ROOT, PROJECTS_ROOT, projectKey, projectMetaDir, setActiveProject } from './projects.js';
import { assertPathWithin, sanitizeSlug } from './security.js';

// Comprehensive catalog of scientific publisher LaTeX templates (grouped by publisher)
export const TEMPLATES = [
  // Elsevier
  {
    id: 'elsarticle-preprint',
    publisher: 'Elsevier',
    label: 'Elsevier · Preprint (1-spaltig)',
    docclass: '\\documentclass[preprint,12pt,times,numbers]{elsarticle}',
    docclassName: 'elsarticle',
    bibstyle: 'elsarticle-num',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'elsarticle-3p',
    publisher: 'Elsevier',
    label: 'Elsevier · 3p Journal (1-spaltig)',
    docclass: '\\documentclass[3p,times,numbers]{elsarticle}',
    docclassName: 'elsarticle',
    bibstyle: 'elsarticle-num',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'elsarticle-5p',
    publisher: 'Elsevier',
    label: 'Elsevier · 5p Journal (2-spaltig)',
    docclass: '\\documentclass[5p,times,numbers]{elsarticle}',
    docclassName: 'elsarticle',
    bibstyle: 'elsarticle-num',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'cas-dc',
    publisher: 'Elsevier',
    label: 'Elsevier · CAS Double Column (2-spaltig)',
    docclass: '\\documentclass[a4paper,fleqn]{cas-dc}',
    docclassName: 'cas-dc',
    bibstyle: 'cas-model2-names',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // IEEE
  {
    id: 'ieee-journal',
    publisher: 'IEEE',
    label: 'IEEE · Transactions / Journal (2-spaltig)',
    docclass: '\\documentclass[journal]{IEEEtran}',
    docclassName: 'IEEEtran',
    bibstyle: 'IEEEtran',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'ieee-conf',
    publisher: 'IEEE',
    label: 'IEEE · Conference (2-spaltig)',
    docclass: '\\documentclass[conference]{IEEEtran}',
    docclassName: 'IEEEtran',
    bibstyle: 'IEEEtran',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'ieee-draft',
    publisher: 'IEEE',
    label: 'IEEE · Draft / Review (1-spaltig)',
    docclass: '\\documentclass[journal,onecolumn,12pt,draftcls]{IEEEtran}',
    docclassName: 'IEEEtran',
    bibstyle: 'IEEEtran',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // Springer Nature
  {
    id: 'sn-jnl-1col',
    publisher: 'Springer Nature',
    label: 'Springer Nature · sn-jnl (1-spaltig)',
    docclass: '\\documentclass[sn-mathphys-num]{sn-jnl}',
    docclassName: 'sn-jnl',
    bibstyle: 'sn-mathphys-num',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'sn-jnl-2col',
    publisher: 'Springer Nature',
    label: 'Springer Nature · sn-jnl (2-spaltig)',
    docclass: '\\documentclass[iicol,sn-mathphys-num]{sn-jnl}',
    docclassName: 'sn-jnl',
    bibstyle: 'sn-mathphys-num',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'llncs',
    publisher: 'Springer Nature',
    label: 'Springer · LNCS Konferenz (1-spaltig)',
    docclass: '\\documentclass[runningheads]{llncs}',
    docclassName: 'llncs',
    bibstyle: 'splncs04',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'svjour3',
    publisher: 'Springer Nature',
    label: 'Springer · svjour3 Journal (2-spaltig)',
    docclass: '\\documentclass[twocolumn]{svjour3}',
    docclassName: 'svjour3',
    bibstyle: 'spmpsci',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // Nature Portfolio
  {
    id: 'nature-1col',
    publisher: 'Nature Portfolio',
    label: 'Nature Portfolio · Manuskript (1-spaltig)',
    docclass: '\\documentclass[11pt,a4paper,onecolumn]{article}',
    docclassName: 'article',
    bibstyle: 'naturemag',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'nature-2col',
    publisher: 'Nature Portfolio',
    label: 'Nature Portfolio · Drucklayout (2-spaltig)',
    docclass: '\\documentclass[10pt,a4paper,twocolumn]{article}',
    docclassName: 'article',
    bibstyle: 'naturemag',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // ACM
  {
    id: 'acmart-sigconf',
    publisher: 'ACM',
    label: 'ACM · SIGCONF Konferenz (2-spaltig)',
    docclass: '\\documentclass[sigconf]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'acmart-manuscript',
    publisher: 'ACM',
    label: 'ACM · Manuscript / Review (1-spaltig)',
    docclass: '\\documentclass[manuscript,screen]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // MDPI
  {
    id: 'mdpi',
    publisher: 'MDPI',
    label: 'MDPI · Journal (Energies, Sustainability, Applied Sciences)',
    docclass: '\\documentclass[journal,article,submit,pdftex,moreauthors]{Definitions/mdpi}',
    docclassName: 'Definitions/mdpi',
    bibstyle: 'mdpi',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // Wiley
  {
    id: 'wiley-1col',
    publisher: 'Wiley',
    label: 'Wiley · NJD-v2 (1-spaltig)',
    docclass: '\\documentclass[AMA,STIX1COL]{WileyNJD-v2}',
    docclassName: 'WileyNJD-v2',
    bibstyle: 'wileyNJD-AMA',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'wiley-2col',
    publisher: 'Wiley',
    label: 'Wiley · NJD-v2 (2-spaltig)',
    docclass: '\\documentclass[AMA,STIX2COL]{WileyNJD-v2}',
    docclassName: 'WileyNJD-v2',
    bibstyle: 'wileyNJD-AMA',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // Taylor & Francis
  {
    id: 'interact',
    publisher: 'Taylor & Francis',
    label: 'Taylor & Francis · Interact (1-spaltig)',
    docclass: '\\documentclass[]{interact}',
    docclassName: 'interact',
    bibstyle: 'tfnlm',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // APS (American Physical Society)
  {
    id: 'revtex-reprint',
    publisher: 'APS (Physical Review)',
    label: 'APS · REVTeX 4.2 Reprint (2-spaltig)',
    docclass: '\\documentclass[aps,prl,reprint]{revtex4-2}',
    docclassName: 'revtex4-2',
    bibstyle: 'apsrev4-2',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'revtex-preprint',
    publisher: 'APS (Physical Review)',
    label: 'APS · REVTeX 4.2 Preprint (1-spaltig)',
    docclass: '\\documentclass[aps,prl,preprint]{revtex4-2}',
    docclassName: 'revtex4-2',
    bibstyle: 'apsrev4-2',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // ACS (American Chemical Society)
  {
    id: 'achemso',
    publisher: 'ACS (Chemistry)',
    label: 'ACS · achemso Journal (1-spaltig)',
    docclass: '\\documentclass[journal=jacsat,manuscript=article]{achemso}',
    docclassName: 'achemso',
    bibstyle: 'achemso',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // IOP Publishing
  {
    id: 'iopart',
    publisher: 'IOP Publishing',
    label: 'IOP · iopart Journal (1-spaltig)',
    docclass: '\\documentclass[12pt]{iopart}',
    docclassName: 'iopart',
    bibstyle: 'iopart-num',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // SAGE
  {
    id: 'sagej',
    publisher: 'SAGE',
    label: 'SAGE · sagej Journal (2-spaltig)',
    docclass: '\\documentclass[Afour,sageh,times]{sagej}',
    docclassName: 'sagej',
    bibstyle: 'SageH',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // Oxford University Press
  {
    id: 'oup-authoring',
    publisher: 'Oxford University Press',
    label: 'Oxford · OUP Authoring (2-spaltig)',
    docclass: '\\documentclass[modern,twocolumn]{oup-authoring-template}',
    docclassName: 'oup-authoring-template',
    bibstyle: 'abbrvnat',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // Cambridge University Press
  {
    id: 'cup-journal',
    publisher: 'Cambridge University Press',
    label: 'Cambridge · CUP Journal (2-spaltig)',
    docclass: '\\documentclass[twocolumn]{cup-journal}',
    docclassName: 'cup-journal',
    bibstyle: 'plainnat',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // Frontiers
  {
    id: 'frontiers',
    publisher: 'Frontiers',
    label: 'Frontiers · Journal (2-spaltig)',
    docclass: '\\documentclass[utf8]{FrontiersinHarvard}',
    docclassName: 'FrontiersinHarvard',
    bibstyle: 'Frontiers-Harvard',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // PLOS
  {
    id: 'plos',
    publisher: 'PLOS',
    label: 'PLOS ONE · Standard (1-spaltig)',
    docclass: '\\documentclass[10pt,letterpaper]{article}',
    docclassName: 'article',
    bibstyle: 'plos2015',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  // Standard LaTeX & KOMA-Script
  {
    id: 'article-1col',
    publisher: 'Standard LaTeX',
    label: 'Standard LaTeX · Article (1-spaltig)',
    docclass: '\\documentclass[11pt,a4paper,onecolumn]{article}',
    docclassName: 'article',
    bibstyle: 'plainnat',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'article-2col',
    publisher: 'Standard LaTeX',
    label: 'Standard LaTeX · Article (2-spaltig)',
    docclass: '\\documentclass[10pt,a4paper,twocolumn]{article}',
    docclassName: 'article',
    bibstyle: 'plainnat',
    columns: 2,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
  {
    id: 'scrartcl',
    publisher: 'Standard LaTeX',
    label: 'KOMA-Script · scrartcl Deutsch/EU (1-spaltig)',
    docclass: '\\documentclass[11pt,a4paper]{scrartcl}',
    docclassName: 'scrartcl',
    bibstyle: 'plainnat',
    columns: 1,
    installed: true,
    origin: 'publisher',
    missing: [],
  },
];

export function detectDocumentColumns(sourceText) {
  const src = String(sourceText || '');
  const m = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
  if (!m) return 1;
  const opts = (m[1] || '').split(',').map((o) => o.trim().toLowerCase()).filter(Boolean);
  const cls = m[2].trim();
  if (opts.includes('onecolumn') || opts.includes('stix1col')) return 1;
  if (opts.includes('twocolumn') || opts.includes('iicol') || opts.includes('stix2col')) return 2;
  if (cls === 'elsarticle' && opts.includes('5p')) return 2;
  if (cls === 'cas-dc') return 2;
  if (cls === 'IEEEtran' && !opts.includes('onecolumn')) return 2;
  if (cls === 'revtex4-2' && opts.includes('reprint')) return 2;
  if (cls === 'acmart' && opts.includes('sigconf')) return 2;
  if ((cls === 'sagej' || cls === 'FrontiersinHarvard') && !opts.includes('onecolumn')) return 2;
  if (/\\begin\{multicols\}\s*\{2\}/.test(src)) return 2;
  return 1;
}

export function setDocumentColumns(sourceText, targetCols = 1) {
  const cols = Number(targetCols) === 2 ? 2 : 1;
  const src = String(sourceText || '');
  const m = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
  if (!m) {
    const header = cols === 2 ? '\\documentclass[11pt,a4paper,twocolumn]{article}\n' : '\\documentclass[11pt,a4paper,onecolumn]{article}\n';
    return { text: header + src, columns: cols, changed: true };
  }
  const cls = m[2].trim();
  let opts = (m[1] || '').split(',').map((o) => o.trim()).filter(Boolean);

  if (cls === 'elsarticle') {
    if (cols === 2) {
      opts = opts.filter((o) => !/^(?:preprint|1p|3p|5p|onecolumn|twocolumn)$/i.test(o));
      opts.unshift('5p');
    } else {
      opts = opts.filter((o) => !/^(?:5p|twocolumn|onecolumn)$/i.test(o));
      if (!opts.some((o) => /^(?:preprint|1p|3p)$/i.test(o))) {
        opts.unshift('preprint');
      }
    }
  } else if (cls === 'sn-jnl') {
    opts = opts.filter((o) => !/^(?:iicol|onecolumn|twocolumn)$/i.test(o));
    if (cols === 2) opts.unshift('iicol');
  } else if (cls === 'WileyNJD-v2') {
    opts = opts.filter((o) => !/^(?:STIX1COL|STIX2COL|onecolumn|twocolumn)$/i.test(o));
    opts.push(cols === 2 ? 'STIX2COL' : 'STIX1COL');
  } else if (cls === 'IEEEtran') {
    opts = opts.filter((o) => !/^(?:onecolumn|twocolumn)$/i.test(o));
    if (cols === 1) opts.push('onecolumn');
  } else if (cls === 'revtex4-2') {
    opts = opts.filter((o) => !/^(?:reprint|preprint|onecolumn|twocolumn)$/i.test(o));
    opts.push(cols === 2 ? 'reprint' : 'preprint');
  } else if (cls === 'acmart') {
    opts = opts.filter((o) => !/^(?:sigconf|manuscript|onecolumn|twocolumn)$/i.test(o));
    opts.push(cols === 2 ? 'sigconf' : 'manuscript');
  } else {
    opts = opts.filter((o) => !/^(?:onecolumn|twocolumn)$/i.test(o));
    if (cols === 2) opts.push('twocolumn');
    else opts.push('onecolumn');
  }

  const nextClass = opts.length ? `\\documentclass[${opts.join(',')}]{${cls}}` : `\\documentclass{${cls}}`;
  let nextText = src.slice(0, m.index) + nextClass + src.slice(m.index + m[0].length);
  // In 2-column mode, tables and figures are only placed at top [t] or bottom [b] (never mid-column [h]/[H]).
  if (cols === 2) {
    nextText = nextText.replace(/\\begin\{(figure|table)(\*?)\}(?:\[([^\]]*)\])?/g, (_full, kind, star, rawPos) => {
      const pos = rawPos && /b/i.test(rawPos) && !/t/i.test(rawPos) ? 'b' : 't';
      return `\\begin{${kind}${star}}[${pos}]`;
    });
  }
  return {
    text: nextText,
    columns: detectDocumentColumns(nextText),
    changed: nextText !== src,
  };
}

// List all figure / figure* and table / table* floats in document order
export function listDocumentFloats(sourceText) {
  const src = String(sourceText || '');
  const floats = [];
  const counts = { figure: 0, table: 0 };
  const beginRe = /\\begin\{(figure|table)(\*?)\}(?:\[([^\]]*)\])?/g;
  let m;
  while ((m = beginRe.exec(src)) !== null) {
    const kind = m[1];
    const starred = m[2] === '*';
    const rawPlacement = String(m[3] || '').trim();
    const position = /b/i.test(rawPlacement) && !/t/i.test(rawPlacement) ? 'b' : 't';
    const envName = `${kind}${m[2]}`;
    const endToken = `\\end{${envName}}`;
    const endIdx = src.indexOf(endToken, m.index + m[0].length);
    if (endIdx < 0) continue;
    const blockEnd = endIdx + endToken.length;
    const body = src.slice(m.index, blockEnd);
    let caption = '';
    const capMatch = /\\caption(?:\[[^\]]*\])?\s*\{/.exec(body);
    if (capMatch) {
      const openIdx = capMatch.index + capMatch[0].length - 1;
      const closeIdx = closeBrace(body, openIdx);
      if (closeIdx > openIdx) {
        caption = body
          .slice(openIdx + 1, closeIdx - 1)
          .replace(/\\(?:label|index)\{[^{}]*\}/g, '')
          .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?\{([^{}]*)\}/g, '$1')
          .replace(/\\[a-zA-Z]+/g, ' ')
          .replace(/[{}~]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 90);
      }
    }
    counts[kind] += 1;
    floats.push({
      index: floats.length,
      kind,
      number: counts[kind],
      starred,
      span: starred ? 2 : 1,
      position,
      rawPlacement,
      caption,
      beginStart: m.index,
      beginEnd: m.index + m[0].length,
      endStart: endIdx,
      endEnd: blockEnd,
    });
    beginRe.lastIndex = blockEnd;
  }
  return floats;
}

// Toggle 1-column (figure/table) vs 2-column full-width (figure*/table*) and/or top [t] vs bottom [b] placement
export function setFloatSpan(sourceText, { kind = 'figure', number = 'all', span, position } = {}) {
  const src = String(sourceText || '');
  const hasSpan = span === 1 || span === 2 || span === '1' || span === '2';
  const wantStar = hasSpan ? Number(span) === 2 : null;
  const wantPos = position === 't' || position === 'b' ? position : null;
  const targetKind = ['figure', 'table', 'all'].includes(kind) ? kind : 'figure';
  const floats = listDocumentFloats(src);
  const targets = floats.filter((f) => {
    if (targetKind !== 'all' && f.kind !== targetKind) return false;
    if (number === 'all' || number == null || number === '') return true;
    return f.number === Number(number);
  });

  if (!targets.length || (wantStar === null && wantPos === null)) {
    return { text: src, floats, changed: false };
  }

  let next = src;
  // Apply from back to front so offsets stay exact
  for (const f of [...targets].sort((a, b) => b.beginStart - a.beginStart)) {
    const nextStar = wantStar !== null ? wantStar : f.starred;
    const newEnv = `${f.kind}${nextStar ? '*' : ''}`;
    const placementBracket = wantPos
      ? `[${wantPos}]`
      : f.rawPlacement
        ? `[${f.rawPlacement}]`
        : '';
    const newBegin = `\\begin{${newEnv}}${placementBracket}`;
    const newEnd = `\\end{${newEnv}}`;
    next =
      next.slice(0, f.beginStart) +
      newBegin +
      next.slice(f.beginEnd, f.endStart) +
      newEnd +
      next.slice(f.endEnd);
  }

  return {
    text: next,
    floats: listDocumentFloats(next),
    changed: next !== src,
  };
}

// Direct PDF sizing for figures (width %, optional height cm) and tables (width %, fontSize, arraystretch)
export function updateFloatSize(sourceText, { kind = 'figure', number = 1, width, height, fontSize, arraystretch, span, position } = {}) {
  let next = String(sourceText || '');
  if (span === 1 || span === 2 || position === 't' || position === 'b') {
    const spanRes = setFloatSpan(next, { kind, number, span, position });
    next = spanRes.text;
  }
  const floats = listDocumentFloats(next);
  const target = floats.find((f) => f.kind === kind && f.number === Number(number));
  if (!target) return { text: next, floats, changed: next !== sourceText };

  let block = next.slice(target.beginStart, target.endEnd);

  if (kind === 'figure') {
    const pct = width != null ? Math.max(15, Math.min(100, Math.round(Number(width)))) : null;
    const hCm = height != null && height !== '' && Number(height) > 0 ? Math.max(2, Math.min(24, Number(height))) : null;
    block = block.replace(/\\includegraphics(?:\[([^\]]*)\])?\{([^{}]+)\}/, (_full, opts = '', file) => {
      const parts = String(opts || '')
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p && !/^width\s*=/.test(p) && !/^height\s*=/.test(p) && !/^keepaspectratio/.test(p));
      if (pct != null) {
        parts.unshift(`width=${(pct / 100).toFixed(2)}\\linewidth`);
      } else {
        const prevW = /(?:^|,)\s*(width\s*=\s*[^,\]]+)/.exec(opts || '');
        if (prevW) parts.unshift(prevW[1].trim());
      }
      if (hCm != null) {
        parts.push(`height=${hCm.toFixed(1)}cm`, 'keepaspectratio');
      } else if (height === '' || height === 'auto' || height === 0) {
        // explicitly clear height
      } else {
        const prevH = /(?:^|,)\s*(height\s*=\s*[^,\]]+)/.exec(opts || '');
        if (prevH) parts.push(prevH[1].trim(), 'keepaspectratio');
      }
      return `\\includegraphics[${parts.join(',')}]{${file}}`;
    });
  } else if (kind === 'table') {
    // Update optional % manuscript-table-size metadata comment cleanly right after \begin{table...}
    const cleanBlock = block.replace(/^\s*%\s*manuscript-table-size:.*\r?\n/gm, '');
    const metaParts = [];
    const pct = width != null ? Math.max(40, Math.min(100, Math.round(Number(width)))) : null;
    const validFonts = ['normalsize', 'small', 'footnotesize', 'scriptsize'];
    const cleanFont = validFonts.includes(fontSize) ? fontSize : '';
    const stretch = arraystretch != null && Number(arraystretch) > 0 ? Math.max(0.8, Math.min(2.0, Number(arraystretch))) : null;

    let updated = cleanBlock;
    if (cleanFont) {
      updated = updated.replace(/\\(?:normalsize|small|footnotesize|scriptsize)\b\s*/g, '');
      updated = updated.replace(/(\\begin\{table\*?\}(?:\[[^\]]*\])?\s*\n?)/, `$1\\${cleanFont}\n`);
      metaParts.push(`font=${cleanFont}`);
    }
    if (stretch != null) {
      updated = updated.replace(/\\renewcommand\{\\arraystretch\}\{[0-9.]+\}\s*\n?/g, '');
      updated = updated.replace(/(\\begin\{table\*?\}(?:\[[^\]]*\])?\s*\n?)/, `$1\\renewcommand{\\arraystretch}{${stretch.toFixed(2)}}\n`);
      metaParts.push(`stretch=${stretch.toFixed(2)}`);
    }
    if (pct != null) {
      metaParts.push(`width=${pct}`);
      // Update existing \resizebox width if present
      if (/\\resizebox\{[^}]+\}\{!\}/.test(updated)) {
        updated = updated.replace(/\\resizebox\{[^}]+\}\{!\}/, `\\resizebox{${(pct / 100).toFixed(2)}\\linewidth}{!}`);
      }
    }
    if (metaParts.length) {
      updated = updated.replace(/(\\begin\{table\*?\}(?:\[[^\]]*\])?\s*\n?)/, `$1% manuscript-table-size: ${metaParts.join(' ')}\n`);
    }
    block = updated;
  }

  const finalSrc = next.slice(0, target.beginStart) + block + next.slice(target.endEnd);
  return {
    text: finalSrc,
    floats: listDocumentFloats(finalSrc),
    changed: finalSrc !== sourceText,
  };
}

const customTemplates = new Map();
const templatePreviewState = new Map();

function backupFile(sourcePath) {
  return path.join(projectMetaDir(sourcePath), 'template-backup.tex');
}

function hasBackup(sourcePath) {
  return fs.existsSync(backupFile(sourcePath));
}

function globalTemplatesDir() {
  return path.join(ROOT, '.manuscript-templates');
}

function customTemplatesDir(sourcePath) {
  return path.join(projectMetaDir(sourcePath), 'templates');
}

function readTemplatesFromDir(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  const items = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, entry.name, 'template.json'), 'utf8'));
      if (meta?.id) items.push(meta);
    } catch {
      // ignore invalid entries
    }
  }
  return items;
}

function detectCurrentDocumentTemplate(sourcePath) {
  try {
    if (!sourcePath || !fs.existsSync(sourcePath)) return null;
    const src = fs.readFileSync(sourcePath, 'utf8');
    const m = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
    if (!m) return null;
    const cls = m[2].trim();
    const bib = /\\bibliographystyle\s*\{([^{}]+)\}/.exec(src)?.[1]?.trim() || '';
    const projectDir = path.dirname(sourcePath);
    const localCls = fs.existsSync(path.join(projectDir, `${cls}.cls`));
    return {
      id: `current:${sanitizeSlug(cls, 'doc')}`,
      publisher: 'Aktuelles Dokument',
      label: `Aktuelle Vorlage (${cls}${localCls ? ' · lokal' : ''})`,
      docclass: m[0],
      docclassName: cls,
      bibstyle: bib,
      columns: detectDocumentColumns(src),
      installed: true,
      current: true,
      origin: 'document',
      missing: [],
    };
  } catch {
    return null;
  }
}

function loadCustomTemplates(sourcePath) {
  const seen = new Map();
  for (const item of [...readTemplatesFromDir(globalTemplatesDir()), ...readTemplatesFromDir(customTemplatesDir(sourcePath))]) {
    seen.set(item.id, { publisher: 'Importierte Vorlagen', ...item });
  }
  return [...seen.values()];
}

export function detectActiveTemplateId(sourcePath, sourceText = '') {
  const src = String(sourceText || (sourcePath && fs.existsSync(sourcePath) ? fs.readFileSync(sourcePath, 'utf8') : '') || '');
  const marker = /^%\s*manuscript-template-id:\s*([^\r\n]+)/m.exec(src);
  if (marker && marker[1].trim()) return marker[1].trim();
  const docM = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
  if (docM) {
    const cls = docM[2].trim().toLowerCase();
    const opts = String(docM[1] || '').toLowerCase();
    const match = TEMPLATES.find((t) => {
      const tM = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(t.docclass || '');
      if (!tM) return false;
      if (tM[2].trim().toLowerCase() !== cls) return false;
      if (cls === 'elsarticle') {
        if (opts.includes('5p') && t.id.includes('5p')) return true;
        if (opts.includes('3p') && t.id.includes('3p')) return true;
        if (opts.includes('preprint') && t.id.includes('preprint')) return true;
      }
      return true;
    });
    if (match) return match.id;
  }
  return '';
}

export function listTemplates(sourcePath, sourceText = '') {
  const customs = loadCustomTemplates(sourcePath);
  for (const c of customs) customTemplates.set(c.id, c);
  const current = detectCurrentDocumentTemplate(sourcePath);
  const templates = [...(current ? [current] : []), ...customs, ...TEMPLATES];
  const detectedId = detectActiveTemplateId(sourcePath, sourceText);
  const activeTpl = templates.find((t) => t.id === detectedId) || current || templates[0] || null;
  return {
    templates,
    activeTemplateId: activeTpl?.id || '',
    activeTemplateLabel: activeTpl?.label || '',
    importedCount: customs.length,
    publisherCount: TEMPLATES.length,
    backup: hasBackup(sourcePath),
  };
}

export function findTemplateById(sourcePath, templateId) {
  const all = listTemplates(sourcePath).templates;
  return all.find((t) => t.id === templateId) || customTemplates.get(templateId) || null;
}

function extractTemplateLayoutProfile(texts = [], docclassLine = '', docclassName = '') {
  const combined = texts.join('\n');
  const cols = detectDocumentColumns(docclassLine || combined);
  const profile = {
    columns: cols,
    docclassName,
  };

  // Detect font size (9pt..12pt) from \documentclass[...] or \LoadClass[...]
  const ptMatch = /\\(?:documentclass|LoadClass)\s*\[[^\]]*\b(9|10|11|12)pt\b[^\]]*\]/i.exec(combined) || /\b(9|10|11|12)pt\b/.exec(docclassLine);
  if (ptMatch) {
    profile.fontSize1 = `${ptMatch[1]}pt`;
    profile.fontSize2 = `${Math.max(8.5, Number(ptMatch[1]) - 1)}pt`;
  }

  // Detect geometry margins (top, bottom, left, right, margin)
  const geoMatch = /\\(?:usepackage|geometry)\s*(?:\[([^\]]*)\])?\s*\{geometry\}|\\geometry\s*\{([^}]*)\}/i.exec(combined);
  const geoArgs = geoMatch ? (geoMatch[1] || geoMatch[2] || '') : '';
  if (geoArgs) {
    const parseDim = (key) => {
      const m = new RegExp(`\\b${key}\\s*=\\s*([0-9.]+)\\s*(mm|cm|in|pt)`, 'i').exec(geoArgs);
      if (!m) return null;
      const v = Number(m[1]);
      const unit = m[2].toLowerCase();
      if (!Number.isFinite(v) || v <= 0) return null;
      if (unit === 'cm') return `${Math.round(v * 10)}mm`;
      if (unit === 'in') return `${Math.round(v * 25.4)}mm`;
      if (unit === 'pt') return `${Math.round(v * 0.3527)}mm`;
      return `${Math.round(v)}mm`;
    };
    const allM = parseDim('margin');
    const top = parseDim('top') || allM;
    const bottom = parseDim('bottom') || allM;
    const left = parseDim('left') || parseDim('inner') || allM;
    const right = parseDim('right') || parseDim('outer') || allM;
    if (top || bottom || left || right) {
      profile.margins = {
        top: top || '20mm',
        right: right || '18mm',
        bottom: bottom || '20mm',
        left: left || '18mm',
      };
      profile.geometryArgs = geoArgs.trim();
    }
  }

  // Detect typography family from packages / fontspec
  const mainFontM = /\\setmainfont(?:\[[^\]]*\])?\{([^{}]+)\}/.exec(combined);
  if (mainFontM) {
    const f = mainFontM[1].trim();
    profile.bodyFont = `"${f}", "Liberation Serif", Georgia, serif`;
  } else if (/\\usepackage(?:\[[^\]]*\])?\{(?:helvet|tgheros|roboto|carlito|sourcesanspro)\}/.test(combined) || /\\renewcommand\{\\familydefault\}\{\\sfdefault\}/.test(combined)) {
    profile.bodyFont = '"Liberation Sans", Arial, Helvetica, sans-serif';
    profile.headingFont = '"Liberation Sans", Arial, Helvetica, sans-serif';
  } else if (/\\usepackage(?:\[[^\]]*\])?\{(?:palatino|mathpazo|tgpagella|newpxtext)\}/.test(combined)) {
    profile.bodyFont = '"Palatino Linotype", Palatino, "Liberation Serif", Georgia, serif';
  } else if (/\\usepackage(?:\[[^\]]*\])?\{(?:times|mathptmx|newtxtext|txfonts)\}/.test(combined)) {
    profile.bodyFont = '"Times New Roman", "Liberation Serif", Times, serif';
  }

  // Detect heading font & section numbering style
  if (/\\usepackage(?:\[[^\]]*\])?\{(?:helvet|tgheros|sectsty|titlesec)\}/.test(combined) && /\\sffamily/.test(combined)) {
    profile.headingFont = '"Liberation Sans", Arial, Helvetica, sans-serif';
  }
  if (/\\renewcommand\{\\thesection\}\{\\Roman\{section\}\}/.test(combined) || /ieee/i.test(docclassName)) {
    profile.sectionNumberStyle = 'roman';
    profile.sectionUpper = true;
    profile.sectionCenter = true;
  } else if (/elsevier|elsarticle|cas-/i.test(docclassName)) {
    profile.sectionNumberStyle = 'arabic-dot';
  } else if (/nature/i.test(docclassName)) {
    profile.sectionNumberStyle = 'none';
  }

  // Detect header/footer or journal banner
  const fhM = /\\(?:fancyhead|lhead|rhead|chead)(?:\[[^\]]*\])?\{([^{}]+)\}/.exec(combined);
  if (fhM) {
    const clean = fhM[1].replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
    if (clean) profile.customHeader = clean.slice(0, 90);
  }
  const clsLower = String(docclassName || '').toLowerCase();
  if (clsLower.includes('ieee')) profile.baseFamily = 'ieee';
  else if (clsLower.includes('els') || clsLower.includes('cas-')) profile.baseFamily = 'elsevier';
  else if (clsLower.includes('sn-jnl')) profile.baseFamily = 'springer';
  else if (clsLower.includes('llncs')) profile.baseFamily = 'llncs';
  else if (clsLower.includes('acmart')) profile.baseFamily = 'acm';
  else if (clsLower.includes('mdpi')) profile.baseFamily = 'mdpi';
  else if (clsLower.includes('wiley')) profile.baseFamily = 'wiley';
  else if (clsLower.includes('revtex')) profile.baseFamily = 'aps';
  else if (clsLower.includes('achemso')) profile.baseFamily = 'acs';
  else if (clsLower.includes('iopart')) profile.baseFamily = 'iop';
  else if (clsLower.includes('sage')) profile.baseFamily = 'sage';
  else if (clsLower.includes('frontiers')) profile.baseFamily = 'frontiers';
  else if (clsLower.includes('nature')) profile.baseFamily = 'nature';
  else if (clsLower.includes('scr')) profile.baseFamily = 'koma';

  return profile;
}

export function applyTemplate(sourcePath, text, templateId) {
  const tpl = findTemplateById(sourcePath, templateId);
  if (!tpl) throw new Error('Unbekannte Vorlage. Bitte eine Verlagsvorlage wählen oder importieren.');
  if (tpl.current) {
    return { text: String(text || ''), copied: [], columns: tpl.columns || detectDocumentColumns(text), backup: hasBackup(sourcePath) };
  }
  const src = String(text || '');

  const bFile = backupFile(sourcePath);
  if (!fs.existsSync(bFile)) {
    fs.mkdirSync(path.dirname(bFile), { recursive: true });
    fs.writeFileSync(bFile, src, 'utf8');
  }

  let next = src;
  // Remove previous manuscript-template-id marker if present
  next = next.replace(/^%\s*manuscript-template-id:.*\r?\n/gm, '');

  const docMatch = /\\documentclass(?:\[[^\]]*\])?\s*\{/.exec(next);
  // Persist active template ID for BOTH built-in publisher templates and imported .zip templates
  const markerLine = tpl.id ? `\n% manuscript-template-id: ${tpl.id}` : '';
  if (docMatch) {
    const open = docMatch.index + docMatch[0].length - 1;
    const close = closeBrace(next, open);
    if (close > open) {
      next = next.slice(0, docMatch.index) + tpl.docclass + markerLine + next.slice(close);
    }
  } else {
    next = `${tpl.docclass}${markerLine}\n${next}`;
  }

  // Apply imported full-document geometry / packages cleanly into preamble when defined
  if (tpl.layoutProfile?.geometryArgs) {
    const geoCmd = `\\usepackage[${tpl.layoutProfile.geometryArgs}]{geometry}`;
    if (/\\usepackage(?:\[[^\]]*\])?\{geometry\}/.test(next)) {
      next = next.replace(/\\usepackage(?:\[[^\]]*\])?\{geometry\}/, geoCmd);
    } else if (/\\begin\{document\}/.test(next)) {
      next = next.replace(/\\begin\{document\}/, `${geoCmd}\n\\begin{document}`);
    }
  }

  if (tpl.bibstyle && /\\bibliographystyle\s*\{[^}]*\}/.test(next)) {
    next = next.replace(/\\bibliographystyle\s*\{[^}]*\}/, `\\bibliographystyle{${tpl.bibstyle}}`);
  }

  const copied = [];
  if (tpl.filesDir && fs.existsSync(tpl.filesDir)) {
    const targetDir = path.dirname(sourcePath);
    const copyTree = (dir, rel = '') => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'template.json' || entry.name.startsWith('.')) continue;
        const srcFull = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          copyTree(srcFull, path.join(rel, entry.name));
          continue;
        }
        if (!/\.(cls|sty|bst|def|clo|cfg|fd|bbx|cbx|png|jpe?g|pdf|eps)$/i.test(entry.name)) continue;
        const destRel = rel ? path.join(rel, entry.name) : entry.name;
        const destFull = path.join(targetDir, destRel);
        fs.mkdirSync(path.dirname(destFull), { recursive: true });
        fs.copyFileSync(srcFull, destFull);
        copied.push(destRel.replace(/\\/g, '/'));
      }
    };
    copyTree(tpl.filesDir);
  }

  return {
    text: next,
    copied,
    columns: tpl.columns || detectDocumentColumns(next),
    label: tpl.label,
    backup: true,
  };
}

export function resetTemplate(sourcePath) {
  const bFile = backupFile(sourcePath);
  if (!fs.existsSync(bFile)) {
    throw new Error('Für dieses Manuskript liegt keine Sicherung vor.');
  }
  const backup = fs.readFileSync(bFile, 'utf8');
  fs.unlinkSync(bFile);
  return { text: backup, restored: true };
}

function buildStarterTexFromTemplate(tpl, title) {
  const docline = tpl.docclass || `\\documentclass{${tpl.docclassName || 'article'}}`;
  const bibline = tpl.bibstyle ? `\\bibliographystyle{${tpl.bibstyle}}` : '';
  return [
    docline,
    ...(tpl.id ? [`% manuscript-template-id: ${tpl.id}`] : []),
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage{graphicx}',
    '\\usepackage{amsmath,amssymb}',
    '\\usepackage{booktabs}',
    '',
    '\\begin{document}',
    '',
    `\\title{${title || 'Neues Manuskript'}}`,
    '\\author{Autorin / Autor}',
    '\\maketitle',
    '',
    '\\begin{abstract}',
    'Kurze Zusammenfassung des Beitrags.',
    '\\end{abstract}',
    '',
    '\\section{Introduction}',
    'Beginne hier direkt in der Word-Ansicht zu schreiben. Alle Formatierungen, Tabellen, Formeln und Zitate werden automatisch im Format deiner gewählten wissenschaftlichen LaTeX-Vorlage gespeichert.',
    '',
    bibline,
    '\\bibliography{references}',
    '',
    '\\end{document}',
    '',
  ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
}

export async function importTemplateBundle(sourcePath, { filename, base64, publisher = 'Importierte Vorlagen', sourceRepo = '' }) {
  const cleanName = String(filename || '').trim();
  const ext = path.extname(cleanName).toLowerCase();
  if (!['.zip', '.cls', '.tex'].includes(ext)) {
    throw new Error('Bitte eine echte LaTeX-Vorlage (.zip, .cls oder .tex) auswählen.');
  }
  const buf = Buffer.from(String(base64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
  if (!buf.length || buf.length > 25 * 1024 * 1024) {
    throw new Error('Vorlagendatei ungültig oder größer als 25 MB.');
  }

  const baseTitle = path.basename(cleanName, ext);
  const id = sanitizeSlug(baseTitle, 'custom-tpl');
  const tplDir = assertPathWithin(globalTemplatesDir(), path.join(globalTemplatesDir(), id));
  fs.mkdirSync(tplDir, { recursive: true });

  let fileCount = 0;
  let docclassName = id;
  let docclassLine = '';
  let bibstyle = '';
  let starterTexFile = '';
  const inspectedTexts = [];
  const allowedExts = new Set(['.cls', '.sty', '.bst', '.def', '.clo', '.cfg', '.fd', '.bbx', '.cbx', '.tex', '.bib', '.png', '.jpg', '.jpeg', '.pdf', '.eps']);

  const inspectTex = (texStr, fileName) => {
    inspectedTexts.push(texStr.slice(0, 40000));
    const dm = /\\documentclass(?:\[[^\]]*\])?\s*\{([^{}]+)\}/.exec(texStr);
    if (dm) {
      // Prefer a starter .tex file that has \begin{document} over auxiliary snippets
      if (!docclassLine || /\\begin\{document\}/.test(texStr)) {
        docclassLine = dm[0];
        docclassName = dm[1].trim();
      }
      if (!starterTexFile && /\\begin\{document\}/.test(texStr)) {
        starterTexFile = fileName;
      }
    }
    const bm = /\\bibliographystyle\s*\{([^{}]+)\}/.exec(texStr);
    if (bm && !bibstyle) bibstyle = bm[1].trim();
  };

  if (ext === '.zip') {
    const zip = await JSZip.loadAsync(buf);
    for (const [entryName, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const cleanEntry = entryName.replace(/\\/g, '/').replace(/^\/+/, '');
      if (!cleanEntry || cleanEntry.includes('..') || cleanEntry.startsWith('__MACOSX/')) continue;
      const entryExt = path.extname(cleanEntry).toLowerCase();
      if (!allowedExts.has(entryExt)) continue;
      const safeFileName = path.basename(cleanEntry);
      if (!safeFileName || safeFileName.startsWith('.')) continue;
      const dest = assertPathWithin(tplDir, path.join(tplDir, safeFileName));
      const content = await entry.async('nodebuffer');
      fs.writeFileSync(dest, content);
      fileCount++;
      if (entryExt === '.cls') {
        docclassName = path.basename(safeFileName, '.cls');
        if (!docclassLine) docclassLine = `\\documentclass{${docclassName}}`;
        inspectedTexts.push(content.toString('utf8').slice(0, 40000));
      } else if (entryExt === '.sty') {
        inspectedTexts.push(content.toString('utf8').slice(0, 20000));
      } else if (entryExt === '.tex') {
        inspectTex(content.toString('utf8'), safeFileName);
      } else if (entryExt === '.bst' && !bibstyle) {
        bibstyle = path.basename(safeFileName, '.bst');
      }
    }
    if (!fileCount) {
      throw new Error('Im ZIP-Archiv wurden keine LaTeX-Dateien (.tex, .cls, .sty, .bst) gefunden.');
    }
  } else {
    const safeFileName = path.basename(cleanName);
    const dest = assertPathWithin(tplDir, path.join(tplDir, safeFileName));
    fs.writeFileSync(dest, buf);
    fileCount = 1;
    if (ext === '.tex') {
      inspectTex(buf.toString('utf8'), safeFileName);
    } else {
      docclassName = path.basename(safeFileName, '.cls');
      docclassLine = `\\documentclass{${docclassName}}`;
      inspectedTexts.push(buf.toString('utf8').slice(0, 40000));
    }
  }

  if (!docclassLine) docclassLine = `\\documentclass{${docclassName}}`;
  const layoutProfile = extractTemplateLayoutProfile(inspectedTexts, docclassLine, docclassName);

  const meta = {
    id,
    publisher: sourceRepo ? `GitHub (${sourceRepo})` : publisher,
    label: `${baseTitle} (${docclassName})`,
    docclass: docclassLine,
    docclassName,
    bibstyle,
    columns: layoutProfile.columns || detectDocumentColumns(docclassLine),
    installed: true,
    origin: 'imported',
    sourceRepo,
    hasStarterDoc: Boolean(starterTexFile),
    starterTexFile,
    layoutProfile,
    missing: [],
    filesDir: tplDir,
    filesCount: fileCount,
  };
  fs.writeFileSync(path.join(tplDir, 'template.json'), JSON.stringify(meta, null, 2), 'utf8');
  customTemplates.set(id, meta);
  return {
    ok: true,
    id,
    label: meta.label,
    docclass: meta.docclass,
    columns: meta.columns,
    files: fileCount,
    hasStarterDoc: meta.hasStarterDoc,
    layoutProfile,
  };
}

export function createProjectFromTemplate(sourcePath, templateId, title = '') {
  const tpl = findTemplateById(sourcePath, templateId);
  if (!tpl) {
    throw new Error('Bitte eine wissenschaftliche Verlagsvorlage auswählen oder importieren.');
  }
  const cleanTitle = String(title || '').trim() || tpl.label.replace(/\s*\([^)]*\)\s*$/, '').trim() || 'Neues Manuskript';
  const slug = sanitizeSlug(cleanTitle, 'manuskript');
  const suffix = crypto.randomBytes(4).toString('hex');
  const filesDir = assertPathWithin(PROJECTS_ROOT, path.join(PROJECTS_ROOT, `tpl-${slug}-${suffix}`, 'files'));
  fs.mkdirSync(filesDir, { recursive: true });

  if (tpl.filesDir && fs.existsSync(tpl.filesDir)) {
    for (const file of fs.readdirSync(tpl.filesDir)) {
      if (file === 'template.json') continue;
      const srcFile = path.join(tpl.filesDir, file);
      if (!fs.statSync(srcFile).isFile()) continue;
      fs.copyFileSync(srcFile, path.join(filesDir, file));
    }
  }

  const mainTexPath = path.join(filesDir, 'main.tex');
  if (tpl.starterTexFile && fs.existsSync(path.join(filesDir, tpl.starterTexFile))) {
    if (tpl.starterTexFile !== 'main.tex') {
      fs.copyFileSync(path.join(filesDir, tpl.starterTexFile), mainTexPath);
    }
  } else {
    const starter = buildStarterTexFromTemplate(tpl, cleanTitle);
    fs.writeFileSync(mainTexPath, starter, 'utf8');
  }
  if (!fs.existsSync(path.join(filesDir, 'references.bib'))) {
    fs.writeFileSync(path.join(filesDir, 'references.bib'), '', 'utf8');
  }

  const key = projectKey(mainTexPath);
  const metaDir = path.join(PROJECTS_ROOT, key);
  fs.mkdirSync(metaDir, { recursive: true });
  fs.writeFileSync(path.join(metaDir, 'source.json'), JSON.stringify(mainTexPath, null, 2), 'utf8');
  fs.writeFileSync(path.join(metaDir, 'name.json'), JSON.stringify({ name: cleanTitle.slice(0, 120) }, null, 2), 'utf8');
  setActiveProject(mainTexPath);
  return {
    ok: true,
    key,
    project: key,
    path: path.relative(ROOT, mainTexPath),
    name: cleanTitle,
    template: tpl.label,
  };
}

export function createTemplatePreview(sourcePath, text, templateId, columnsOverride) {
  const tpl = findTemplateById(sourcePath, templateId) || listTemplates(sourcePath).templates[0] || { id: 'current', label: 'Aktuelle Vorlage', columns: 1 };
  const cols = Number(columnsOverride) === 2
    ? 2
    : Number(columnsOverride) === 1
      ? 1
      : (tpl.columns || detectDocumentColumns(text));
  const token = crypto.createHash('sha256').update(`${projectKey(sourcePath)}:${tpl.id}:${cols}:${Date.now()}:${Math.random()}`).digest('hex').slice(0, 16);
  const pdfPath = path.join(PROJECTS_ROOT, projectKey(sourcePath), 'layout-preview', token, 'preview.pdf');
  const entry = {
    token,
    template: tpl.id,
    title: tpl.label,
    columns: cols,
    publisher: tpl.publisher || '',
    text,
    pdfPath,
  };
  templatePreviewState.set(token, entry);
  // Keep memory bounded to last 20 template previews
  if (templatePreviewState.size > 20) {
    const oldest = templatePreviewState.keys().next().value;
    if (oldest) templatePreviewState.delete(oldest);
  }
  return entry;
}

export function getTemplatePreview(token) {
  if (!token) return null;
  return templatePreviewState.get(String(token)) || null;
}

