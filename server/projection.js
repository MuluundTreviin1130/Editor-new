import fs from 'node:fs';
import path from 'node:path';
import { projectMetaDir } from './projects.js';

// Port of manuscript_projection.py and manuscript_styles.py to Node.js ESM

const HEADING_RE = /^\\(chapter|section|subsection|subsubsection|paragraph)(\*)?(?:\[[^\]]*\])?\{/;
const STYLE_MACRO_RE = /^\\(emph|textit|textbf|underline|sout|hl|textsubscript|textsuperscript|textsf|texttt|textrm|textsc)\{([^{}$\\]*)\}$/;
const SIZE_GROUP_RE = /^\{\\(?:(?:tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|bfseries|mdseries|itshape|upshape|slshape|scshape|rmfamily|sffamily|ttfamily|normalfont|centering|raggedright|raggedleft)\s*)+([\s\S]*)\}$/;
const FONTSIZE_GROUP_RE = /^\{\\fontsize\{[0-9.]+(?:pt)?\}\{[0-9.]+(?:pt)?\}\\selectfont\s+([\s\S]*)\}$/;
const FONTFAMILY_GROUP_RE = /^\{\\fontfamily\{[a-z0-9]+\}\\selectfont\s+([\s\S]*)\}$/;
const TOKEN_RE = new RegExp(
  [
    '\\\\begin\\{[^{}]+\\}(?:\\[[^\\]]*\\])*|\\\\end\\{[^{}]+\\}',
    '\\\\[A-Za-z]+\\*?(?:\\s*\\[[^\\]]*\\])*(?:\\s*\\{[^{}]*\\})*',
    '\\$[^$\\n]+\\$|\\\\\\([^\\n]+?\\\\\\)|\\\\\\[[^\\n]+?\\\\\\]',
    '\\{\\\\(?:(?:tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|bfseries|mdseries|itshape|upshape|slshape|scshape|rmfamily|sffamily|ttfamily|normalfont|centering|raggedright|raggedleft)\\s*)+(?:[^{}]|\\{[^{}]*\\})*\\}',
    '\\{\\\\fontfamily\\{[a-z0-9]+\\}\\\\selectfont\\s+(?:[^{}]|\\{[^{}]*\\})*\\}',
    '\\{\\\\fontsize\\{[0-9.]+(?:pt)?\\}\\{[0-9.]+(?:pt)?\\}\\\\selectfont\\s+(?:[^{}]|\\{[^{}]*\\})*\\}',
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
  'maketitle', 'newpage', 'clearpage', 'cleardoublepage', 'pagebreak', 'centering',
  'noindent', 'label', 'vspace', 'hspace', 'vfill', 'hfill', 'smallskip', 'medskip', 'bigskip',
  'bibliographystyle', 'bibliography', 'printbibliography', 'appendix', 'linenumbers',
  'nolinenumbers', 'frontmatter', 'mainmatter', 'backmatter', 'begin', 'end', 'setcounter',
  'pagestyle', 'thispagestyle', 'pagenumbering', 'phantomsection', 'addcontentsline',
  'markboth', 'markright', 'fancyhead', 'fancyfoot', 'lhead', 'chead', 'rhead', 'lfoot', 'cfoot', 'rfoot',
  'rule', 'FloatBarrier', 'geometry', 'newgeometry', 'restoregeometry', 'setstretch',
  'selectlanguage', 'raggedbottom', 'flushbottom', 'sloppy', 'fussy', 'allowdisplaybreaks',
  'title', 'author', 'affiliation', 'ead', 'cortext', 'corref',
  'orcid', 'journal', 'date', 'thanks', 'fntext', 'nonumnote',
  'tnoteref', 'tnotetext', 'address', 'sep', 'inst', 'institute',
  'email', 'affil', 'keywords', 'PACS', 'MSC', 'JEL',
  'begingroup', 'endgroup', 'renewcommand', 'newcommand', 'providecommand',
  'DeclareMathOperator', 'setlength', 'addtolength', 'numberwithin',
  'captionsetup', 'hypersetup', 'singlespacing', 'onehalfspacing', 'doublespacing',
]);

const ACCENT_MAP = {
  "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', y: 'ý', c: 'ć', n: 'ń', s: 'ś', z: 'ź', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', Y: 'Ý', C: 'Ć', N: 'Ń', S: 'Ś', Z: 'Ź' },
  '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' },
  '"': { a: 'ä', e: 'ë', i: 'ï', o: 'ö', u: 'ü', y: 'ÿ', A: 'Ä', E: 'Ë', I: 'Ï', O: 'Ö', U: 'Ü' },
  '^': { a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û', A: 'Â', E: 'Ê', I: 'Î', O: 'Ô', U: 'Û' },
  '~': { a: 'ã', n: 'ñ', o: 'õ', A: 'Ã', N: 'Ñ', O: 'Õ' },
  'c': { c: 'ç', C: 'Ç', s: 'ş', S: 'Ş' },
  'v': { c: 'č', s: 'š', z: 'ž', r: 'ř', C: 'Č', S: 'Š', Z: 'Ž', R: 'Ř' },
  'u': { a: 'ă', g: 'ğ', A: 'Ă', G: 'Ğ' },
  'H': { o: 'ő', u: 'ű', O: 'Ő', U: 'Ű' },
};

export function decodeLatexAccents(input) {
  let out = String(input || '');
  out = out
    .replace(/\\ss(?:\{\}|\b)/g, 'ß')
    .replace(/\\ae(?:\{\}|\b)/g, 'æ')
    .replace(/\\AE(?:\{\}|\b)/g, 'Æ')
    .replace(/\\oe(?:\{\}|\b)/g, 'œ')
    .replace(/\\OE(?:\{\}|\b)/g, 'Œ')
    .replace(/\\aa(?:\{\}|\b)/g, 'å')
    .replace(/\\AA(?:\{\}|\b)/g, 'Å')
    .replace(/\\o(?:\{\}|\b)/g, 'ø')
    .replace(/\\O(?:\{\}|\b)/g, 'Ø')
    .replace(/\\l(?:\{\}|\b)/g, 'ł')
    .replace(/\\L(?:\{\}|\b)/g, 'Ł');
  out = out.replace(/\\(['"`^~])\{?\\?([A-Za-z])\}?/g, (full, acc, ch) => {
    const key = ch === 'i' && full.includes('\\i') ? 'i' : ch;
    return ACCENT_MAP[acc]?.[key] || ch;
  });
  out = out.replace(/\\([cvuH])\{([A-Za-z])\}/g, (_full, acc, ch) => ACCENT_MAP[acc]?.[ch] || ch);
  return out;
}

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
  if (raw === '\\;' || raw === '\\:') return '\u2005';
  if (raw === '\\!') return '';
  if (raw === '\\ ') return '\u00a0';
  if (raw === '\\textbackslash{}') return '\\';
  if (raw === '\\textasciitilde{}') return '~';
  if (raw === '\\textasciicircum{}') return '^';
  if (raw === '\\dots' || raw === '\\ldots' || raw === '\\textellipsis') return '…';
  if (raw === '\\textdegree') return '°';
  if (raw === '\\euro') return '€';
  if (raw === '\\textendash') return '–';
  if (raw === '\\textemdash') return '—';
  if (/^\\[%&_#$~{}]$/.test(raw)) return raw[1];
  if (raw === '``') return '“';
  if (raw === "''") return '”';
  if (raw === '\\sep') return ' · ';
  if (/^\\(?:label|index|phantom|vphantom|hphantom|vspace|hspace|markboth|markright|pagestyle|thispagestyle|pagenumbering|setcounter|addcontentsline|selectlanguage|geometry|newgeometry|setstretch|rule)\*?(?:\[[^\]]*\])*(?:\{[^{}]*\})+$/.test(raw)) return '';
  if (/^\\(?:noindent|centering|raggedright|raggedleft|smallskip|medskip|bigskip|vfill|hfill|newline|linebreak|pagebreak|clearpage|cleardoublepage|newpage|par|protect|relax|phantomsection|FloatBarrier|mainmatter|frontmatter|backmatter|tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|bfseries|mdseries|itshape|upshape|slshape|scshape|rmfamily|sffamily|ttfamily|normalfont|parbox|leavevmode)$/.test(raw)) return '';
  if (/^\\(?:begin|end)\{(?:titlepage|frontmatter|minipage|adjustwidth|sloppypar)\}$/.test(raw)) return '';

  // Unwrap font-size / font-family / size-macro / color / style groups recursively so Word view never leaks LaTeX
  let unwrapped = raw;
  for (let guard = 0; guard < 8; guard++) {
    const fsz = FONTSIZE_GROUP_RE.exec(unwrapped);
    if (fsz) {
      unwrapped = fsz[1];
      continue;
    }
    const ffam = FONTFAMILY_GROUP_RE.exec(unwrapped);
    if (ffam) {
      unwrapped = ffam[1];
      continue;
    }
    const sz = SIZE_GROUP_RE.exec(unwrapped);
    if (sz) {
      unwrapped = sz[1];
      continue;
    }
    const sty = STYLE_MACRO_RE.exec(unwrapped);
    if (sty) {
      unwrapped = sty[2];
      continue;
    }
    const colM = /^\\(?:textcolor|colorbox)(?:\[[^\]]*\])?\{[^{}]*\}\{([\s\S]*)\}$/.exec(unwrapped);
    if (colM) {
      unwrapped = colM[1];
      continue;
    }
    const anyStyle = /^\\(?:emph|textit|textbf|underline|uline|sout|hl|textsf|texttt|textrm|textsc|textsuperscript|textsubscript|textnormal|textup|textsl)\{([\s\S]*)\}$/.exec(unwrapped);
    if (anyStyle) {
      unwrapped = anyStyle[1];
      continue;
    }
    const inlineCleaned = unwrapped
      .replace(/\{\\fontsize\{[0-9.]+(?:pt)?\}\{[0-9.]+(?:pt)?\}\\selectfont\s+([^{}]*)\}/g, '$1')
      .replace(/\{\\fontfamily\{[a-z0-9]+\}\\selectfont\s+([^{}]*)\}/g, '$1')
      .replace(/\{\\(?:(?:tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|bfseries|mdseries|itshape|upshape|slshape|scshape|rmfamily|sffamily|ttfamily|normalfont|centering)\s*)+([^{}]*)\}/g, '$1')
      .replace(/\\(?:textcolor|colorbox)(?:\[[^\]]*\])?\{[^{}]*\}\{([^{}]*)\}/g, '$1')
      .replace(/\\(?:textbf|textit|emph|underline|uline|sout|hl|textsf|texttt|textrm|textsc|textsuperscript|textsubscript)\{([^{}]*)\}/g, '$1');
    if (inlineCleaned !== unwrapped) {
      unwrapped = inlineCleaned;
      continue;
    }
    break;
  }
  if (unwrapped !== raw) {
    return decodeLatexAccents(unwrapped)
      .replace(/\\(?:textcolor|colorbox)(?:\[[^\]]*\])?\{[^{}]*\}\{([^{}]*)\}/g, '$1')
      .replace(/\\(?:textbf|textit|emph|underline|uline|sout|hl|textsf|texttt|textrm|textsc|textsuperscript|textsubscript)\{([^{}]*)\}/g, '$1')
      .replace(/\\(?:tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|bfseries|mdseries|itshape|upshape|slshape|scshape|rmfamily|sffamily|ttfamily|normalfont|centering|raggedright|raggedleft|noindent|par|smallskip|medskip|bigskip|vfill|hfill|newline|linebreak|pagebreak|clearpage|newpage|FloatBarrier)\b/g, '')
      .replace(/\\,/g, '\u2009')
      .replace(/\\([%&_#$~{}])/g, '$1')
      .replace(/~/g, '\u00a0')
      .replace(/---/g, '—')
      .replace(/--/g, '–')
      .trim();
  }

  const colorMatch = /^\\(?:textcolor|colorbox)(?:\[[^\]]*\])?\{[^{}]*\}\{([^{}]*)\}$/.exec(raw);
  if (colorMatch) return decodeLatexAccents(colorMatch[1]);

  const hrefMatch = /^\\href\{[^{}]*\}\{([^{}]*)\}$/.exec(raw);
  if (hrefMatch) return decodeLatexAccents(hrefMatch[1]);

  const urlMatch = /^\\url\{([^{}]*)\}$/.exec(raw);
  if (urlMatch) return urlMatch[1];

  const draftNoteMatch = /^\\draftnote\{([^{}]*)\}$/.exec(raw);
  if (draftNoteMatch) return `[Notiz: ${draftNoteMatch[1]}]`;

  const citeMatch = /^\\(?:[A-Za-z]*cite[A-Za-z]*)\*?(?:\s*\[[^\]]*\])*\s*\{([^{}]+)\}$/.exec(raw);
  if (citeMatch) {
    return `[${citeMatch[1]}]`;
  }

  const refMatch = /^\\(?:eq|auto|page|[cC])?ref\*?(?:\[[^\]]*\])?\{([^{}]+)\}$/.exec(raw);
  if (refMatch) {
    return `${refMatch[1]}`;
  }

  const footMatch = /^\\footnote\{([\s\S]*)\}$/.exec(raw);
  if (footMatch) {
    return `[Fn: ${footMatch[1].slice(0, 60)}]`;
  }

  const accented = decodeLatexAccents(raw);
  if (accented !== raw) return accented;

  return raw;
}

