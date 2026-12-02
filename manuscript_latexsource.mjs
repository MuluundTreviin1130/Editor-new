// Source-preserving edits for LaTeX tables, lists, equations and the title page.
// Every function takes LaTeX text and returns LaTeX text in which only the
// requested spot differs. Anything the editor does not understand stays as typed.

export function closeBrace(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return i + 1;
  }
  return text.length;
}
export function applyEdits(text, edits) {
  let result = text;
  for (const edit of [...edits].sort((a, b) => b.start - a.start || b.end - a.end)) {
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  }
  return result;
}
const SPECIALS = /[&%$#_{}]/g;
export function escapeCell(text) {
  return String(text).replace(/\\/g, '\\textbackslash{}').replace(SPECIALS, ch => '\\' + ch)
    .replace(/~/g, '\\textasciitilde{}').replace(/\^/g, '\\textasciicircum{}');
}
// A cell is "simple" when it holds text only; then the user sees and edits plain text.
export function cellPlain(raw) {
  const text = raw.trim();
  const bare = text.replace(/\\[&%$#_{}]/g, '');
  if (/[\\$~^{}]/.test(bare)) return null;
  return text.replace(/\\([&%$#_{}])/g, '$1').replace(/\s+/g, ' ');
}

// ---------------------------------------------------------------- tables
const RULE = /\\(?:hline|toprule|midrule|bottomrule|cmidrule(?:\([^)]*\))?\{[^}]*\}|cline\{[^}]*\}|specialrule\{[^}]*\}\{[^}]*\}\{[^}]*\})/g;
const PRE = /^(?:\s+|%[^\n]*(?:\n|$)|\\(?:hline|toprule|midrule|bottomrule|endfirsthead|endhead|endfoot|endlastfoot|addlinespace(?:\[[^\]]*\])?|cmidrule(?:\([^)]*\))?\{[^}]*\}|cline\{[^}]*\}|specialrule\{[^}]*\}\{[^}]*\}\{[^}]*\}|noalign\{[^}]*\})(?![A-Za-z]))*/;

