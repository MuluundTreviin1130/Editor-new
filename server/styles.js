import fs from 'node:fs';
import path from 'node:path';
import { projectMetaDir } from './projects.js';
import { sanitizeSlug } from './security.js';

export const FONT_FAMILY_CSS = {
  serif: 'Georgia, "Liberation Serif", "Times New Roman", serif',
  times: '"Times New Roman", "Liberation Serif", Times, serif',
  palatino: '"Palatino Linotype", Palatino, "Liberation Serif", serif',
  sans: '"Liberation Sans", "Segoe UI", Arial, Helvetica, sans-serif',
  calibri: 'Calibri, "Segoe UI", "Liberation Sans", sans-serif',
  mono: '"JetBrains Mono", "Liberation Mono", Consolas, monospace',
};

export const DEFAULT_ACADEMIC_STYLES = [
  {
    id: 'standard',
    name: 'Standard (Fließtext)',
    builtIn: true,
    latexTarget: 'prose',
    fontFamily: 'times',
    fontSizePt: 11,
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#1b2428',
    highlight: '',
    align: 'justify',
    lineHeight: 1.5,
    spaceBeforePt: 0,
    spaceAfterPt: 6,
    indentLeftEm: 0,
    firstLineEm: 0,
    shading: '',
    border: 'none',
  },
  {
    id: 'title',
    name: 'Titel',
    builtIn: true,
    latexTarget: 'title',
    fontFamily: 'times',
    fontSizePt: 18,
    bold: true,
    italic: false,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#11191d',
    highlight: '',
    align: 'center',
    lineHeight: 1.25,
    spaceBeforePt: 4,
    spaceAfterPt: 10,
    indentLeftEm: 0,
    firstLineEm: 0,
    shading: '',
    border: 'none',
  },
  {
    id: 'subtitle',
    name: 'Untertitel',
    builtIn: true,
    latexTarget: 'subtitle',
    fontFamily: 'sans',
    fontSizePt: 13,
    bold: false,
    italic: true,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#465860',
    highlight: '',
    align: 'center',
    lineHeight: 1.35,
    spaceBeforePt: 0,
    spaceAfterPt: 10,
    indentLeftEm: 0,
    firstLineEm: 0,
    shading: '',
    border: 'none',
  },
  {
    id: 'heading1',
    name: 'Überschrift 1',
    builtIn: true,
    latexTarget: 'section',
    fontFamily: 'times',
    fontSizePt: 14,
    bold: true,
    italic: false,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#11191d',
    highlight: '',
    align: 'left',
    lineHeight: 1.28,
    spaceBeforePt: 14,
    spaceAfterPt: 6,
    indentLeftEm: 0,
    firstLineEm: 0,
    shading: '',
    border: 'none',
  },
  {
    id: 'heading2',
    name: 'Überschrift 2',
    builtIn: true,
    latexTarget: 'subsection',
    fontFamily: 'times',
    fontSizePt: 12.5,
    bold: true,
    italic: false,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#1c2b30',
    highlight: '',
    align: 'left',
    lineHeight: 1.3,
    spaceBeforePt: 10,
    spaceAfterPt: 4,
    indentLeftEm: 0,
    firstLineEm: 0,
    shading: '',
    border: 'none',
  },
  {
    id: 'heading3',
    name: 'Überschrift 3',
    builtIn: true,
    latexTarget: 'subsubsection',
    fontFamily: 'times',
    fontSizePt: 11.5,
    bold: true,
    italic: true,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#25373e',
    highlight: '',
    align: 'left',
    lineHeight: 1.35,
    spaceBeforePt: 8,
    spaceAfterPt: 3,
    indentLeftEm: 0,
    firstLineEm: 0,
    shading: '',
    border: 'none',
  },
  {
    id: 'abstract',
    name: 'Abstract',
    builtIn: true,
    latexTarget: 'abstract',
    fontFamily: 'times',
    fontSizePt: 10,
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#223137',
    highlight: '',
    align: 'justify',
    lineHeight: 1.4,
    spaceBeforePt: 6,
    spaceAfterPt: 8,
    indentLeftEm: 1.2,
    firstLineEm: 0,
    shading: '#f6f8f7',
    border: 'none',
  },
  {
    id: 'blockquote',
    name: 'Blockzitat',
    builtIn: true,
    latexTarget: 'quote',
    fontFamily: 'serif',
    fontSizePt: 10.5,
    bold: false,
    italic: true,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#34464d',
    highlight: '',
    align: 'left',
    lineHeight: 1.45,
    spaceBeforePt: 6,
    spaceAfterPt: 6,
    indentLeftEm: 1.8,
    firstLineEm: 0,
    shading: '#f8faf9',
    border: 'left',
  },
  {
    id: 'list',
    name: 'Aufzählung & Nummerierung',
    builtIn: true,
    latexTarget: 'item',
    fontFamily: 'times',
    fontSizePt: 11,
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#1b2428',
    highlight: '',
    align: 'left',
    lineHeight: 1.45,
    spaceBeforePt: 2,
    spaceAfterPt: 3,
    indentLeftEm: 1.2,
    firstLineEm: 0,
    shading: '',
    border: 'none',
  },
  {
    id: 'caption',
    name: 'Bild-/Tabellenunterschrift',
    builtIn: true,
    latexTarget: 'caption',
    fontFamily: 'sans',
    fontSizePt: 9.5,
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#324248',
    highlight: '',
    align: 'left',
    lineHeight: 1.35,
    spaceBeforePt: 4,
    spaceAfterPt: 6,
    indentLeftEm: 0,
    firstLineEm: 0,
    shading: '',
    border: 'none',
  },
  {
    id: 'footnote',
    name: 'Fußnote',
    builtIn: true,
    latexTarget: 'footnote',
    fontFamily: 'times',
    fontSizePt: 9,
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#465860',
    highlight: '',
    align: 'left',
    lineHeight: 1.3,
    spaceBeforePt: 2,
    spaceAfterPt: 2,
    indentLeftEm: 0,
    firstLineEm: 0,
    shading: '',
    border: 'none',
  },
  {
    id: 'code',
    name: 'Code / Monospace',
    builtIn: true,
    latexTarget: 'code',
    fontFamily: 'mono',
    fontSizePt: 9.5,
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    textTransform: 'none',
    color: '#1b2c32',
    highlight: '',
    align: 'left',
    lineHeight: 1.4,
    spaceBeforePt: 4,
    spaceAfterPt: 4,
    indentLeftEm: 0.6,
    firstLineEm: 0,
    shading: '#f3f6f7',
    border: 'box',
  },
];