function stripComments(line) {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '%' && (i === 0 || line[i - 1] !== '\\')) {
      break;
    }
    out += line[i];
  }
  return out;
}

function cleanLatexMathFragment(expr) {
  let out = String(expr || '');
  out = out
    .replace(/\\label\{[^{}]*\}/g, '')
    .replace(/\\(?:left|right)\s*([()[\]|.]|\\[{}])/g, (_m, d) => (d === '.' ? '' : d.replace(/^\\/, '')))
    .replace(/\\(?:mathrm|text|operatorname|mathbf|mathit|mathcal|mathbb)\{([^{}]*)\}/g, '$1')
    .replace(/\\bar\{([^{}]+)\}/g, '$1\u0304')
    .replace(/\\hat\{([^{}]+)\}/g, '$1\u0302')
    .replace(/\\tilde\{([^{}]+)\}/g, '$1\u0303')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
  const SYMBOLS = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
    zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
    nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ',
    chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ',
    Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', ell: 'ℓ',
    cdot: '·', times: '×', le: '≤', leq: '≤', ge: '≥', geq: '≥', pm: '±', mp: '∓',
    infty: '∞', approx: '≈', sim: '∼', ne: '≠', neq: '≠', equiv: '≡', propto: '∝',
    in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', partial: '∂', nabla: '∇',
    sum: '∑', int: '∫', prod: '∏', to: '→', rightarrow: '→', leftarrow: '←',
    dots: '…', ldots: '…', cdots: '⋯', quad: ' ', qquad: '  ',
  };
  out = out.replace(/\\([A-Za-z]+)\b/g, (full, name) => (SYMBOLS[name] !== undefined ? SYMBOLS[name] : ''));
  out = out.replace(/\\([,;:])/g, '\u2009').replace(/\\!/g, '').replace(/\\([%&_#{}])/g, '$1');
  // Convert superscripts and subscripts into clean HTML tags (escape remaining text safely first)
  out = escapeHtml(out)
    .replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>')
    .replace(/\^([A-Za-z0-9+\-*])/g, '<sup>$1</sup>')
    .replace(/_\{([^{}]+)\}/g, '<sub>$1</sub>')
    .replace(/_([A-Za-z0-9+\-*])/g, '<sub>$1</sub>')
    .replace(/[{}]/g, '');
  return out;
}

function cleanPlainLatexText(raw, citations = {}, labelMap = {}) {
  let s = decodeLatexAccents(String(raw || ''));
  s = s
    .replace(/\\label\{[^{}]*\}/g, '')
    .replace(/\\(?:centering|raggedright|raggedleft|noindent|small|footnotesize|scriptsize|tiny|normalsize|large|Large)\b/g, '')
    .replace(/\\(?:[A-Za-z]*cite[A-Za-z]*)\*?(?:\s*\[[^\]]*\])*\s*\{([^{}]+)\}/g, (_m, keys) => {
      const labels = keys.split(',').map((k) => citations[k.trim()] || k.trim()).filter(Boolean);
      return `[${labels.join(', ')}]`;
    })
    .replace(/\\eqref\{([^{}]+)\}/g, (_m, k) => (labelMap[k.trim()] ? `(${labelMap[k.trim()]})` : `(${k.trim()})`))
    .replace(/\\(?:auto|page|[cC])?ref\*?(?:\[[^\]]*\])?\{([^{}]+)\}/g, (_m, k) => (labelMap[k.trim()] || k.trim()))
    .replace(/\\ensuremath\{([^{}]*)\}/g, (_m, inner) => cleanLatexMathFragment(inner).replace(/<[^>]+>/g, ''))
    .replace(/\$([^$]+)\$/g, (_m, inner) => cleanLatexMathFragment(inner).replace(/<[^>]+>/g, ''))
    .replace(/\\(?:textbf|textit|emph|texttt|textrm|textsf|underline|textsc|text)\{([^{}]*)\}/g, '$1')
    .replace(/\\textsuperscript\{([^{}]*)\}/g, '$1')
    .replace(/\\textsubscript\{([^{}]*)\}/g, '$1')
    .replace(/\\[,;:]/g, '\u2009')
    .replace(/\\!/g, '')
    .replace(/\\([%&_#{}])/g, '$1')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/~/g, '\u00a0')
    .replace(/``/g, '“')
    .replace(/''/g, '”')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

function renderInlineCellHtml(cellTex, citations = {}, labelMap = {}) {
  let raw = decodeLatexAccents(String(cellTex || '').trim());
  raw = raw
    .replace(/\\label\{[^{}]*\}/g, '')
    .replace(/\\(?:centering|raggedright|raggedleft|arraybackslash|small|footnotesize|scriptsize|tiny|normalsize)\b/g, '')
    .replace(/\\(?:shortstack|makecell)(?:\[[^\]]*\])?\{([^{}]*)\}/g, '$1');

  // Extract math tokens and formatting cleanly using placeholders before escaping HTML
  const slots = [];
  const stash = (html) => {
    const id = `\u0000SLOT${slots.length}\u0000`;
    slots.push(html);
    return id;
  };

  raw = raw.replace(/\\\\(?:\s*\[[^\]]*\])?|\\newline\b/g, () => stash('<br>'));

  raw = raw.replace(/\\ensuremath\{([^{}]*)\}/g, (_m, inner) => stash(cleanLatexMathFragment(inner)));
  raw = raw.replace(/\$([^$]+)\$/g, (_m, inner) => stash(cleanLatexMathFragment(inner)));
  raw = raw.replace(/\\(?:[A-Za-z]*cite[A-Za-z]*)\*?(?:\s*\[[^\]]*\])*\s*\{([^{}]+)\}/g, (_m, keys) => {
    const labels = keys.split(',').map((k) => citations[k.trim()] || k.trim()).filter(Boolean);
    return stash(`[${escapeHtml(labels.join(', '))}]`);
  });
  raw = raw.replace(/\\eqref\{([^{}]+)\}/g, (_m, k) => stash(`(${escapeHtml(labelMap[k.trim()] || k.trim())})`));
  raw = raw.replace(/\\(?:auto|page|[cC])?ref\*?(?:\[[^\]]*\])?\{([^{}]+)\}/g, (_m, k) => stash(escapeHtml(labelMap[k.trim()] || k.trim())));
  raw = raw.replace(/\\textbf\{([^{}]*)\}/g, (_m, t) => stash(`<strong>${escapeHtml(cleanPlainLatexText(t, citations, labelMap))}</strong>`));
  raw = raw.replace(/\\(?:emph|textit)\{([^{}]*)\}/g, (_m, t) => stash(`<em>${escapeHtml(cleanPlainLatexText(t, citations, labelMap))}</em>`));
  raw = raw.replace(/\\texttt\{([^{}]*)\}/g, (_m, t) => stash(`<code>${escapeHtml(cleanPlainLatexText(t, citations, labelMap))}</code>`));
  raw = raw.replace(/\\textsuperscript\{([^{}]*)\}/g, (_m, t) => stash(`<sup>${escapeHtml(cleanPlainLatexText(t, citations, labelMap))}</sup>`));
  raw = raw.replace(/\\textsubscript\{([^{}]*)\}/g, (_m, t) => stash(`<sub>${escapeHtml(cleanPlainLatexText(t, citations, labelMap))}</sub>`));

  // Convert bare math expressions (like R^2 or \rho) that sometimes appear inside table cells without $...$
  raw = raw
    .replace(/\\[,;:]/g, '\u2009')
    .replace(/\\!/g, '')
    .replace(/\\([%&_#{}])/g, '$1')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/~/g, '\u00a0')
    .replace(/``/g, '“')
    .replace(/''/g, '”');

  // Remaining simple Greek or power notations inside cell text
  raw = raw
    .replace(/\\rho\b/g, 'ρ')
    .replace(/\\varepsilon\b|\\epsilon\b/g, 'ε')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\eta\b/g, 'η')
    .replace(/\\mu\b/g, 'μ')
    .replace(/\\sigma\b/g, 'σ')
    .replace(/\\Delta\b/g, 'Δ')
    .replace(/\\pm\b/g, '±')
    .replace(/\\times\b/g, '×')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\le(?:q)?\b/g, '≤')
    .replace(/\\ge(?:q)?\b/g, '≥')
    .replace(/\\[A-Za-z]+\*?\{([^{}]*)\}/g, '$1')
    .replace(/\\[A-Za-z]+\*?\b/g, '')
    .replace(/[{}]/g, '');

  let out = escapeHtml(raw)
    .replace(/\b([A-Za-z])\^(\d+)\b/g, '$1<sup>$2</sup>')
    .replace(/\b([A-Za-z])_(\d+)\b/g, '$1<sub>$2</sub>');

  out = out.replace(/\u0000SLOT(\d+)\u0000/g, (_m, idx) => slots[Number(idx)] || '');
  return out.replace(/\s+/g, ' ').trim();
}

function skipEnvArguments(text, startPos, envName) {
  let pos = startPos;
  const skipWs = () => {
    while (pos < text.length && /\s/.test(text[pos])) pos++;
  };
  skipWs();
  // Optional placement argument e.g. [t], [b], [c]
  if (text[pos] === '[') {
    const close = text.indexOf(']', pos + 1);
    if (close >= 0) pos = close + 1;
  }
  skipWs();
  // tabularx / tabulary take {width}{colspec}; tabular / longtable take {colspec}
  const braceArgs = /^(?:tabularx|tabulary)\*?$/.test(envName) ? 2 : 1;
  for (let k = 0; k < braceArgs; k++) {
    skipWs();
    if (text[pos] === '{') {
      const close = closeBrace(text, pos);
      if (close > pos) pos = close;
    }
    // Some tabularx tables have optional [t] between {width} and {colspec}
    skipWs();
    if (k === 0 && text[pos] === '[') {
      const close = text.indexOf(']', pos + 1);
      if (close >= 0) pos = close + 1;
    }
  }
  return pos;
}

function parseBracedMacro(cell, macroName, argCount) {
  const re = new RegExp(`^\\\\${macroName}\\*?\\s*\\{`);
  const m = re.exec(cell);
  if (!m) return null;
  let pos = m.index + m[0].length - 1;
  const args = [];
  for (let i = 0; i < argCount; i++) {
    while (pos < cell.length && /\s/.test(cell[pos])) pos++;
    if (cell[pos] === '[' && i > 0) {
      const closeB = cell.indexOf(']', pos + 1);
      if (closeB >= 0) pos = closeB + 1;
      while (pos < cell.length && /\s/.test(cell[pos])) pos++;
    }
    if (cell[pos] !== '{') return null;
    const close = closeBrace(cell, pos);
    if (close <= pos) return null;
    args.push(cell.slice(pos + 1, close - 1));
    pos = close;
  }
  return { args, rest: cell.slice(pos).trim() };
}

function renderFigureHtml(raw, citations = {}, labelMap = {}) {
  const imgMatch = /\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/.exec(raw);
  const capMatch = /\\caption(?:\[[^\]]*\])?\{/.exec(raw);
  let capText = '';
  if (capMatch) {
    const open = capMatch.index + capMatch[0].length - 1;
    const end = closeBrace(raw, open);
    if (end > open) {
      capText = cleanPlainLatexText(raw.slice(open + 1, end - 1), citations, labelMap);
    }
  }
  const imgName = imgMatch ? imgMatch[1].trim() : '';
  const imgSrc = imgName ? `/project/image?name=${encodeURIComponent(imgName)}` : '';
  const imgTag = imgSrc ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(capText || imgName)}">` : '';
  const capTag = capText ? `<figcaption>${escapeHtml(capText)}</figcaption>` : '';
  return `<figure>${imgTag}${capTag}</figure>`;
}

