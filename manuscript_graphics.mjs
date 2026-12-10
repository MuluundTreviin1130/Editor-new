import { projectStore, workDialog, escapeProse } from './planning.mjs';

const ns = 'http://www.w3.org/2000/svg';

export function svgNode(name, attrs = {}, text = '') {
  const node = document.createElementNS(ns, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text) node.textContent = text;
  return node;
}

export function chart(width, height, title) {
  const node = svgNode('svg', {
    xmlns: ns,
    width,
    height,
    viewBox: '0 0 ' + width + ' ' + height,
    role: 'img',
    'aria-label': title,
    style: 'background:white;max-width:100%;height:auto;font-family:Arial,sans-serif',
  });
  node.append(svgNode('title', {}, title), svgNode('rect', { width, height, fill: 'white' }));
  return node;
}

export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function csv(rows) {
  const quote = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  return new Blob(['\uFEFF', rows.map((row) => row.map(quote).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
}

export async function exportChart(svg, format, name, physicalWidth) {
  const clone = svg.cloneNode(true);
  clone.removeAttribute('style');
  clone.setAttribute('font-family', 'Arial, sans-serif');
  const xml = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  if (format === 'svg') {
    download(blob, name + '.svg');
    return;
  }
  const width = Number(svg.getAttribute('width')) || 1280;
  const height = Number(svg.getAttribute('height')) || 720;
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    img.src = url;
    await img.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(3840, width * 2);
  canvas.height = Math.min(2160, height * 2);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  if (format === 'data') return canvas.toDataURL('image/png');
  const png = await new Promise((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(Error('PNG konnte nicht erstellt werden.'))), 'image/png')
  );
  if (format === 'png') {
    download(png, name + '.png');
    return;
  }
  const res = await fetch('/graphics/pdf?width=' + encodeURIComponent(physicalWidth || 180), {
    method: 'POST',
    headers: { 'Content-Type': 'image/png', 'X-Editor-Action': 'export-graphic' },
    body: png,
  });
  if (!res.ok) throw Error('PDF-Export fehlgeschlagen.');
  download(await res.blob(), name + '.pdf');
}

async function svgStringToPngDataUrl(svgText, width = 1920, height = 1080) {
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    img.src = url;
    await img.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/png');
}

function dataUrlToBlob(dataUrl) {
  const [header, b64] = String(dataUrl || '').split(',');
  const mime = /data:([^;]+)/.exec(header || '')?.[1] || 'image/png';
  const bin = atob(b64 || '');
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

function extractTitleFromSource(src = '') {
  const m = /\\title(?:\[[^\]]*\])?\{([\s\S]*?)\}/.exec(src);
  if (!m) return 'Graphical Abstract';
  return m[1].replace(/\\[a-zA-Z]+\*?\{([^{}]*)\}/g, '$1').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim() || 'Graphical Abstract';
}

const STYLE_PRESETS = [
  { id: 'process', title: 'Prozessfluss', sub: 'Links → Rechts in 3–4 klaren Schritten' },
  { id: 'architecture', title: 'Systemarchitektur', sub: 'Eingang · Kernmodell · Kennzahlen' },
  { id: 'comparison', title: 'Vorher–Nachher', sub: 'Referenz vs. neuer Ansatz & Gewinn' },
  { id: 'study', title: 'Studie & Labor', sub: 'Design · Methode · Kernaussage' },
];

export function installGraphics({ el, button, projectId, editor, setSource, post }) {
  return async function openGraphic() {
    const { body, status, action } = workDialog(el, button, 'Graphical Abstract Studio');
    try {
      const store = await projectStore(projectId, 'graphics_studio_v2');
      const saved = store.value || {};
      let activeTab = 'ai';
      let selectedStyle = saved.style || 'process';
      let figureMode = saved.figureMode || 'integrate';
      let selectedFigures = new Set(Array.isArray(saved.selectedFigures) ? saved.selectedFigures.slice(0, 2) : []);
      let currentImageDataUrl = saved.imageDataUrl || '';
      let currentSvg = saved.svg || '';
      let currentChecklist = saved.checklist || '';

      const tabsBar = el('div', { class: 'ga-tabs', role: 'tablist' });
      const aiPanel = el('div', { class: 'ga-panel' });
      const handoffPanel = el('div', { class: 'ga-panel', hidden: true });
      const uploadPanel = el('div', { class: 'ga-panel', hidden: true });

      const tabDefs = [
        ['ai', 'KI-Generator'],
        ['handoff', 'BioRender, Inkscape & PowerPoint'],
        ['upload', 'Eigene Grafik hochladen'],
      ];
      const tabButtons = {};
      function setTab(id) {
        activeTab = id;
        for (const [k, btn] of Object.entries(tabButtons)) {
          btn.classList.toggle('is-active', k === id);
          btn.setAttribute('aria-selected', String(k === id));
        }
        aiPanel.hidden = id !== 'ai';
        handoffPanel.hidden = id !== 'handoff';
        uploadPanel.hidden = id !== 'upload';
        if (id === 'handoff' && !currentChecklist) {
          loadBriefing().catch(() => {});
        }
      }
      for (const [id, labelText] of tabDefs) {
        const b = button(labelText, () => setTab(id));
        b.className = 'ga-tab-btn' + (id === activeTab ? ' is-active' : '');
        b.setAttribute('role', 'tab');
        tabButtons[id] = b;
        tabsBar.append(b);
      }

      // ---- Shared inputs ----
      const titleInput = el('input', {
        type: 'text',
        value: saved.title || extractTitleFromSource(editor.value),
        placeholder: 'Titel / Kernaussage des Graphical Abstracts',
      });
      const keyPointsInput = el('textarea', {
        rows: 3,
        placeholder:
          'Optional: 3 kurze Schritte (eine Zeile pro Panel), z. B.\nAusgangslage: Bisherige Verfahren verlieren 28 % Abwärme\nMethode: Gekoppelte Prozessoptimierung mit Speicher\nErgebnis: +19 % Gesamtwirkungsgrad bei −14 % Emissionen',
      });
      keyPointsInput.value = saved.keyPoints || '';

      // Style preset grid
      const styleGrid = el('div', { class: 'ga-style-grid' });
      const styleCards = [];
      for (const preset of STYLE_PRESETS) {
        const card = el(
          'button',
          {
            type: 'button',
            class: 'ga-style-card' + (preset.id === selectedStyle ? ' is-active' : ''),
          },
          el('strong', { text: preset.title }),
          el('span', { text: preset.sub })
        );
        card.onclick = () => {
          selectedStyle = preset.id;
          styleCards.forEach((c) => c.classList.toggle('is-active', c === card));
        };
        styleCards.push(card);
        styleGrid.append(card);
      }

      // Existing manuscript figure picker (optional include / restyle)
      const figSection = el('div', { class: 'ga-fig-picker' });
      const figModeSelect = el(
        'select',
        { 'aria-label': 'Verwendung der Manuskript-Grafiken' },
        new Option('Gewählte Grafiken einbeziehen', 'integrate'),
        new Option('Design der gewählten Grafik sanft vereinheitlichen', 'restyle')
      );
      figModeSelect.value = figureMode;
      figModeSelect.onchange = () => {
        figureMode = figModeSelect.value;
      };
      const figGallery = el('div', { class: 'ga-fig-gallery' }, el('span', { class: 'muted', text: 'Projekt-Abbildungen werden geladen …' }));
      figSection.append(
        el(
          'div',
          { class: 'ga-fig-head' },
          el('strong', { text: 'Vorhandene Manuskript-Grafiken einbeziehen (optional, max. 2)' }),
          figModeSelect
        ),
        figGallery
      );

      fetch('/project/figures' + location.search)
        .then((r) => r.json())
        .then((payload) => {
          const items = (Array.isArray(payload) ? payload : payload.images || []).filter((f) =>
            /\.(?:png|jpe?g|webp)$/i.test(f.name || '')
          );
          if (!items.length) {
            figGallery.replaceChildren(
              el('span', {
                class: 'muted',
                text: 'In diesem Projekt liegen noch keine Raster-Abbildungen (PNG/JPG) vor — die KI gestaltet das Graphical Abstract komplett neu.',
              })
            );
            return;
          }
          figGallery.replaceChildren(
            ...items.slice(0, 12).map((item) => {
              const btn = el(
                'button',
                {
                  type: 'button',
                  class: 'ga-fig-thumb' + (selectedFigures.has(item.name) ? ' is-selected' : ''),
                  title: item.caption || item.name,
                },
                el('img', {
                  src: '/project/image?name=' + encodeURIComponent(item.name) + (location.search ? '&' + location.search.slice(1) : ''),
                  alt: item.name,
                }),
                el('span', { text: item.name })
              );
              btn.onclick = () => {
                if (selectedFigures.has(item.name)) {
                  selectedFigures.delete(item.name);
                  btn.classList.remove('is-selected');
                } else {
                  if (selectedFigures.size >= 2) {
                    const first = [...selectedFigures][0];
                    selectedFigures.delete(first);
                    figGallery.querySelectorAll('.ga-fig-thumb').forEach((n) => {
                      if (n.querySelector('span')?.textContent === first) n.classList.remove('is-selected');
                    });
                  }
                  selectedFigures.add(item.name);
                  btn.classList.add('is-selected');
                }
              };
              return btn;
            })
          );
        })
        .catch(() => {
          figGallery.replaceChildren(el('span', { class: 'muted', text: 'Projekt-Abbildungen konnten nicht geladen werden.' }));
        });

      // Stage preview
      const previewWrap = el('div', { class: 'ga-preview-stage' });
      const refineInput = el('input', {
        type: 'text',
        placeholder: 'Feinschliff anfordern (z. B. „Pfeile deutlicher, weniger Text, wärmere Akzentfarbe“)',
      });
      const refineRow = el('div', { class: 'ga-refine-row', hidden: true });
      const exportRow = el('div', { class: 'tools ga-export-row', hidden: true });

      function renderPreview() {
        previewWrap.replaceChildren();
        if (currentImageDataUrl) {
          const img = el('img', {
            src: currentImageDataUrl,
            alt: titleInput.value || 'Graphical Abstract Vorschau',
            class: 'ga-preview-img',
          });
          previewWrap.append(img);
          refineRow.hidden = false;
          exportRow.hidden = false;
        } else if (currentSvg) {
          const holder = el('div', { class: 'ga-preview-svg' });
          holder.innerHTML = currentSvg;
          previewWrap.append(holder);
          refineRow.hidden = false;
          exportRow.hidden = false;
        } else {
          previewWrap.append(
            el(
              'div',
              { class: 'ga-preview-empty' },
              el('strong', { text: 'Wissenschaftliches Graphical Abstract (16:9)' }),
              el('p', {
                text: 'Wähle einen Stil und klicke auf „Graphical Abstract generieren“. Die KI folgt automatisch Journal-Regeln (weißer Hintergrund, klare Leserichtung links → rechts, hohe Lesbarkeit).',
              })
            )
          );
          refineRow.hidden = true;
          exportRow.hidden = true;
        }
      }

      async function getCurrentPngDataUrl() {
        if (currentImageDataUrl && currentImageDataUrl.startsWith('data:image/')) return currentImageDataUrl;
        if (currentSvg) return await svgStringToPngDataUrl(currentSvg, 1920, 1080);
        throw Error('Bitte zuerst ein Graphical Abstract erzeugen oder hochladen.');
      }

      async function insertIntoManuscript() {
        const src = editor.value;
        const pos = src.lastIndexOf('\\end{document}');
        if (pos < 0) throw Error('Dokumentende (\\end{document}) fehlt.');
        const dataUrl = await getCurrentPngDataUrl();
        const file = await post('/project/figure' + location.search, { data: dataUrl });
        if (src !== editor.value) throw Error('Der Text hat sich geändert. Bitte erneut einfügen.');
        const caption = escapeProse(titleInput.value.trim() || 'Graphical Abstract');
        const block =
          '\n\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=\\linewidth]{' +
          file.figure +
          '}\n\\caption{' +
          caption +
          '}\n\\label{fig:graphical-abstract-' +
          crypto.randomUUID().slice(0, 6) +
          '}\n\\end{figure}\n';
        let next = src.slice(0, pos) + block + src.slice(pos);
        if (!/\\(?:usepackage|RequirePackage)(?:\[[^\]]*\])?\{[^}]*graphicx/.test(src)) {
          next = next.replace('\\begin{document}', '\\usepackage{graphicx}\n\\begin{document}');
        }
        await setSource(next, next.indexOf(block) + block.length);
        status.textContent = 'Graphical Abstract als Abbildung im Manuskript eingefügt.';
      }

      async function runGenerate(refinement = '') {
        status.textContent = refinement
          ? 'Überarbeite Graphical Abstract nach deinen Angaben …'
          : 'Erzeuge wissenschaftliches Graphical Abstract …';
        const data = await post('/api/graphics/generate-abstract' + location.search, {
          style: selectedStyle,
          title: titleInput.value.trim(),
          keyPoints: keyPointsInput.value.trim(),
          manuscriptText: editor.value.slice(0, 24000),
          referenceFigures: [...selectedFigures],
          figureMode,
          refinement,
        });
        currentImageDataUrl = data.imageDataUrl || '';
        currentSvg = data.svg || '';
        currentChecklist = data.checklist || '';
        updateHandoffView();
        renderPreview();
        await store
          .save({
            style: selectedStyle,
            figureMode,
            selectedFigures: [...selectedFigures],
            title: titleInput.value.trim(),
            keyPoints: keyPointsInput.value.trim(),
            imageDataUrl: currentImageDataUrl.length < 1_800_000 ? currentImageDataUrl : '',
            svg: currentSvg,
            checklist: currentChecklist,
          })
          .catch(() => {});
        if (data.mode === 'ai-image') {
          status.textContent =
            'Graphical Abstract per KI erzeugt' +
            (data.usedFigures?.length ? ` (inkl. ${data.usedFigures.join(', ')})` : '') +
            '.';
        } else {
          status.textContent = data.notice || 'Wissenschaftliche 16:9-Vektorgrafik erstellt.';
        }
      }

      const generateBtn = action('Graphical Abstract generieren', () => runGenerate(''), { class: 'primary' });
      const refineBtn = action('Nach Wunsch überarbeiten', async () => {
        const note = refineInput.value.trim();
        if (!note) throw Error('Bitte kurz beschreiben, was angepasst werden soll.');
        await runGenerate(note);
        refineInput.value = '';
      });
      refineRow.append(refineInput, refineBtn);

      exportRow.append(
        action('Ins Manuskript einfügen', insertIntoManuscript, { class: 'primary' }),
        action('PNG (16:9) laden', async () => {
          const dataUrl = await getCurrentPngDataUrl();
          download(dataUrlToBlob(dataUrl), 'graphical-abstract.png');
          status.textContent = 'PNG heruntergeladen.';
        }),
        action('PDF laden', async () => {
          const dataUrl = await getCurrentPngDataUrl();
          const pngBlob = dataUrlToBlob(dataUrl);
          const res = await fetch('/graphics/pdf?width=180', {
            method: 'POST',
            headers: { 'Content-Type': 'image/png', 'X-Editor-Action': 'export-graphic' },
            body: pngBlob,
          });
          if (!res.ok) throw Error('PDF-Export fehlgeschlagen.');
          download(await res.blob(), 'graphical-abstract.pdf');
          status.textContent = 'PDF heruntergeladen.';
        }),
        action('Editierbare SVG laden', async () => {
          if (!currentSvg) await loadBriefing();
          download(new Blob([currentSvg], { type: 'image/svg+xml;charset=utf-8' }), 'graphical-abstract-vorlage.svg');
          status.textContent = 'SVG-Vorlage für Inkscape / PowerPoint geladen.';
        })
      );

      aiPanel.append(
        el('div', { class: 'work-grid' }, el('label', { class: 'work-field' }, 'Titel / Kernbotschaft', titleInput)),
        el('div', { class: 'ga-label-head', text: 'Wissenschaftlicher Stil (Best-Practice-Regeln aktiv)' }),
        styleGrid,
        el('label', { class: 'work-field' }, 'Wichtigste Stationen / Punkte (optional, wird sonst automatisch aus dem Manuskript gelesen)', keyPointsInput),
        figSection,
        el('div', { class: 'tools' }, generateBtn),
        previewWrap,
        refineRow,
        exportRow
      );

      // ---- Tab 2: BioRender, Inkscape & PowerPoint Handoff ----
      const briefBox = el('textarea', {
        rows: 10,
        readonly: true,
        class: 'ga-brief-box',
        placeholder: 'Strukturiertes Layout- & Icon-Briefing wird aus deinem Manuskript erstellt …',
      });
      function updateHandoffView() {
        briefBox.value = currentChecklist || '';
      }
      async function loadBriefing() {
        status.textContent = 'Erstelle strukturiertes Grafik-Briefing aus dem Manuskript …';
        const data = await post('/api/graphics/biorender-brief' + location.search, {
          style: selectedStyle,
          title: titleInput.value.trim(),
          keyPoints: keyPointsInput.value.trim(),
          manuscriptText: editor.value.slice(0, 24000),
          referenceFigures: [...selectedFigures],
        });
        currentSvg = data.svg || currentSvg;
        currentChecklist = data.checklist || '';
        updateHandoffView();
        status.textContent = 'Briefing und 16:9-Vorlage aktualisiert.';
      }

      const handoffCards = el(
        'div',
        { class: 'ga-handoff-grid' },
        el(
          'div',
          { class: 'ga-handoff-card' },
          el('strong', { text: 'BioRender' }),
          el('p', { text: 'Ideal für biomedizinische, chemische und verfahrenstechnische Grafiken mit geprüften Fach-Icons.' }),
          el(
            'div',
            { class: 'tools' },
            action('Briefing kopieren', async () => {
              if (!currentChecklist) await loadBriefing();
              await navigator.clipboard.writeText(currentChecklist);
              status.textContent = 'BioRender-Briefing in die Zwischenablage kopiert.';
            }),
            el('a', {
              href: 'https://app.biorender.com/',
              target: '_blank',
              rel: 'noopener noreferrer',
              class: 'button primary',
              text: 'BioRender öffnen ↗',
            })
          )
        ),
        el(
          'div',
          { class: 'ga-handoff-card' },
          el('strong', { text: 'Inkscape (Vektorgrafik)' }),
          el('p', { text: 'Lade eine sauber gruppierte 16:9-SVG-Vorlage mit deinem Titel, 3 Panels und Pfeilen zur freien Bearbeitung.' }),
          el(
            'div',
            { class: 'tools' },
            action('Editierbare SVG-Vorlage laden', async () => {
              if (!currentSvg) await loadBriefing();
              download(new Blob([currentSvg], { type: 'image/svg+xml;charset=utf-8' }), '4writing-graphical-abstract.svg');
              status.textContent = 'SVG-Vorlage für Inkscape heruntergeladen.';
            })
          )
        ),
        el(
          'div',
          { class: 'ga-handoff-card' },
          el('strong', { text: 'PowerPoint / Keynote (16:9)' }),
          el('p', { text: 'Exportiert eine hochauflösende 1920×1080-Foliengrafik (PNG) oder SVG direkt zum Einfügen in PowerPoint.' }),
          el(
            'div',
            { class: 'tools' },
            action('16:9 Folien-PNG laden', async () => {
              if (!currentSvg && !currentImageDataUrl) await loadBriefing();
              const dataUrl = await getCurrentPngDataUrl();
              download(dataUrlToBlob(dataUrl), '4writing-graphical-abstract-16x9.png');
              status.textContent = '16:9 PowerPoint-PNG heruntergeladen.';
            })
          )
        )
      );

      handoffPanel.append(
        handoffCards,
        el(
          'div',
          { class: 'ga-fig-head', style: 'margin-top:12px' },
          el('strong', { text: 'Strukturiertes Layout- & Icon-Briefing aus deinem Manuskript' }),
          action('Aus Manuskript aktualisieren', loadBriefing)
        ),
        briefBox
      );

      // ---- Tab 3: Direct Upload ----
      const uploadInput = el('input', {
        type: 'file',
        accept: 'image/png,image/jpeg,image/webp,image/svg+xml',
        'aria-label': 'Fertiges Graphical Abstract hochladen',
      });
      const uploadPreview = el('div', { class: 'ga-preview-stage' });
      let uploadedDataUrl = '';
      uploadInput.onchange = async () => {
        const f = uploadInput.files?.[0];
        if (!f) return;
        if (f.size > 14_000_000) {
          status.textContent = 'Bitte eine Datei unter 14 MB wählen.';
          return;
        }
        const reader = new FileReader();
        reader.onload = async () => {
          const raw = String(reader.result || '');
          if (f.type === 'image/svg+xml') {
            const txt = await f.text();
            uploadedDataUrl = await svgStringToPngDataUrl(txt, 1920, 1080);
          } else {
            uploadedDataUrl = raw;
          }
          uploadPreview.replaceChildren(el('img', { src: uploadedDataUrl, alt: f.name, class: 'ga-preview-img' }));
          status.textContent = `Grafik „${f.name}“ geladen — bereit zum Einfügen.`;
        };
        reader.readAsDataURL(f);
      };
      uploadPanel.append(
        el('p', {
          class: 'muted',
          text: 'Hast du dein Graphical Abstract bereits in BioRender, Inkscape oder PowerPoint erstellt? Lade es hier als PNG, JPEG, WebP oder SVG hoch und füge es direkt ins Manuskript ein.',
        }),
        el('label', { class: 'work-field' }, 'Grafik-Datei auswählen', uploadInput),
        uploadPreview,
        el(
          'div',
          { class: 'tools' },
          action(
            'Hochgeladene Grafik ins Manuskript einfügen',
            async () => {
              if (!uploadedDataUrl) throw Error('Bitte zuerst eine Grafik-Datei auswählen.');
              currentImageDataUrl = uploadedDataUrl;
              await insertIntoManuscript();
            },
            { class: 'primary' }
          )
        )
      );

      body.append(tabsBar, aiPanel, handoffPanel, uploadPanel);
      updateHandoffView();
      renderPreview();
    } catch (e) {
      status.textContent = e.message;
    }
  };
}