export function parseTable(raw) {
  const begin = /\\begin\{(tabularx|tabular\*|tabulary|tabular|longtable)\}/.exec(raw);
  if (!begin) return null;
  const env = begin[1];
  let cursor = begin.index + begin[0].length;
  const space = () => { while (/\s/.test(raw[cursor] || '')) cursor++; };
  space();
  if (raw[cursor] === '[') { cursor = raw.indexOf(']', cursor) + 1; if (!cursor) return null; }
  if (env !== 'tabular' && env !== 'longtable') { space(); if (raw[cursor] !== '{') return null; cursor = closeBrace(raw, cursor); }
  space();
  if (raw[cursor] !== '{') return null;
  const specStart = cursor + 1, specClose = closeBrace(raw, cursor);
  const bodyStart = specClose, bodyEnd = raw.indexOf('\\end{' + env + '}', bodyStart);
  if (bodyEnd < 0 || /\\begin\{/.test(raw.slice(bodyStart, bodyEnd))) return null;
  const rows = [];
  let depth = 0, rowStart = bodyStart, cells = [], cellStart = null;
  const openRow = from => {
    const pre = PRE.exec(raw.slice(from, bodyEnd))[0].length;
    cellStart = from + pre; cells = [];
    return from + pre;
  };
  let contentStart = openRow(rowStart);
  let i = contentStart;
  const closeRow = (end, termEnd, hasTerm) => {
    cells.push({ start: cellStart, end });
    rows.push({ preStart: rowStart, preEnd: contentStart, cells, end, termEnd, hasTerm });
  };
  while (i < bodyEnd) {
    const ch = raw[i];
    if (ch === '%') { const stop = raw.indexOf('\n', i); i = stop < 0 || stop > bodyEnd ? bodyEnd : stop + 1; continue; }
    if (ch === '\\') {
      const next = raw[i + 1];
      if (next === '\\' && depth === 0) {
        let termEnd = i + 2;
        if (raw[termEnd] === '*') termEnd++;
        const gap = /^[ \t]*\[[^\]\n]*\]/.exec(raw.slice(termEnd, bodyEnd));
        if (gap) termEnd += gap[0].length;
        closeRow(i, termEnd, true);
        rowStart = termEnd; contentStart = openRow(rowStart); i = contentStart;
        continue;
      }
      i += 2; continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '&' && depth === 0) { cells.push({ start: cellStart, end: i }); cellStart = i + 1; }
    i++;
  }
  // What follows the last row terminator is either rules only or a final row without "\\".
  let tailStart = rowStart;
  if (raw.slice(contentStart, bodyEnd).trim()) { closeRow(bodyEnd, bodyEnd, false); tailStart = bodyEnd; }
  if (!rows.length) return null;
  return { raw, env, begin: begin.index, specStart, specEnd: specClose - 1, bodyStart, bodyEnd, rows, tailStart,
    columns: Math.max(...rows.map(row => row.cells.length)) };
}
export function tableCells(model) {
  return model.rows.map(row => row.cells.map(cell => {
    const raw = model.raw.slice(cell.start, cell.end).trim(), plain = cellPlain(raw);
    return { raw, plain, simple: plain !== null };
  }));
}
const hasRule = text => { RULE.lastIndex = 0; return RULE.test(text); };
function ruleSpan(model, after) {
  // The gap behind row `after` (-1 is the gap above the first row).
  const rows = model.rows;
  if (after < 0) return [rows[0].preStart, rows[0].preEnd];
  if (after >= rows.length - 1) return [model.tailStart, model.bodyEnd];
  return [rows[after + 1].preStart, rows[after + 1].preEnd];
}
export function parseSpec(spec) {
  const tokens = [];
  let i = 0;
  while (i < spec.length) {
    const ch = spec[i];
    if (/\s/.test(ch)) { tokens.push({ text: ch, kind: 'space' }); i++; continue; }
    if (ch === '|') { tokens.push({ text: '|', kind: 'bar' }); i++; continue; }
    if (ch === '*') return null;
    if (ch === '@' || ch === '!' || ch === '>' || ch === '<') {
      if (spec[i + 1] !== '{') return null;
      const end = closeBrace(spec, i + 1);
      tokens.push({ text: spec.slice(i, end), kind: ch === '>' ? 'before' : ch === '<' ? 'after' : 'gap' });
      i = end; continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      let end = i + 1;
      while (spec[end] === '{' || spec[end] === '[') end = spec[end] === '{' ? closeBrace(spec, end) : spec.indexOf(']', end) + 1 || spec.length;
      tokens.push({ text: spec.slice(i, end), kind: 'col' });
      i = end; continue;
    }
    return null;
  }
  return tokens;
}
export function tablePaint(raw) {
  const model = parseTable(raw);
  if (!model) return null;
  const rules = [];
  for (let after = -1; after < model.rows.length; after++) {
    const [from, to] = ruleSpan(model, after);
    rules.push(hasRule(raw.slice(from, to)));
  }
  const spec = raw.slice(model.specStart, model.specEnd), tokens = parseSpec(spec);
  const bars = [];
  if (tokens) {
    let column = 0; bars[0] = false;
    for (const token of tokens) {
      if (token.kind === 'col') { column++; bars[column] = false; }
      else if (token.kind === 'bar') bars[column] = true;
    }
  }
  return { rows: model.rows.length, columns: model.columns, rules, bars, booktabs: /\\(?:toprule|midrule|bottomrule)\b/.test(raw),
    weight: /\\hline\s*\\hline/.test(raw) || /\|\|/.test(spec) ? 'thick' : 'thin', align: tableAlign(raw), cap: captionAlign(raw),
    merged: /\\multi(?:column|row)\b/.test(raw) };
}
export function setCells(raw, changes) {
  const model = parseTable(raw);
  if (!model) return raw;
  const edits = [];
  for (const { row, col, text } of changes) {
    const cell = model.rows[row]?.cells[col];
    if (!cell) continue;
    const old = raw.slice(cell.start, cell.end);
    if (old.trim() === text.trim()) continue;
    if (old.trim()) {
      edits.push({ start: cell.start, end: cell.end, text: /^\s*/.exec(old)[0] + text.trim() + /\s*$/.exec(old)[0] });
    } else {
      const lineBreak = old.includes('\n') ? old.slice(old.lastIndexOf('\n')) : '';
      edits.push({ start: cell.start, end: cell.end, text: (col ? ' ' : '') + text.trim() + (lineBreak || ' ') });
    }
  }
  return applyEdits(raw, edits);
}
export function insertRow(raw, index, below) {
  const model = parseTable(raw);
  if (!model) return raw;
  const rows = model.rows, row = rows[Math.max(0, Math.min(index, rows.length - 1))];
  const line = (model.columns > 1 ? Array(model.columns - 1).fill('&').join(' ') + ' ' : '') + '\\\\';
  if (!below) return applyEdits(raw, [{ start: row.preEnd, end: row.preEnd, text: line + '\n' }]);
  const next = rows[rows.indexOf(row) + 1];
  if (next) return applyEdits(raw, [{ start: next.preEnd, end: next.preEnd, text: line + '\n' }]);
  if (!row.hasTerm) return applyEdits(raw, [{ start: row.end, end: row.end, text: ' \\\\\n' + line + '\n' }]);
  return applyEdits(raw, [{ start: row.termEnd, end: row.termEnd, text: '\n' + line }]);
}
export function deleteRow(raw, index) {
  const model = parseTable(raw);
  if (!model || model.rows.length < 2 || !model.rows[index]) return raw;
  const row = model.rows[index];
  let end = row.termEnd;
  if (raw[end] === '\n') end++;
  return applyEdits(raw, [{ start: row.preEnd, end, text: '' }]);
}
function columnTokens(model) {
  const tokens = parseSpec(model.raw.slice(model.specStart, model.specEnd));
  if (!tokens || /\\multicolumn\b/.test(model.raw)) return null;
  return tokens;
}
export function insertColumn(raw, index, right) {
  const model = parseTable(raw);
  const tokens = model && columnTokens(model);
  if (!tokens) return null;
  const at = right ? index + 1 : index;
  const cols = tokens.filter(token => token.kind === 'col');
  const neighbour = cols[Math.min(index, cols.length - 1)];
  const fresh = { text: neighbour && /^[lcrX]$/.test(neighbour.text) ? neighbour.text : 'l', kind: 'col' };
  if (at >= cols.length) {
    let last = tokens.lastIndexOf(cols.at(-1));
    while (tokens[last + 1]?.kind === 'after') last++;
    tokens.splice(last + 1, 0, fresh);
  } else {
    let first = tokens.indexOf(cols[at]);
    while (tokens[first - 1]?.kind === 'before') first--;
    tokens.splice(first, 0, fresh);
  }
  const edits = [{ start: model.specStart, end: model.specEnd, text: tokens.map(token => token.text).join('') }];
  for (const row of model.rows) {
    if (at >= row.cells.length) {
      const last = row.cells.at(-1), old = raw.slice(last.start, last.end);
      const cut = last.start + old.replace(/\s+$/, '').length;
      edits.push({ start: cut, end: cut, text: ' & ' });
    } else edits.push({ start: row.cells[at].start, end: row.cells[at].start, text: ' &' });
  }
  return applyEdits(raw, edits);
}
export function deleteColumn(raw, index) {
  const model = parseTable(raw);
  const tokens = model && columnTokens(model);
  if (!tokens || model.columns < 2) return null;
  const cols = tokens.filter(token => token.kind === 'col');
  if (!cols[index]) return null;
  let first = tokens.indexOf(cols[index]), last = first;
  while (tokens[first - 1]?.kind === 'before') first--;
  while (tokens[last + 1]?.kind === 'after') last++;
  tokens.splice(first, last - first + 1);
  const edits = [{ start: model.specStart, end: model.specEnd, text: tokens.map(token => token.text).join('') }];
  for (const row of model.rows) {
    const cell = row.cells[index];
    if (!cell) continue;
    if (index > 0) edits.push({ start: row.cells[index - 1].end, end: cell.end, text: '' });
    else if (row.cells[1]) edits.push({ start: cell.start, end: row.cells[1].start, text: '' });
  }
  return applyEdits(raw, edits);
}
export function setRule(raw, after, on) {
  const model = parseTable(raw);
  if (!model) return raw;
  const [from, to] = ruleSpan(model, after);
  const gap = raw.slice(from, to), present = hasRule(gap);
  if (present === on) return raw;
  if (!on) {
    RULE.lastIndex = 0;
    return applyEdits(raw, [{ start: from, end: to, text: gap.replace(RULE, '').replace(/\n[ \t]*(?=\n)/g, '') }]);
  }
  const booktabs = /\\(?:toprule|midrule|bottomrule)\b/.test(raw), thick = /\\hline\s*\\hline/.test(raw);
  const last = after >= model.rows.length - 1;
  const rule = booktabs ? (after < 0 ? '\\toprule' : last ? '\\bottomrule' : '\\midrule') : thick ? '\\hline\\hline' : '\\hline';
  if (last) {
    const row = model.rows.at(-1);
    if (!row.hasTerm) return applyEdits(raw, [{ start: row.end, end: row.end, text: ' \\\\\n' + rule + '\n' }]);
    return applyEdits(raw, [{ start: from, end: from, text: '\n' + rule }]);
  }
  return applyEdits(raw, [{ start: to, end: to, text: rule + '\n' }]);
}
export function setBar(raw, position, on) {
  const model = parseTable(raw);
  const tokens = model && parseSpec(raw.slice(model.specStart, model.specEnd));
  if (!tokens) return null;
  const thick = /\|\|/.test(raw.slice(model.specStart, model.specEnd));
  let column = 0;
  const kept = [];
  let placed = false;
  const place = () => { if (on && !placed) { kept.push({ text: thick ? '||' : '|', kind: 'bar' }); placed = true; } };
  for (const token of tokens) {
    if (token.kind === 'bar' && column === position) { if (on && !placed) { kept.push(token); placed = true; } continue; }
    if (token.kind === 'col' || token.kind === 'before') {
      if (token.kind === 'col' || kept.at(-1)?.kind !== 'before') { if (column === position) place(); }
    }
    kept.push(token);
    if (token.kind === 'col') column++;
  }
  if (column === position) place();
  return applyEdits(raw, [{ start: model.specStart, end: model.specEnd, text: kept.map(token => token.text).join('') }]);
}
export function setAllLines(raw, mode) {
  // mode: 'all' | 'none' | 'outer'
  let next = raw;
  let model = parseTable(next);
  if (!model) return raw;
  const count = model.rows.length, columns = model.columns;
  for (let after = -1; after < count; after++) {
    const on = mode === 'all' || (mode === 'outer' && (after < 0 || after === count - 1));
    next = setRule(next, after, on);
  }
  for (let position = 0; position <= columns; position++) {
    const on = mode === 'all' || (mode === 'outer' && (position === 0 || position === columns));
    next = setBar(next, position, on) ?? next;
  }
  return next;
}
export function setWeight(raw, weight) {
  const model = parseTable(raw);
  if (!model) return raw;
  const spec = raw.slice(model.specStart, model.specEnd), body = raw.slice(model.bodyStart, model.bodyEnd);
  const thin = text => text.replace(/\\hline\s*\\hline/g, '\\hline');
  const nextBody = weight === 'thick' ? thin(body).replace(/\\hline(?![A-Za-z])/g, '\\hline\\hline') : thin(body);
  const nextSpec = weight === 'thick' ? spec.replace(/\|+/g, '||') : spec.replace(/\|+/g, '|');
  return applyEdits(raw, [{ start: model.specStart, end: model.specEnd, text: nextSpec }, { start: model.bodyStart, end: model.bodyEnd, text: nextBody }]);
}
const WRAP = /\\begin\{minipage\}\{\\linewidth\}\s*\\ragged(right|left)\s*(\\caption[\s\S]*?)\s*\\end\{minipage\}[ \t]*\n?/;
export function captionAlign(raw) {
  const wrap = WRAP.exec(raw);
  return wrap ? (wrap[1] === 'right' ? 'left' : 'right') : 'center';
}
export function tableAlign(raw) {
  const model = parseTable(raw);
  const head = raw.slice(0, model ? model.begin : raw.length).replace(WRAP, '');
  if (/\\raggedright\b/.test(head)) return 'left';
  if (/\\raggedleft\b/.test(head)) return 'right';
  return /\\centering\b|\\begin\{center\}/.test(head) ? 'center' : 'left';
}
export function setTableAlign(raw, value) {
  if (tableAlign(raw) === value) return raw;
  const command = { left: '\\raggedright', center: '\\centering', right: '\\raggedleft' }[value];
  const model = parseTable(raw);
  const limit = model ? model.begin : raw.length;
  const wrap = WRAP.exec(raw);
  const pattern = /\\(?:centering|raggedright|raggedleft)\b/g;
  let match;
  while ((match = pattern.exec(raw)) && match.index < limit) {
    if (wrap && match.index >= wrap.index && match.index < wrap.index + wrap[0].length) continue;
    return raw.slice(0, match.index) + command + raw.slice(match.index + match[0].length);
  }
  const open = /^\\begin\{table\*?\}(?:\[[^\]]*\])?[ \t]*\n?/.exec(raw);
  const at = open ? open[0].length : 0;
  return raw.slice(0, at) + command + '\n' + raw.slice(at);
}
export function setCaptionAlign(raw, value) {
  if (captionAlign(raw) === value) return raw;
  let next = raw.replace(WRAP, (_all, _side, caption) => caption + '\n');
  if (value === 'center') return next;
  const at = next.search(/\\caption(?:\[[^\]]*\])?\s*\{/);
  if (at < 0) return next;
  let end = closeBrace(next, next.indexOf('{', at));
  const label = /^\s*\\label\{[^}]*\}/.exec(next.slice(end));
  if (label) end += label[0].length;
  const side = value === 'left' ? '\\raggedright' : '\\raggedleft';
  return next.slice(0, at) + '\\begin{minipage}{\\linewidth}\n' + side + '\n' + next.slice(at, end) + '\n\\end{minipage}' + next.slice(end);
}

