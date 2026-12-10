import {compareWording} from './meaning.mjs';
import {citationContext, citationEdit, citationKey, citationLabel} from './citations.mjs';
import {buildLocalStyleVariants, sanitizeStyleVariantText} from './style_rules.mjs';
const byId = id => document.getElementById(id);

export async function request(url, action, payload, signal) {
  const options = action ? {
    method: 'POST', headers: {'Content-Type': 'application/json', 'X-Editor-Action': action},
    body: JSON.stringify(payload), signal,
  } : {signal};
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || 'Der lokale Editor-Dienst hat nicht geantwortet.');
    err.data = data;
    err.status = response.status;
    throw err;
  }
  return data;
}

function control(label, run) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', run);
  return button;
}

function prose(text) {
  return text.replace(/\\[,;!]|~/g, ' ').replace(/\s+/g, ' ').trim();
}

function numbers(text) {
  return (text.replace(/--+/g,'–').match(/[+-]?\d+(?:[.,]\d+)*/g) || []).sort();
}

export function writingSignature(text) {
  const anchors = text.match(/\\[a-zA-Z@]+\*?(?:\[[^\]\n]*\])?(?:\{[^{}\n]*\})?|\$[^$\n]*\$/g) || [];
  const units=text.match(/\b(?:[kMGT]W(?:h)?|kPt|EUR|CO2|ENS|NSGA-III)\b/g)||[];
  const negation=text.match(/\b(?:not|never|without|neither)\b/gi)||[];
  return JSON.stringify([anchors.sort(), numbers(text),units.sort(),negation.length]);
}

function compatibleRewrite(orig, next) {
  const cites = (s) => (s.match(/\\(?:[a-zA-Z]*cite[a-zA-Z]*|ref|eqref|autoref)\*?(?:\[[^\]]*\])*\{[^{}]*\}/g) || []).sort().join('|');
  const maths = (s) => (s.match(/\$[^$\n]+\$/g) || []).sort().join('|');
  return cites(orig) === cites(next) && maths(orig) === maths(next) && JSON.stringify(numbers(orig)) === JSON.stringify(numbers(next));
}

function latexText(text) {
  const escaped = {
    '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}',
    '–': '--', '—': '---', '≥': '\\ensuremath{\\geq}', '≤': '\\ensuremath{\\leq}',
    '−': '\\ensuremath{-}',
  };
  return text.trim().replace(/\s+/g, ' ').replace(/[\\~^#%$&_{}–—≥≤−]/g, char => escaped[char] ?? '\\'+char);
}

export function checkedTable(data, excerpt, citationKeys) {
  const textCell = cell => typeof cell === 'string' && cell.length <= 320;
  if (!data || !textCell(data.caption) || !data.caption.trim()
      || !Array.isArray(data.columns) || data.columns.length < 2 || data.columns.length > 6
      || !data.columns.every(cell => textCell(cell) && cell.trim())
      || !Array.isArray(data.rows) || !data.rows.length || data.rows.length > 16) {
    throw Error('Die Antwort enthält keine vollständige Tabelle mit 2–6 Spalten und bis zu 16 Zeilen.');
  }
  const source = prose(excerpt);
  const known = new Set(citationKeys);
  const cited = new Set([...excerpt.matchAll(/\\cite[a-zA-Z]*\*?(?:\[[^\]]*\])*\{([^}]+)\}/g)]
    .flatMap(match => match[1].split(',').map(key => key.trim())));
  const rows = data.rows.map(row => {
    if (!Array.isArray(row?.cells) || row.cells.length !== data.columns.length
        || !row.cells.every(textCell) || typeof row.evidence !== 'string'
        || !prose(row.evidence) || !source.includes(prose(row.evidence))
        || !Array.isArray(row.references)
        || !row.references.every(key => /^[A-Za-z0-9_.:+-]+$/.test(key) && known.has(key) && cited.has(key))) {
      throw Error('Mindestens eine Zeile stimmt mit dem markierten Text oder seinen Quellen nicht überein.');
    }
    const evidenceNumbers = new Set(numbers(row.evidence));
    const unsupported = numbers(row.cells.join(' ')).some(number => !evidenceNumbers.has(number));
    if (unsupported) throw Error('Mindestens eine Tabellenzahl fehlt im dazugehörigen Belegsatz.');
    return {cells: row.cells, references: [...new Set(row.references)], evidence: row.evidence};
  });
  return {caption: data.caption, columns: data.columns, rows};
}

export function tableToLatex(table, existingSource) {
  const hasReferences = table.rows.some(row => row.references.length);
  const headers = table.columns.map(latexText);
  if (hasReferences) headers.push('Source');
  const alignment = '>{\\raggedright\\arraybackslash}X'.repeat(headers.length);
  const tag = table.caption.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 44) || 'summary';
  let key = 'tab:'+tag;
  for (let index=2; existingSource.includes('\\label{'+key+'}'); index++) key = 'tab:'+tag+'-'+index;
  const line = cells => cells.join(' & ') + ' \\\\';
  return [
    '\\begin{table}[!htbp]', '\\centering',
    '\\caption{'+latexText(table.caption)+'}', '\\label{'+key+'}', '\\footnotesize',
    '\\begin{tabularx}{\\linewidth}{@{}'+alignment+'@{}}', '\\toprule', line(headers), '\\midrule',
    ...table.rows.map(row => {
      const cells = row.cells.map(latexText);
      if (hasReferences) cells.push(row.references.length ? '\\cite{'+row.references.join(',')+'}' : '');
      return line(cells);
    }),
    '\\bottomrule', '\\end{tabularx}', '\\end{table}',
  ].join('\n');
}

