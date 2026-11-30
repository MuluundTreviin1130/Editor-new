import fs from 'node:fs';
import path from 'node:path';
import { projectMetaDir } from './projects.js';

// Port of manuscript_projection.py and manuscript_styles.py to Node.js ESM

const HEADING_RE = /^\\(section|subsection|subsubsection|paragraph)(\*)?(?:\[[^\]]*\])?\{/;
const STYLE_MACRO_RE = /^\\(emph|textit|textbf|underline|textsf|texttt|textrm|textsc)\{([^{}$\\]*)\}$/;
const TOKEN_RE = new RegExp(
  [
    '\\\\begin\\{[^{}]+\\}(?:\\[[^\\]]*\\])*|\\\\end\\{[^{}]+\\}',
    '\\\\[A-Za-z]+\\*?(?:\\s*\\[[^\\]]*\\])*(?:\\s*\\{[^{}]*\\})*',
    '\\$[^$\\n]+\\$|\\\\\\([^\\n]+?\\\\\\)|\\\\\\[[^\\n]+?\\\\\\]',
    '\\{\\\\(?:footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\\s+[^{}$\\\\]*\\}',
    '\\{\\\\fontfamily\\{[a-z0-9]+\\}\\\\selectfont\\s+[^{}\\\\]*\\}',
    '\\{\\\\fontsize\\{[0-9.]+\\}\\{[0-9.]+\\}\\\\selectfont\\s+[^{}\\\\]*\\}',
    '\\\\(?:textbackslash|textasciitilde|textasciicircum)\\{\\}|\\\\[,;!~_%&$#{}]|---|--|`|\\\'\\\'|``',
  ].join('|'),
  'g'
);

const OBJECT_ENVS = new Set([
  'figure', 'figure*', 'table', 'table*', 'equation', 'equation*',
  'align', 'align*', 'flalign', 'flalign*', 'gather', 'gather*',
  'multline', 'multline*', 'itemize', 'enumerate', 'description',
  'thebibliography', 'verbatim',
]);

const SKIP_COMMANDS = new Set([
  'maketitle', 'newpage', 'clearpage', 'pagebreak', 'centering',
  'noindent', 'label', 'vspace', 'hspace', 'bibliographystyle',
  'bibliography', 'printbibliography', 'appendix', 'linenumbers',
  'nolinenumbers', 'frontmatter', 'begin', 'end', 'setcounter',
]);

const DEFAULT_STYLES = {
  prose: { family: 'template', size: null },
  section: { family: 'template', size: null },
  subsection: { family: 'template', size: null },
  subsubsection: { family: 'template', size: null },
  paragraph: { family: 'template', size: null },
};

const styleStore = new Map();

function stylesFile(projectKey) {
  return path.join(projectMetaDir(projectKey), 'styles.json');
}

export function getParagraphStyles(projectKey) {
  if (styleStore.has(projectKey)) return styleStore.get(projectKey);
  try {
    const saved = JSON.parse(fs.readFileSync(stylesFile(projectKey), 'utf8'));
    if (saved && typeof saved === 'object') {
      styleStore.set(projectKey, saved);
      return saved;
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_STYLES };
}

export function setParagraphStyles(projectKey, styles) {
  const next = { ...DEFAULT_STYLES };
  for (const level of Object.keys(DEFAULT_STYLES)) {
    const entry = styles?.[level];
    if (entry && typeof entry === 'object') {
      next[level] = {
        family: ['template', 'serif', 'sans', 'mono'].includes(entry.family) ? entry.family : 'template',
        size: entry.size != null && Number(entry.size) >= 7 && Number(entry.size) <= 36 ? Number(entry.size) : null,
      };
    }
  }
  styleStore.set(projectKey, next);
  try {
    const target = stylesFile(projectKey);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // non-fatal
  }
  return next;
}

export function closeBrace(text, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
      continue;
    }
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function soften(raw) {
  if (!raw) return '';
  if (raw === '\\mbox{}') return '';
  if (raw === '---') return '—';
  if (raw === '--') return '–';
  if (raw === '~') return '\u00a0';
  if (raw === '\\,') return '\u2009';
  if (raw === '\\textbackslash{}') return '\\';
  if (raw === '\\textasciitilde{}') return '~';
  if (raw === '\\textasciicircum{}') return '^';
  if (/^\\[%&_#{}]$/.test(raw)) return raw[1];
  if (raw === '``') return '“';
  if (raw === "''") return '”';
  if (raw === '\\sep') return ' · ';

  const styleMatch = STYLE_MACRO_RE.exec(raw);
  if (styleMatch) return styleMatch[2];

  const citeMatch = /^\\(?:[A-Za-z]*cite[A-Za-z]*)\*?(?:\s*\[[^\]]*\])*\s*\{([^{}]+)\}$/.exec(raw);
  if (citeMatch) {
    return `[${citeMatch[1]}]`;
  }

  const refMatch = /^\\(?:eq|auto|page|[cC])?ref\*?(?:\[[^\]]*\])?\{([^{}]+)\}$/.exec(raw);
  if (refMatch) {
    return `[${refMatch[1]}]`;
  }

  const footMatch = /^\\footnote\{([\s\S]*)\}$/.exec(raw);
  if (footMatch) {
    return `[Fn: ${footMatch[1].slice(0, 60)}]`;
  }

  return raw;
}

export function tokenizeRuns(source, start, end, citations = {}) {
  const slice = source.slice(start, end);
  const runs = [];
  let cursor = 0;
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(slice)) !== null) {
    if (m.index > cursor) {
      const plain = slice.slice(cursor, m.index);
      runs.push(['text', plain, plain.replace(/~/g, '\u00a0').replace(/---/g, '—').replace(/--/g, '–')]);
    }
    const raw = m[0];
    let display = soften(raw);
    const citeMatch = /^\\(?:[A-Za-z]*cite[A-Za-z]*)\*?(?:\[[^\]]*\])*\s*\{([^{}]+)\}$/.exec(raw);
    if (citeMatch) {
      const keys = citeMatch[1].split(',').map((k) => k.trim()).filter(Boolean);
      const labels = keys.map((k) => citations[k] || k);
      display = `[${labels.join(', ')}]`;
    }
    runs.push(['token', raw, display]);
    cursor = m.index + raw.length;
  }
  if (cursor < slice.length) {
    const tail = slice.slice(cursor);
    runs.push(['text', tail, tail.replace(/~/g, '\u00a0').replace(/---/g, '—').replace(/--/g, '–')]);
  }
  return runs.length ? runs : [['text', '', '']];
}