export function floatSpec(raw) {
  const match = /\\begin\{(?:figure|table)\*?\}(\[([^\[\]]*)\])?/.exec(raw || '');
  return match ? (match[2] || '') : '';
}
export function setFloat(raw, spec) {
  const match = /\\begin\{((?:figure|table)\*?)\}(\[[^\[\]]*\])?/.exec(raw || '');
  if (!match) return raw;
  const next = spec ? '[' + spec + ']' : '';
  if ((match[2] || '') === next) return raw;
  return raw.slice(0, match.index) + '\\begin{' + match[1] + '}' + next + raw.slice(match.index + match[0].length);
}
export function captionChunk(raw) {
  const wrap = WRAP.exec(raw || '');
  if (wrap) return { start: wrap.index, end: wrap.index + wrap[0].length };
  const match = /\\caption(?:\[[^\]]*\])?\s*\{/.exec(raw || '');
  if (!match) return null;
  const open = raw.indexOf('{', match.index);
  const end = closeBrace(raw, open);
  let close = end;
  const label = /^\s*\\label\{[^}]*\}/.exec(raw.slice(end));
  if (label) close += label[0].length;
  return { start: match.index, end: close };
}
export function captionBody(raw) {
  const found = /\\caption(?:\[[^\]]*\])?\s*\{/.exec(raw || '');
  if (!found) return '';
  const open = found.index + found[0].length - 1;
  const close = closeBrace(raw, open);
  return close > open ? raw.slice(open + 1, close - 1) : '';
}
export function captionPlace(raw) {
  const chunk = captionChunk(raw);
  const anchor = (raw || '').search(/\\includegraphics\b|\\begin\{tabular/);
  const table = /\\begin\{table/.test(raw || '');
  if (!chunk || anchor < 0) return table ? 'top' : 'bottom';
  return chunk.start < anchor ? 'top' : 'bottom';
}
export function setCaptionPlace(raw, place) {
  const chunk = captionChunk(raw);
  if (!chunk || captionPlace(raw) === place) return raw;
  const piece = raw.slice(chunk.start, chunk.end).trim();
  const rest = (raw.slice(0, chunk.start) + raw.slice(chunk.end)).replace(/\n{3,}/g, '\n\n');
  if (place === 'top') {
    const open = /\\begin\{(?:figure|table)\*?\}(?:\[[^\]]*\])?[ \t]*\n?/.exec(rest);
    if (!open) return raw;
    let at = open.index + open[0].length;
    const center = /^(?:\\centering|\\raggedright|\\raggedleft)\b[ \t]*\n?/.exec(rest.slice(at));
    if (center) at += center[0].length;
    return rest.slice(0, at) + piece + '\n' + rest.slice(at);
  }
  const endEnv = rest.search(/\\end\{(?:figure|table)\*?\}/);
  if (endEnv < 0) return raw;
  return rest.slice(0, endEnv) + piece + '\n' + rest.slice(endEnv);
}

const ROMAN = [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
function roman(value) {
  let n = value, out = '';
  for (const [step, glyph] of ROMAN) while (n >= step) { out += glyph; n -= step; }
  return out || String(value);
}
export function headingRows(text) {
  const source = String(text || '');
  const rank = { section: 1, subsection: 2, subsubsection: 3 };
  const found = [];
  const re = /\\(subsubsection|subsection|section)(\*)?/g;
  let match;
  while ((match = re.exec(source))) {
    if (source[match.index - 1] === '\\') continue;
    const line = source.lastIndexOf('\n', match.index) + 1;
    if (source.slice(line, match.index).includes('%')) continue;
    let i = match.index + match[0].length;
    while (source[i] === ' ' || source[i] === '\n') i++;
    if (source[i] === '[') {
      let depth = 0, end = -1;
      for (let k = i; k < source.length; k++) {
        if (source[k] === '\\') { k++; continue; }
        if (source[k] === '{') depth++;
        else if (source[k] === '}') depth = Math.max(0, depth - 1);
        else if (source[k] === ']' && depth === 0) { end = k; break; }
      }
      if (end < 0) continue;
      i = end + 1;
      while (source[i] === ' ' || source[i] === '\n') i++;
    }
    if (source[i] !== '{') continue;
    let depth = 0, close = -1;
    for (let k = i; k < source.length; k++) {
      if (source[k] === '\\') { k++; continue; }
      if (source[k] === '{') depth++;
      else if (source[k] === '}' && --depth === 0) { close = k; break; }
    }
    if (close < 0) continue;
    found.push({ level: match[1], starred: match[2] === '*', cmd: match.index, titleStart: i + 1, titleEnd: close, title: source.slice(i + 1, close) });
  }
  for (let i = 0; i < found.length; i++) {
    let end = source.search(/\\end\{document\}/);
    if (end < 0) end = source.length;
    for (let j = i + 1; j < found.length; j++) if (rank[found[j].level] <= rank[found[i].level]) { end = found[j].cmd; break; }
    found[i].bodyEnd = end;
  }
  let mode = 'main';
  const counters = [0, 0, 0];
  let cursor = 0;
  const levelIndex = { section: 0, subsection: 1, subsubsection: 2 };
  for (const row of found) {
    const between = source.slice(cursor, row.cmd);
    if (/\\begin\{frontmatter\}/.test(between)) mode = 'front';
    if (/\\end\{frontmatter\}/.test(between)) { mode = 'main'; counters[0] = counters[1] = counters[2] = 0; }
    if (/\\frontmatter\b/.test(between) && !/\\begin\{frontmatter\}|\\end\{frontmatter\}/.test(between)) mode = 'front';
    if (/\\mainmatter\b/.test(between)) { mode = 'main'; counters[0] = counters[1] = counters[2] = 0; }
    if (/\\appendix\b/.test(between)) { mode = 'appendix'; counters[0] = counters[1] = counters[2] = 0; }
    cursor = row.cmd;
    row.matter = mode;
    if (row.starred) { row.number = ''; continue; }
    const level = levelIndex[row.level];
    counters[level] += 1;
    for (let n = level + 1; n < 3; n++) counters[n] = 0;
    row.number = counters.slice(0, level + 1).map((value, index) => {
      if (mode === 'front' && index === 0) return roman(value);
      if (mode === 'appendix' && index === 0) return String.fromCharCode(64 + Math.min(value, 26));
      return String(value);
    }).join('.');
  }
  return found;
}
export function moveHeading(text, index, dir) {
  const rows = headingRows(text);
  const item = rows[index];
  if (!item) return null;
  const rank = { section: 1, subsection: 2, subsubsection: 3 };
  let j = index + dir;
  while (j >= 0 && j < rows.length && rank[rows[j].level] > rank[item.level]) j += dir;
  if (j < 0 || j >= rows.length || rows[j].level !== item.level) return { error: 'Hier gibt es keinen benachbarten Abschnitt derselben Ebene.' };
  const a = rows[Math.min(index, j)], b = rows[Math.max(index, j)];
  return { text: text.slice(0, a.cmd) + text.slice(b.cmd, b.bodyEnd) + text.slice(a.cmd, a.bodyEnd) + text.slice(b.bodyEnd) };
}

// ---------------------------------------------------------------- equations
export function equationInfo(raw) {
  const match = /^\s*\\begin\{(equation|flalign)(\*?)\}([\s\S]*)\\end\{\1\2\}\s*$/.exec(raw || '');
  if (!match) return null;
  let inner = match[3], align = 'center';
  if (match[1] === 'flalign') {
    if (/^\s*&/.test(inner) && !/&\s*$/.test(inner)) { align = 'right'; inner = inner.replace(/^\s*&[ \t]*/, '\n'); }
    else { align = 'left'; inner = inner.replace(/[ \t]*&\s*$/, '\n'); }
    if (/(^|[^\\])&/.test(inner)) return null;  // a real multi-column alignment stays untouched
  } else if (/^\s*\\hfill\b/.test(inner)) { align = 'right'; inner = inner.replace(/^\s*\\hfill[ \t]*/, '\n'); }
  return { env: match[1], star: match[2], inner, body: inner.trim(), align };
}
export function setEquationAlign(raw, align) {
  const info = equationInfo(raw);
  if (!info || info.align === align) return raw;
  const lead = /^\s*/.exec(raw)[0], trail = /\s*$/.exec(raw)[0];
  const env = (align === 'center' ? 'equation' : 'flalign') + info.star;
  const body = align === 'left' ? info.body + ' &' : align === 'right' ? '& ' + info.body : info.body;
  return lead + '\\begin{' + env + '}\n' + body + '\n\\end{' + env + '}' + trail;
}

// ---------------------------------------------------------------- lists
const ITEM = /\\item\b[ \t]*(?:\[((?:[^\[\]{}]|\{[^{}]*\})*)\])?[ \t]*/g;
export function listAt(source, offset) {
  const begins = /\\begin\s*\{(itemize|enumerate|description)\}(?:\[[^\]]*\])?/g;
  let match, found = null;
  while ((match = begins.exec(source)) && match.index <= offset) {
    const close = source.indexOf('\\end{' + match[1] + '}', match.index);
    if (close >= offset) found = { env: match[1], begin: match.index, bodyStart: match.index + match[0].length, end: close, endClose: close + ('\\end{' + match[1] + '}').length };
  }
  if (!found) return null;
  const marks = [];
  ITEM.lastIndex = found.bodyStart;
  let mark;
  while ((mark = ITEM.exec(source)) && mark.index < found.end) marks.push({ mark: mark.index, bodyStart: mark.index + mark[0].length, label: mark[1], text: mark[0] });
  marks.forEach((item, index) => {
    const stop = index + 1 < marks.length ? marks[index + 1].mark : found.end;
    let start = item.bodyStart, end = stop;
    while (end > start && /\s/.test(source[end - 1])) end--;
    let inner = start;
    while (inner < end && /\s/.test(source[inner])) inner++;
    if (inner < end) start = inner;
    item.start = start; item.end = Math.max(start, end); item.stop = stop;
  });
  found.marks = marks;
  found.index = marks.findIndex(item => item.start <= offset && offset <= item.end);
  return found;
}
export function listStyle(list) {
  const labels = list.marks.map(item => item.label);
  if (list.env === 'description') return 'description';
  if (labels.some(label => /rightarrow|→/.test(label || ''))) return 'arrow';
  if (labels.some(label => /^[a-z][.)]$/.test(label || ''))) return 'letter';
  return list.env === 'enumerate' ? 'number' : 'bullet';
}
const markFor = (style, index) => style === 'arrow' ? '\\item[$\\rightarrow$] ' : style === 'letter' ? '\\item[' + String.fromCharCode(97 + index % 26) + ')] ' : '\\item ';
function relabel(source, begin, style) {
  const list = listAt(source, begin);
  if (!list) return source;
  return applyEdits(source, list.marks.map((item, index) => ({ start: item.mark, end: item.bodyStart, text: markFor(style, index) })));
}
// Enter inside an item: the text behind the caret moves into a new item.
export function listSplit(source, offset) {
  const list = listAt(source, offset);
  if (!list || list.index < 0) return null;
  const style = listStyle(list), item = list.marks[list.index];
  const mark = style === 'description' ? '\\item[] ' : markFor(style, list.index + 1);
  const right = source.slice(offset, item.end).replace(/^[ \t]+/, '');
  const left = source.slice(0, offset).replace(/[ \t]+$/, '');
  let text = left + '\n' + mark + right + source.slice(item.end);
  const position = left.length + 1 + mark.length;
  if (style === 'letter') text = relabel(text, list.begin, style);
  return { text, position };
}
// Enter in an empty item: leave the list and continue with a normal paragraph.
export function listExit(source, offset) {
  const list = listAt(source, offset);
  if (!list || list.index < 0) return null;
  const item = list.marks[list.index];
  if (source.slice(item.start, item.end).trim()) return null;
  if (list.marks.length === 1) {
    return { text: source.slice(0, list.begin) + '\\mbox{}' + source.slice(list.endClose), position: list.begin };
  }
  let from = item.mark;
  while (from > 0 && ' \t'.includes(source[from - 1])) from--;
  if (source[from - 1] === '\n') from--;
  const style = listStyle(list), last = list.index === list.marks.length - 1;
  let text = source.slice(0, from) + source.slice(item.end);
  const shift = item.end - from;
  if (!last) {
    if (style === 'letter') text = relabel(text, list.begin, style);
    return { text, position: listAt(text, list.begin).marks[list.index].start };
  }
  const close = list.endClose - shift;
  text = text.slice(0, close) + '\n\n\\mbox{}' + text.slice(close);
  return { text, position: close + 2 };
}
// Backspace at the start of an item: join it with the item before; the first
// item of a list becomes a normal paragraph in front of the list.
export function listJoin(source, offset) {
  const list = listAt(source, offset);
  if (!list || list.index < 0) return null;
  const item = list.marks[list.index], style = listStyle(list);
  if (list.index === 0) {
    const body = source.slice(item.start, item.end);
    if (list.marks.length === 1) {
      const text = source.slice(0, list.begin) + (body || '\\mbox{}') + source.slice(list.endClose);
      return { text, position: list.begin };
    }
    let text = source.slice(0, item.mark) + source.slice(list.marks[1].mark);
    text = text.slice(0, list.begin) + (body || '\\mbox{}') + '\n\n' + text.slice(list.begin);
    if (style === 'letter') text = relabel(text, list.begin + (body || '\\mbox{}').length + 2, style);
    return { text, position: list.begin };
  }
  const before = list.marks[list.index - 1];
  const glue = source.slice(before.start, before.end).trim() && source.slice(item.start, item.end).trim() ? ' ' : '';
  let text = source.slice(0, before.end) + glue + source.slice(item.start);
  if (style === 'letter') text = relabel(text, list.begin, style);
  return { text, position: before.end + glue.length };
}
export function listRestyle(source, offset, style) {
  const list = listAt(source, offset);
  if (!list || list.env === 'description') return null;
  const env = style === 'number' || style === 'letter' ? 'enumerate' : 'itemize';
  const edits = list.marks.map((item, index) => ({ start: item.mark, end: item.bodyStart, text: markFor(style, index) }));
  edits.push({ start: list.begin, end: list.bodyStart, text: source.slice(list.begin, list.bodyStart).replace(/\{(itemize|enumerate)\}/, '{' + env + '}') });
  edits.push({ start: list.end, end: list.endClose, text: '\\end{' + env + '}' });
  return applyEdits(source, edits);
}
export function listMarkText(block) {
  // What the reader sees in front of an item.
  const label = block.mark;
  if (block.list === 'description') return (label || '').replace(/\\[a-zA-Z]+\s*|[{}$]/g, '');
  if (label != null) return /rightarrow/.test(label) ? '→' : label.replace(/\\[a-zA-Z]+\s*|[{}$]/g, '') || '•';
  return block.list === 'enumerate' ? block.number + '.' : '•';
}