function cleanTableCellDisplay(text) {
  const raw = String(text || '');
  if (typeof window !== 'undefined' && typeof window.manuscriptLatexToWordDisplay === 'function') {
    return window.manuscriptLatexToWordDisplay(raw);
  }
  return raw
    .replace(/\\(?:textbf|textit|emph|textrm|text|mathrm)\{([^{}]*)\}/g, '$1')
    .replace(/\\([%&$_#{}])/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tabularPreview(table) {
  const preview = document.createElement('table');
  preview.className = 'table-preview-clean';
  const caption = document.createElement('caption');
  caption.textContent = cleanTableCellDisplay(table.caption);
  preview.append(caption);
  const header = preview.createTHead().insertRow();
  const bibliography = table.rows.some(row => row.references.length);
  const headings = bibliography ? [...table.columns, 'Quelle'] : table.columns;
  for (const heading of headings) {
    const column = document.createElement('th');
    column.scope = 'col';
    column.textContent = cleanTableCellDisplay(heading);
    header.append(column);
  }
  const body = preview.createTBody();
  for (const row of table.rows) {
    const entry = body.insertRow();
    entry.title = cleanTableCellDisplay(row.evidence);
    for (const cell of row.cells) entry.insertCell().textContent = cleanTableCellDisplay(cell);
    if (bibliography) entry.insertCell().textContent = row.references.join(', ');
  }
  return preview;
}

// `word` is the host for a DOCX file. `view` is the Word view of a LaTeX file: it shows the same
// LaTeX text as the editor, so every LaTeX tool (Zotero, table, style) stays available there.
export function installAuthoring({editor, hint, isSaved, citationKeys, addCitationKey, reviewSelection, word, view, prepareGit}) {
  const tools = byId('authoring-tools');
  const editorSnapshot = () => word ? word.selection()
    : view?.snapshot() || ({source: editor.value, start: editor.selectionStart, end: editor.selectionEnd});
  function insert(snapshot, text, start=snapshot.start, end=snapshot.end) {
    if (word) return word.replace(snapshot, snapshot.source.slice(0,start)+text+snapshot.source.slice(end));
    if (!snapshot || snapshot.source !== editor.value) return false;
    if (view?.active()) return view.replace(start, end, text);
    editor.setRangeText(text, start, end, 'end');
    editor.dispatchEvent(new Event('input', {bubbles: true}));
    editor.focus({preventScroll: true});
    return true;
  }

  const dialog = byId('authoring-dialog'), status = byId('authoring-status');
  const preview = byId('authoring-preview'), response = byId('authoring-result');
  const generate = byId('authoring-generate'), copy = byId('authoring-copy');
  const localStyle = byId('authoring-local-style');
  let active, capabilities, provider, version = 0;
  request('/authoring/capabilities').then(data=>{capabilities=data;}).catch(()=>{});
  const options = {expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:['en']}]};
  const title = {style:'Stil überarbeiten',table:'Tabelle aus Text',translation:'Englisch parallel'};

  async function openAuthoring(feature) {
    if (tools) tools.open = false;
    let snapshot;
    try { snapshot = await editorSnapshot(); }
    catch (error) { hint(error.message); return; }
    let selection = snapshot.source.slice(snapshot.start, snapshot.end);
    let excerpt = selection.trim();
    if (!excerpt && feature === 'style' && snapshot.source) {
      // Auto-select enclosing sentence at cursor so "Stil überarbeiten" works with a single click
      const pos = Math.max(0, Math.min(snapshot.start, snapshot.source.length));
      const before = snapshot.source.slice(Math.max(0, pos - 400), pos);
      const after = snapshot.source.slice(pos, Math.min(snapshot.source.length, pos + 400));
      const sOff = Math.max(before.lastIndexOf('\n\n'), before.lastIndexOf('. '), before.lastIndexOf('! '), before.lastIndexOf('? '));
      const start = Math.max(0, pos - 400) + (sOff >= 0 ? sOff + 2 : 0);
      const eMatch = /[.!?](?:\s|$)|\n\n/.exec(after);
      const end = eMatch ? pos + eMatch.index + (eMatch[0] === '\n\n' ? 0 : 1) : pos + after.length;
      if (end > start + 10) {
        snapshot = { ...snapshot, start, end };
        selection = snapshot.source.slice(start, end);
        excerpt = selection.trim();
      }
    }
    if ((feature !== 'translation' && !excerpt) || excerpt.length > 6000) {
      hint('Bitte im '+(word?'Word-Dokument':'Text')+' einen Satz oder Absatz markieren (bis zu 6000 Zeichen).');
      return;
    }
    if (feature === 'style' && /\n[ \t]*\n/.test(excerpt)) {
      hint('Bitte einen Satz oder höchstens einen Absatz für den Stilvorschlag markieren.');
      return;
    }
    if (feature === 'style') {
      snapshot.start += selection.length-selection.trimStart().length;
      snapshot.end = snapshot.start+excerpt.length;
    }
    const token = ++version;
    active = {feature, snapshot, excerpt};
    preview.replaceChildren();
    response.value = '';
    status.textContent = feature === 'style'
      ? 'Stilvorschläge werden erzeugt …'
      : feature === 'table'
        ? 'KI erstellt Tabellenvorschau …'
        : 'Werkzeug wird geladen …';
    const isStyle = feature === 'style';
    const isTable = feature === 'table';
    const hideManualJson = isStyle || isTable;
    const resultLabel = dialog.querySelector('label[for="authoring-result"]');
    generate.hidden = true;
    localStyle.hidden = true;
    localStyle.disabled = true;
    copy.hidden = hideManualJson;
    copy.disabled = true;
    response.hidden = hideManualJson;
    if (resultLabel) resultLabel.hidden = hideManualJson;
    byId('authoring-title').textContent = title[feature];
    byId('authoring-model').hidden = feature === 'translation';
    byId('authoring-translation').hidden = feature !== 'translation';
    const displayClean = (raw) => typeof window.manuscriptLatexToWordDisplay === 'function' ? window.manuscriptLatexToWordDisplay(raw) : raw;
    byId('authoring-excerpt').textContent = (isStyle || isTable) ? displayClean(excerpt) : excerpt;
    if (feature === 'translation') {
      translationSource.value = excerpt;
      translationResult.value = '';
      translationApply.disabled = true;
    }
    dialog.showModal();
    try {
      capabilities = await request('/authoring/capabilities');
      if (token !== version) return;
      if (feature === 'translation') {
        setTranslationLanguages();
        scheduleTranslation();
        return;
      }
      const available = await globalThis.LanguageModel?.availability(options).catch(() => 'unavailable');
      if (token !== version) return;
      const models = Array.isArray(capabilities?.models) ? capabilities.models : [];
      const chosenId = window.manuscriptAiModel?.get?.() || byId('ai-model')?.value || '';
      const chosenReady = models.find(m => m.id === chosenId && m.ready);
      const anyReady = chosenReady || models.find(m => m.ready);
      provider = anyReady ? anyReady : (available && available !== 'unavailable' ? {id:'browser',label:'Browser-KI'} : null);
      generate.hidden = !provider && !isStyle;
      generate.disabled = false;
      copy.disabled = hideManualJson;
      generate.textContent = isStyle
        ? (provider ? `Neu formulieren (${provider.label})` : 'Neue Vorschläge')
        : (provider ? (provider.id === 'browser' ? 'Tabelle lokal erzeugen' : `Tabelle neu erzeugen (${provider.label})`) : 'Tabelle erzeugen');
      if (provider) {
        status.textContent = isStyle
          ? `Erzeuge 3 Stilvarianten mit ${provider.label} …`
          : `Erzeuge strukturierte Tabellenvorschau mit ${provider.label} …`;
        generate.click();
      } else if (isStyle) {
        const localVariants = buildLocalStyleVariants(excerpt);
        if (Object.keys(localVariants).length) {
          render(localVariants);
          status.textContent = 'Stilvarianten bereit. Für noch präzisere KI-Formulierungen oben ein Sprachmodell wählen.';
        } else {
          status.textContent = 'Für diese Stelle liegen aktuell keine stilistischen Änderungen vor. Wähle oben ein KI-Modell für freie Umformulierungen.';
        }
      } else {
        status.textContent = 'Für „KI-Tabelle aus Text“ bitte oben unter „Verbindungen“ ein KI-Modell verbinden.';
      }
    } catch (error) {
      if (token === version) status.textContent = error.message;
    }
  }

  function promptFor(draft) {
    const task = capabilities.tasks[draft.feature];
    return [task.instructions, 'Return only a JSON object with this schema:', JSON.stringify(task.schema),
      'Manuscript selection:', draft.excerpt].join('\n\n');
  }

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(promptFor(active));
      status.textContent = 'Anfrage kopiert. Die JSON-Antwort kannst du hier einfügen.';
    } catch { status.textContent = 'Die Zwischenablage ist gerade nicht verfügbar.'; }
  });
  generate.addEventListener('click', async () => {
    const draft = active, token = version;
    generate.disabled = true;
    status.textContent = 'Vorschlag wird erzeugt …';
    let session;
    try {
      let data;
      if (provider && provider.id !== 'browser') {
        data = await request('/authoring/generate','generate-selection',{feature:draft.feature,model:provider.id,text:draft.excerpt});
      } else if (provider?.id === 'browser') {
        session = await globalThis.LanguageModel.create(options);
        const raw = await session.prompt(promptFor(draft), {responseConstraint: capabilities.tasks[draft.feature].schema});
        data = JSON.parse(raw);
      } else if (draft.feature === 'style') {
        data = buildLocalStyleVariants(draft.excerpt);
      }
      if (token === version) render(data);
    } catch(error) {
      if (token !== version) return;
      if (draft.feature === 'style') {
        const fallback = buildLocalStyleVariants(draft.excerpt);
        if (Object.keys(fallback).length) {
          render(fallback);
          status.textContent = `Lokale Stilvorschläge genutzt (${error.message || 'KI gerade nicht aktiv'}).`;
          return;
        }
      }
      status.textContent = error.message;
    } finally {
      session?.destroy();
      if (token === version) generate.disabled = false;
    }
  });
  localStyle.addEventListener('click', async () => {
    const {snapshot,excerpt} = active, token = version;
    localStyle.disabled = true;
    status.textContent = 'Lokale Stilprüfung läuft …';
    try {
      const issues = await reviewSelection(snapshot.source,snapshot.start,snapshot.end);
      if (token !== version) return;
      preview.replaceChildren();
      const signature = writingSignature(excerpt), choices = new Set([excerpt]);
      for (const issue of issues) {
        if (issue.type !== 'style' || issue.start < snapshot.start || issue.end > snapshot.end) continue;
        const text = excerpt.slice(0,issue.start-snapshot.start) + issue.replacements[0]
          + excerpt.slice(issue.end-snapshot.start);
        if (choices.has(text) || writingSignature(text) !== signature) continue;
        choices.add(text);
        showWording(issue.message,text,snapshot);
      }
      status.textContent = choices.size > 1 ? '' : 'Für diese Stelle gibt es keinen lokalen Stilvorschlag.';
    } catch(error) {
      if (token === version) status.textContent = error.message;
    } finally {
      if (token === version) localStyle.disabled = false;
    }
  });
  response.addEventListener('input', () => {
    preview.replaceChildren();
    if (!active || !response.value.trim()) return;
    try {
      const value = response.value.trim();
      const fenced = /^~~~(?:json)?\s*([\s\S]*?)\s*~~~$/.exec(value)
        || /^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/.exec(value);
      render(JSON.parse(fenced ? fenced[1] : value));
    } catch (error) {
      status.textContent = error instanceof SyntaxError ? 'Bitte die vollständige JSON-Antwort einfügen.' : error.message;
    }
  });

  function showWording(label, text, snapshot, subtitle = '') {
    const key='manuscript.style.declined:'+byId('filepath').textContent;
    const signature=JSON.stringify([snapshot.source.slice(Math.max(0,snapshot.start-24),snapshot.end+24),text]);
    const ignored=()=>JSON.parse(localStorage.getItem(key)||'[]');
    if(ignored().includes(signature))return;
    const group = document.createElement('section');
    group.className = 'wording-option style-variant-card';
    const head = document.createElement('div');
    head.className = 'style-variant-head';
    const heading = document.createElement('strong');
    heading.textContent = label;
    head.append(heading);
    if (subtitle) {
      const tag = document.createElement('span');
      tag.className = 'muted';
      tag.textContent = subtitle;
      head.append(tag);
    }
    const original = snapshot.source.slice(snapshot.start, snapshot.end);
    const comparison = compareWording(original, text, window.manuscriptLatexToWordDisplay || String);
    const actions = document.createElement('div');
    actions.className = 'actions';
    const applyBtn = control('Übernehmen', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const candidate = comparison.value();
        if (!candidate || !compatibleRewrite(original, candidate)) throw Error('Bitte Zahlen, Zitate und Formeln im Vorschlag beibehalten.');
        if (await insert(snapshot, candidate)) {
          dialog.close();
          hint('Stilvorschlag („' + label + '“) übernommen.');
        } else {
          status.textContent = 'Der Text wurde geändert. Bitte die Stelle erneut markieren.';
        }
      } catch (error) { status.textContent = error.message; }
      finally { button.disabled = false; }
    });
    applyBtn.className = 'primary';
    const dismissBtn = control('Verwerfen', () => {
      localStorage.setItem(key, JSON.stringify([...new Set([...ignored(), signature])]));
      const next = group.nextElementSibling || group.previousElementSibling;
      group.remove();
      next?.querySelector('button')?.focus();
      if (!preview.children.length) status.textContent = 'Alle Vorschläge für diese Stelle bearbeitet.';
    });
    actions.append(applyBtn, dismissBtn);
    group.append(head, comparison.element, actions);
    preview.append(group);
  }

  function render(data) {
    const {feature, excerpt, snapshot} = active;
    preview.replaceChildren();
    status.textContent = '';
    if (feature === 'style') {
      const seen = new Set([excerpt]);
      const local = buildLocalStyleVariants(excerpt);
      const isNullish = v => !v || typeof v !== 'string' || /^(?:null|undefined|nullnull)$/i.test(v.trim());
      const merged = {
        concise: !isNullish(data?.concise) ? sanitizeStyleVariantText(data.concise, excerpt) : (local.concise || ''),
        plain: !isNullish(data?.plain) ? sanitizeStyleVariantText(data.plain, excerpt) : (local.plain || ''),
        academic: !isNullish(data?.academic) ? sanitizeStyleVariantText(data.academic, excerpt) : (local.academic || ''),
      };
      const sourceLabel = data?._source === 'local' ? 'Lokale Stilregel' : (provider?.label || 'KI-Formulierung');
      for (const [key, label] of [['concise','Prägnanter'],['plain','Klarer & flüssiger'],['academic','Akademischer Stil']]) {
        const rawText = sanitizeStyleVariantText(merged[key], excerpt);
        const localClean = sanitizeStyleVariantText(local[key], excerpt);
        const candidate = rawText && !isNullish(rawText) && !seen.has(rawText) && compatibleRewrite(excerpt, rawText)
          ? rawText
          : (localClean && !seen.has(localClean) && compatibleRewrite(excerpt, localClean) ? localClean : '');
        if (!candidate) continue;
        seen.add(candidate);
        const tag = candidate === localClean && sanitizeStyleVariantText(data?.[key], excerpt) !== candidate ? 'Lokale Stilregel' : sourceLabel;
        showWording(label, candidate, snapshot, tag);
      }
      if (!preview.children.length) status.textContent = 'Diese Passage ist bereits präzise formuliert. Keine stilistische Abweichung mit identischen Zahlen & Zitaten gefunden.';
      else status.textContent = `${preview.children.length} Formulierungsvarianten bereit — Zitate und Zahlen bleiben automatisch erhalten.`;
      return;
    }
    const table = checkedTable(data, excerpt, citationKeys());

    // Interactive sketch & comment annotation stage over the clean HTML table preview
    const annotateBar = document.createElement('div');
    annotateBar.className = 'table-annotate-bar';
    let drawMode = false;
    let penColor = '#dc2626';
    const strokes = [];
    let currentStroke = null;

    const drawToggle = control('Auf Vorschau zeichnen: Aus', () => {
      drawMode = !drawMode;
      drawToggle.textContent = drawMode ? 'Auf Vorschau zeichnen: Ein' : 'Auf Vorschau zeichnen: Aus';
      drawToggle.classList.toggle('is-active', drawMode);
      overlay.style.pointerEvents = drawMode ? 'auto' : 'none';
      stage.classList.toggle('is-drawing', drawMode);
    });
    drawToggle.className = 'table-draw-toggle';

    const colorGroup = document.createElement('div');
    colorGroup.className = 'table-pen-colors';
    for (const [hex, label] of [['#dc2626', 'Rot (Korrektur)'], ['#2563eb', 'Blau (Umstellen)'], ['#ca8a04', 'Gelb (Markieren)']]) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'table-pen-dot' + (hex === penColor ? ' is-active' : '');
      dot.style.background = hex;
      dot.title = label;
      dot.setAttribute('aria-label', label);
      dot.onclick = () => {
        penColor = hex;
        colorGroup.querySelectorAll('.table-pen-dot').forEach(b => b.classList.toggle('is-active', b === dot));
        if (!drawMode) drawToggle.click();
      };
      colorGroup.append(dot);
    }

    const stage = document.createElement('div');
    stage.className = 'table-annotate-stage';
    const tableEl = tabularPreview(table);
    const overlay = document.createElement('canvas');
    overlay.className = 'table-annotate-canvas';
    overlay.style.pointerEvents = 'none';
    stage.append(tableEl, overlay);

    const redrawStrokes = () => {
      const ctx = overlay.getContext('2d');
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      for (const s of strokes) {
        if (s.points.length < 2) continue;
        ctx.save();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.color === '#ca8a04' ? 10 : 3;
        ctx.globalAlpha = s.color === '#ca8a04' ? 0.32 : 0.92;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i].x, s.points[i].y);
        ctx.stroke();
        ctx.restore();
      }
    };

    const syncCanvasSize = () => {
      const rect = stage.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width));
      const h = Math.max(140, Math.round(rect.height));
      if (overlay.width !== w || overlay.height !== h) {
        overlay.width = w;
        overlay.height = h;
        redrawStrokes();
      }
    };
    requestAnimationFrame(syncCanvasSize);

    const pointerPos = (ev) => {
      const rect = overlay.getBoundingClientRect();
      const scaleX = overlay.width / Math.max(1, rect.width);
      const scaleY = overlay.height / Math.max(1, rect.height);
      return { x: (ev.clientX - rect.left) * scaleX, y: (ev.clientY - rect.top) * scaleY };
    };
    overlay.addEventListener('pointerdown', (ev) => {
      if (!drawMode) return;
      syncCanvasSize();
      overlay.setPointerCapture(ev.pointerId);
      currentStroke = { color: penColor, points: [pointerPos(ev)] };
      strokes.push(currentStroke);
    });
    overlay.addEventListener('pointermove', (ev) => {
      if (!currentStroke) return;
      currentStroke.points.push(pointerPos(ev));
      redrawStrokes();
    });
    const endStroke = () => { currentStroke = null; };
    overlay.addEventListener('pointerup', endStroke);
    overlay.addEventListener('pointercancel', endStroke);

    const undoBtn = control('Rückgängig', () => { strokes.pop(); redrawStrokes(); });
    const clearBtn = control('Skizze löschen', () => { strokes.length = 0; redrawStrokes(); });
    annotateBar.append(drawToggle, colorGroup, undoBtn, clearBtn);

    const captureAnnotatedSnapshot = () => {
      if (!strokes.length) return '';
      syncCanvasSize();
      const w = overlay.width, h = overlay.height;
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      // Draw simplified table text grid under strokes so multimodal AI sees exact cell context
      const stageRect = stage.getBoundingClientRect();
      ctx.strokeStyle = '#cbd5e1';
      ctx.fillStyle = '#0f172a';
      ctx.font = '12px Inter, Arial, sans-serif';
      for (const cell of tableEl.querySelectorAll('th, td')) {
        const r = cell.getBoundingClientRect();
        const x = (r.left - stageRect.left) * (w / Math.max(1, stageRect.width));
        const y = (r.top - stageRect.top) * (h / Math.max(1, stageRect.height));
        const cw = r.width * (w / Math.max(1, stageRect.width));
        const ch = r.height * (h / Math.max(1, stageRect.height));
        ctx.strokeRect(x, y, cw, ch);
        ctx.fillText(String(cell.textContent || '').slice(0, 40), x + 6, y + Math.min(18, ch - 4));
      }
      ctx.drawImage(overlay, 0, 0);
      return out.toDataURL('image/png');
    };

    const reviseBox = document.createElement('div');
    reviseBox.className = 'table-revise-box';
    const commentInput = document.createElement('textarea');
    commentInput.rows = 2;
    commentInput.placeholder = 'Kommentar zur Vorschau (z. B. „Spalte 2 und 3 tauschen, Einheiten in den Kopf, Einträge kürzer fassen“)';
    const reviseBtn = control('Nach Anmerkungen überarbeiten', async () => {
      const comment = commentInput.value.trim();
      const sketchPng = captureAnnotatedSnapshot();
      if (!comment && !sketchPng) {
        status.textContent = 'Bitte zeichne eine Markierung in die Vorschau oder schreibe einen Kommentar.';
        return;
      }
      reviseBtn.disabled = true;
      status.textContent = sketchPng
        ? 'KI wertet Skizze und Kommentar aus und überarbeitet die Tabelle …'
        : 'KI überarbeitet die Tabelle nach deinem Kommentar …';
      try {
        const chosenModel = window.manuscriptAiModel?.get?.() || byId('ai-model')?.value || provider?.id || '';
        const revised = await request('/authoring/table-revise', 'revise-table', {
          table,
          excerpt,
          comment,
          annotatedImage: sketchPng,
          model: chosenModel === 'browser' ? '' : chosenModel,
        });
        render(revised);
        status.textContent = 'Tabellenvorschau nach deinen Anmerkungen aktualisiert.';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        reviseBtn.disabled = false;
      }
    });
    reviseBox.append(commentInput, reviseBtn);

    if (word) {
      const insertWordBtn = control('Als Word-Tabelle nach dem Absatz einfügen', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try { await word.table(snapshot,table); dialog.close(); }
        catch (error) { status.textContent = error.message; }
        finally { button.disabled = false; }
      });
      insertWordBtn.className = 'primary';
      preview.append(annotateBar, stage, reviseBox, insertWordBtn);
      return;
    }
    const latex = tableToLatex(table, snapshot.source);
    const buttons = document.createElement('div');
    buttons.className = 'actions';
    const insertBtn = control('Tabelle nach dem Absatz einfügen', async () => {
      const remainder = snapshot.source.slice(snapshot.end);
      const boundary = remainder.search(/\n[ \t]*\n|\\end\{document\}/);
      const index = boundary < 0 ? snapshot.end : snapshot.end+boundary;
      if (await insert(snapshot, '\n\n'+latex+'\n', index, index)) dialog.close();
      else status.textContent = 'Der Quelltext wurde geändert. Bitte die Stelle erneut markieren.';
    });
    insertBtn.className = 'primary';
    buttons.append(
      insertBtn,
      control('LaTeX kopieren', async () => {
        try { await navigator.clipboard.writeText(latex); status.textContent = 'Tabellencode kopiert.'; }
        catch { status.textContent = 'Die Zwischenablage ist gerade nicht verfügbar.'; }
      }),
    );
    preview.append(annotateBar, stage, reviseBox, buttons);
  }

  const translationSource = byId('translation-source'), translationResult = byId('translation-result');
  const language = byId('translation-language'), browserTranslate = byId('browser-translate');
  const translationApply = byId('translation-apply');
  let timer, controller, translationVersion = 0, translator;
  const languages = {de:'Deutsch',en:'Englisch',es:'Spanisch',fr:'Französisch',it:'Italienisch',pt:'Portugiesisch',
    pl:'Polnisch',nl:'Niederländisch',cs:'Tschechisch',sk:'Slowakisch',hu:'Ungarisch',ro:'Rumänisch',
    da:'Dänisch',sv:'Schwedisch',no:'Norwegisch',fi:'Finnisch',tr:'Türkisch',uk:'Ukrainisch',ru:'Russisch',
    ar:'Arabisch',he:'Hebräisch',hi:'Hindi',zh:'Chinesisch',ja:'Japanisch',ko:'Koreanisch',el:'Griechisch',
    bg:'Bulgarisch',hr:'Kroatisch',sl:'Slowenisch',sr:'Serbisch',id:'Indonesisch',vi:'Vietnamesisch',th:'Thai'};
  function setTranslationLanguages() {
    const selected = language.value;
    const available = globalThis.Translator ? Object.keys(languages) : ['de', ...capabilities.translations];
    language.replaceChildren(...[...new Set(available)].map(code => new Option(languages[code] || code,code)));
    if (available.includes(selected)) language.value = selected;
  }
  browserTranslate.addEventListener('click', async () => {
    const sourceLanguage = language.value;
    browserTranslate.disabled = true;
    status.textContent = 'Browser-Modell wird vorbereitet …';
    try {
      const settings = {sourceLanguage,targetLanguage:'en'};
      if (await globalThis.Translator.availability(settings) === 'unavailable') {
        throw Error('Dieses Sprachpaar ist in diesem Browser nicht verfügbar.');
      }
      const instance = await globalThis.Translator.create(settings);
      if (language.value === sourceLanguage && active?.feature === 'translation') {
        translator?.instance.destroy();
        translator = {sourceLanguage,instance};
        scheduleTranslation();
      } else instance.destroy();
    } catch(error) { status.textContent = error.message; }
    finally { browserTranslate.disabled = false; }
  });
  function scheduleTranslation() {
    clearTimeout(timer);
    controller?.abort();
    const ticket = ++translationVersion;
    const text = translationSource.value, code = language.value;
    const target = byId('translate-to')?.value || 'en';
    translationApply.disabled = true;
    translationResult.value = '';
    browserTranslate.hidden = true;
    const local = Boolean(capabilities?.freeTranslator || capabilities?.translations?.includes(code));
    const browser = translator?.sourceLanguage === code && translator.instance;
    if (!local && !browser) {
      browserTranslate.hidden = !globalThis.Translator;
      status.textContent = globalThis.Translator ? 'Für dieses Sprachpaar kannst du das Browser-Modell starten.' :
        'Für dieses Sprachpaar ist hier kein Modell verfügbar.';
      return;
    }
    status.textContent = '';
    if (!text.trim()) return;
    timer = setTimeout(async () => {
      controller = new AbortController();
      try {
        const translated = local ? (await request('/authoring/translate','translate-draft',
          {language:code,targetLanguage:target,model:byId('ai-model')?.value||'',text},controller.signal)).text : await browser.translate(text,{signal:controller.signal});
        if (ticket !== translationVersion) return;
        translationResult.value = translated;
        translationApply.disabled = !translated.trim();
      } catch(error) {
        if (ticket === translationVersion) status.textContent = error.message;
      }
    }, 350);
  }
  translationSource.addEventListener('input',scheduleTranslation);
  language.addEventListener('change',scheduleTranslation);
  translationApply.addEventListener('click', async () => {
    if (!translationResult.value.trim()) return;
    translationApply.disabled=true;
    try {
      if (await insert(active.snapshot, translationResult.value)) dialog.close();
      else status.textContent = 'Die markierte Stelle wurde inzwischen geändert.';
    } catch (error) { status.textContent=error.message; }
    finally { translationApply.disabled=false; }
  });
  byId('open-style').addEventListener('click', () => openAuthoring('style'));
  byId('open-table').addEventListener('click', () => openAuthoring('table'));
  byId('open-translation').addEventListener('click', () => translateInPlace());
  async function translateInPlace() {
    const from = byId('translate-from')?.value || 'de';
    const to = byId('translate-to')?.value || 'en';
    let snapshot;
    try { snapshot = await editorSnapshot(); }
    catch (error) { hint(error.message); return; }
    const excerpt = snapshot.source.slice(snapshot.start, snapshot.end);
    if (!excerpt.trim()) { hint('Bitte den Satz im Text markieren. Die Übersetzung ersetzt ihn an derselben Stelle.'); return; }
    if (excerpt.length > 6000) { hint('Bitte höchstens 6000 Zeichen markieren.'); return; }
    if (from === to) { hint('Ausgangssprache und Zielsprache sind gleich.'); return; }
    hint('Übersetzung läuft …');
    try {
      const model = byId('ai-model')?.value || '';
      const data = await request('/authoring/translate','translate-draft',{language:from,targetLanguage:to,model,text:excerpt});
      const text = data.text;
      if (await insert(snapshot, text)) hint('Übersetzung übernommen');
      else hint('Die markierte Stelle wurde inzwischen geändert.');
    } catch (error) { hint(error.message); }
  }
  dialog.addEventListener('close', () => {
    active = null;
    version++;
    translationVersion++;
    clearTimeout(timer);
    controller?.abort();
  });
  if (word) {
    translationApply.textContent = 'Englisch in Word übernehmen';
    byId('commit-message').value='Update manuscript';
  }

  const github = byId('github-dialog'), gitButton = byId('github-push'), gitStatus = byId('github-status');
  const message = byId('commit-message');
  const branchList = byId('github-branches'), filter = byId('github-filter'), refresh = byId('github-refresh');
  const selection=byId('github-selection');
  let gitPreview, branches, selectedBranch='', gitTicket=0, publishing=false;
  function renderBranches() {
    const names=branches.branches.filter(name=>name.toLowerCase().includes(filter.value.trim().toLowerCase()));
    const preferred=[branches.default,'main','master'];
    const ordered=[...new Set([...preferred.filter(name=>names.includes(name)),...names])];
    branchList.replaceChildren(...ordered.map(name=>{
      const row=document.createElement('li');
      const button=control(name,()=>{
        selectedBranch=name;
        selection.textContent='Zielbranch '+name;
        for(const option of branchList.querySelectorAll('button'))option.setAttribute('aria-pressed',String(option===button));
        loadPreview();
      });
      button.setAttribute('aria-pressed',String(name===selectedBranch));
      row.append(button);
      return row;
    }));
    if(!ordered.length){
      const empty=document.createElement('li');
      empty.textContent='Keine passenden Branches gefunden.';
      branchList.append(empty);
    }
    branchList.hidden=false;
  }
  async function loadPreview() {
    const ticket=++gitTicket;
    gitPreview = null;
    gitButton.disabled = true;
    byId('github-files').replaceChildren();
    const target=selectedBranch;
    if (!target) { gitStatus.textContent=''; return; }
    gitStatus.textContent = 'Manuskript wird mit dem Zielbranch verglichen …';
    try {
      const data = word ? await word.git('preview',{branch:target}) : await request('/github?branch='+encodeURIComponent(target));
      if (!github.open || ticket!==gitTicket) return;
      if(data.branch!==target)throw Error('Der Vorschau-Branch stimmt nicht mit der Auswahl überein.');
      gitPreview = data;
      if(data.directory)byId('github-target').textContent=data.repository+' / '+data.directory;
      for (const file of data.files) {
        const li = document.createElement('li');
        li.textContent = file;
        byId('github-files').append(li);
      }
      message.hidden = byId('commit-label').hidden = !data.files.length;
      gitButton.textContent = data.files.length ? 'Commit und Push' : 'Push';
      gitStatus.textContent = !isSaved() ? 'Bitte zuerst die offenen TeX-Änderungen speichern.' : data.note
        || data.warning
        || (data.ahead ? data.ahead+' lokale Commits warten bereits auf den Push.' : '');
      gitButton.disabled = !isSaved() || !!data.note;
    } catch(error) { if(ticket===gitTicket) gitStatus.textContent = error.message; }
  }
  let repoBar=github.querySelector('.gh-repo-bar');
  let repoSelect=null, importTplBtn=null;
  if(!word&&!repoBar){
    repoBar=document.createElement('div');
    repoBar.className='gh-repo-bar';
    const repoLbl=document.createElement('label');
    repoLbl.textContent='Repository';
    repoLbl.htmlFor='github-repo-select';
    repoSelect=document.createElement('select');
    repoSelect.id='github-repo-select';
    repoSelect.setAttribute('aria-label','GitHub Repository auswählen');
    importTplBtn=control('Vorlagen (.zip) aus Repo laden',()=>{
      const picked=repoSelect.value||'';
      github.close();
      window.manuscriptShell?.dialogs?.importGitHubTemplates?.(picked);
    });
    repoBar.append(repoLbl,repoSelect,importTplBtn);
    byId('github-target')?.after(repoBar);
    repoSelect.addEventListener('change',async()=>{
      const chosen=repoSelect.value;
      if(!chosen)return;
      gitStatus.textContent=`Wechsle zu ${chosen} …`;
      try{
        await request('/github/select-repo','select-github-repo',{repository:chosen});
        document.dispatchEvent(new CustomEvent('manuscript-connections-changed'));
        await loadBranches(true);
      }catch(error){gitStatus.textContent=error.message;}
    });
  }
  async function loadRepositories(){
    if(word||!repoSelect)return;
    try{
      const data=await request('/github/repos');
      const repos=data.repos||[];
      repoSelect.replaceChildren();
      if(!repos.length){
        repoSelect.add(new Option(data.current||'Kein Repository gefunden',data.current||''));
        return;
      }
      for(const r of repos){
        const label=r.fullName+(r.private?' (privat)':'');
        repoSelect.add(new Option(label,r.fullName));
      }
      if(data.current&&repos.some(r=>r.fullName===data.current)){
        repoSelect.value=data.current;
      }else if(repos[0]){
        repoSelect.value=repos[0].fullName;
      }
    }catch{}
  }
  async function loadBranches(force) {
    const ticket=++gitTicket;
    gitPreview=null;
    filter.disabled=refresh.disabled=gitButton.disabled=true;
    branchList.hidden=true;
    gitStatus.textContent='Branches werden geladen …';
    try {
      const result=word ? await word.git('branches',{refresh:force}) : await request('/github/branches'+(force?'?refresh=1':''));
      if (!github.open || ticket!==gitTicket) return;
      branches=result;
      byId('github-target').textContent=branches.repository+' · '+branches.from;
      if(repoSelect&&branches.repository&&[...repoSelect.options].some(o=>o.value===branches.repository)){
        repoSelect.value=branches.repository;
      }
      if(!branches.branches.includes(selectedBranch)){
        selectedBranch=branches.default||branches.branches[0]||'';
      }
      selection.textContent=selectedBranch?'Zielbranch '+selectedBranch:'Zielbranch auswählen';
      renderBranches();
      filter.disabled=refresh.disabled=false;
      await loadPreview();
    } catch(error) { if(ticket===gitTicket){gitStatus.textContent=error.message;refresh.disabled=false;} }
  }
  byId('open-github').addEventListener('click', async () => {
    if(publishing)return;
    if(prepareGit){
      try{if(!await prepareGit())return;}catch(error){hint(error.message);return;}
    }
    selectedBranch='';
    filter.value=''; selection.textContent='Zielbranch auswählen'; byId('github-files').replaceChildren();
    github.showModal();
    await loadRepositories();
    loadBranches(false);
  });
  filter.addEventListener('input',renderBranches);
  refresh.addEventListener('click',()=>loadBranches(true));
  github.addEventListener('close',()=>{++gitTicket;});
  gitButton.addEventListener('click', async () => {
    if (!gitPreview || gitPreview.branch!==selectedBranch || !isSaved() || publishing) return;
    publishing=true;
    filter.disabled=refresh.disabled=gitButton.disabled = true;
    const branchButtons=[...branchList.querySelectorAll('button')];
    branchButtons.forEach(button=>{button.disabled=true;});
    gitStatus.textContent = 'GitHub-Push läuft …';
    try {
      const payload={branch:gitPreview.branch,revision:gitPreview.revision,message:message.value};
      const result = word ? await word.git('push',payload) : await request('/github/push','publish-manuscript',payload);
      const skipped=Array.isArray(result.skipped)&&result.skipped.length?' Nicht hochgeladen, weil größer als 25 MB: '+result.skipped.join(', ')+'.':'';
      gitStatus.textContent = 'Commit '+result.commit+' liegt auf '+result.repository+' · '+result.branch+'.'+skipped;
      document.dispatchEvent(new CustomEvent('manuscript-connections-changed'));
    } catch(error) { gitStatus.textContent = error.message; }
    finally {
      gitPreview=null;publishing=false;filter.disabled=refresh.disabled=false;
      branchButtons.forEach(button=>{button.disabled=false;});
    }
  });

  if(word)return;
  const zotero = byId('zotero-dialog'), zoteroStatus = byId('zotero-status'), results = byId('zotero-results');
  const query=byId('zotero-query');
  let citationPosition, searchTicket=0, searchTimer, searchController, selected=0, citing=false;
  function openZotero() {
    tools.open = false;
    citationPosition = editorSnapshot();
    const ctx=citationContext(editor.value,citationPosition.end);
    query.value=ctx?.prefix || '';
    results.replaceChildren();
    zoteroStatus.textContent='';
    zotero.showModal();
    query.focus();
    if(query.value.trim().length>=2)searchNow();
  }
  byId('open-zotero').addEventListener('click',openZotero);
  document.addEventListener('keydown',event=>{
    if(!zotero.open && document.activeElement===editor && event.altKey && (event.ctrlKey || event.metaKey) && event.code==='KeyC'){
      event.preventDefault();openZotero();
    }
  });
  byId('zotero-start').addEventListener('click', async () => {
    try {
      await request('/zotero/start','start-zotero',{});
      zoteroStatus.textContent = 'Zotero geöffnet. Sobald es bereit ist, kannst du suchen.';
    } catch(error) { zoteroStatus.textContent = error.message; }
  });
  function mark(index) {
    if(!results.children.length)return;
    selected=(index+results.children.length)%results.children.length;
    Array.from(results.children).forEach((entry,i)=>entry.classList.toggle('chosen',i===selected));
    query.setAttribute('aria-activedescendant',results.children[selected].id);
    results.children[selected].scrollIntoView({block:'nearest'});
  }
  async function searchNow() {
    clearTimeout(searchTimer);
    searchController?.abort();
    const ticket = ++searchTicket;
    searchController=new AbortController();
    results.replaceChildren();
    query.removeAttribute('aria-activedescendant');
    const term=query.value.trim();
    if(term.length<2){zoteroStatus.textContent='';return;}
    zoteroStatus.textContent = 'Bibliothek wird durchsucht …';
    try {
      const data = await request('/citations?q='+encodeURIComponent(term),null,null,searchController.signal);
      if (ticket !== searchTicket || !zotero.open) return;
      const papers=[...data.local,...data.items];
      for (const paper of papers) {
        const entry = document.createElement('li');
        entry.id='citation-result-'+results.children.length;
        const details = document.createElement('div'), attachments = document.createElement('div');
        details.textContent = citationLabel(paper);
        const cite = control(paper.title, async () => {
          const anchor = citationPosition;
          if (citing) return;
          if (anchor.source !== editor.value) {
            zoteroStatus.textContent = 'Bitte Zotero erneut von der gewünschten TeX-Stelle aus öffnen.';
            return;
          }
          citing=true; cite.disabled = true;
          try {
            const key = await citationKey(paper,request);
            addCitationKey(key);
            const ctx=citationContext(anchor.source,anchor.end);
            const edit=citationEdit(anchor.source,ctx,key,anchor.end);
            if (zotero.open && citationPosition === anchor &&
                await insert(anchor,edit.text,edit.start,edit.end)) zotero.close();
            else zoteroStatus.textContent = 'Zitatschlüssel für die aktuelle Datei: '+key;
          } catch(error) { zoteroStatus.textContent = error.message; }
          finally { citing=false; cite.disabled = false; }
        });
        cite.className='citation-choice';
        cite.title='Zitat einfügen';
        const showAttachments = control('PDFs anzeigen', async () => {
          showAttachments.disabled = true;
          try {
            const pdfs = await request('/zotero/attachments?'+new URLSearchParams({key:paper.key,library:paper.library}));
            attachments.replaceChildren(...pdfs.map(pdf => control('PDF im Editor · '+pdf.title, () => {
              document.dispatchEvent(new CustomEvent('manuscript-zotero-pdf',{detail:{url:'/zotero/file?key='+encodeURIComponent(pdf.key)+'&library='+encodeURIComponent(paper.library||'personal')}}));
            })));
            if (!pdfs.length) attachments.textContent = 'Kein PDF-Anhang vorhanden.';
          } catch(error) { zoteroStatus.textContent = error.message; showAttachments.disabled = false; }
        });
        entry.append(cite, details);
        if (paper.key) entry.append(showAttachments, attachments);
        results.append(entry);
      }
      if(papers.length)mark(0);
      zoteroStatus.textContent = [papers.length ? '' : (data.building ? '' : 'Keine Treffer.'), data.notice].filter(Boolean).join(' ');
      // While Zotero is read for the first time the list grows; ask again until it is complete.
      if(data.building)searchTimer=setTimeout(()=>{if(ticket===searchTicket&&zotero.open&&!citing)searchNow();},3000);
    } catch(error) {
      if (ticket === searchTicket) zoteroStatus.textContent = error.message;
    }
  }
  query.addEventListener('input',()=>{
    ++searchTicket; searchController?.abort(); clearTimeout(searchTimer);
    results.replaceChildren();query.removeAttribute('aria-activedescendant');
    zoteroStatus.textContent=query.value.trim().length>=2?'Suche …':'';
    searchTimer=setTimeout(searchNow,180);
  });
  query.addEventListener('keydown',event=>{
    if(!results.children.length)return;
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();mark(selected+(event.key==='ArrowDown'?1:-1));
    }
  });
  byId('zotero-search').addEventListener('submit',event=>{
    event.preventDefault();
    const choice=results.children[selected]?.querySelector('.citation-choice');
    if(choice)choice.click(); else searchNow();
  });
  zotero.addEventListener('close',()=>{
    ++searchTicket; clearTimeout(searchTimer);searchController?.abort();
    editor.focus({preventScroll:true});
  });
}