function stylesFile(sourcePath) {
  return path.join(projectMetaDir(sourcePath), 'styles.json');
}

function safeColor(value, fallback = '') {
  const s = String(value || '').trim();
  if (!s) return fallback;
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function sanitizeStyleEntry(raw, fallback = DEFAULT_ACADEMIC_STYLES[0]) {
  const base = fallback || DEFAULT_ACADEMIC_STYLES[0];
  const id = sanitizeSlug(raw?.id || raw?.name || base.id, 'custom-style');
  const name = String(raw?.name || base.name || id).trim().slice(0, 64) || id;
  const fontFamily = FONT_FAMILY_CSS[raw?.fontFamily] ? raw.fontFamily : (base.fontFamily || 'times');
  const align = ['left', 'center', 'right', 'justify'].includes(raw?.align) ? raw.align : (base.align || 'left');
  const textTransform = ['none', 'uppercase', 'lowercase', 'capitalize'].includes(raw?.textTransform) ? raw.textTransform : 'none';
  const border = ['none', 'bottom', 'top', 'left', 'box'].includes(raw?.border) ? raw.border : 'none';
  const listStyle = ['none', 'bullet', 'number', 'letter', 'arrow'].includes(raw?.listStyle) ? raw.listStyle : (base.listStyle || 'none');
  return {
    id,
    name,
    builtIn: Boolean(base.builtIn && raw?.builtIn !== false && DEFAULT_ACADEMIC_STYLES.some((d) => d.id === id)),
    latexTarget: String(raw?.latexTarget || base.latexTarget || 'prose').slice(0, 32),
    fontFamily,
    fontSizePt: clampNum(raw?.fontSizePt, 7, 36, base.fontSizePt || 11),
    bold: Boolean(raw?.bold),
    italic: Boolean(raw?.italic),
    underline: Boolean(raw?.underline),
    strike: Boolean(raw?.strike),
    subscript: Boolean(raw?.subscript) && !Boolean(raw?.superscript),
    superscript: Boolean(raw?.superscript),
    textTransform,
    color: safeColor(raw?.color, base.color || '#1b2428'),
    highlight: safeColor(raw?.highlight, ''),
    align,
    lineHeight: clampNum(raw?.lineHeight, 1.0, 3.0, base.lineHeight || 1.45),
    spaceBeforePt: clampNum(raw?.spaceBeforePt, 0, 48, base.spaceBeforePt || 0),
    spaceAfterPt: clampNum(raw?.spaceAfterPt, 0, 48, base.spaceAfterPt || 6),
    indentLeftEm: clampNum(raw?.indentLeftEm, 0, 8, base.indentLeftEm || 0),
    firstLineEm: clampNum(raw?.firstLineEm, 0, 5, base.firstLineEm || 0),
    listStyle,
    shading: safeColor(raw?.shading, ''),
    border,
  };
}

export function listProjectStyles(sourcePath) {
  let saved = [];
  try {
    const file = stylesFile(sourcePath);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) saved = parsed;
    }
  } catch {
    saved = [];
  }
  const byId = new Map();
  for (const def of DEFAULT_ACADEMIC_STYLES) {
    byId.set(def.id, { ...def });
  }
  for (const item of saved) {
    if (!item?.id) continue;
    const base = byId.get(item.id) || DEFAULT_ACADEMIC_STYLES[0];
    const clean = sanitizeStyleEntry(item, base);
    byId.set(clean.id, clean);
  }
  return [...byId.values()];
}