export function renderTableHtml(raw, citations = {}, labelMap = {}) {
  const capMatch = /\\caption(?:\[[^\]]*\])?\{/.exec(raw);
  let caption = '';
  if (capMatch) {
    const open = capMatch.index + capMatch[0].length - 1;
    const end = closeBrace(raw, open);
    if (end > open) {
      caption = cleanPlainLatexText(raw.slice(open + 1, end - 1), citations, labelMap);
    }
  }
  const beginRe = /\\begin\{(tabularx?|longtable|tabulary)\*?\}/;
  const beginMatch = beginRe.exec(raw);
  if (!beginMatch) {
    return `<table>${caption ? `<caption>${escapeHtml(caption)}</caption>` : ''}<tr><td>Tabelle</td></tr></table>`;
  }
  const envName = beginMatch[1];
  const bodyStart = skipEnvArguments(raw, beginMatch.index + beginMatch[0].length, envName);
  const endTag = `\\end{${envName}}`;
  const bodyEnd = raw.indexOf(endTag, bodyStart);
  const rawBody = bodyEnd >= 0 ? raw.slice(bodyStart, bodyEnd) : raw.slice(bodyStart);

  // Strip comments and booktabs/table rules cleanly (including \cmidrule(lr){2-4})
  const cleanedLines = rawBody
    .split('\n')
    .map((line) => stripComments(line))
    .join('\n')
    .replace(/\\(?:toprule|midrule|bottomrule|hline|endfirsthead|endhead|endfoot|endlastfoot)\b/g, '')
    .replace(/\\cmidrule(?:\([^)]*\))?\{[^{}]*\}/g, '')
    .replace(/\\cline\{[^{}]*\}/g, '')
    .replace(/\\addlinespace(?:\[[^\]]*\])?/g, '')
    .replace(/\\rowcolor(?:\[[^\]]*\])?\{[^{}]*\}/g, '')
    .replace(/\\cellcolor(?:\[[^\]]*\])?\{[^{}]*\}/g, '')
    .trim();

  // Split rows ONLY at top-level \\ (brace depth 0) so \shortstack{A\\B} inside \multirow stays intact
  const rawRows = [];
  let rowBuf = '';
  let depth = 0;
  for (let i = 0; i < cleanedLines.length; i++) {
    const ch = cleanedLines[i];
    if (ch === '{' && cleanedLines[i - 1] !== '\\') {
      depth++;
      rowBuf += ch;
      continue;
    }
    if (ch === '}' && cleanedLines[i - 1] !== '\\') {
      depth = Math.max(0, depth - 1);
      rowBuf += ch;
      continue;
    }
    if (depth === 0 && ch === '\\' && cleanedLines[i + 1] === '\\') {
      rawRows.push(rowBuf);
      rowBuf = '';
      i++; // skip second backslash
      // skip optional spacing like [4pt]
      let probe = i + 1;
      while (probe < cleanedLines.length && (cleanedLines[probe] === ' ' || cleanedLines[probe] === '\t')) probe++;
      if (cleanedLines[probe] === '[') {
        const closeB = cleanedLines.indexOf(']', probe + 1);
        if (closeB > probe) i = closeB;
      }
      continue;
    }
    rowBuf += ch;
  }
  if (rowBuf.trim()) rawRows.push(rowBuf);

  const rowStrings = rawRows
    .map((r) => r.trim())
    .filter((r) => r && !/^\\(?:label|caption|end|begin)\b/.test(r));

  const activeRowspans = [];
  const rowsHtml = rowStrings.map((rowStr, idx) => {
    const cells = rowStr.split(/(?<!\\)&/).map((c) => c.trim());
    const tag = idx === 0 ? 'th' : 'td';
    let colIdx = 0;
    const parts = [];
    for (const c of cells) {
      let cell = c;
      let colspan = 1;
      let rowspan = 1;
      const multiCol = parseBracedMacro(cell, 'multicolumn', 3);
      if (multiCol) {
        colspan = Math.max(1, Math.min(20, Number(multiCol.args[0]) || 1));
        cell = multiCol.args[2].trim();
      }
      const multiRow = parseBracedMacro(cell, 'multirow', 3);
      if (multiRow) {
        rowspan = Math.max(1, Math.min(20, Math.abs(Number(multiRow.args[0]) || 1)));
        cell = multiRow.args[2].trim();
      }
      if (!cell && colspan === 1 && rowspan === 1 && (activeRowspans[colIdx] || 0) > 0) {
        activeRowspans[colIdx] -= 1;
        colIdx += 1;
        continue;
      }
      while ((activeRowspans[colIdx] || 0) > 0) {
        activeRowspans[colIdx] -= 1;
        colIdx += 1;
      }
      if (rowspan > 1) {
        for (let k = 0; k < colspan; k++) {
          activeRowspans[colIdx + k] = Math.max(activeRowspans[colIdx + k] || 0, rowspan - 1);
        }
      }
      colIdx += colspan;
      const attrs = (colspan > 1 ? ` colspan="${colspan}"` : '') + (rowspan > 1 ? ` rowspan="${rowspan}"` : '');
      parts.push(`<${tag}${attrs}>${renderInlineCellHtml(cell, citations, labelMap)}</${tag}>`);
    }
    return `<tr>${parts.join('')}</tr>`;
  }).join('');
  return `<table>${caption ? `<caption>${escapeHtml(caption)}</caption>` : ''}<tbody>${rowsHtml}</tbody></table>`;
}