function stripComments(line) {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') {
      out += line.slice(i, i + 2);
      i++;
      continue;
    }
    if (line[i] === '%') break;
    out += line[i];
  }
  return out;
}

function renderInlineCellHtml(cellTex) {
  let out = escapeHtml(String(cellTex || '').trim());
  out = out.replace(/\\textbf\{([^}]*)\}/g, '<strong>$1</strong>');
  out = out.replace(/\\(?:emph|textit)\{([^}]*)\}/g, '<em>$1</em>');
  out = out.replace(/\\texttt\{([^}]*)\}/g, '<code>$1</code>');
  out = out.replace(/\\([%&_#])/g, '$1');
  out = out.replace(/\$([^$]+)\$/g, '<em>$1</em>');
  out = out.replace(/\\(?:cite[a-zA-Z]*)\{([^}]*)\}/g, '[$1]');
  return out;
}

function renderFigureHtml(raw) {
  const imgMatch = /\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/.exec(raw);
  const capMatch = /\\caption(?:\[[^\]]*\])?\{/.exec(raw);
  let capText = '';
  if (capMatch) {
    const open = capMatch.index + capMatch[0].length - 1;
    const end = closeBrace(raw, open);
    if (end > open) {
      capText = raw.slice(open + 1, end - 1).replace(/\\[a-zA-Z]+\{([^}]*)\}/g, '$1').replace(/[{}]/g, '').trim();
    }
  }
  const imgSrc = imgMatch ? `/project/image?name=${encodeURIComponent(imgMatch[1].trim())}` : '';
  const imgTag = imgSrc ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(capText || imgMatch[1].trim())}">` : '';
  const capTag = capText ? `<figcaption>${escapeHtml(capText)}</figcaption>` : '';
  return `<figure>${imgTag}${capTag}</figure>`;
}