// ---------------------------------------------------------------- title page
const ACCENTS = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', c: '\u0327', v: '\u030c', u: '\u0306', '=': '\u0304', '.': '\u0307', r: '\u030a', H: '\u030b', k: '\u0328' };
export function texToPlain(text) {
  return String(text || '')
    .replace(/\\([`'^"~=.]|[cvurHk](?![A-Za-z]))\s*\{?\\?([A-Za-z])\}?/g, (_all, mark, letter) => (letter + ACCENTS[mark]).normalize('NFC'))
    .replace(/\\ss\b\s*(\{\})?/g, 'ß').replace(/\\o\b\s*(\{\})?/g, 'ø').replace(/\\O\b\s*(\{\})?/g, 'Ø')
    .replace(/\\ae\b\s*(\{\})?/g, 'æ').replace(/\\l\b\s*(\{\})?/g, 'ł').replace(/\\i\b\s*(\{\})?/g, 'ı')
    .replace(/\\([&%$#_])/g, '$1').replace(/~/g, ' ').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}
export function plainToTex(text) {
  return String(text || '').replace(/[&%$#_]/g, ch => '\\' + ch);
}
function argAfter(src, at) {
  // [optional]{required} directly after a command that ends at `at`.
  let cursor = at, option = null;
  while (/[ \t]/.test(src[cursor] || '')) cursor++;
  if (src[cursor] === '[') { const end = src.indexOf(']', cursor); if (end < 0) return null; option = { start: cursor + 1, end }; cursor = end + 1; }
  while (/\s/.test(src[cursor] || '')) cursor++;
  if (src[cursor] !== '{') return null;
  const close = closeBrace(src, cursor);
  return { option, start: cursor + 1, end: close - 1, close };
}
function keyValue(src, from, to, key) {
  const match = new RegExp('(^|[,\\s{])' + key + '\\s*=\\s*').exec(src.slice(from, to));
  if (!match) return null;
  let start = from + match.index + match[0].length, end;
  if (src[start] === '{') { end = closeBrace(src, start) - 1; start++; }
  else { end = start; while (end < to && src[end] !== ',' && src[end] !== '\n') end++; }
  return { start, end };
}
const AFF_KEYS = { org: 'organization', dept: 'addressline', city: 'city', country: 'country' };
export function readFront(src) {
  const frontMatch = /\\begin\{frontmatter\}/.exec(src);
  const frontEnd = frontMatch ? src.indexOf('\\end{frontmatter}', frontMatch.index) : -1;
  const els = Boolean(frontMatch && frontEnd > 0);
  const from = els ? frontMatch.index : 0, to = els ? frontEnd : src.length;
  const span = (pattern, lo = 0, hi = src.length) => {
    const re = new RegExp(pattern, 'g'); re.lastIndex = lo;
    const match = re.exec(src);
    if (!match || match.index >= hi) return null;
    const arg = argAfter(src, match.index + match[0].length);
    return arg && { at: match.index, ...arg };
  };
  const title = span('\\\\(?:title|Title)\\b', 0, to), journal = span('\\\\journal\\b');
  const env = name => {
    const open = src.indexOf('\\begin{' + name + '}', from), close = open < 0 ? -1 : src.indexOf('\\end{' + name + '}', open);
    return open < 0 || close < 0 || open > to ? null : { start: open + name.length + 8, end: close };
  };
  const abstract = env('abstract'), keyword = env('keyword');
  const affiliations = [], authors = [];
  if (els) {
    const re = /\\(author|affiliation|address)\b/g; re.lastIndex = from;
    let match;
    while ((match = re.exec(src)) && match.index < to) {
      const arg = argAfter(src, match.index + match[0].length);
      if (!arg) continue;
      const label = arg.option ? src.slice(arg.option.start, arg.option.end) : '';
      if (match[1] === 'author') {
        const body = src.slice(arg.start, arg.end);
        const nameEnd = arg.start + (body.search(/\\(?:corref|fnref|orcidlink|tnoteref)\b/) < 0 ? body.length : body.search(/\\(?:corref|fnref|orcidlink|tnoteref)\b/));
        const orcidIn = /\\orcidlink\{([^}]*)\}/.exec(body);
        const author = { at: match.index, close: arg.close, option: arg.option, labels: label.split(',').map(part => part.trim()).filter(Boolean),
          nameStart: arg.start, nameEnd, argEnd: arg.end, corr: /\\corref\b/.test(body), orcid: orcidIn ? orcidIn[1] : '', email: '', blockEnd: arg.close };
        // \ead and \orcid lines that follow belong to this author.
        let cursor = arg.close;
        for (;;) {
          const next = /^\s*\\(ead|orcid)\b/.exec(src.slice(cursor, to));
          if (!next) break;
          const extra = argAfter(src, cursor + next[0].length);
          if (!extra) break;
          if (next[1] === 'ead' && !author.emailSpan) { author.email = src.slice(extra.start, extra.end); author.emailSpan = { start: extra.start, end: extra.end }; }
          if (next[1] === 'orcid') { author.orcid = author.orcid || src.slice(extra.start, extra.end); author.orcidSpan = { start: cursor, end: extra.close }; }
          cursor = extra.close;
        }
        author.blockEnd = cursor;
        author.name = texToPlain(src.slice(author.nameStart, author.nameEnd));
        authors.push(author);
        re.lastIndex = cursor;
      } else {
        const entry = { at: match.index, close: arg.close, label, start: arg.start, end: arg.end, keyed: /organization\s*=/.test(src.slice(arg.start, arg.end)) };
        for (const [field, key] of Object.entries(AFF_KEYS)) {
          const value = entry.keyed ? keyValue(src, arg.start, arg.end, key) : null;
          entry[field] = value ? texToPlain(src.slice(value.start, value.end)) : '';
        }
        if (!entry.keyed) entry.org = texToPlain(src.slice(arg.start, arg.end));
        affiliations.push(entry);
        re.lastIndex = arg.close;
      }
    }
  }
  const people = authors.map(author => {
    const place = affiliations.find(entry => author.labels.includes(entry.label)) || {};
    return { name: author.name, email: author.email, orcid: author.orcid, org: place.org || '', dept: place.dept || '', city: place.city || '',
      country: place.country || '', corr: author.corr };
  });
  return { els, title, journal, abstract, keyword, authors, affiliations, people, from, to,
    values: { title: title ? src.slice(title.start, title.end) : '', journal: journal ? src.slice(journal.start, journal.end) : '',
      abstract: abstract ? src.slice(abstract.start, abstract.end).trim() : '',
      keywords: keyword ? src.slice(keyword.start, keyword.end).split(/\\sep\b/).map(part => part.replace(/\s+/g, ' ').trim()).filter(Boolean).join(', ') : '' } };
}
const samePlace = (a, b) => ['org', 'dept', 'city', 'country'].every(key => (a[key] || '') === (b[key] || ''));
// Empty parts are left out, so the PDF shows no ", ," for a missing department.
const affiliationText = (label, person) => '\\affiliation[' + label + ']{' + Object.entries(AFF_KEYS)
  .filter(([field]) => field === 'org' || person[field])
  .map(([field, key]) => key + '={' + plainToTex(person[field]) + '}').join(',\n') + '}';

// `next` = {title, journal, abstract, keywords, people:[{origin, name, email, orcid, org, dept, city, country, corr}]}.
// `origin` is the position of the author when the dialog was opened (undefined for a new author).
export function writeFront(src, next) {
  const front = readFront(src);
  const edits = [];
  const same = (a, b) => String(a).replace(/\s+/g, ' ').trim() === String(b).replace(/\s+/g, ' ').trim();
  if (front.title && !same(next.title, front.values.title)) edits.push({ start: front.title.start, end: front.title.end, text: next.title.trim() });
  if (front.journal && !same(next.journal, front.values.journal)) edits.push({ start: front.journal.start, end: front.journal.end, text: plainToTex(next.journal.trim()) });
  else if (!front.journal && next.journal.trim() && front.els) {
    const at = src.indexOf('\\begin{document}');
    if (at >= 0) edits.push({ start: at, end: at, text: '\\journal{' + plainToTex(next.journal.trim()) + '}\n' });
  }
  if (front.abstract && !same(next.abstract, front.values.abstract)) edits.push({ start: front.abstract.start, end: front.abstract.end, text: '\n' + next.abstract.trim() + '\n' });
  if (front.keyword && !same(next.keywords, front.values.keywords)) {
    edits.push({ start: front.keyword.start, end: front.keyword.end, text: '\n' + next.keywords.split(',').map(part => part.trim()).filter(Boolean).join(' \\sep\n') + '\n' });
  }
  let needsOrcid = false;
  if (front.els) {
    const people = next.people.filter(person => person.name.trim());
    const kept = new Set(people.map(person => person.origin).filter(index => index != null));
    const usedLabels = new Set(front.affiliations.map(entry => entry.label).concat(front.authors.flatMap(author => author.labels)));
    const freshLabel = () => { let n = 1; while (usedLabels.has('label' + n)) n++; usedLabels.add('label' + n); return 'label' + n; };
    const added = [];  // affiliations created in this pass: {label, person}
    const placeFor = (person, author) => {
      // Returns the label for this person's affiliation and schedules what has to change.
      const current = author && front.affiliations.find(entry => author.labels.includes(entry.label));
      if (current && samePlace(current, person)) return null;
      if (!person.org && !person.dept && !person.city && !person.country) return null;
      const existing = front.affiliations.find(entry => samePlace(entry, person)) || added.find(entry => samePlace(entry.person, person));
      if (existing) return existing.label;
      const sharers = current ? front.authors.filter((other, index) => other !== author && other.labels.includes(current.label) && kept.has(index)) : [];
      const sharersMove = sharers.length && sharers.every(other => { const p = people.find(row => row.origin === front.authors.indexOf(other)); return p && samePlace(p, person); });
      if (current && current.keyed && (!sharers.length || sharersMove)) {
        if (!current.patched) {
          current.patched = true;
          for (const [field, key] of Object.entries(AFF_KEYS)) {
            if ((current[field] || '') === (person[field] || '')) continue;
            const value = keyValue(src, current.start, current.end, key);
            if (value) edits.push({ start: value.start - (src[value.start - 1] === '{' ? 0 : 0), end: value.end, text: src[value.start - 1] === '{' ? plainToTex(person[field]) : '{' + plainToTex(person[field]) + '}' });
            else edits.push({ start: current.end, end: current.end, text: ',\n' + key + '={' + plainToTex(person[field]) + '}' });
          }
        }
        return null;
      }
      const label = freshLabel();
      added.push({ label, person });
      return label;
    };
    front.authors.forEach((author, index) => {
      const person = people.find(row => row.origin === index);
      if (!person) {  // removed
        let end = author.blockEnd;
        const cor = /^\s*\\cortext\[[^\]]*\]\{[^}]*\}/.exec(src.slice(end, front.to));
        if (author.corr && cor) end += cor[0].length;
        if (src[end] === '\n') end++;
        edits.push({ start: author.at, end, text: '' });
        return;
      }
      if (person.name.trim() !== author.name) edits.push({ start: author.nameStart, end: author.nameEnd, text: plainToTex(person.name.trim()) });
      const orcid = person.orcid.replace(/[^\dXx-]/g, '');
      if (orcid !== author.orcid.replace(/[^\dXx-]/g, '')) {
        const inner = /\\orcidlink\{[^}]*\}/.exec(src.slice(author.nameEnd, author.argEnd));
        if (author.orcidSpan) edits.push({ start: author.orcidSpan.start, end: author.orcidSpan.end, text: '' });
        if (inner) edits.push({ start: author.nameEnd + inner.index, end: author.nameEnd + inner.index + inner[0].length, text: orcid ? '\\orcidlink{' + orcid + '}' : '' });
        else if (orcid) edits.push({ start: author.nameEnd, end: author.nameEnd, text: '\\orcidlink{' + orcid + '}' });
        if (orcid) needsOrcid = true;
      }
      if (person.corr !== author.corr) {
        if (person.corr) {
          edits.push({ start: author.argEnd, end: author.argEnd, text: '\\corref{cor1}' });
          if (!/\\cortext\b/.test(src)) edits.push({ start: author.blockEnd, end: author.blockEnd, text: '\n\\cortext[cor1]{Corresponding author}' });
        } else {
          const cor = /\\corref\{[^}]*\}/.exec(src.slice(author.nameEnd, author.argEnd));
          if (cor) edits.push({ start: author.nameEnd + cor.index, end: author.nameEnd + cor.index + cor[0].length, text: '' });
        }
      }
      if (person.email.trim() !== author.email.trim()) {
        if (author.emailSpan) edits.push({ start: author.emailSpan.start, end: author.emailSpan.end, text: person.email.trim() });
        else if (person.email.trim()) edits.push({ start: author.close, end: author.close, text: '\n\\ead{' + person.email.trim().replace(/[{}]/g, '') + '}' });
      }
      const label = placeFor(person, author);
      if (label) {
        if (author.option) edits.push({ start: author.option.start, end: author.option.end, text: label });
        else edits.push({ start: author.at + 7, end: author.at + 7, text: '[' + label + ']' });
      }
    });
    const fresh = people.filter(person => person.origin == null);
    if (fresh.length || added.length) {
      let text = '';
      for (const person of fresh) {
        let label = placeFor(person, null);
        if (!label && (person.org || person.dept || person.city || person.country)) {
          label = (front.affiliations.find(entry => samePlace(entry, person)) || added.find(entry => samePlace(entry.person, person)))?.label;
        }
        const orcid = person.orcid.replace(/[^\dXx-]/g, '');
        if (orcid) needsOrcid = true;
        text += '\n\\author' + (label ? '[' + label + ']' : '') + '{' + plainToTex(person.name.trim()) + (orcid ? '\\orcidlink{' + orcid + '}' : '') +
          (person.corr ? '\\corref{cor1}' : '') + '}';
        if (person.email.trim()) text += '\n\\ead{' + person.email.trim().replace(/[{}]/g, '') + '}';
        if (person.corr && !/\\cortext\b/.test(src)) text += '\n\\cortext[cor1]{Corresponding author}';
      }
      for (const entry of added) text += '\n' + affiliationText(entry.label, entry.person);
      const anchors = [...front.authors.map(author => author.blockEnd), ...front.affiliations.map(entry => entry.close)];
      const at = anchors.length ? Math.max(...anchors) : (front.title ? front.title.close : front.from + 18);
      edits.push({ start: at, end: at, text });
    }
    // Affiliations that nobody refers to any more go away together with their author.
    const stillUsed = new Set();
    front.authors.forEach((author, index) => {
      const person = people.find(row => row.origin === index);
      if (!person) return;
      const moved = edits.find(edit => author.option && edit.start === author.option.start && edit.end === author.option.end);
      (moved ? [moved.text] : author.labels).forEach(label => stillUsed.add(label));
    });
    for (const entry of front.affiliations) {
      const neededByNew = fresh.some(person => samePlace(entry, person));
      if (entry.label && !stillUsed.has(entry.label) && !neededByNew && front.authors.some(author => author.labels.includes(entry.label))) {
        let end = entry.close; if (src[end] === '\n') end++;
        edits.push({ start: entry.at, end, text: '' });
      }
    }
  }
  let text = applyEdits(src, edits);
  if (needsOrcid && !/\\usepackage(?:\[[^\]]*\])?\{[^}]*\borcidlink\b[^}]*\}/.test(text)) {
    const at = text.indexOf('\\begin{document}');
    if (at >= 0) text = text.slice(0, at) + '\\usepackage{orcidlink}\n' + text.slice(at);
  }
  return text;
}

// ---------------------------------------------------------------- abbreviations
const NOT_ABBR = new Set('PDF PNG JPG JPEG HTML HTTP HTTPS DOI URL ISBN ISSN FIG TAB TEX LATEX IEEE ACM AMS APS MDPI EUR USD GBP CHF EU UN USA UK AT DE CO II III IV VI VII VIII IX XI XII OK'.split(' '));
const UNIT = /^(?:[kMGT]?W(?:h|p|el|th)?|[kM]?t|bn|CO2|[A-Z]{2}\d{2,})$/;
// Schwartz and Hearst (2003): walk backwards through the abbreviation and the
// words in front of the bracket; the first letter has to start a word.
function longForm(short, before) {
  const words = before.trim().split(/\s+/);
  const limit = Math.min(short.length + 5, short.length * 2);
  const long = words.slice(-limit).join(' ');
  let l = long.length - 1;
  for (let s = short.length - 1; s >= 0; s--) {
    const c = short[s].toLowerCase();
    if (!/[a-z0-9]/.test(c)) continue;
    while (l >= 0 && (long[l].toLowerCase() !== c || (s === 0 && l > 0 && /[A-Za-z0-9]/.test(long[l - 1])))) l--;
    if (l < 0) return '';
    l--;
  }
  const found = long.slice(long.lastIndexOf(' ', l) + 1).replace(/[.,;:]+$/, '');
  if (found.length <= short.length || found.split(/\s+/).length > limit || !/^[A-Za-zÀ-ÿ]/.test(found)) return '';
  return found;
}
export function findAbbreviations(source) {
  // "combined heat and power (CHP)": the long form stands in front of the bracket.
  const body = source.slice(Math.max(0, source.indexOf('\\begin{document}')));
  const plain = body.replace(/(?<!\\)%[^\n]*/g, ' ').replace(/\\begin\{description\}[\s\S]*?\\end\{description\}/g, ' ')
    .replace(/\\(?:begin|end)\{[^}]+\}/g, ' ').replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ').replace(/[{}~]/g, ' ');
  const found = new Map();
  for (const match of plain.matchAll(/\(([A-Z][A-Za-z0-9-]{1,9}?)s?\)/g)) {
    const abbr = match[1];
    if (NOT_ABBR.has(abbr) || UNIT.test(abbr) || found.get(abbr) || !/[A-Z].*[A-Z0-9]/.test(abbr)) continue;
    found.set(abbr, longForm(abbr, plain.slice(Math.max(0, match.index - 200), match.index)));
  }
  const counts = new Map();
  for (const match of plain.matchAll(/(?<![A-Za-z0-9-])([A-Z]{2,}[A-Z0-9]*)(?![A-Za-z0-9])/g)) counts.set(match[1], (counts.get(match[1]) || 0) + 1);
  for (const [abbr, count] of counts) {
    if (count >= 3 && !found.has(abbr) && !NOT_ABBR.has(abbr) && !UNIT.test(abbr)) found.set(abbr, '');
  }
  return [...found].map(([abbr, long]) => ({ abbr, long })).sort((a, b) => a.abbr.localeCompare(b.abbr));
}

// ------------------------------------------------------------------ tracked changes
// Words, runs of white space and single other characters are the units of a change.
const diffTokens = text => text.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || [];

// Myers difference of two token lists. Returns hunks {a0,a1,b0,b1} in token positions.
function diffHunks(a, b) {
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const A = a.slice(pre, a.length - suf), B = b.slice(pre, b.length - suf), N = A.length, M = B.length;
  if (!N && !M) return [];
  const whole = [{ a0: pre, a1: pre + N, b0: pre, b1: pre + M }];
  if (!N || !M) return whole;
  const max = Math.min(N + M, 1200), offset = max + 1;
  const v = new Int32Array(2 * max + 3), trace = [];
  let steps = -1;
  for (let d = 0; d <= max && steps < 0; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && A[x] === B[y]) { x++; y++; }
      v[offset + k] = x;
      if (x >= N && y >= M) { steps = d; break; }
    }
  }
  if (steps < 0) return whole;   // too different: treat the whole stretch as one change
  const edits = [];
  let x = N, y = M;
  for (let d = steps; d > 0; d--) {
    const before = trace[d], k = x - y;
    const prevK = k === -d || (k !== d && before[offset + k - 1] < before[offset + k + 1]) ? k + 1 : k - 1;
    const prevX = before[offset + prevK], prevY = prevX - prevK;
    while (x > prevX && y > prevY) { x--; y--; }
    edits.push(x === prevX ? { ins: true, a: prevX, b: prevY } : { ins: false, a: prevX, b: prevY });
    x = prevX; y = prevY;
  }
  edits.reverse();
  const hunks = [];
  for (const edit of edits) {
    const last = hunks.at(-1), gap = last ? edit.a - last.a1 : -1;
    // A single blank between two changed words keeps them in one change.
    if (last && gap >= 0 && gap <= 1 && edit.b - last.b1 === gap && (gap === 0 || /^\s+$/.test(A[last.a1]))) {
      last.a1 = edit.a + (edit.ins ? 0 : 1); last.b1 = edit.b + (edit.ins ? 1 : 0);
    } else hunks.push({ a0: edit.a, a1: edit.a + (edit.ins ? 0 : 1), b0: edit.b, b1: edit.b + (edit.ins ? 1 : 0) });
  }
  return hunks.map(hunk => ({ a0: hunk.a0 + pre, a1: hunk.a1 + pre, b0: hunk.b0 + pre, b1: hunk.b1 + pre }));
}

// Changes between the reference text and the current text, in character positions.
export function textChanges(base, current) {
  if (base === current) return [];
  const a = diffTokens(base), b = diffTokens(current);
  const offsets = list => { const out = [0]; for (const token of list) out.push(out.at(-1) + token.length); return out; };
  const oa = offsets(a), ob = offsets(b);
  return diffHunks(a, b).map(hunk => ({
    base0: oa[hunk.a0], base1: oa[hunk.a1], cur0: ob[hunk.b0], cur1: ob[hunk.b1],
    removed: base.slice(oa[hunk.a0], oa[hunk.a1]), added: current.slice(ob[hunk.b0], ob[hunk.b1]),
  }));
}
// Accepting a change moves the reference; rejecting it restores the old words.
export const acceptChange = (base, change) => base.slice(0, change.base0) + change.added + base.slice(change.base1);
export const rejectChange = (current, change) => current.slice(0, change.cur0) + change.removed + current.slice(change.cur1);
