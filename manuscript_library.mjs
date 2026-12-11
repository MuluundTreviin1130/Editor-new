// Integrated 4writing Literature Manager ("Meine Bibliothek")
// 3-column Zotero-grade workspace: Folders & Storage | Papers & Bulk Actions | Inspector (Overview, PDF/Snowballing, Notes, AI PDF Analysis)
// Includes Corpus Review Synthesis (taxonomy subfolders, gaps, research questions, review table), Multi-PDF Q&A, Jenni-RAG Grounded Writing, and BYO-Cloud Sync.

import { mountBibliometricsStudio } from './bibliometrics_studio.mjs';

function downloadText(content, filename, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function escapeLatexSimple(s) {
  return String(s || '').replace(/\\/g, '\\textbackslash{}').replace(/([&%$#_{}])/g, '\\$1');
}

export function installLibraryManager({ el, button, get, post, hint, editor, setSource, projectId, openConnectionsHub, addHitToBib, openSearch }) {
  async function citeLibraryItem(item) {
    try {
      const saved = await addHitToBib?.({
        title: item.title,
        authors: item.authors,
        year: item.year,
        journal: item.journal,
        publisher: item.publisher,
        doi: item.doi,
        url: item.url,
        type: item.type,
        key: item.bibkey,
      });
      const key = saved?.key || item.bibkey;
      const citeTex = `\\cite{${key}}`;
      const pos = editor?.selectionEnd ?? editor?.value?.length ?? 0;
      const src = editor?.value || '';
      const lead = pos > 0 && !/[\s([{]/.test(src[pos - 1]) ? ' ' : '';
      await setSource(src.slice(0, pos) + lead + citeTex + src.slice(pos), pos + lead.length + citeTex.length);
      await post(`/api/library/items/${encodeURIComponent(item.id)}`, { readStatus: 'cited' }, 'library-cite-status').catch(() => {});
      hint(`Quelle ${key} in references.bib übernommen und als ${citeTex} eingefügt.`);
    } catch (err) {
      hint(err.message || 'Zitieren fehlgeschlagen.');
    }
  }

  async function openReviewSynthesisDialog(items, onReloadLibrary) {
    document.getElementById('review-synthesis-dialog')?.remove();
    const dlg = el('dialog', { id: 'review-synthesis-dialog', class: 'lib-modal-dialog' });
    const focusIn = el('input', { type: 'text', placeholder: 'Optional: Leitfrage oder Review-Fokus (z. B. Wirtschaftlichkeit und Speicherintegration) …' });
    const statusBar = el('div', { class: 'lib-ai-banner', text: `Startbereit für ${items.length} Paper — kombiniert deterministisches Clustering (0 €) mit KI-Synthese.` });
    const outBox = el('div', { class: 'lib-synth-out' });
    let lastSynthesis = null;

    const runBtn = button('Review-Synthese starten', async () => {
      runBtn.disabled = true;
      runBtn.textContent = 'Analysiere Korpus …';
      statusBar.textContent = `Cluster, Evidence-Gap-Map, Forschungslücken & Vergleichstabelle werden für ${items.length} Paper berechnet …`;
      try {
        const model = window.manuscriptAiModel?.get?.() || document.querySelector('#ai-model')?.value || '';
        const res = await post('/api/research/review-synthesis', {
          items,
          researchFocus: focusIn.value.trim(),
          model,
        }, 'review-synthesis');
        lastSynthesis = res;
        statusBar.textContent = res.aiUsed
          ? `Synthese abgeschlossen (${res.corpusSize} Paper · KI-Modell: ${res.usedModel} + deterministische Matrix)`
          : `Deterministische Synthese abgeschlossen (${res.corpusSize} Paper · für noch tiefere Ausformulierung KI-Modell unter „Verbindungen“ aktivieren)`;
        paintSynthesis(res);
      } catch (err) {
        statusBar.textContent = err.message || 'Review-Synthese fehlgeschlagen.';
      } finally {
        runBtn.disabled = false;
        runBtn.textContent = 'Review-Synthese neu berechnen';
      }
    }, { class: 'primary' });

    const paintSynthesis = (res) => {
      outBox.replaceChildren();

      // 1. Thematic Taxonomy & 1-Click Folder Creation / Outline
      const createFoldersBtn = button('Cluster als Unterordner in „Meine Bibliothek“ anlegen', async () => {
        createFoldersBtn.disabled = true;
        try {
          let created = 0;
          for (const theme of res.themes || []) {
            const fRes = await post('/api/library/folders', { name: theme.label }, 'library-folder-create');
            const fid = fRes?.folder?.id;
            if (fid) {
              created += 1;
              for (const pid of theme.paperIds || []) {
                await post(`/api/library/items/${encodeURIComponent(pid)}`, {
                  clusterId: theme.id,
                  clusterLabel: theme.label,
                }, 'library-assign-cluster').catch(() => {});
              }
            }
          }
          hint(`${created} Themen-Ordner in „Meine Bibliothek“ angelegt.`);
          onReloadLibrary?.();
        } catch (err) {
          hint(err.message);
        } finally {
          createFoldersBtn.disabled = false;
        }
      });

      const insertOutlineBtn = button('Review-Gliederung ins Manuskript einfügen', async () => {
        const lines = (res.reviewOutline || []).map((h) => `\\section{${escapeLatexSimple(h.replace(/^\d+\.\s*/, ''))}}\n`).join('\n');
        if (!lines) return;
        const pos = editor?.selectionEnd ?? editor?.value?.length ?? 0;
        const src = editor?.value || '';
        await setSource(src.slice(0, pos) + '\n' + lines + '\n' + src.slice(pos), pos + lines.length + 2);
        hint('Review-Gliederung als \\section-Struktur ins Manuskript eingefügt.');
      }, { class: 'quiet' });

      const openGapStudioBtn = button('Gap-Map & Taxonomie im Grafik-Studio öffnen', () => {
        dlg.close();
        openStandaloneStudio(items, {
          layout: '1x2',
          title: 'Evidence-Gap-Map & Thematische Taxonomie',
          panels: [
            { chartType: 'gapmap', title: 'Evidence-Gap-Map (Forschungslücken)', panelLabel: '(a)', xLabel: '', yLabel: '', accentColor: '' },
            { chartType: 'taxonomy', title: 'Thematische Taxonomie', panelLabel: '(b)', xLabel: '', yLabel: '', accentColor: '' },
          ],
        }, res);
      }, { class: 'primary' });

      outBox.append(
        el('div', { class: 'lib-synth-actions' }, openGapStudioBtn, createFoldersBtn, insertOutlineBtn),
        el('section', { class: 'lib-synth-sec' },
          el('h3', { text: `1. Inhaltliche Ordnung & Themencluster (${(res.themes || []).length} Cluster)` }),
          el('div', { class: 'lib-cluster-grid' },
            ...(res.themes || []).map((t) =>
              el('div', { class: 'lib-cluster-card' },
                el('strong', { text: t.label }),
                el('div', { class: 'muted', text: `${t.count} Paper · Ø Jahr ${t.avgYear || '–'} · Ø ${t.avgCitations || 0} Zitationen` }),
                el('div', { class: 'lib-cluster-kws', text: (t.topKeywords || []).join(' · ') })
              )
            )
          )
        ),
        el('section', { class: 'lib-synth-sec' },
          el('h3', { text: '2. Gemeinsamkeiten & Widersprüche' }),
          el('ul', { class: 'lib-synth-list' },
            ...(res.commonalities || []).map((c) => el('li', { text: `Konsens: ${c}` })),
            ...(res.contradictions || []).map((c) => el('li', { class: 'is-contrast', text: `Spannungsfeld: ${c}` }))
          )
        ),
        el('section', { class: 'lib-synth-sec' },
          el('h3', { text: '3. Identifizierte Forschungslücken' }),
          el('ul', { class: 'lib-synth-list' },
            ...(res.researchGaps || []).map((g) =>
              el('li', {},
                el('strong', { text: `${g.title || 'Forschungslücke'}${g.severity ? ` (${g.severity})` : ''}: ` }),
                document.createTextNode(g.description || '')
              )
            )
          )
        ),
        el('section', { class: 'lib-synth-sec' },
          el('h3', { text: '4. Begründete Forschungsfragen (mit Belegen)' }),
          el('div', { class: 'lib-rq-list' },
            ...(res.researchQuestions || []).map((rq) =>
              el('div', { class: 'lib-rq-card' },
                el('strong', { text: rq.question || '' }),
                el('p', { class: 'muted', text: `${rq.rationale || ''}${rq.suggestedMethod ? ` · Methode: ${rq.suggestedMethod}` : ''}` }),
                button('Als Forschungsfrage ins Manuskript einfügen', async () => {
                  const ins = `\n\\paragraph{Forschungsfrage.} ${rq.question || ''} ${rq.rationale || ''}\n`;
                  const pos = editor?.selectionEnd ?? editor?.value?.length ?? 0;
                  const src = editor?.value || '';
                  await setSource(src.slice(0, pos) + ins + src.slice(pos), pos + ins.length);
                  hint('Forschungsfrage ins Manuskript eingefügt.');
                }, { class: 'quiet' })
              )
            )
          )
        ),
        el('section', { class: 'lib-synth-sec' },
          el('div', { class: 'lib-synth-tbl-head' },
            el('h3', { text: '5. Review-Vergleichstabelle (publikationsfertig)' }),
            el('div', { class: 'tools' },
              button('Als LaTeX-Tabelle einfügen', async () => {
                if (!res.comparisonLatex) return;
                const pos = editor?.selectionEnd ?? editor?.value?.length ?? 0;
                const src = editor?.value || '';
                await setSource(src.slice(0, pos) + '\n' + res.comparisonLatex + '\n' + src.slice(pos), pos + res.comparisonLatex.length + 2);
                hint('Review-Vergleichstabelle (booktabs) ins Manuskript eingefügt.');
              }, { class: 'primary' }),
              button('Als CSV laden', () => {
                const cols = ['Studie', 'Themencluster', 'Methode', 'Kernergebnis', 'Limitation'];
                const csv = '\uFEFF' + [cols.join(','), ...(res.comparisonRows || []).map((r) => cols.map((c) => `"${String(r[c] || '').replace(/"/g, '""')}"`).join(','))].join('\r\n');
                downloadText(csv, 'review-vergleichstabelle.csv', 'text/csv;charset=utf-8');
              }, { class: 'quiet' })
            )
          ),
          el('div', { class: 'lib-table-scroll' },
            el('table', { class: 'lib-compare-table' },
              el('thead', {}, el('tr', {}, ...['Studie', 'Themencluster', 'Methode', 'Kernergebnis', 'Limitation'].map((h) => el('th', { text: h })))),
              el('tbody', {},
                ...(res.comparisonRows || []).map((row) =>
                  el('tr', {}, ...['Studie', 'Themencluster', 'Methode', 'Kernergebnis', 'Limitation'].map((k) => el('td', { text: String(row[k] || '') })))
                )
              )
            )
          )
        )
      );
    };

    dlg.append(
      el('div', { class: 'lib-modal-head' },
        el('div', {}, el('h2', { text: 'Corpus- & Review-Synthese' }), el('p', { class: 'muted', text: 'Forschungsfragen, Gemeinsamkeiten, Forschungslücken, inhaltliche Ordnung & Review-Tabelle' })),
        button('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      el('div', { class: 'lib-inline-bar' }, focusIn, runBtn),
      statusBar,
      outBox
    );
    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    runBtn.click();
  }

  function openStandaloneStudio(items, initialConfig = null, reviewData = null) {
    document.getElementById('standalone-studio-dialog')?.remove();
    const dlg = el('dialog', { id: 'standalone-studio-dialog', class: 'bib-studio-dialog' });
    const host = el('div', { class: 'bib-studio-host' });
    dlg.append(
      el('div', { class: 'lib-modal-head' },
        el('div', {},
          el('h2', { text: 'Bibliometrie- & Multi-Panel-Grafikstudio' }),
          el('p', { class: 'muted', text: `${(items || []).length} Paper geladen · 12 High-End-Grafiken · Drag & Drop Panels · Direkt in den Projekt-Bilderordner` })
        ),
        button('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      host
    );
    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    mountBibliometricsStudio(host, {
      el, button, post, hint, editor, setSource,
      getItems: () => items || [],
      getReviewData: () => reviewData,
      getPrismaCounts: () => null,
      initialConfig,
    });
  }

  async function openLibrary({ initialFolderId = '', initialItemId = '' } = {}) {
    document.getElementById('library-dialog')?.remove();
    const dlg = el('dialog', { id: 'library-dialog', class: 'lib-dialog' });

    let snap = { folders: [], tags: [], items: [], stats: {} };
    let connStatus = { aiConnected: false, activeAiLabel: '' };
    let activeFolder = initialFolderId;
    let activeProjectOnly = false;
    let activePdfOnly = false;
    let activeReadStatus = '';
    let searchTerm = '';
    let selectedItemId = initialItemId;
    let selectedIds = new Set();
    let inspectorTab = 'overview'; // overview | pdf | notes | ai

    const headerMeta = el('span', { class: 'lib-header-meta' });
    const aiBadge = el('span', { class: 'lib-ai-status-inline' });
    const folderCol = el('aside', { class: 'lib-col-folders' });
    const listCol = el('section', { class: 'lib-col-list' });
    const inspectorCol = el('aside', { class: 'lib-col-inspector' });

    const pdfUploadInput = el('input', { type: 'file', accept: '.pdf', multiple: true, hidden: true });

    const reload = async () => {
      const qs = new URLSearchParams();
      if (activeFolder) qs.set('folderId', activeFolder);
      if (activeProjectOnly && projectId) qs.set('projectKey', projectId);
      if (activePdfOnly) qs.set('onlyWithPdf', '1');
      if (activeReadStatus) qs.set('readStatus', activeReadStatus);
      if (searchTerm) qs.set('query', searchTerm);

      const [s, cs] = await Promise.all([
        get(`/api/library?${qs.toString()}`),
        get('/api/research/connectors').catch(() => ({ aiConnected: false, activeAiLabel: '' })),
      ]);
      snap = s;
      connStatus = cs;
      if (selectedItemId && !snap.items.some((i) => i.id === selectedItemId)) {
        selectedItemId = snap.items[0]?.id || '';
      } else if (!selectedItemId && snap.items.length) {
        selectedItemId = snap.items[0].id;
      }
      paintAll();
    };

    const paintHeader = () => {
      const st = snap.stats || {};
      headerMeta.textContent =
        `${st.itemCount || 0} Einträge · ${st.pdfCount || 0} lokale PDFs · ` +
        `Lokal: ${st.metadataMb ?? 0} MB Metadaten / ${st.pdfMb ?? 0} MB PDFs` +
        (st.cloudSync?.lastSyncedAt ? ` · Cloud (${st.cloudSync.provider}): gesichert` : '');
      aiBadge.replaceChildren(
        document.createTextNode(connStatus.aiConnected ? `KI aktiv: ${connStatus.activeAiLabel}` : 'KI nicht verbunden'),
        document.createTextNode(' · '),
        button('Verbindungen', () => { dlg.close(); openConnectionsHub?.('ai'); }, { class: 'lib-inline-link' })
      );
    };

    const paintFolders = () => {
      const makeRow = (label, count, isActive, onclick, extra = null) =>
        el('div', { class: 'lib-folder-row' + (isActive ? ' is-active' : '') },
          button(`${label}`, onclick, { class: 'lib-folder-btn' }),
          el('span', { class: 'lib-folder-cnt', text: String(count) }),
          extra
        );

      const newFolderIn = el('input', { type: 'text', placeholder: 'Neuer Ordner …', 'aria-label': 'Neuer Ordnername' });
      const addFolderBtn = button('+', async () => {
        const nm = newFolderIn.value.trim();
        if (!nm) return;
        try {
          await post('/api/library/folders', { name: nm }, 'library-folder-add');
          newFolderIn.value = '';
          await reload();
        } catch (err) {
          hint(err.message);
        }
      }, { title: 'Neuen Ordner anlegen' });

      const cloudSel = el('select', { 'aria-label': 'Eigene Cloud für Backup' },
        new Option('Eigene Cloud sichern …', ''),
        new Option('Dropbox sichern', 'dropbox'),
        new Option('OneDrive sichern', 'onedrive'),
        new Option('Nextcloud sichern', 'nextcloud')
      );
      cloudSel.onchange = async () => {
        const prov = cloudSel.value;
        cloudSel.value = '';
        if (!prov) return;
        try {
          const res = await post('/api/library/sync-cloud', { provider: prov }, 'library-cloud-sync');
          hint(`Bibliothek in ${res.provider} (${res.folder}) gesichert (${res.files.length} Dateien).`);
          await reload();
        } catch (err) {
          hint(err.message);
        }
      };

      folderCol.replaceChildren(
        el('div', { class: 'lib-sec-title', text: 'Sammlungen' }),
        makeRow('Alle Einträge', snap.stats?.itemCount || 0, !activeFolder && !activeProjectOnly && !activePdfOnly, () => {
          activeFolder = ''; activeProjectOnly = false; activePdfOnly = false; reload();
        }),
        makeRow('Aktuelles Projekt', snap.items.filter((i) => (i.projects || []).includes(projectId)).length, activeProjectOnly, () => {
          activeFolder = ''; activeProjectOnly = !activeProjectOnly; activePdfOnly = false; reload();
        }),
        makeRow('Mit PDF-Volltext', snap.stats?.pdfCount || 0, activePdfOnly, () => {
          activeFolder = ''; activeProjectOnly = false; activePdfOnly = !activePdfOnly; reload();
        }),
        makeRow('Ohne Ordner', snap.unassignedCount || 0, activeFolder === '__unassigned__', () => {
          activeFolder = '__unassigned__'; activeProjectOnly = false; activePdfOnly = false; reload();
        }),
        el('div', { class: 'lib-sec-title', style: 'margin-top:12px', text: 'Meine Ordner' }),
        ...(snap.folders || []).map((f) =>
          makeRow(f.name, f.count || 0, activeFolder === f.id, () => {
            activeFolder = f.id; activeProjectOnly = false; activePdfOnly = false; reload();
          }, button('×', async () => {
            try {
              await post(`/api/library/folders/${encodeURIComponent(f.id)}/delete`, {}, 'library-folder-del');
              if (activeFolder === f.id) activeFolder = '';
              await reload();
            } catch (err) { hint(err.message); }
          }, { class: 'lib-folder-del', title: 'Ordner entfernen' }))
        ),
        el('div', { class: 'lib-new-folder' }, newFolderIn, addFolderBtn),
        el('div', { class: 'lib-sec-title', style: 'margin-top:14px', text: 'Speicher & Externe Dienste' }),
        cloudSel,
        button('Externe Literaturverwaltung (Zotero, Mendeley, JabRef …)', () => {
          dlg.close();
          openConnectionsHub?.('citations');
        }, { class: 'quiet lib-ext-btn' })
      );
    };

    const paintList = () => {
      const searchInput = el('input', { type: 'search', value: searchTerm, placeholder: 'Titel, Autor, DOI, Notiz oder Schlagwort suchen …', 'aria-label': 'Bibliothek durchsuchen' });
      searchInput.onkeydown = (e) => { if (e.key === 'Enter') { searchTerm = searchInput.value.trim(); reload(); } };
      const statusSel = el('select', { 'aria-label': 'Lesestatus' },
        new Option('Alle Status', ''),
        new Option('Ungelesen', 'unread'),
        new Option('In Arbeit', 'reading'),
        new Option('Gelesen', 'read'),
        new Option('Zitiert', 'cited')
      );
      statusSel.value = activeReadStatus;
      statusSel.onchange = () => { activeReadStatus = statusSel.value; reload(); };

      const targetItems = () => (selectedIds.size ? snap.items.filter((i) => selectedIds.has(i.id)) : snap.items);

      const exportSel = el('select', { 'aria-label': 'Bibliometrie-Export' },
        new Option('Exportieren …', ''),
        new Option('BibTeX (.bib)', 'bibtex'),
        new Option('RIS (.ris)', 'ris'),
        new Option('CSL-JSON (.json)', 'csl-json'),
        new Option('CSV / Excel (.csv)', 'csv'),
        new Option('VOSviewer-Netzwerk (.json)', 'vosviewer')
      );
      exportSel.onchange = async () => {
        const fmt = exportSel.value;
        exportSel.value = '';
        if (!fmt) return;
        try {
          const ids = selectedIds.size ? [...selectedIds] : [];
          const res = await post('/api/library/export', { ids, folderId: activeFolder, format: fmt }, 'library-export');
          downloadText(res.content, res.filename, res.mime);
          hint(`${res.count} Einträge als ${fmt.toUpperCase()} exportiert.`);
        } catch (err) { hint(err.message); }
      };

      const zipBtn = button('PDFs als ZIP laden', async () => {
        zipBtn.disabled = true;
        const old = zipBtn.textContent;
        zipBtn.textContent = 'Erstelle PDF-ZIP …';
        try {
          const response = await fetch('/api/library/export-pdf-zip', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Editor-Action': 'library-pdf-zip' },
            body: JSON.stringify({ ids: selectedIds.size ? [...selectedIds] : [], folderId: activeFolder, fetchMissingOa: true }),
          });
          if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.message || 'ZIP-Export fehlgeschlagen.');
          }
          const blob = await response.blob();
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `4writing-bibliothek-${new Date().toISOString().slice(0, 10)}.zip`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
          hint('PDF-ZIP (inkl. OA-PDFs, library.bib, metadata.csv & Paywall-Report) heruntergeladen.');
        } catch (err) {
          hint(err.message);
        } finally {
          zipBtn.disabled = false;
          zipBtn.textContent = old;
        }
      }, { title: 'Lädt lokale PDFs + legale Open-Access-PDFs + library.bib + metadata.csv + Paywall-DOI-Bericht als ZIP auf deinen Rechner' });

      const enrichBtn = button('Metadaten anreichern', async () => {
        enrichBtn.disabled = true;
        enrichBtn.textContent = 'Reichert an …';
        try {
          const res = await post('/api/library/enrich', { ids: selectedIds.size ? [...selectedIds] : [] }, 'library-enrich');
          hint(`${res.enriched} von ${res.totalChecked} Einträgen via OpenAlex angereichert${res.retractedFound ? ` · ${res.retractedFound} Retraction-Warnung(en)!` : ''}.`);
          await reload();
        } catch (err) { hint(err.message); }
        finally { enrichBtn.disabled = false; enrichBtn.textContent = 'Metadaten anreichern'; }
      }, { class: 'quiet', title: 'Ergänzt fehlende Abstracts, Keywords, Länder, Zitationen, OA-PDFs & Retraction-Status via OpenAlex' });

      const studioBtn = button('Grafik-Studio', () => {
        const list = targetItems();
        if (!list.length) { hint('Keine Einträge für Grafiken vorhanden.'); return; }
        openStandaloneStudio(list);
      }, { class: 'primary' });

      const synthBtn = button('Review-Synthese', () => {
        const list = targetItems();
        if (list.length < 2) { hint('Für die Review-Synthese mindestens 2 Paper laden oder markieren.'); return; }
        openReviewSynthesisDialog(list, reload);
      });

      const multiQaBtn = button('Multi-PDF-Frage (KI)', () => openMultiPdfQa(targetItems()), { class: 'quiet' });
      const jenniBtn = button('Belegt schreiben (RAG)', () => openJenniDraftModal(), { class: 'quiet' });
      const uploadPdfBtn = button('PDF hochladen', () => pdfUploadInput.click(), { class: 'quiet' });

      const rowsWrap = el('div', { class: 'lib-items-list' });
      if (!snap.items.length) {
        rowsWrap.append(
          el('div', { class: 'lib-empty' },
            el('strong', { text: 'Deine Bibliothek ist hier noch leer.' }),
            el('p', { class: 'muted', text: 'Recherchiere über „Literatur suchen“ und übernimm Treffer (auch im Massenexport bis 10.000 Paper) oder lade direkt lokale PDFs hoch.' }),
            el('div', { class: 'tools' },
              button('Literatur suchen öffnen', () => { dlg.close(); openSearch?.(); }, { class: 'primary' }),
              button('PDF hochladen', () => pdfUploadInput.click())
            )
          )
        );
      } else {
        for (const it of snap.items) {
          const chk = el('input', { type: 'checkbox', checked: selectedIds.has(it.id), 'aria-label': `Auswählen: ${it.title}` });
          chk.onclick = (e) => {
            e.stopPropagation();
            if (chk.checked) selectedIds.add(it.id);
            else selectedIds.delete(it.id);
          };
          const metaLine = [
            it.authors ? it.authors.split(',').slice(0, 2).join(', ') : 'Unbekannt',
            it.year || 'o. J.',
            it.journal || it.publisher || '',
            it.cited_by_count > 0 ? `${it.cited_by_count} Zit.` : '',
            it.pdfFile ? 'PDF lokal' : it.pdfUrl ? 'OA-PDF' : '',
            it.aiProfile ? 'KI-Profil' : '',
            it.retracted ? '⚠ RETRACTED' : '',
          ].filter(Boolean).join(' · ');

          const row = el('article', {
            class: 'lib-item-row' + (it.id === selectedItemId ? ' is-selected' : '') + (it.retracted ? ' is-retracted' : ''),
            onclick: () => { selectedItemId = it.id; paintListSelection(); paintInspector(); },
          },
            chk,
            el('div', { class: 'lib-item-main' },
              el('div', { class: 'lib-item-title', text: it.title }),
              el('div', { class: 'lib-item-meta', text: metaLine })
            )
          );
          row.dataset.itemId = it.id;
          rowsWrap.append(row);
        }
      }

      listCol.replaceChildren(
        el('div', { class: 'lib-search-row' }, searchInput, button('Suchen', () => { searchTerm = searchInput.value.trim(); reload(); }), statusSel),
        el('div', { class: 'lib-bulk-bar' }, studioBtn, synthBtn, zipBtn, exportSel, uploadPdfBtn, enrichBtn, multiQaBtn, jenniBtn, pdfUploadInput),
        rowsWrap
      );
    };

    const paintListSelection = () => {
      listCol.querySelectorAll('.lib-item-row').forEach((n) => {
        n.classList.toggle('is-selected', n.dataset.itemId === selectedItemId);
      });
    };

    const paintInspector = () => {
      const item = snap.items.find((i) => i.id === selectedItemId);
      if (!item) {
        inspectorCol.replaceChildren(el('p', { class: 'muted', style: 'padding:16px', text: 'Wähle links einen Literatur-Eintrag aus, um Details, PDF, Notizen oder die KI-PDF-Analyse anzuzeigen.' }));
        return;
      }

      const tabsBar = el('div', { class: 'lib-insp-tabs', role: 'tablist' },
        ...[
          ['overview', 'Übersicht'],
          ['pdf', 'PDF & Quellen'],
          ['notes', 'Notizen'],
          ['ai', 'KI-PDF-Analyse'],
        ].map(([id, lbl]) => button(lbl, () => { inspectorTab = id; paintInspector(); }, { role: 'tab', 'aria-selected': String(inspectorTab === id) }))
      );

      const body = el('div', { class: 'lib-insp-body' });

      if (inspectorTab === 'overview') {
        const readSel = el('select', { 'aria-label': 'Lesestatus' },
          new Option('Ungelesen', 'unread'),
          new Option('In Arbeit', 'reading'),
          new Option('Gelesen', 'read'),
          new Option('Zitiert', 'cited')
        );
        readSel.value = item.readStatus || 'unread';
        readSel.onchange = async () => {
          await post(`/api/library/items/${encodeURIComponent(item.id)}`, { readStatus: readSel.value }, 'library-status');
          item.readStatus = readSel.value;
          hint('Lesestatus gespeichert.');
        };

        const tagsIn = el('input', { type: 'text', value: (item.tags || []).join(', '), placeholder: 'Schlagworte (kommagetrennt) …' });
        const saveTagsBtn = button('Tags speichern', async () => {
          const tags = tagsIn.value.split(',').map((t) => t.trim()).filter(Boolean);
          await post(`/api/library/items/${encodeURIComponent(item.id)}`, { tags }, 'library-tags');
          item.tags = tags;
          hint('Schlagworte gespeichert.');
        }, { class: 'quiet' });

        const folderChecks = el('div', { class: 'lib-folder-checks' },
          ...(snap.folders || []).map((f) => {
            const chk = el('input', { type: 'checkbox', checked: (item.folders || []).includes(f.id) });
            chk.onchange = async () => {
              const next = new Set(item.folders || []);
              if (chk.checked) next.add(f.id);
              else next.delete(f.id);
              await post(`/api/library/items/${encodeURIComponent(item.id)}`, { folders: [...next] }, 'library-folders');
              item.folders = [...next];
              await reload();
            };
            return el('label', {}, chk, ` ${f.name}`);
          })
        );

        const s2Btn = button('Semantic Scholar TL;DR laden', async () => {
          if (!item.doi) { hint('Für Semantic Scholar wird eine DOI benötigt.'); return; }
          s2Btn.disabled = true;
          try {
            const res = await get(`/api/research/semantic-scholar?doi=${encodeURIComponent(item.doi)}`);
            if (res.tldr) {
              await post(`/api/library/items/${encodeURIComponent(item.id)}`, { notes: `${item.notes ? item.notes + '\n\n' : ''}TL;DR (Semantic Scholar): ${res.tldr}` }, 'library-s2');
              item.tldr = res.tldr;
              hint('Semantic Scholar TL;DR geladen.');
              paintInspector();
            } else {
              hint('Kein TL;DR bei Semantic Scholar für diese DOI verfügbar.');
            }
          } catch (err) { hint(err.message); }
          finally { s2Btn.disabled = false; }
        }, { class: 'quiet' });

        body.append(
          item.retracted ? el('div', { class: 'lib-retract-alert', text: `⚠ Warnung: Zurückgezogene Publikation (Retracted). ${item.retractionNote || ''}` }) : null,
          el('h3', { class: 'lib-insp-title', text: item.title }),
          el('p', { class: 'muted', text: [item.authors, item.year, item.journal, item.publisher].filter(Boolean).join(' · ') }),
          item.tldr ? el('div', { class: 'lib-tldr-box' }, el('strong', { text: 'TL;DR: ' }), document.createTextNode(item.tldr)) : null,
          el('div', { class: 'tools' },
            button('Direkt zitieren (\\cite)', () => citeLibraryItem(item), { class: 'primary' }),
            s2Btn,
            item.doi ? el('a', { class: 'lit-link', href: `https://doi.org/${encodeURIComponent(item.doi).replace(/%2F/gi, '/')}`, target: '_blank', rel: 'noopener noreferrer', text: `DOI: ${item.doi} ↗` }) : null,
            button('Löschen', async () => {
              await post('/api/library/items/delete', { ids: [item.id] }, 'library-delete');
              selectedIds.delete(item.id);
              selectedItemId = '';
              hint('Eintrag aus „Meine Bibliothek“ gelöscht.');
              await reload();
            }, { class: 'quiet danger' })
          ),
          el('div', { class: 'lib-meta-grid' },
            el('div', {}, el('span', { class: 'muted', text: 'BibTeX-Key' }), el('code', { text: item.bibkey || '–' })),
            el('div', {}, el('span', { class: 'muted', text: 'Zitationen' }), el('strong', { text: String(item.cited_by_count || 0) })),
            el('div', {}, el('span', { class: 'muted', text: 'Quartil' }), el('strong', { text: item.quartile || '–' })),
            el('div', {}, el('span', { class: 'muted', text: 'Lesestatus' }), readSel)
          ),
          el('div', { class: 'lib-insp-sec' }, el('strong', { text: 'Ordner-Zuordnung' }), folderChecks),
          el('div', { class: 'lib-insp-sec' }, el('strong', { text: 'Schlagworte' }), el('div', { class: 'lib-inline-bar' }, tagsIn, saveTagsBtn)),
          item.abstract ? el('div', { class: 'lib-insp-sec' }, el('strong', { text: 'Abstract' }), el('p', { class: 'lib-abstract-p', text: item.abstract })) : null
        );
      } else if (inspectorTab === 'pdf') {
        const attachInput = el('input', { type: 'file', accept: '.pdf', hidden: true });
        attachInput.onchange = async () => {
          const f = attachInput.files?.[0];
          if (!f) return;
          const b64 = await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result || ''));
            r.onerror = () => reject(new Error('PDF konnte nicht gelesen werden.'));
            r.readAsDataURL(f);
          });
          try {
            const res = await post(`/api/library/items/${encodeURIComponent(item.id)}/pdf`, { filename: f.name, base64: b64 }, 'library-attach-pdf');
            hint(`PDF lokal gespeichert (${res.extractedChars} Zeichen Volltext extrahiert).`);
            await reload();
          } catch (err) { hint(err.message); }
        };

        const snowballOut = el('div', { class: 'lib-snowball-out' });
        const snowballBtn = button('Referenzen aus PDF extrahieren (GROBID / Scan)', async () => {
          snowballBtn.disabled = true;
          snowballBtn.textContent = 'Extrahiere Referenzen …';
          try {
            const res = await post(`/api/library/items/${encodeURIComponent(item.id)}/extract-references`, {}, 'library-snowball');
            const refs = res.references || [];
            if (!refs.length) {
              snowballOut.textContent = 'Keine strukturierten Referenzen/DOIs im PDF gefunden. Tipp: GROBID unter „Verbindungen“ aktivieren für maximale Erkennungsrate.';
            } else {
              snowballOut.replaceChildren(
                el('div', { class: 'lib-inline-bar' },
                  el('strong', { text: `${refs.length} zitierte Quellen erkannt (${res.engine})` }),
                  button('Alle in Meine Bibliothek übernehmen', async () => {
                    const imp = await post('/api/library/items', { items: refs, projectKey: projectId }, 'library-snowball-import');
                    hint(`${imp.added} neue Referenzen in „Meine Bibliothek“ übernommen.`);
                    await reload();
                  }, { class: 'primary' })
                ),
                el('ul', { class: 'lib-synth-list' }, ...refs.slice(0, 20).map((r) => el('li', { text: `${r.title}${r.year ? ` (${r.year})` : ''}${r.doi ? ` · DOI ${r.doi}` : ''}` })))
              );
            }
          } catch (err) { hint(err.message); }
          finally { snowballBtn.disabled = false; snowballBtn.textContent = 'Referenzen aus PDF extrahieren (GROBID / Scan)'; }
        });

        body.append(
          el('h3', { text: 'PDF-Volltext & Zitations-Snowballing' }),
          el('p', { class: 'muted', text: item.pdfFile ? `Lokales PDF gespeichert (${item.pdfPageCount || '?'} Seiten · ${item.hasFullText ? 'Volltext indexiert für KI & Suche' : 'Metadaten'})` : 'Noch kein lokales PDF angehängt.' }),
          el('div', { class: 'tools' },
            button(item.pdfFile ? 'Lokales PDF ersetzen' : 'Lokales PDF anhängen', () => attachInput.click(), { class: 'primary' }),
            item.pdfFile ? el('a', { class: 'lit-link', href: `/api/library/items/${encodeURIComponent(item.id)}/pdf`, target: '_blank', rel: 'noopener noreferrer', text: 'PDF öffnen / herunterladen ↗' }) : null,
            item.pdfUrl && !item.pdfFile ? el('a', { class: 'lit-link', href: item.pdfUrl, target: '_blank', rel: 'noopener noreferrer', text: 'Open-Access-PDF öffnen ↗' }) : null,
            item.pdfFile ? snowballBtn : null,
            attachInput
          ),
          snowballOut
        );
      } else if (inspectorTab === 'notes') {
        const notesArea = el('textarea', { rows: 12, class: 'lib-notes-area', placeholder: 'Eigene Notizen, Exzerpte, Seitenangaben, Kritikpunkte …' });
        notesArea.value = item.notes || '';
        const saveNotesBtn = button('Notizen speichern', async () => {
          await post(`/api/library/items/${encodeURIComponent(item.id)}`, { notes: notesArea.value }, 'library-notes');
          item.notes = notesArea.value;
          hint('Notizen dauerhaft auf diesem Paper gespeichert.');
        }, { class: 'primary' });

        body.append(
          el('h3', { text: 'Notizen & Exzerpte' }),
          el('p', { class: 'muted', text: 'Deine Notizen fließen direkt in das belegte Schreiben (Jenni-RAG) und CSV/BibTeX-Exporte ein.' }),
          notesArea,
          el('div', { class: 'tools' }, saveNotesBtn)
        );
      } else {
        // AI PDF Analysis tab
        const analyzeBtn = button(item.aiProfile ? 'KI-PDF-Analyse aktualisieren' : 'Paper jetzt per KI analysieren', async () => {
          analyzeBtn.disabled = true;
          analyzeBtn.textContent = 'Analysiere Paper …';
          try {
            const model = window.manuscriptAiModel?.get?.() || document.querySelector('#ai-model')?.value || '';
            const res = await post('/api/research/analyze-pdf', {
              itemId: item.id,
              manuscriptText: editor?.value || '',
              model,
            }, 'research-analyze-pdf');
            item.aiProfile = res.profile;
            hint(res.aiUsed ? `KI-PDF-Analyse (${res.usedModel}) dauerhaft gespeichert.` : 'Lokale Voranalyse gespeichert (für tiefe Analyse KI-Modell verbinden).');
            paintInspector();
          } catch (err) { hint(err.message); }
          finally { analyzeBtn.disabled = false; analyzeBtn.textContent = 'KI-PDF-Analyse aktualisieren'; }
        }, { class: 'primary' });

        body.append(
          el('h3', { text: 'KI-PDF-Analyse & Manuskript-Abgleich' }),
          el('div', { class: 'tools' }, analyzeBtn)
        );

        const p = item.aiProfile;
        if (!p) {
          body.append(el('p', { class: 'muted', text: 'Extrahiert Forschungsfrage, Methode, Datensatz, quantitative Kennzahlen mit Einheiten, Limitationen, Future Work, Qualitätscheck und einen fertigen Zitationssatz abgeglichen mit deinem offenen Manuskript.' }));
        } else {
          body.append(
            el('div', { class: 'lib-ai-card' },
              el('div', { class: 'muted', style: 'font-size:11.5px', text: `Basis: ${p.basedOn === 'pdf_fulltext' ? 'PDF-Volltext' : 'Abstract'} · Modell: ${p.analyzedBy || 'KI'} · Bezug zum Manuskript: ${p.manuscriptRelation || 'kontext'}` }),
              el('p', {}, el('strong', { text: 'Forschungsfrage: ' }), document.createTextNode(p.researchQuestion || '–')),
              el('p', {}, el('strong', { text: 'Methode & Datensatz: ' }), document.createTextNode([p.method, p.dataset].filter(Boolean).join(' · ') || '–')),
              el('p', {}, el('strong', { text: 'Kernergebnisse: ' }), document.createTextNode(p.findings || '–')),
              p.keyNumbers?.length ? el('p', {}, el('strong', { text: 'Kennzahlen: ' }), document.createTextNode(p.keyNumbers.join(' · '))) : null,
              el('p', {}, el('strong', { text: 'Limitationen & Future Work: ' }), document.createTextNode([p.limitations, p.futureWork].filter(Boolean).join(' · ') || '–')),
              el('p', {}, el('strong', { text: 'Qualitätscheck: ' }), document.createTextNode(p.qualityNote || '–')),
              el('p', {}, el('strong', { text: 'Relevanz fürs Manuskript: ' }), document.createTextNode(p.manuscriptRelevance || '–')),
              p.suggestedCitationSentence
                ? el('div', { class: 'lib-cite-suggest' },
                    el('p', { text: p.suggestedCitationSentence }),
                    button('Satz inkl. \\cite ins Manuskript einfügen', async () => {
                      await addHitToBib?.(item).catch(() => {});
                      const pos = editor?.selectionEnd ?? editor?.value?.length ?? 0;
                      const src = editor?.value || '';
                      const ins = ' ' + p.suggestedCitationSentence;
                      await setSource(src.slice(0, pos) + ins + src.slice(pos), pos + ins.length);
                      hint('Belegter Satz ins Manuskript eingefügt.');
                    }, { class: 'primary' })
                  )
                : null
            )
          );
        }
      }

      inspectorCol.replaceChildren(tabsBar, body);
    };

    const openMultiPdfQa = (items) => {
      document.getElementById('multi-pdf-qa-dialog')?.remove();
      const qaDlg = el('dialog', { id: 'multi-pdf-qa-dialog', class: 'lib-modal-dialog' });
      const qIn = el('textarea', { rows: 2, placeholder: 'Stelle eine Frage über alle ausgewählten PDFs (z. B. „Welche Wirkungsgrade und Kostenannahmen nennen die Studien?“) …' });
      const ansBox = el('div', { class: 'lib-qa-answer muted', text: `Gilt für ${Math.min(20, items.length)} Paper aus deiner Auswahl.` });
      const askBtn = button('Frage an PDFs stellen', async () => {
        if (qIn.value.trim().length < 3) return;
        askBtn.disabled = true;
        ansBox.textContent = 'Durchsuche PDF-Volltexte & erstelle seitengenaue Antwort …';
        try {
          const model = window.manuscriptAiModel?.get?.() || document.querySelector('#ai-model')?.value || '';
          const res = await post('/api/research/ask-pdfs', {
            itemIds: items.slice(0, 20).map((i) => i.id),
            question: qIn.value.trim(),
            manuscriptText: editor?.value || '',
            model,
          }, 'research-ask-pdfs');
          ansBox.className = 'lib-qa-answer';
          ansBox.replaceChildren(
            el('div', { class: 'muted', style: 'font-size:11.5px;margin-bottom:6px', text: `${res.aiUsed ? `KI (${res.usedModel})` : 'Lokale Textsuche'} · ${res.sources?.length || 0} Quellen geprüft` }),
            el('pre', { class: 'lib-qa-pre', text: res.answer }),
            button('Antwort ins Manuskript einfügen', async () => {
              const pos = editor?.selectionEnd ?? editor?.value?.length ?? 0;
              const src = editor?.value || '';
              await setSource(src.slice(0, pos) + '\n' + res.answer + '\n' + src.slice(pos), pos + res.answer.length + 2);
              hint('Antwort ins Manuskript eingefügt.');
            }, { class: 'primary' })
          );
        } catch (err) { ansBox.textContent = err.message; }
        finally { askBtn.disabled = false; }
      }, { class: 'primary' });
      qaDlg.append(
        el('div', { class: 'lib-modal-head' }, el('h2', { text: 'Multi-PDF-Frage (seitengenau)' }), button('Schließen', () => qaDlg.close(), { class: 'quiet' })),
        qIn, el('div', { class: 'tools' }, askBtn), ansBox
      );
      document.body.append(qaDlg);
      qaDlg.addEventListener('close', () => qaDlg.remove());
      qaDlg.showModal();
    };

    const openJenniDraftModal = () => {
      document.getElementById('jenni-rag-dialog')?.remove();
      const jDlg = el('dialog', { id: 'jenni-rag-dialog', class: 'lib-modal-dialog' });
      const pIn = el('textarea', { rows: 3, placeholder: 'Welchen Absatz soll 4writing streng auf Basis deiner „Meine Bibliothek“ (PDFs, Notizen, KI-Extrakte) mit verifizierten \\cite{...} formulieren?' });
      const out = el('div', { class: 'lib-qa-answer muted', text: 'Zitiert ausschließlich überprüfte Einträge aus „Meine Bibliothek“.' });
      const genBtn = button('Belegten Absatz schreiben', async () => {
        if (pIn.value.trim().length < 4) return;
        genBtn.disabled = true;
        out.textContent = 'Suche passende Belege in deiner Bibliothek & formuliere Absatz …';
        try {
          const model = window.manuscriptAiModel?.get?.() || document.querySelector('#ai-model')?.value || '';
          const res = await post('/api/research/jenni-draft', {
            prompt: pIn.value.trim(),
            manuscriptExcerpt: (editor?.value || '').slice(Math.max(0, (editor?.selectionEnd || 0) - 1200), editor?.selectionEnd || 1200),
            projectKey: projectId || '',
            model,
          }, 'research-jenni');
          out.className = 'lib-qa-answer';
          out.replaceChildren(
            el('div', { class: 'muted', style: 'font-size:11.5px;margin-bottom:6px', text: `${res.aiUsed ? `KI (${res.usedModel})` : 'Lokaler Entwurf'} · Verifizierte Quellen: ${(res.verifiedSources || []).map((s) => s.bibkey).join(', ')}` }),
            el('pre', { class: 'lib-qa-pre', text: res.draft }),
            button('Absatz + Quellen ins Manuskript übernehmen', async () => {
              for (const s of res.verifiedSources || []) await addHitToBib?.(s).catch(() => {});
              const pos = editor?.selectionEnd ?? editor?.value?.length ?? 0;
              const src = editor?.value || '';
              await setSource(src.slice(0, pos) + '\n' + res.draft + '\n' + src.slice(pos), pos + res.draft.length + 2);
              hint('Belegter Absatz eingefügt und Quellen in references.bib synchronisiert.');
              jDlg.close();
            }, { class: 'primary' })
          );
        } catch (err) { out.textContent = err.message; }
        finally { genBtn.disabled = false; }
      }, { class: 'primary' });
      jDlg.append(
        el('div', { class: 'lib-modal-head' }, el('h2', { text: 'Belegtes Schreiben (Bibliothek-RAG)' }), button('Schließen', () => jDlg.close(), { class: 'quiet' })),
        pIn, el('div', { class: 'tools' }, genBtn), out
      );
      document.body.append(jDlg);
      jDlg.addEventListener('close', () => jDlg.remove());
      jDlg.showModal();
    };

    pdfUploadInput.onchange = async () => {
      const files = [...(pdfUploadInput.files || [])];
      if (!files.length) return;
      let ok = 0;
      for (const f of files) {
        try {
          const b64 = await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result || ''));
            r.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
            r.readAsDataURL(f);
          });
          await post('/api/library/upload-pdf', {
            filename: f.name,
            base64: b64,
            folderId: activeFolder && activeFolder !== '__unassigned__' ? activeFolder : '',
            projectKey: projectId || '',
          }, 'library-upload-pdf');
          ok += 1;
        } catch (err) { hint(`${f.name}: ${err.message}`); }
      }
      pdfUploadInput.value = '';
      if (ok) hint(`${ok} PDF(s) in „Meine Bibliothek“ gespeichert & indexiert.`);
      await reload();
    };

    const paintAll = () => {
      paintHeader();
      paintFolders();
      paintList();
      paintInspector();
    };

    dlg.append(
      el('div', { class: 'lib-head' },
        el('div', {}, el('h2', { text: 'Literaturverwaltung — Meine Bibliothek' }), el('div', { class: 'lib-head-sub' }, headerMeta, aiBadge)),
        el('div', { class: 'tools' },
          button('Literatur suchen', () => { dlg.close(); openSearch?.(); }),
          button('Schließen', () => dlg.close(), { class: 'quiet' })
        )
      ),
      el('div', { class: 'lib-3col' }, folderCol, listCol, inspectorCol)
    );

    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    await reload();
  }

  return { openLibrary, openStandaloneStudio, openReviewSynthesisDialog };
}