export function renderTableHtml(raw) {
  const capMatch = /\\caption(?:\[[^\]]*\])?\{/.exec(raw);
  let caption = '';
  if (capMatch) {
    const open = capMatch.index + capMatch[0].length - 1;
    const end = closeBrace(raw, open);
    if (end > open) {
      caption = raw.slice(open + 1, end - 1).replace(/\\[a-zA-Z]+\{([^}]*)\}/g, '$1').replace(/[{}]/g, '').trim();
    }
  }
  const tabMatch = /\\begin\{(?:tabularx?|longtable|tabulary)\*?\}(?:\{[^}]*\})?(?:\{[^}]*\})?([\s\S]*?)\\end\{(?:tabularx?|longtable|tabulary)\*?\}/.exec(raw);
  if (!tabMatch) {
    return `<table>${caption ? `<caption>${escapeHtml(caption)}</caption>` : ''}<tr><td>Tabelle</td></tr></table>`;
  }
  const body = tabMatch[1]
    .replace(/\\(?:toprule|midrule|bottomrule|hline|cline\{[^}]*\})/g, '')
    .trim();
  const rowStrings = body.split(/\\\\(?:\[[^\]]*\])?/).map((r) => r.trim()).filter(Boolean);
  const rowsHtml = rowStrings.map((rowStr, idx) => {
    const cells = rowStr.split(/(?<!\\)&/).map((c) => c.trim());
    const tag = idx === 0 ? 'th' : 'td';
    const cellsHtml = cells.map((c) => {
      const multi = /^\\multicolumn\{(\d+)\}\{[^}]*\}\{([\s\S]*)\}$/.exec(c);
      if (multi) {
        const span = Math.max(1, Math.min(20, Number(multi[1]) || 1));
        return `<${tag} colspan="${span}">${renderInlineCellHtml(multi[2])}</${tag}>`;
      }
      return `<${tag}>${renderInlineCellHtml(c)}</${tag}>`;
    }).join('');
    return `<tr>${cellsHtml}</tr>`;
  }).join('');
  return `<table>${caption ? `<caption>${escapeHtml(caption)}</caption>` : ''}<tbody>${rowsHtml}</tbody></table>`;
}

function expandList(source, start, end, citations) {
  const chunk = source.slice(start, end);
  const envMatch = /^\\begin\{(itemize|enumerate)\}(?:\[[^\]]*\])?/.exec(chunk);
  if (!envMatch) return null;
  const env = envMatch[1];
  const innerStart = start + envMatch[0].length;
  const endTag = `\\end{${env}}`;
  const endPos = source.indexOf(endTag, innerStart);
  if (endPos < 0 || endPos > end) return null;

  const inner = source.slice(innerStart, endPos);
  if (/\\begin\{(?:itemize|enumerate|description)\}/.test(inner)) return null;

  const items = [];
  const itemMatches = [...inner.matchAll(/\\item(?:\[([^\]]*)\])?[ \t]*/g)];
  if (!itemMatches.length) return null;

  let listStyle = env === 'enumerate' ? 'number' : 'bullet';
  if (itemMatches[0]?.[1]?.includes('rightarrow')) listStyle = 'arrow';
  else if (itemMatches[0]?.[1] && /^[a-z]\)/.test(itemMatches[0][1])) listStyle = 'letter';

  for (let i = 0; i < itemMatches.length; i++) {
    const m = itemMatches[i];
    const itemStart = innerStart + m.index + m[0].length;
    const rawEnd = i + 1 < itemMatches.length ? innerStart + itemMatches[i + 1].index : endPos;
    let itemEnd = rawEnd;
    while (itemEnd > itemStart && /\s/.test(source[itemEnd - 1])) itemEnd--;
    items.push({
      kind: 'item',
      list: listStyle,
      first: i === 0,
      last: i === itemMatches.length - 1,
      mark: m[1] || (listStyle === 'number' ? `${i + 1}.` : listStyle === 'letter' ? `${String.fromCharCode(97 + i)})` : listStyle === 'arrow' ? '→' : '•'),
      start: itemStart,
      end: itemEnd,
      runs: tokenizeRuns(source, itemStart, itemEnd, citations),
    });
  }
  return items;
}