export function saveProjectStyle(sourcePath, styleInput) {
  const existing = listProjectStyles(sourcePath);
  const byId = new Map(existing.map((s) => [s.id, s]));
  const base = byId.get(styleInput?.id) || { ...DEFAULT_ACADEMIC_STYLES[0], builtIn: false };
  const clean = sanitizeStyleEntry(styleInput, base);
  byId.set(clean.id, clean);
  const all = [...byId.values()];
  const file = stylesFile(sourcePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(all, null, 2), 'utf8');
  return { style: clean, styles: all };
}

export function deleteProjectStyle(sourcePath, styleId) {
  const id = sanitizeSlug(styleId, '');
  if (!id) throw new Error('Ungültige Formatvorlagen-ID.');
  if (DEFAULT_ACADEMIC_STYLES.some((d) => d.id === id)) {
    throw new Error('Standard-Formatvorlagen können zurückgesetzt, aber nicht gelöscht werden.');
  }
  const existing = listProjectStyles(sourcePath).filter((s) => s.id !== id);
  const file = stylesFile(sourcePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(existing, null, 2), 'utf8');
  return { deleted: id, styles: existing };
}

export function resetProjectStyles(sourcePath) {
  const file = stylesFile(sourcePath);
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    // ignore
  }
  return listProjectStyles(sourcePath);
}