function buildLabelMap(source) {
  const map = {};
  const counters = [0, 0, 0, 0];
  const levelOf = { section: 0, subsection: 1, subsubsection: 2, paragraph: 3 };
  let figNo = 0;
  let tabNo = 0;
  let eqNo = 0;
  let activeEnv = '';
  let activeNumber = '';

  const tokenRe = /\\(section|subsection|subsubsection|paragraph)(\*)?(?:\[[^\]]*\])?\{|\\begin\{(figure|table|equation|align|flalign|gather|multline)(\*?)\}|\\end\{(figure|table|equation|align|flalign|gather|multline)\*?\}|\\label\{([^{}]+)\}/g;
  let m;
  while ((m = tokenRe.exec(source)) !== null) {
    if (m[1]) {
      if (!m[2]) {
        const lvl = levelOf[m[1]];
        counters[lvl] += 1;
        for (let i = lvl + 1; i < 4; i++) counters[i] = 0;
        activeEnv = 'section';
        activeNumber = counters.slice(0, lvl + 1).join('.');
      } else {
        activeEnv = '';
        activeNumber = '';
      }
    } else if (m[3]) {
      const env = m[3];
      const starred = Boolean(m[4]);
      activeEnv = env;
      if (env === 'figure') activeNumber = String(++figNo);
      else if (env === 'table') activeNumber = String(++tabNo);
      else if (!starred) activeNumber = String(++eqNo);
      else activeNumber = '';
    } else if (m[5]) {
      if (activeEnv === m[5]) {
        activeEnv = '';
        activeNumber = '';
      }
    } else if (m[6]) {
      const key = m[6].trim();
      if (key && activeNumber) map[key] = activeNumber;
    }
  }
  return map;
}

