// Per-project Figures Folder manager (strictly isolated per open manuscript project).
// Shows crisp thumbnails, in-manuscript figure numbers, 1-click LaTeX insertion,
// studio re-editing, renaming, upload, download, and deletion.

function formatBytes(n) {
  const bytes = Number(n || 0);
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function installFiguresManager({ el, button, get, post, hint, editor, setSource, openStudioWithConfig }) {
  async function insertFigureAtCursor(img) {
    const cleanStem = String(img.displayName || img.name || 'abbildung')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .toLowerCase();
    const caption = String(img.caption || cleanStem.replace(/_/g, ' ')).replace(/[{}]/g, '').trim();
    const snippet = [
      '',
      '\\begin{figure}[t]',
      '  \\centering',
      `  \\includegraphics[width=0.9\\linewidth]{${img.path || img.name}}`,
      `  \\caption{${caption}.}`,
      `  \\label{fig:${cleanStem || 'abb'}}`,
      '\\end{figure}',
      '',
    ].join('\n');
    const pos = editor?.selectionEnd ?? editor?.value?.length ?? 0;
    const src = editor?.value || '';
    await setSource(src.slice(0, pos) + snippet + src.slice(pos), pos + snippet.length);
    hint(`Abbildung „${img.displayName || img.name}“ ins Manuskript eingefügt.`);
  }

  async function openFiguresFolder() {
    document.getElementById('project-figures-dialog')?.remove();
    const dlg = el('dialog', { id: 'project-figures-dialog', class: 'pfm-dialog' });

    const headerTitle = el('h2', { text: 'Projekt-Bilderordner' });
    const projectMeta = el('p', { class: 'pfm-sub', text: 'Lädt Abbildungen des aktuellen Projekts …' });
    const filterSel = el('select', { 'aria-label': 'Filter' },
      new Option('Alle Abbildungen', 'all'),
      new Option('Im Text verwendet', 'used'),
      new Option('Noch nicht eingefügt', 'unused'),
      new Option('Aus Grafik-Studio', 'studio')
    );
    const searchIn = el('input', { type: 'search', placeholder: 'Nach Dateiname oder Bildunterschrift filtern …', 'aria-label': 'Bilder durchsuchen' });
    const fileInput = el('input', { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.svg', hidden: true });

    const uploadBtn = button('Bild hochladen', () => fileInput.click(), { class: 'primary' });
    const newPanelBtn = button('Neues Grafik-Panel', () => {
      dlg.close();
      openStudioWithConfig?.(null);
    });

    const toolbar = el('div', { class: 'pfm-toolbar' }, filterSel, searchIn, uploadBtn, newPanelBtn, fileInput);
    const grid = el('div', { class: 'pfm-grid' });
    const statusLine = el('div', { class: 'pfm-status muted', role: 'status' });

    let snapshot = { project: '', folder: '', images: [], inTextCount: 0, unusedCount: 0, studioCount: 0 };

    const paint = () => {
      const mode = filterSel.value;
      const q = searchIn.value.trim().toLowerCase();
      const filtered = (snapshot.images || []).filter((img) => {
        if (mode === 'used' && !img.in_text) return false;
        if (mode === 'unused' && img.in_text) return false;
        if (mode === 'studio' && !img.hasStudioConfig) return false;
        if (q) {
          const hay = `${img.displayName || ''} ${img.name || ''} ${img.caption || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      projectMeta.textContent =
        `Projekt: ${snapshot.project || 'Aktuelles Manuskript'} · Ordner: ${snapshot.folder || 'Figures/'} · ` +
        `${(snapshot.images || []).length} Dateien · ${snapshot.inTextCount || 0} im Text · ${snapshot.unusedCount || 0} noch nicht eingefügt`;

      grid.replaceChildren();
      if (!filtered.length) {
        grid.append(
          el('div', { class: 'pfm-empty' },
            el('strong', { text: (snapshot.images || []).length ? 'Keine Abbildung passt zum aktuellen Filter.' : 'Dieser Projekt-Bilderordner ist noch leer.' }),
            el('p', { class: 'muted', text: 'Lade PNG/JPEG/SVG-Abbildungen hoch oder speichere Grafiken und Multi-Panels direkt aus dem Bibliometrie- & Grafik-Studio hier hinein.' })
          )
        );
        return;
      }

      for (const img of filtered) {
        const previewUrl = `/project/image?name=${encodeURIComponent(img.path || img.name)}&t=${encodeURIComponent(img.updatedAt || '1')}`;
        const thumb = img.ext === 'PDF'
          ? el('div', { class: 'pfm-thumb pfm-thumb-pdf' }, el('span', { text: 'PDF-Grafik' }))
          : el('div', { class: 'pfm-thumb' }, el('img', { src: previewUrl, alt: img.displayName || img.name, loading: 'lazy' }));

        const figStatusText = img.in_text
          ? `Im Text verwendet (${(img.figureNumbers || []).map((n) => `Abb. ${n}`).join(', ')})`
          : 'Noch nicht eingefügt';
        const metaText = [
          img.ext || 'IMG',
          formatBytes(img.size),
          img.hasStudioConfig ? 'Grafik-Studio (bearbeitbar)' : '',
        ].filter(Boolean).join(' · ');

        const renameBox = el('div', { class: 'pfm-rename-row', hidden: true });
        const renameIn = el('input', { type: 'text', value: String(img.displayName || img.name).replace(/\.[^.]+$/, ''), 'aria-label': 'Neuer Dateiname' });
        const renameSave = button('Speichern', async () => {
          const next = renameIn.value.trim();
          if (!next) return;
          renameSave.disabled = true;
          try {
            await post('/api/project/figures/rename', { oldName: img.path || img.name, newName: next, updateManuscript: true }, 'figure-rename');
            hint(`Abbildung umbenannt in „${next}“.`);
            await load();
          } catch (err) {
            hint(err.message);
          } finally {
            renameSave.disabled = false;
          }
        }, { class: 'primary' });
        const renameCancel = button('Abbrechen', () => { renameBox.hidden = true; }, { class: 'quiet' });
        renameBox.append(renameIn, renameSave, renameCancel);

        const actions = el('div', { class: 'pfm-card-actions' },
          button('Einfügen', async () => {
            await insertFigureAtCursor(img);
            await load();
          }, { class: 'primary', title: 'Als \\begin{figure} an der Cursorposition einfügen' }),
          ...(img.hasStudioConfig
            ? [button('Im Studio bearbeiten', async () => {
                try {
                  const res = await get(`/api/project/figures/studio-config?name=${encodeURIComponent(img.path || img.name)}`);
                  dlg.close();
                  openStudioWithConfig?.(res.config, img.path || img.name);
                } catch (err) {
                  hint(err.message);
                }
              }, { title: 'Farben, Achsen, Titel und Panel-Anordnung wieder im Grafik-Studio öffnen' })]
            : []),
          button('Umbenennen', () => {
            renameBox.hidden = !renameBox.hidden;
            if (!renameBox.hidden) renameIn.focus();
          }, { class: 'quiet' }),
          el('a', {
            class: 'pfm-dl-link',
            href: img.svgPath ? `/project/image?name=${encodeURIComponent(img.svgPath)}` : previewUrl,
            download: img.svgPath ? img.svgPath.split('/').pop() : (img.displayName || 'abbildung.png'),
            text: img.svgPath ? 'SVG laden' : 'Laden',
          }),
          button('Löschen', async () => {
            try {
              await post('/project/figure-remove', { name: img.path || img.name }, 'figure-remove');
              hint(`Abbildung „${img.displayName || img.name}“ aus diesem Projekt entfernt.`);
              await load();
            } catch (err) {
              hint(err.message);
            }
          }, { class: 'quiet danger' })
        );

        const card = el('article', { class: 'pfm-card' + (img.in_text ? ' is-used' : '') },
          thumb,
          el('div', { class: 'pfm-card-body' },
            el('div', { class: 'pfm-card-title', text: img.displayName || img.name, title: img.path || img.name }),
            el('div', { class: 'pfm-card-status ' + (img.in_text ? 'used' : 'unused'), text: figStatusText }),
            el('div', { class: 'pfm-card-meta', text: metaText }),
            img.caption ? el('div', { class: 'pfm-card-caption', text: img.caption }) : null,
            renameBox,
            actions
          )
        );
        grid.append(card);
      }
    };

    const load = async () => {
      statusLine.textContent = 'Aktualisiere Projekt-Bilderordner …';
      try {
        snapshot = await get('/project/figures');
        statusLine.textContent = '';
        paint();
      } catch (err) {
        statusLine.textContent = err.message || 'Projekt-Bilderordner konnte nicht geladen werden.';
      }
    };

    fileInput.onchange = async () => {
      const files = [...(fileInput.files || [])];
      if (!files.length) return;
      uploadBtn.disabled = true;
      let okCount = 0;
      for (const f of files) {
        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
            reader.readAsDataURL(f);
          });
          await post('/project/figure', { data: dataUrl, filename: f.name }, 'figure-upload');
          okCount += 1;
        } catch (err) {
          hint(`${f.name}: ${err.message}`);
        }
      }
      fileInput.value = '';
      uploadBtn.disabled = false;
      if (okCount) hint(`${okCount} Abbildung(en) im Bilderordner dieses Projekts gespeichert.`);
      await load();
    };

    filterSel.onchange = paint;
    searchIn.oninput = paint;

    dlg.append(
      el('div', { class: 'pfm-head' },
        el('div', {}, headerTitle, projectMeta),
        button('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      toolbar,
      statusLine,
      grid
    );
    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    await load();
  }

  return { openFiguresFolder };
}