function parseHexRgb(hex) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function classifyNeutralInk(hex) {
  const rgb = parseHexRgb(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  const avg = (r + g + b) / 3;
  // Neutral/slate dark academic inks become theme-aware (--doc-ink / --doc-muted) in Dark Mode
  if (spread <= 42 && avg < 115) {
    return avg >= 62 ? 'muted' : 'ink';
  }
  return null;
}

function isNeutralLightShading(hex) {
  const rgb = parseHexRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  const avg = (r + g + b) / 3;
  return spread <= 24 && avg >= 225;
}

function styleToCssBody(s) {
  const decls = [];
  const family = FONT_FAMILY_CSS[s.fontFamily] || FONT_FAMILY_CSS.times;
  decls.push(`font-family:${family}`);
  decls.push(`font-size:${s.fontSizePt}pt`);
  decls.push(`font-weight:${s.bold ? '700' : '400'}`);
  decls.push(`font-style:${s.italic ? 'italic' : 'normal'}`);
  const dec = [s.underline ? 'underline' : '', s.strike ? 'line-through' : ''].filter(Boolean).join(' ') || 'none';
  decls.push(`text-decoration:${dec}`);
  if (s.superscript) {
    decls.push('vertical-align:super');
    decls.push('font-size:0.78em');
  } else if (s.subscript) {
    decls.push('vertical-align:sub');
    decls.push('font-size:0.78em');
  }
  if (s.textTransform && s.textTransform !== 'none') decls.push(`text-transform:${s.textTransform}`);
  if (s.color) {
    const inkKind = classifyNeutralInk(s.color);
    if (inkKind === 'muted') decls.push(`color:var(--doc-muted,${s.color})`);
    else if (inkKind === 'ink') decls.push(`color:var(--doc-ink,${s.color})`);
    else decls.push(`color:${s.color}`);
  }
  if (s.align) decls.push(`text-align:${s.align}`);
  if (s.lineHeight) decls.push(`line-height:${s.lineHeight}`);
  decls.push(`margin-top:${s.spaceBeforePt}pt`);
  decls.push(`margin-bottom:${s.spaceAfterPt}pt`);
  if (s.indentLeftEm > 0) decls.push(`padding-left:${s.indentLeftEm}em`);
  if (s.firstLineEm > 0) decls.push(`text-indent:${s.firstLineEm}em`);
  const bg = s.highlight || s.shading;
  if (bg) {
    decls.push(isNeutralLightShading(bg) ? `background-color:var(--doc-shading,${bg})` : `background-color:${bg}`);
    decls.push('padding:4px 8px');
    decls.push('border-radius:3px');
  }
  if (s.border === 'box') decls.push('border:1px solid var(--doc-border,#9aa4ad);padding:5px 8px');
  else if (s.border === 'bottom') decls.push('border-bottom:1.5px solid var(--doc-border,#59656e);padding-bottom:4px');
  else if (s.border === 'top') decls.push('border-top:1.5px solid var(--doc-border,#59656e);padding-top:4px');
  else if (s.border === 'left') decls.push('border-left:2px solid var(--accent,#2e6b4e);padding-left:10px');
  return decls.join(';');
}

export function buildProjectStylesCss(styles = [], scope = '#word-prose') {
  const list = Array.isArray(styles) && styles.length ? styles : DEFAULT_ACADEMIC_STYLES;
  const rules = [];
  for (const s of list) {
    const id = sanitizeSlug(s.id, '');
    if (!id) continue;
    const css = styleToCssBody(s);
    rules.push(`${scope} [data-word-style="${id}"]{${css}}`);
    // Also map key built-in semantic targets when no custom inline override is set
    if (id === 'heading1') rules.push(`${scope} h2:not([data-word-style]){${css}}`);
    else if (id === 'heading2') rules.push(`${scope} h3:not([data-word-style]){${css}}`);
    else if (id === 'heading3') rules.push(`${scope} h4:not([data-word-style]){${css}}`);
    else if (id === 'caption') rules.push(`${scope} figcaption:not([data-word-style]), ${scope} caption:not([data-word-style]){${css}}`);
  }
  return rules.join('\n');
}