export function tokenizeRuns(source, start, end, citations = {}, labelMap = {}) {
  const slice = source.slice(start, end);
  const runs = [];
  let cursor = 0;
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(slice)) !== null) {
    if (m.index > cursor) {
      const plain = slice.slice(cursor, m.index);
      runs.push(['text', plain, decodeLatexAccents(plain).replace(/~/g, '\u00a0').replace(/---/g, '—').replace(/--/g, '–')]);
    }
    const raw = m[0];
    let display = soften(raw);
    const citeMatch = /^\\(?:[A-Za-z]*cite[A-Za-z]*)\*?(?:\s*\[[^\]]*\])*\s*\{([^{}]+)\}$/.exec(raw);
    if (citeMatch) {
      const keys = citeMatch[1].split(',').map((k) => k.trim()).filter(Boolean);
      const labels = keys.map((k) => citations[k] || k);
      display = `[${labels.join(', ')}]`;
    } else {
      const eqRefMatch = /^\\eqref\{([^{}]+)\}$/.exec(raw);
      const refMatch = /^\\(?:auto|page|[cC])?ref\*?(?:\[[^\]]*\])?\{([^{}]+)\}$/.exec(raw);
      if (eqRefMatch) {
        const key = eqRefMatch[1].trim();
        display = labelMap[key] ? `(${labelMap[key]})` : `(${key})`;
      } else if (refMatch) {
        const key = refMatch[1].trim();
        display = labelMap[key] || key;
      }
    }
    runs.push(['token', raw, display]);
    cursor = m.index + raw.length;
  }
  if (cursor < slice.length) {
    const tail = slice.slice(cursor);
    runs.push(['text', tail, decodeLatexAccents(tail).replace(/~/g, '\u00a0').replace(/---/g, '—').replace(/--/g, '–')]);
  }
  return runs.length ? runs : [['text', '', '']];
}