export function extractHeadings(source) {
  const headings = [];
  const re = /\\(section|subsection|subsubsection|paragraph)(\*)?(?:\[[^\]]*\])?\{/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const open = m.index + m[0].length - 1;
    const close = closeBrace(source, open);
    if (close < 0) continue;
    const titleStart = open + 1;
    const titleEnd = close - 1;
    const title = source.slice(titleStart, titleEnd).replace(/\\[a-zA-Z]+\{([^}]*)\}/g, '$1').replace(/[{}]/g, '').trim();
    headings.push({
      kind: m[1],
      starred: Boolean(m[2]),
      title,
      start: titleStart,
      end: titleEnd,
      cmd: m.index,
    });
    re.lastIndex = close;
  }
  return headings;
}

export function browserBlocks(source, citations = {}) {
  const blocks = [];
  const docStart = source.indexOf('\\begin{document}');
  let cursor = docStart >= 0 ? docStart + '\\begin{document}'.length : 0;
  const docEndMatch = /\\end\{document\}/.exec(source);
  const limit = docEndMatch ? docEndMatch.index : source.length;

  const titleMatch = /\\title(?:\[[^\]]*\])?\{/.exec(source);
  if (titleMatch) {
    const open = titleMatch.index + titleMatch[0].length - 1;
    const close = closeBrace(source, open);
    if (close > open) {
      blocks.push({
        kind: 'title',
        start: open + 1,
        end: close - 1,
        runs: tokenizeRuns(source, open + 1, close - 1, citations),
      });
    }
  }

  for (const m of source.slice(0, Math.min(source.length, cursor + 3000)).matchAll(/\\(author|affiliation)(?:\[([^\]]*)\])?\{/g)) {
    const open = m.index + m[0].length - 1;
    const close = closeBrace(source, open);
    if (close > open) {
      const raw = source.slice(m.index, close);
      let inner = source.slice(open + 1, close - 1);
      if (m[1] === 'affiliation' && /(?:organization|addressline|city|country)\s*=/.test(inner)) {
        const parts = [...inner.matchAll(/(?:organization|addressline|city|country)\s*=\s*\{([^}]*)\}/g)]
          .map((kv) => kv[1].trim())
          .filter(Boolean);
        if (parts.length) inner = parts.join(', ');
      }
      inner = inner
        .replace(/\\corref\{[^}]*\}/g, '*')
        .replace(/\\([`'^"~])\{?([A-Za-z])\}?/g, '$2')
        .replace(/\s+/g, ' ')
        .trim();
      const marker = (m[2] || '').replace(/^label(\d+)$/i, '$1');
      blocks.push({
        kind: 'object',
        objectType: 'metadata',
        marker,
        start: m.index,
        end: close,
        sourceText: raw,
        html: `<p>${escapeHtml(inner)}</p>`,
      });
    }
  }

  const allHeadings = extractHeadings(source);

  const pushProse = (start, end) => {
    while (start < end && /\s/.test(source[start])) start++;
    while (end > start && /\s/.test(source[end - 1])) end--;
    if (start >= end) return;
    const text = source.slice(start, end);
    if (/^\s*%/.test(text) && !text.includes('\n')) return;
    blocks.push({
      kind: 'prose',
      start,
      end,
      runs: tokenizeRuns(source, start, end, citations),
    });
  };

  while (cursor < limit) {
    while (cursor < limit && /\s/.test(source[cursor])) cursor++;
    if (cursor >= limit) break;

    if (source[cursor] === '%') {
      const nl = source.indexOf('\n', cursor);
      cursor = nl < 0 ? limit : nl + 1;
      continue;
    }

    const slice = source.slice(cursor, limit);

    if (slice.startsWith('\\tableofcontents')) {
      const end = cursor + '\\tableofcontents'.length;
      blocks.push({
        kind: 'object',
        objectType: 'toc',
        start: cursor,
        end,
        sourceText: '\\tableofcontents',
        contents: allHeadings.filter((h) => !h.starred || h.title),
      });
      cursor = end;
      continue;
    }

    const absMatch = /^\\begin\{(abstract|keyword)\}/.exec(slice);
    if (absMatch) {
      const kind = absMatch[1];
      const envStart = cursor + absMatch[0].length;
      const envEndTag = `\\end{${kind}}`;
      const envEnd = source.indexOf(envEndTag, envStart);
      if (envEnd >= 0 && envEnd <= limit) {
        if (kind === 'abstract') {
          blocks.push({ kind: 'label', label: 'Abstract', start: cursor, end: envStart });
          pushProse(envStart, envEnd);
        } else {
          let ks = envStart;
          let ke = envEnd;
          while (ks < ke && /\s/.test(source[ks])) ks++;
          while (ke > ks && /\s/.test(source[ke - 1])) ke--;
          blocks.push({
            kind: 'keyword',
            start: ks,
            end: ke,
            runs: tokenizeRuns(source, ks, ke, citations),
          });
        }
        cursor = envEnd + envEndTag.length;
        continue;
      }
    }

    const headMatch = HEADING_RE.exec(slice);
    if (headMatch) {
      const open = cursor + headMatch[0].length - 1;
      const close = closeBrace(source, open);
      if (close > open) {
        blocks.push({
          kind: headMatch[1],
          unnumbered: Boolean(headMatch[2]),
          start: open + 1,
          end: close - 1,
          runs: tokenizeRuns(source, open + 1, close - 1, citations),
        });
        cursor = close;
        continue;
      }
    }

    const envMatch = /^\\begin\{([^{}]+)\}/.exec(slice);
    if (envMatch && OBJECT_ENVS.has(envMatch[1])) {
      const envName = envMatch[1];
      const endTag = `\\end{${envName}}`;
      const endPos = source.indexOf(endTag, cursor + envMatch[0].length);
      if (endPos >= 0) {
        const end = endPos + endTag.length;
        if (envName === 'itemize' || envName === 'enumerate') {
          const items = expandList(source, cursor, end, citations);
          if (items) {
            blocks.push(...items);
            cursor = end;
            continue;
          }
        }
        const raw = source.slice(cursor, end);
        const baseType = envName.replace(/\*$/, '');
        let html = '';
        if (baseType === 'figure') html = renderFigureHtml(raw);
        else if (baseType === 'table') html = renderTableHtml(raw);
        else if (baseType === 'description') {
          const items = [...raw.matchAll(/\\item\[([^\]]*)\]\s*([^\n]*)/g)]
            .map((m) => `<p><strong>${escapeHtml(m[1])}</strong>: ${escapeHtml(m[2])}</p>`)
            .join('');
          html = `<div>${items || escapeHtml(raw)}</div>`;
        } else {
          html = `<p>${escapeHtml(raw.replace(/\\begin\{[^}]+\}|\\end\{[^}]+\}/g, '').trim())}</p>`;
        }
        blocks.push({
          kind: 'object',
          objectType: baseType,
          start: cursor,
          end,
          sourceText: raw,
          html,
        });
        cursor = end;
        continue;
      }
    }

    if (slice.startsWith('\\[') || slice.startsWith('$$')) {
      const closeDelim = slice.startsWith('\\[') ? '\\]' : '$$';
      const endPos = source.indexOf(closeDelim, cursor + 2);
      if (endPos >= 0) {
        const end = endPos + 2;
        const raw = source.slice(cursor, end);
        blocks.push({
          kind: 'object',
          objectType: 'equation',
          start: cursor,
          end,
          sourceText: raw,
        });
        cursor = end;
        continue;
      }
    }

    const skipMatch = /^\\([A-Za-z]+)\*?(?:\[[^\]]*\])?(?:\{[^{}]*\})*/.exec(slice);
    if (skipMatch && SKIP_COMMANDS.has(skipMatch[1])) {
      cursor += skipMatch[0].length;
      continue;
    }

    let pEnd = cursor;
    while (pEnd < limit) {
      const nl = source.indexOf('\n', pEnd);
      const lineEnd = nl < 0 ? limit : nl;
      const line = source.slice(pEnd, lineEnd);
      if (!stripComments(line).trim()) {
        break;
      }
      if (pEnd > cursor) {
        const trimmed = line.trimStart();
        if (
          HEADING_RE.test(trimmed) ||
          /^\\begin\{([^{}]+)\}/.test(trimmed) ||
          trimmed.startsWith('\\tableofcontents') ||
          trimmed.startsWith('\\[') ||
          trimmed.startsWith('$$')
        ) {
          break;
        }
      }
      pEnd = nl < 0 ? limit : nl + 1;
    }
    if (pEnd === cursor) {
      cursor++;
    } else {
      pushProse(cursor, pEnd);
      cursor = pEnd;
    }
  }

  return blocks;
}
