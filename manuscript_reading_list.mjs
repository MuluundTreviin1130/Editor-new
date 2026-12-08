import { getDocument, GlobalWorkerOptions, TextLayer } from '/assets/build/pdf.min.mjs';

export function createReadingList({ el, button, projectId, openSearch, onCite, onAsk, getAnchor, hint }) {
  GlobalWorkerOptions.workerSrc = '/assets/build/pdf.worker.min.mjs';
  const storageKey = 'manuscript-reading-list:' + (projectId || 'default');
  const read = () => {
    try { return JSON.parse(localStorage.getItem(storageKey) || '[]'); }
    catch { return []; }
  };
  const write = items => localStorage.setItem(storageKey, JSON.stringify(items));
  const webUrl = value => {
    try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; }
    catch { return ''; }
  };
  const scoped = value => {
    const url = new URL(value, location.href);
    if (projectId) url.searchParams.set('doc', projectId);
    return url.href;
  };

  function add(source) {
    const title = String(source.title || '').trim();
    if (!title) throw new Error('Die Quelle hat keinen Titel.');
    const doi = String(source.doi || '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim();
    const id = (doi || source.bibkey || source.url || [title, source.year, source.authors].join('|')).toLowerCase();
    const items = read();
    const index = items.findIndex(item => item.id === id);
    const previous = items[index] || {};
    const item = {
      ...previous, id, title, doi,
      authors: String(source.authors || previous.authors || ''),
      year: String(source.year || previous.year || ''),
      journal: String(source.journal || previous.journal || ''),
      url: webUrl(source.url) || previous.url || '',
      pdfUrl: webUrl(source.pdfUrl) || previous.pdfUrl || '',
      bibkey: String(source.bibkey || previous.bibkey || ''),
      localPdf: Boolean(source.localPdf || previous.localPdf),
      status: previous.status || 'Vorgemerkt', notes: previous.notes || '', tags: previous.tags || '',
      page: previous.page || 1, annotations: previous.annotations || [],
    };
    if (index >= 0) items[index] = item;
    else items.unshift(item);
    write(items);
    hint(index >= 0 ? 'Quelle in der Leseliste aktualisiert.' : 'Quelle in der Leseliste gespeichert.');
    return item;
  }

  function open(preferredId = '') {
    if (document.getElementById('reading-list-dialog')) return;
    const anchor = getAnchor();
    const dialog = el('dialog', { id: 'reading-list-dialog', 'aria-labelledby': 'reading-list-title' });
    const resume = el('p', { class: 'muted', role: 'status' });
    const list = el('div', { class: 'reading-list-items' });
    const main = el('section', { class: 'reading-list-reader' });
    const filter = el('input', { type: 'search', 'aria-label': 'Leseliste filtern', placeholder: 'Titel oder Schlagwort' });
    let selected = read().find(item => item.id === preferredId) || read()[0];
    let loadTask;
    let renderTask;
    let generation = 0;
    let pendingMark;

    const stopPdf = () => {
      generation++;
      renderTask?.cancel();
      renderTask = null;
      loadTask?.destroy().catch(() => {});
      loadTask = null;
      pendingMark = null;
    };
    const update = changes => {
      const current = read();
      const index = current.findIndex(item => item.id === selected.id);
      if (index < 0) return;
      selected = { ...current[index], ...changes };
      current[index] = selected;
      try { write(current); }
      catch (error) { resume.textContent = 'Speichern fehlgeschlagen: ' + error.message; }
    };

    function paintList() {
      const search = filter.value.trim().toLowerCase();
      const matches = read().filter(item => [item.title, item.authors, item.tags].join(' ').toLowerCase().includes(search));
      list.replaceChildren(...matches.map(item => button(item.title, () => {
        selected = item;
        paintList();
        paintReader();
      }, { 'aria-pressed': String(selected?.id === item.id), title: item.status })));
      if (!matches.length) list.append(el('p', { class: 'muted', text: search ? 'Keine passenden Quellen.' : 'Speichere eine Quelle aus der Literatursuche oder aus „Zitierte Quellen“.' }));
    }

    function paintReader() {
      stopPdf();
      resume.textContent = '';
      main.replaceChildren();
      if (!selected) return;
      const item = selected;
      const stage = el('div', { class: 'reading-pdf-viewport', tabindex: '0', 'aria-label': 'PDF-Leseansicht' });
      const marks = el('div', { class: 'reading-mark-list' });
      const locationText = el('span', { class: 'muted', 'aria-live': 'polite' });
      const state = el('select', { 'aria-label': 'Lesestatus' }, ...['Vorgemerkt', 'In Arbeit', 'Gelesen'].map(value => new Option(value)));
      state.value = item.status;
      state.onchange = () => { update({ status: state.value }); paintList(); };
      const notes = el('textarea', { rows: '3', 'aria-label': 'Lesenotizen', placeholder: 'Notizen zu dieser Quelle' });
      notes.value = item.notes;
      notes.onchange = () => update({ notes: notes.value });
      const tags = el('input', { 'aria-label': 'Schlagwörter', placeholder: 'Schlagwörter, durch Kommas getrennt', value: item.tags });
      tags.onchange = () => { update({ tags: tags.value }); paintList(); };
      let pageNumber = item.page;
      let pageCount = 0;
      const prev = button('Vorherige', () => void paintPage(pageNumber - 1), { disabled: true });
      const next = button('Nächste', () => void paintPage(pageNumber + 1), { disabled: true });
      const markBtn = button('Markierung speichern', () => {
        if (!pendingMark) return;
        update({ annotations: [...selected.annotations, { ...pendingMark, id: crypto.randomUUID(), note: '' }] });
        pendingMark = null;
        markBtn.disabled = true;
        window.getSelection()?.removeAllRanges();
        paintAnnotations();
        paintHighlights();
      }, { disabled: true });
      let highlights;
      function paintHighlights() {
        if (!highlights) return;
        highlights.replaceChildren(...selected.annotations.filter(mark => mark.page === pageNumber)
          .flatMap(mark => mark.rects.map(rect => el('span', { style: `left:${rect.x * 100}%;top:${rect.y * 100}%;width:${rect.w * 100}%;height:${rect.h * 100}%` }))));
      }
      function paintAnnotations() {
        marks.replaceChildren(...selected.annotations.map(mark => {
          const note = el('textarea', { rows: '2', 'aria-label': `Notiz zur Markierung auf Seite ${mark.page}`, placeholder: 'Notiz zur Markierung' });
          note.value = mark.note;
          note.onchange = () => update({ annotations: selected.annotations.map(old => old.id === mark.id ? { ...old, note: note.value } : old) });
          return el('article', { class: 'reading-mark-card' },
            button(`Seite ${mark.page}`, () => void paintPage(mark.page)),
            el('blockquote', { text: mark.quote }), note,
            el('div', { class: 'tools' },
              button('KI dazu fragen', () => { dialog.close(); onAsk(selected, mark); }),
              button('Zitieren', () => void cite(mark.page)),
              button('Entfernen', () => {
                update({ annotations: selected.annotations.filter(old => old.id !== mark.id) });
                paintAnnotations();
                paintHighlights();
              })));
        }));
      }
      const cite = async page => {
        try {
          await onCite(selected, page, anchor);
          dialog.close();
        } catch (error) { resume.textContent = error.message; }
      };
      main.append(
        el('div', { class: 'reading-list-title' }, el('h3', { text: item.title }),
          el('p', { class: 'muted', text: [item.authors, item.year, item.journal].filter(Boolean).join(' · ') })),
        el('div', { class: 'tools' }, state,
          button('Zitieren', () => void cite()),
          button('Mit KI besprechen', () => { dialog.close(); onAsk(selected); }),
          item.url ? el('a', { href: item.url, target: '_blank', rel: 'noopener noreferrer', text: 'Quelle öffnen' }) : null),
        el('div', { class: 'reading-page-controls' }, prev, locationText, next, markBtn),
        stage,
        el('details', { class: 'reading-list-notes', open: true }, el('summary', { text: 'Notizen und Markierungen · auf diesem Gerät' }), tags, notes, marks));
      paintAnnotations();

      const pdfRequest = item.localPdf && item.bibkey
        ? '/references/pdf?' + new URLSearchParams({ cite: item.bibkey })
        : item.pdfUrl ? '/literature/pdf-proxy?' + new URLSearchParams({ url: item.pdfUrl }) : '';
      let pdf;
      async function paintPage(number) {
        if (!pdf || number < 1 || number > pageCount) return;
        const id = ++generation;
        renderTask?.cancel();
        pendingMark = null;
        markBtn.disabled = true;
        pageNumber = number;
        prev.disabled = number <= 1;
        next.disabled = number >= pageCount;
        try {
          const pdfPage = await pdf.getPage(number);
          if (id !== generation) return;
          const original = pdfPage.getViewport({ scale: 1 });
          const scale = Math.min(1.7, Math.max(240, stage.clientWidth - 24) / original.width);
          const viewport = pdfPage.getViewport({ scale });
          const sheet = el('div', { class: 'reading-pdf-sheet', style: `width:${viewport.width}px;height:${viewport.height}px;--total-scale-factor:${scale}` });
          const canvas = el('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          highlights = el('div', { class: 'reading-pdf-marks', 'aria-hidden': 'true' });
          const layer = el('div', { class: 'textLayer' });
          sheet.append(canvas, highlights, layer);
          stage.replaceChildren(sheet);
          stage.scrollTop = 0;
          paintHighlights();
          const selectText = () => {
            const selection = window.getSelection();
            const quote = selection?.toString().trim().slice(0, 1000);
            if (!quote || !selection.rangeCount) return;
            const range = selection.getRangeAt(0);
            if (!layer.contains(range.commonAncestorContainer)) return;
            const bounds = sheet.getBoundingClientRect();
            const rects = [...range.getClientRects()].filter(rect => rect.width && rect.height).slice(0, 100)
              .map(rect => ({ x: (rect.left - bounds.left) / bounds.width, y: (rect.top - bounds.top) / bounds.height, w: rect.width / bounds.width, h: rect.height / bounds.height }));
            if (!rects.length) return;
            pendingMark = { page: number, quote, rects };
            markBtn.disabled = false;
          };
          layer.addEventListener('pointerup', selectText);
          layer.addEventListener('keyup', selectText);
          renderTask = pdfPage.render({ canvas, viewport });
          const textLayer = new TextLayer({ textContentSource: pdfPage.streamTextContent(), container: layer, viewport });
          await Promise.all([renderTask.promise, textLayer.render()]);
          if (id !== generation) return;
          locationText.textContent = `Seite ${number} von ${pageCount}`;
          update({ page: number });
        } catch {
          if (id === generation) resume.textContent = 'Die PDF-Seite konnte nicht angezeigt werden.';
        }
      }

      if (!pdfRequest) {
        stage.append(el('p', { class: 'muted', text: 'Für diese Quelle ist noch kein PDF hinterlegt.' }));
        if (item.doi) stage.append(button('Open-Access-PDF suchen', async event => {
          const trigger = event.currentTarget;
          trigger.disabled = true;
          try {
            const response = await fetch('/literature/resolve-pdf?' + new URLSearchParams({ doi: item.doi }));
            const data = await response.json();
            if (!dialog.open || selected?.id !== item.id) return;
            if (!response.ok || !webUrl(data.pdfUrl)) throw new Error('Kein frei zugängliches PDF gefunden.');
            update({ pdfUrl: data.pdfUrl });
            paintReader();
          } catch (error) {
            if (trigger.isConnected) { resume.textContent = error.message; trigger.disabled = false; }
          }
        }));
        return;
      }
      const id = generation;
      resume.textContent = 'PDF wird geladen …';
      loadTask = getDocument({ url: scoped(pdfRequest), cMapUrl: '/assets/cmaps/', cMapPacked: true,
        standardFontDataUrl: '/assets/standard_fonts/', wasmUrl: '/assets/wasm/', isEvalSupported: false });
      loadTask.promise.then(documentPdf => {
        if (id !== generation) return;
        pdf = documentPdf;
        pageCount = pdf.numPages;
        resume.textContent = '';
        return paintPage(Math.min(pageNumber, pageCount));
      }).catch(() => {
        if (id === generation) resume.textContent = 'Das PDF konnte nicht geladen werden. Öffne bei Bedarf die Quelle.';
      });
    }

    filter.oninput = paintList;
    dialog.append(el('header', { class: 'reading-list-header' },
      el('h2', { id: 'reading-list-title', text: 'Leseliste' }),
      el('div', { class: 'tools' },
        button('Literatur suchen', () => { dialog.close(); openSearch(); }),
        button('Zurück zum Manuskript', () => dialog.close(), { class: 'primary' }))),
      resume,
      el('div', { class: 'reading-list-layout' }, el('nav', { 'aria-label': 'Gespeicherte Quellen' }, filter, list), main));
    dialog.addEventListener('close', () => { stopPdf(); dialog.remove(); });
    document.body.append(dialog);
    dialog.showModal();
    paintList();
    paintReader();
  }

  return { add, open, items: read };
}