function expandList(source, start, end, citations, labelMap = {}) {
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
      runs: tokenizeRuns(source, itemStart, itemEnd, citations, labelMap),
    });
  }
  return items;
}

export function extractHeadings(source) {
  const headings = [];
  const re = /\\(chapter|section|subsection|subsubsection|paragraph)(\*)?(?:\[[^\]]*\])?\{/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const open = m.index + m[0].length - 1;
    const close = closeBrace(source, open);
    if (close < 0) continue;
    const titleStart = open + 1;
    const titleEnd = close - 1;
    const title = cleanPlainLatexText(source.slice(titleStart, titleEnd));
    headings.push({
      kind: m[1] === 'chapter' ? 'section' : m[1],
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

function cleanFrontText(raw) {
  return decodeLatexAccents(String(raw || ''))
    .replace(/\\corref\{[^{}]*\}/g, '')
    .replace(/\\tnoteref\{[^{}]*\}/g, '')
    .replace(/\\fnref\{[^{}]*\}/g, '')
    .replace(/\\(?:textbf|textit|emph|textrm|textsf|texttt|underline)\{([^{}]*)\}/g, '$1')
    .replace(/\\([%&_#{}])/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function skipBalancedCommand(source, cursor, limit) {
  const head = /^\\([A-Za-z]+)\*?/.exec(source.slice(cursor, limit));
  if (!head || !SKIP_COMMANDS.has(head[1])) return -1;
  let pos = cursor + head[0].length;
  // Consume any optional [...] or brace {...} arguments attached to the skipped command
  let consumed = false;
  while (pos < limit) {
    let probe = pos;
    while (probe < limit && (source[probe] === ' ' || source[probe] === '\t')) probe++;
    if (probe < limit && source[probe] === '[') {
      const closeBracket = source.indexOf(']', probe + 1);
      if (closeBracket >= 0 && closeBracket < limit) {
        pos = closeBracket + 1;
        consumed = true;
        continue;
      }
      break;
    }
    if (probe < limit && source[probe] === '{') {
      const close = closeBrace(source, probe);
      if (close > probe && close <= limit) {
        pos = close;
        consumed = true;
        continue;
      }
      break;
    }
    break;
  }
  return consumed ? pos : cursor + head[0].length;
}

function extractFrontmatterBlock(source, docStart, limit) {
  const fmBegin = source.indexOf('\\begin{frontmatter}', docStart >= 0 ? docStart : 0);
  const fmEnd = fmBegin >= 0 ? source.indexOf('\\end{frontmatter}', fmBegin) : -1;
  const searchStart = 0;
  const searchEnd = fmEnd >= 0 ? fmEnd : Math.min(limit, (docStart >= 0 ? docStart : 0) + 3500);
  const region = source.slice(searchStart, searchEnd);

  const journalMatch = /\\journal\{([^{}]*)\}/.exec(region);
  const journal = journalMatch ? cleanFrontText(journalMatch[1]) : '';

  const authors = [];
  const affiliations = [];
  const corNotes = [];
  let firstOffset = -1;
  let lastOffset = -1;
  const track = (s, e) => {
    if (firstOffset < 0 || s < firstOffset) firstOffset = s;
    if (e > lastOffset) lastOffset = e;
  };

  const cmdRe = /\\(author|affiliation|ead|cortext|orcid|address|affil)\*?(\[[^\]]*\])?\{/g;
  let m;
  while ((m = cmdRe.exec(region)) !== null) {
    const cmd = m[1];
    const opt = m[2] ? m[2].slice(1, -1).trim() : '';
    const open = m.index + m[0].length - 1;
    const close = closeBrace(region, open);
    if (close <= open) continue;
    const body = region.slice(open + 1, close - 1);
    cmdRe.lastIndex = close;
    track(m.index, close);

    if (cmd === 'author') {
      const isCor = /\\corref\{/.test(body);
      const markers = opt
        .split(',')
        .map((s) => s.trim().replace(/^label(\d+)$/i, '$1'))
        .filter(Boolean);
      const name = cleanFrontText(body);
      if (name) authors.push({ name, markers, corresponding: isCor, email: '' });
    } else if (cmd === 'ead') {
      const email = cleanFrontText(body);
      if (email && authors.length) {
        if (!authors[authors.length - 1].email) authors[authors.length - 1].email = email;
      }
    } else if (cmd === 'affiliation' || cmd === 'affil' || cmd === 'address') {
      const marker = opt.replace(/^label(\d+)$/i, '$1');
      let text = '';
      if (/(?:organization|addressline|city|country)\s*=/.test(body)) {
        const parts = [...body.matchAll(/(?:organization|addressline|city|country)\s*=\s*\{([^{}]*)\}/g)]
          .map((kv) => cleanFrontText(kv[1]))
          .filter(Boolean);
        text = parts.join(', ');
      } else {
        text = cleanFrontText(body);
      }
      if (text) affiliations.push({ marker, text });
    } else if (cmd === 'cortext') {
      const note = cleanFrontText(body);
      if (note) corNotes.push(note);
    }
  }

  if (!authors.length && !affiliations.length && !journal) return null;

  const htmlParts = [];
  if (journal) {
    htmlParts.push(`<div class="fm-journal">${escapeHtml(journal)}</div>`);
  }
  if (authors.length) {
    const authorSpans = authors.map((a) => {
      const sups = [...a.markers, ...(a.corresponding ? ['*'] : [])];
      const supHtml = sups.length ? `<sup>${escapeHtml(sups.join(','))}</sup>` : '';
      return `<span class="fm-author">${escapeHtml(a.name)}${supHtml}</span>`;
    });
    htmlParts.push(`<div class="fm-authors">${authorSpans.join(', ')}</div>`);
  }
  if (affiliations.length) {
    const affRows = affiliations.map((af) => {
      const prefix = af.marker ? `<sup>${escapeHtml(af.marker)}</sup> ` : '';
      return `<div class="fm-affil">${prefix}${escapeHtml(af.text)}</div>`;
    });
    htmlParts.push(`<div class="fm-affils">${affRows.join('')}</div>`);
  }
  const emails = authors.filter((a) => a.email).map((a) => `${a.name}: ${a.email}`);
  if (corNotes.length || emails.length) {
    const noteLine = [...corNotes, ...emails].join(' · ');
    htmlParts.push(`<div class="fm-cor">${escapeHtml(noteLine)}</div>`);
  }

  return {
    kind: 'object',
    objectType: 'frontmatter',
    start: firstOffset >= 0 ? firstOffset : 0,
    end: lastOffset >= 0 ? lastOffset : 0,
    sourceText: '',
    html: `<div class="fm-sheet">${htmlParts.join('')}</div>`,
  };
}

export function browserBlocks(source, citations = {}) {
  const blocks = [];
  const labelMap = buildLabelMap(source);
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
        runs: tokenizeRuns(source, open + 1, close - 1, citations, labelMap),
      });
    }
  }

  const frontBlock = extractFrontmatterBlock(source, docStart, limit);
  if (frontBlock) blocks.push(frontBlock);

  const allHeadings = extractHeadings(source);
  const extractFloatList = (kind) => {
    const out = [];
    const envRe = new RegExp(`\\\\begin\\{${kind}\\*?\\}([\\s\\S]*?)\\\\end\\{${kind}\\*?\\}`, 'g');
    let m;
    let num = 0;
    while ((m = envRe.exec(source)) !== null) {
      num += 1;
      const body = m[1];
      let caption = '';
      const capMatch = /\\caption(?:\[([^\]]*)\])?\{/.exec(body);
      if (capMatch) {
        if (capMatch[1] && capMatch[1].trim()) {
          caption = cleanPlainLatexText(capMatch[1], citations, labelMap);
        } else {
          const open = capMatch.index + capMatch[0].length - 1;
          const close = closeBrace(body, open);
          if (close > open) {
            caption = cleanPlainLatexText(body.slice(open + 1, close - 1), citations, labelMap);
          }
        }
      }
      out.push({
        number: num,
        title: caption || (kind === 'figure' ? `Abbildung ${num}` : `Tabelle ${num}`),
        start: m.index,
      });
    }
    return out;
  };
  const allFigures = extractFloatList('figure');
  const allTables = extractFloatList('table');

  let pendingParaMeta = null;

  const parseWordParaMeta = (commentLine, startOffset, endOffset) => {
    const m = /^%\s*word-p:\s*(.+)$/i.exec(commentLine.trim());
    if (!m) return null;
    const meta = { metaStart: startOffset, metaEnd: endOffset };
    for (const pair of m[1].split(',')) {
      const [k, v] = pair.split('=').map((s) => s.trim());
      if (!k || !v) continue;
      if (k === 'align' && ['left', 'center', 'right', 'justify'].includes(v)) meta.align = v;
      else if (k === 'indent') meta.indent = Math.max(0, Math.min(6, Number(v) || 0));
      else if (k === 'bg' && /^#[0-9a-f]{3,8}$/i.test(v)) meta.shading = v;
      else if (k === 'border' && ['none', 'box', 'bottom', 'top', 'left', 'all'].includes(v)) meta.border = v;
      else if (k === 'style' && /^[a-z0-9_-]{1,48}$/i.test(v)) meta.wordStyle = v.toLowerCase();
      else if (k === 'ls') {
        const num = Number(v);
        if (Number.isFinite(num) && num >= 0.9 && num <= 3) meta.lineSpacing = num;
      }
    }
    return meta;
  };

  const pushProse = (start, end, extra = null) => {
    while (start < end && /\s/.test(source[start])) start++;
    while (end > start && /\s/.test(source[end - 1])) end--;
    if (start >= end) return;
    const text = source.slice(start, end);
    if (/^\s*%/.test(text) && !text.includes('\n')) return;
    const merged = { ...(pendingParaMeta || {}), ...(extra || {}) };
    pendingParaMeta = null;
    const block = {
      kind: 'prose',
      start,
      end,
      runs: tokenizeRuns(source, start, end, citations, labelMap),
    };
    if (merged.align) block.align = merged.align;
    if (merged.indent) block.indent = merged.indent;
    if (merged.shading) block.shading = merged.shading;
    if (merged.border) block.border = merged.border;
    if (merged.lineSpacing) block.lineSpacing = merged.lineSpacing;
    if (merged.wordStyle) block.wordStyle = merged.wordStyle;
    if (merged.alignEnv) block.alignEnv = merged.alignEnv;
    if (typeof merged.envStart === 'number') block.envStart = merged.envStart;
    if (typeof merged.envEnd === 'number') block.envEnd = merged.envEnd;
    if (typeof merged.metaStart === 'number') block.metaStart = merged.metaStart;
    if (typeof merged.metaEnd === 'number') block.metaEnd = merged.metaEnd;
    blocks.push(block);
  };

  while (cursor < limit) {
    while (cursor < limit && /\s/.test(source[cursor])) cursor++;
    if (cursor >= limit) break;

    if (source[cursor] === '%') {
      const nl = source.indexOf('\n', cursor);
      const endLine = nl < 0 ? limit : nl + 1;
      const parsedMeta = parseWordParaMeta(source.slice(cursor, endLine), cursor, endLine);
      if (parsedMeta) pendingParaMeta = parsedMeta;
      cursor = endLine;
      continue;
    }

    const slice = source.slice(cursor, limit);

    // Alignment and quote environments: emit editable prose blocks with alignment/indent metadata
    const alignEnvMatch = /^\\begin\{(center|flushleft|flushright|quote)\}/.exec(slice);
    if (alignEnvMatch) {
      const envName = alignEnvMatch[1];
      const innerStart = cursor + alignEnvMatch[0].length;
      const endTag = `\\end{${envName}}`;
      const endPos = source.indexOf(endTag, innerStart);
      if (endPos >= 0 && endPos <= limit) {
        const innerSlice = source.slice(innerStart, endPos);
        if (!/\\begin\{(?:figure|table|tabular|equation|align|itemize|enumerate|verbatim)\*?\}/.test(innerSlice)) {
          const alignVal = envName === 'center' ? 'center' : envName === 'flushleft' ? 'left' : envName === 'flushright' ? 'right' : undefined;
          const indentVal = envName === 'quote' ? 1 : undefined;
          const envEnd = endPos + endTag.length;
          // Support multiple blank-line separated paragraphs inside the alignment environment
          let segStart = innerStart;
          const paraBreakRe = /\n[ \t]*\n/g;
          let pm;
          let emitted = false;
          while ((pm = paraBreakRe.exec(innerSlice)) !== null) {
            const segEnd = innerStart + pm.index;
            if (source.slice(segStart, segEnd).trim()) {
              pushProse(segStart, segEnd, {
                align: alignVal,
                indent: indentVal,
                alignEnv: envName,
                envStart: cursor,
                envEnd,
              });
              emitted = true;
            }
            segStart = innerStart + pm.index + pm[0].length;
          }
          if (source.slice(segStart, endPos).trim() || !emitted) {
            pushProse(segStart, endPos, {
              align: alignVal,
              indent: indentVal,
              alignEnv: envName,
              envStart: cursor,
              envEnd,
            });
          }
          cursor = envEnd;
          continue;
        }
      }
    }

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

    if (slice.startsWith('\\listoffigures')) {
      const end = cursor + '\\listoffigures'.length;
      blocks.push({
        kind: 'object',
        objectType: 'lof',
        start: cursor,
        end,
        sourceText: '\\listoffigures',
        listItems: allFigures,
      });
      cursor = end;
      continue;
    }

    if (slice.startsWith('\\listoftables')) {
      const end = cursor + '\\listoftables'.length;
      blocks.push({
        kind: 'object',
        objectType: 'lot',
        start: cursor,
        end,
        sourceText: '\\listoftables',
        listItems: allTables,
      });
      cursor = end;
      continue;
    }

    // Enter \begin{frontmatter} and \begin{titlepage} cleanly without leaking wrapper commands
    const fmWrap = /^\\(?:begin|end)\{(?:frontmatter|titlepage|sloppypar)\}/.exec(slice);
    if (fmWrap) {
      cursor += fmWrap[0].length;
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
            runs: tokenizeRuns(source, ks, ke, citations, labelMap),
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
          kind: headMatch[1] === 'chapter' ? 'section' : headMatch[1],
          unnumbered: Boolean(headMatch[2]),
          start: open + 1,
          end: close - 1,
          runs: tokenizeRuns(source, open + 1, close - 1, citations, labelMap),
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
          const items = expandList(source, cursor, end, citations, labelMap);
          if (items) {
            blocks.push(...items);
            cursor = end;
            continue;
          }
        }
        const raw = source.slice(cursor, end);
        const baseType = envName.replace(/\*$/, '');
        let html = '';
        if (baseType === 'figure') html = renderFigureHtml(raw, citations, labelMap);
        else if (baseType === 'table') html = renderTableHtml(raw, citations, labelMap);
        else if (baseType === 'description') {
          const items = [...raw.matchAll(/\\item\[([^\]]*)\]\s*([^\n]*)/g)]
            .map((m) => `<p><strong>${renderInlineCellHtml(m[1], citations, labelMap)}</strong>: ${renderInlineCellHtml(m[2], citations, labelMap)}</p>`)
            .join('');
          html = `<div>${items || escapeHtml(cleanPlainLatexText(raw, citations, labelMap))}</div>`;
        } else if (/^(?:equation|align|flalign|gather|multline)$/.test(baseType)) {
          // Leave html empty so Word view renders equations natively through renderTex() without raw LaTeX
          html = '';
        } else {
          html = `<p>${escapeHtml(cleanPlainLatexText(raw.replace(/\\begin\{[^}]+\}|\\end\{[^}]+\}/g, ''), citations, labelMap))}</p>`;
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

    const skippedEnd = skipBalancedCommand(source, cursor, limit);
    if (skippedEnd > cursor) {
      cursor = skippedEnd;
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
          /^\\(?:begin|end)\{([^{}]+)\}/.test(trimmed) ||
          trimmed.startsWith('\\tableofcontents') ||
          trimmed.startsWith('\\listoffigures') ||
          trimmed.startsWith('\\listoftables') ||
          trimmed.startsWith('\\[') ||
          trimmed.startsWith('$$') ||
          (() => {
            const cmd = /^\\([A-Za-z]+)\*?/.exec(trimmed);
            return Boolean(cmd && SKIP_COMMANDS.has(cmd[1]));
          })()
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
