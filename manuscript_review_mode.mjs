// Dedicated Peer-Review & Revision Studio (Third Top Mode: LaTeX | Word | Review)
// Supports reviewer email import (paste or .txt/.md/.docx upload), AI point-by-point splitting + local fallback,
// split-screen Reviewer Board + live manuscript editing & Red/Green Tracked-Changes Diff vs frozen baseline,
// and 1-click Response Letter (.docx / .tex) & Tracked-Changes exports.

import { t } from './i18n.mjs';

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'text') node.textContent = String(v);
    else if (k === 'class') node.className = String(v);
    else if (k === 'hidden') node.hidden = Boolean(v);
    else node.setAttribute(k, String(v));
  }
  for (const ch of children.flat()) {
    if (ch === undefined || ch === null || ch === false) continue;
    node.append(typeof ch === 'string' ? document.createTextNode(ch) : ch);
  }
  return node;
}

export function initReviewMode({
  editor,
  get,
  post,
  hint,
  setSource,
  reveal,
  firebaseSync,
}) {
  let active = false;
  let store = { activeRoundId: '', frozenSnapshotId: '', frozenCloudRevId: '', rounds: [] };
  let activeRoundId = '';
  let selectedItemId = '';
  let filterKey = 'all'; // all | open | major | minor | editorial | answered
  let rightPaneMode = 'diff'; // 'edit' | 'diff'
  let showNewRoundForm = false;
  let lastDiff = null;
  let baselineLabel = '';

  const studioRoot = el('section', {
    id: 'peer-review-studio',
    class: 'review-studio',
    hidden: true,
    'aria-label': 'Peer-Review & Revision Studio',
  });

  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.after(studioRoot);
  else document.body.append(studioRoot);

  // Review Studio is launched from the dedicated "Review" top ribbon tab (keeps LaTeX | Word header clean)
  const modeNav = document.querySelector('.editor-mode');

  function setReviewModeActive(nextActive) {
    active = Boolean(nextActive);
    document.body.classList.toggle('mode-review', active);
    studioRoot.hidden = !active;
    const ribbonBtn = document.getElementById('ribbon-review-studio-btn');
    ribbonBtn?.setAttribute('aria-pressed', String(active));
    if (active) {
      loadRoundsAndRender();
    }
  }
  window.manuscriptSetReviewMode = setReviewModeActive;

  // If user clicks LaTeX or Word inside .editor-mode while in Review mode, exit Review mode cleanly
  modeNav?.addEventListener('click', (e) => {
    const clicked = e.target.closest('a, span, button');
    if (clicked && active) {
      e.preventDefault();
      setReviewModeActive(false);
    }
  });

  function currentRound() {
    return (store.rounds || []).find((r) => r.id === activeRoundId) || store.rounds?.[0] || null;
  }

  async function loadRoundsAndRender() {
    try {
      const data = await get('/project/review-rounds');
      if (data?.ok) {
        store = data;
        if (!activeRoundId || !(store.rounds || []).some((r) => r.id === activeRoundId)) {
          activeRoundId = store.activeRoundId || store.rounds?.[0]?.id || '';
        }
      }
    } catch {
      // keep existing store
    }
    const r = currentRound();
    if (r) {
      if (!selectedItemId || !(r.items || []).some((it) => it.id === selectedItemId)) {
        selectedItemId = r.items?.[0]?.id || '';
      }
      await refreshDiff(r);
    }
    renderStudio();
  }

  async function refreshDiff(round) {
    if (!round) {
      lastDiff = null;
      return;
    }
    try {
      let baselineText = '';
      if (round.baselineRevId && firebaseSync?.fetchCloudRevisionText) {
        baselineText = await firebaseSync.fetchCloudRevisionText(round.baselineRevId).catch(() => '');
      }
      const res = await post(`/project/review-rounds/${encodeURIComponent(round.id)}/diff`, {
        text: editor?.value || '',
        ...(baselineText ? { baselineText } : {}),
      });
      if (res?.ok) {
        lastDiff = res.diff;
        baselineLabel = res.baselineLabel || '';
      }
    } catch {
      lastDiff = null;
    }
  }

  async function triggerFreezeBaseline() {
    try {
      let cloudRevId = '';
      if (firebaseSync?.commitCloudRevision) {
        const cloudRes = await firebaseSync.commitCloudRevision(editor?.value || '', {
          summary: 'Eingereicht · Baseline eingefroren',
          freeze: true,
        });
        if (cloudRes?.ok && cloudRes.revId) cloudRevId = cloudRes.revId;
      }
      const res = await post('/project/snapshots/freeze', {
        text: editor?.value || '',
        label: `Eingereicht · v${(store.rounds?.length || 0) + 1}`,
        cloudRevId,
      });
      if (res?.ok) {
        store.frozenSnapshotId = res.frozenSnapshotId;
        store.frozenCloudRevId = res.frozenCloudRevId || cloudRevId;
        const r = currentRound();
        if (r && !r.baselineSnapshotId) {
          await fetch(`/project/review-rounds/${encodeURIComponent(r.id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ baselineSnapshotId: res.frozenSnapshotId, baselineRevId: store.frozenCloudRevId }),
          });
          r.baselineSnapshotId = res.frozenSnapshotId;
          r.baselineRevId = store.frozenCloudRevId;
          await refreshDiff(r);
        }
        renderStudio();
        hint(`Einreichungsstand eingefroren (${res.snapshot?.label || 'v1'}).`);
      }
    } catch (err) {
      hint('Stand einfrieren fehlgeschlagen: ' + (err?.message || err));
    }
  }

  async function exportRound(format) {
    const round = currentRound();
    if (!round) return;
    try {
      let baselineText = '';
      if (format === 'tracked-html' && round.baselineRevId && firebaseSync?.fetchCloudRevisionText) {
        baselineText = await firebaseSync.fetchCloudRevisionText(round.baselineRevId).catch(() => '');
      }
      const res = await fetch(`/project/review-rounds/${encodeURIComponent(round.id)}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format,
          title: document.getElementById('filename')?.textContent || 'Manuscript',
          text: editor?.value || '',
          ...(baselineText ? { baselineText } : {}),
        }),
      });
      if (!res.ok) throw new Error(`Export fehlgeschlagen (HTTP ${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = format === 'tex' ? 'response_letter.tex' : format === 'tracked-html' ? 'tracked_changes.html' : 'response_letter.docx';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      hint(`Export „${a.download}“ erstellt.`);
    } catch (err) {
      hint(err?.message || 'Export fehlgeschlagen.');
    }
  }

  async function saveItemPatch(roundId, patch) {
    const res = await post(`/project/review-rounds/${encodeURIComponent(roundId)}/items`, patch);
    if (res?.ok && res.store) {
      store = res.store;
    }
  }

  function renderImportCard() {
    const labelInput = el('input', {
      type: 'text',
      value: `Runde ${(store.rounds?.length || 0) + 1} – Major Revision`,
      placeholder: 'z. B. Runde 1 – Major Revision',
    });
    const emailInput = el('textarea', {
      rows: 10,
      placeholder: 'Füge hier die komplette Entscheidungs-E-Mail von Editor & Reviewern ein (z. B. Reviewer 1: 1. ... 2. ... Reviewer 2: ...) …',
    });
    const fileInput = el('input', { type: 'file', accept: '.txt,.md,.eml,.tex' });
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      emailInput.value = await f.text();
    });

    const statusLine = el('p', { class: 'muted', role: 'status' });
    const parseBtn = el('button', {
      type: 'button',
      class: 'primary',
      text: t('review_split_ai', 'In Punkte zerlegen & Runde starten'),
    });

    parseBtn.addEventListener('click', async () => {
      const rawEmail = emailInput.value.trim();
      if (rawEmail.length < 15) {
        statusLine.textContent = 'Bitte zuerst den Text der Reviewer-E-Mail einfügen.';
        emailInput.focus();
        return;
      }
      parseBtn.disabled = true;
      statusLine.textContent = 'Zerlege E-Mail in nummerierte Reviewer-Punkte (KI + Fallback) …';
      try {
        const parsed = await post('/project/review-rounds/parse', {
          rawEmail,
          useAi: true,
          text: editor?.value || '',
        });
        const items = parsed?.items || [];
        const created = await post('/project/review-rounds', {
          label: labelInput.value.trim() || `Runde ${(store.rounds?.length || 0) + 1}`,
          rawEmail,
          baselineSnapshotId: store.frozenSnapshotId || '',
          baselineRevId: store.frozenCloudRevId || '',
          items,
        });
        if (created?.ok) {
          store = created.store;
          activeRoundId = created.round.id;
          selectedItemId = created.round.items?.[0]?.id || '';
          showNewRoundForm = false;
          await refreshDiff(created.round);
          renderStudio();
          hint(`${created.round.items.length} Review-Punkte angelegt (${parsed.mode === 'ai' ? 'KI' : 'Lokal'}).`);
        }
      } catch (err) {
        statusLine.textContent = err?.message || 'Zerlegung fehlgeschlagen.';
      } finally {
        parseBtn.disabled = false;
      }
    });

    const cancelBtn = store.rounds?.length
      ? el('button', { type: 'button', class: 'quiet', text: 'Abbrechen' })
      : null;
    cancelBtn?.addEventListener('click', () => {
      showNewRoundForm = false;
      renderStudio();
    });

    return el('div', { class: 'review-import-card' },
      el('h2', { text: t('review_import_email', 'Neue Peer-Review-Runde starten') }),
      el('p', { class: 'muted', text: 'Kopiere die Antwortmail des Journals hinein oder lade sie als Datei hoch. Die App teilt sie automatisch in Editor- und Reviewer-Punkte auf und vergleicht deine Änderungen direkt mit dem eingefrorenen Einreichungsstand.' }),
      el('div', { class: 'review-import-grid' },
        el('label', {}, 'Bezeichnung der Runde', labelInput),
        el('label', {}, 'Optional: E-Mail-Datei (.txt, .md, .eml)', fileInput)
      ),
      el('label', { class: 'review-import-area' }, 'Inhalt der Journal-Entscheidungsmail', emailInput),
      statusLine,
      el('div', { class: 'actions' },
        parseBtn,
        !store.frozenSnapshotId
          ? (() => {
              const fbBtn = el('button', { type: 'button', class: 'quiet', text: 'Vorher Stand einfrieren (v1)' });
              fbBtn.addEventListener('click', triggerFreezeBaseline);
              return fbBtn;
            })()
          : null,
        cancelBtn
      )
    );
  }

  function renderStudio() {
    studioRoot.innerHTML = '';
    const round = currentRound();

    // Top Studio Toolbar
    const roundSelect = el('select', { class: 'review-round-select', 'aria-label': 'Review-Runde wählen' });
    for (const r of store.rounds || []) {
      const opt = new Option(r.label, r.id, r.id === round?.id, r.id === round?.id);
      roundSelect.add(opt);
    }
    roundSelect.addEventListener('change', async () => {
      activeRoundId = roundSelect.value;
      const nextR = currentRound();
      selectedItemId = nextR?.items?.[0]?.id || '';
      await refreshDiff(nextR);
      renderStudio();
    });

    const newRoundBtn = el('button', { type: 'button', class: 'quiet', text: '+ Neue Runde' });
    newRoundBtn.addEventListener('click', () => {
      showNewRoundForm = true;
      renderStudio();
    });

    const freezeBtn = el('button', { type: 'button', class: 'quiet', text: t('btn_freeze_v1', 'Stand einfrieren (v1)') });
    freezeBtn.addEventListener('click', triggerFreezeBaseline);

    const docxBtn = el('button', { type: 'button', class: 'primary', text: t('review_export_docx', 'Response Letter (.docx)'), disabled: !round });
    docxBtn.addEventListener('click', () => exportRound('docx'));

    const texBtn = el('button', { type: 'button', class: 'quiet', text: t('review_export_tex', 'Response Letter (.tex)'), disabled: !round });
    texBtn.addEventListener('click', () => exportRound('tex'));

    const diffExportBtn = el('button', { type: 'button', class: 'quiet', text: t('review_export_diff', 'Änderungsvergleich'), disabled: !round });
    diffExportBtn.addEventListener('click', () => exportRound('tracked-html'));

    const exitBtn = el('button', { type: 'button', class: 'primary review-back-btn', text: '← Zurück zum Manuskript' });
    exitBtn.addEventListener('click', () => setReviewModeActive(false));

    const topBar = el('div', { class: 'review-studio-bar' },
      el('div', { class: 'review-bar-left' },
        exitBtn,
        el('strong', { text: t('review_studio_title', 'Peer-Review Studio') }),
        (store.rounds || []).length ? roundSelect : null,
        newRoundBtn,
        freezeBtn
      ),
      el('div', { class: 'review-bar-right' },
        docxBtn,
        texBtn,
        diffExportBtn
      )
    );

    const hasRound = Boolean(round && !showNewRoundForm);
    const allItems = Array.isArray(round?.items) ? round.items : [];
    const doneItems = allItems.filter((i) => i.status === 'answered' || i.status === 'verified').length;
    const currentStep = !hasRound ? 1 : (allItems.length > 0 && doneItems === allItems.length ? 3 : 2);
    const stepBar = el('div', { class: 'review-stepper', 'aria-label': 'Ablauf im Peer-Review Studio' },
      el('button', {
        type: 'button',
        class: `review-step${currentStep === 1 ? ' is-current' : ' is-done'}`,
        onclick: () => { showNewRoundForm = true; renderStudio(); },
      }, el('span', { class: 'review-step-num', text: '1' }), 'Rückmeldungen erfassen'),
      el('span', { class: 'review-step-arrow', text: '→' }),
      el('button', {
        type: 'button',
        class: `review-step${currentStep === 2 ? ' is-current' : currentStep > 2 ? ' is-done' : ''}`,
        disabled: !round,
        onclick: () => { showNewRoundForm = false; renderStudio(); },
      }, el('span', { class: 'review-step-num', text: '2' }), `Punkte im Text abarbeiten (${doneItems}/${allItems.length})`),
      el('span', { class: 'review-step-arrow', text: '→' }),
      el('button', {
        type: 'button',
        class: `review-step${currentStep === 3 ? ' is-current' : ''}`,
        disabled: !round,
        onclick: () => exportRound('docx'),
      }, el('span', { class: 'review-step-num', text: '3' }), 'Antwortdokument erstellen (.docx / .tex)')
    );

    studioRoot.append(topBar, stepBar);

    if (!round || showNewRoundForm) {
      studioRoot.append(renderImportCard());
      return;
    }

    const items = Array.isArray(round.items) ? round.items : [];
    const answeredCount = items.filter((i) => i.status === 'answered' || i.status === 'verified').length;
    const filteredItems = items.filter((i) => {
      if (filterKey === 'open') return i.status === 'open' || i.status === 'in_progress';
      if (filterKey === 'answered') return i.status === 'answered' || i.status === 'verified';
      if (filterKey === 'major' || filterKey === 'minor' || filterKey === 'editorial') return i.severity === filterKey;
      return true;
    });

    // Left Column: Point-by-Point Reviewer Board
    const filterBar = el('div', { class: 'review-filter-bar' },
      ...[['all', 'Alle'], ['open', 'Offen'], ['major', 'Major'], ['minor', 'Minor'], ['editorial', 'Editorial'], ['answered', 'Beantwortet']].map(([k, lbl]) => {
        const b = el('button', { type: 'button', class: filterKey === k ? 'is-active' : '', text: lbl });
        b.addEventListener('click', () => {
          filterKey = k;
          renderStudio();
        });
        return b;
      }),
      el('span', { class: 'review-progress tabular-nums', text: `${answeredCount} / ${items.length} beantwortet` })
    );

    const addManualBtn = el('button', { type: 'button', class: 'quiet', text: '+ Punkt manuell ergänzen' });
    addManualBtn.addEventListener('click', async () => {
      await saveItemPatch(round.id, {
        code: `R1.${items.length + 1}`,
        reviewer: 'Reviewer 1',
        severity: 'minor',
        quote: 'Neuer Gutachterpunkt …',
        status: 'open',
      });
      renderStudio();
    });

    const cardsWrap = el('div', { class: 'review-cards-list' });
    if (!filteredItems.length) {
      cardsWrap.append(el('p', { class: 'muted', text: 'Keine Punkte für diesen Filter.' }));
    }

    for (const item of filteredItems) {
      const isSelected = item.id === selectedItemId;
      const statusSel = el('select', { 'aria-label': 'Status' },
        new Option('Offen', 'open', false, item.status === 'open'),
        new Option('In Arbeit', 'in_progress', false, item.status === 'in_progress'),
        new Option('Beantwortet', 'answered', false, item.status === 'answered'),
        new Option('Verifiziert', 'verified', false, item.status === 'verified')
      );
      statusSel.addEventListener('change', async () => {
        item.status = statusSel.value;
        await saveItemPatch(round.id, { id: item.id, status: item.status });
        renderStudio();
      });

      const assigneeInput = el('input', {
        type: 'text',
        class: 'review-assignee-input',
        value: item.assigneeName || '',
        placeholder: 'Zuständig …',
      });
      assigneeInput.addEventListener('change', async () => {
        item.assigneeName = assigneeInput.value.trim();
        await saveItemPatch(round.id, { id: item.id, assigneeName: item.assigneeName });
      });

      const respArea = el('textarea', {
        class: 'review-response-input',
        rows: isSelected ? 4 : 2,
        placeholder: 'Punkt-für-Punkt-Antwort an den Reviewer verfassen …',
      });
      respArea.value = item.response || '';
      respArea.addEventListener('blur', async () => {
        if (respArea.value !== item.response) {
          item.response = respArea.value;
          await saveItemPatch(round.id, { id: item.id, response: item.response });
        }
      });

      const aiDraftBtn = el('button', { type: 'button', class: 'quiet', text: 'KI-Antwort entwerfen' });
      aiDraftBtn.addEventListener('click', async () => {
        aiDraftBtn.disabled = true;
        aiDraftBtn.textContent = 'Entwerfe …';
        try {
          const res = await post('/project/review-rounds/draft-response', {
            item,
            manuscriptExcerpt: (editor?.value || '').slice(0, 3500),
            changedExcerpt: item.changedExcerpt || '',
            language: 'en',
            model: document.getElementById('ai-model')?.value || '',
          });
          if (res?.ok && res.response) {
            item.response = res.response;
            respArea.value = res.response;
            if (item.status === 'open') item.status = 'in_progress';
            await saveItemPatch(round.id, { id: item.id, response: item.response, status: item.status });
            hint(`Antwortentwurf für ${item.code} eingefügt.`);
            renderStudio();
          }
        } catch (err) {
          hint('KI-Entwurf nicht verfügbar: ' + (err?.message || err));
        } finally {
          aiDraftBtn.disabled = false;
          aiDraftBtn.textContent = 'KI-Antwort entwerfen';
        }
      });

      const toneSlot = el('div', { class: 'review-tone-box', hidden: true });
      const toneBtn = el('button', { type: 'button', class: 'quiet', text: 'Ton prüfen', title: 'Rebuttal-Antwort auf defensiven/abweisenden Ton prüfen & diplomatisch umschreiben' });
      toneBtn.addEventListener('click', async () => {
        const draft = String(respArea.value || item.response || '').trim();
        if (draft.length < 10) {
          hint('Bitte zuerst eine kurze Antwort eintippen oder per KI entwerfen.');
          respArea.focus();
          return;
        }
        toneBtn.disabled = true;
        toneBtn.textContent = 'Prüfe Ton …';
        try {
          const res = await post('/api/review/rebuttal-tone', {
            responseText: draft,
            reviewerComment: item.quote || '',
            model: document.getElementById('ai-model')?.value || '',
          });
          const score = Number(res.diplomacyScore ?? 85);
          const issues = Array.isArray(res.issues) ? res.issues : [];
          toneSlot.replaceChildren(
            el('div', { class: 'review-tone-head' },
              el('strong', { text: `Diplomatie-Score: ${score}/100 (${res.toneLabel || 'Geprüft'})` }),
              el('button', { type: 'button', class: 'quiet', text: '×', onclick: () => { toneSlot.hidden = true; } })
            ),
            issues.length
              ? el('ul', { class: 'review-tone-issues' }, ...issues.map((iss) => el('li', { text: `${iss.phrase ? `„${iss.phrase}“: ` : ''}${iss.advice}` })))
              : el('p', { class: 'muted', style: 'margin:4px 0;font-size:11.5px', text: 'Keine defensiven oder abweisenden Formulierungen erkannt.' }),
            res.diplomaticRewrite && res.diplomaticRewrite !== draft
              ? el('div', { class: 'review-tone-rewrite' },
                  el('div', { style: 'font-size:11.5px;margin-bottom:5px' }, el('strong', { text: 'Diplomatischer Vorschlag: ' }), res.diplomaticRewrite),
                  el('button', {
                    type: 'button',
                    class: 'primary',
                    text: 'Diplomatisch übernehmen',
                    onclick: async () => {
                      item.response = res.diplomaticRewrite;
                      respArea.value = res.diplomaticRewrite;
                      await saveItemPatch(round.id, { id: item.id, response: item.response });
                      toneSlot.hidden = true;
                      hint(`Diplomatische Antwort für ${item.code} übernommen.`);
                    },
                  })
                )
              : null
          );
          toneSlot.hidden = false;
        } catch (err) {
          hint('Ton-Prüfung fehlgeschlagen: ' + (err?.message || err));
        } finally {
          toneBtn.disabled = false;
          toneBtn.textContent = 'Ton prüfen';
        }
      });

      const jumpBtn = el('button', { type: 'button', class: 'quiet', text: 'Textstelle öffnen' });
      jumpBtn.addEventListener('click', () => {
        selectedItemId = item.id;
        rightPaneMode = 'edit';
        renderStudio();
      });

      const card = el('article', { class: `review-item-card${isSelected ? ' is-selected' : ''}` },
        el('div', { class: 'review-item-head' },
          el('div', { class: 'review-item-id-row' },
            el('strong', { class: 'tabular-nums', text: item.code }),
            el('span', { class: 'muted', text: `${item.reviewer} · ` }),
            el('span', { class: `review-sev sev-${item.severity}`, text: item.severity === 'major' ? 'Major' : item.severity === 'editorial' ? 'Editorial' : 'Minor' })
          ),
          el('div', { class: 'review-item-controls' }, assigneeInput, statusSel)
        ),
        el('blockquote', { class: 'review-quote', text: item.quote }),
        item.changedExcerpt
          ? el('div', { class: 'review-excerpt-box' },
              el('strong', { text: 'Übernommene geänderte Passage: ' }),
              el('span', { text: item.changedExcerpt })
            )
          : null,
        respArea,
        toneSlot,
        el('div', { class: 'review-item-foot' }, jumpBtn, aiDraftBtn, toneBtn)
      );
      card.addEventListener('click', (e) => {
        if (e.target.closest('button, select, input, textarea')) return;
        if (selectedItemId !== item.id) {
          selectedItemId = item.id;
          renderStudio();
        }
      });
      cardsWrap.append(card);
    }

    const leftCol = el('div', { class: 'review-left-col' },
      filterBar,
      cardsWrap,
      el('div', { class: 'review-left-foot' }, addManualBtn)
    );

    // Right Column: Live Manuscript Edit OR Word-for-Word Red/Green Diff vs Frozen Submission Baseline
    const segEdit = el('button', { type: 'button', class: rightPaneMode === 'edit' ? 'is-active' : '', text: t('review_tab_edit', 'Textstelle bearbeiten') });
    const segDiff = el('button', { type: 'button', class: rightPaneMode === 'diff' ? 'is-active' : '', text: t('review_tab_diff', 'Diff zu Eingereicht v1') });
    segEdit.addEventListener('click', () => {
      rightPaneMode = 'edit';
      renderStudio();
    });
    segDiff.addEventListener('click', async () => {
      rightPaneMode = 'diff';
      await refreshDiff(round);
      renderStudio();
    });

    const rightBody = el('div', { class: 'review-right-body' });
    const activeItem = items.find((i) => i.id === selectedItemId) || items[0] || null;

    if (rightPaneMode === 'edit') {
      const liveArea = el('textarea', {
        class: 'review-live-editor',
        'aria-label': 'Manuskript direkt bearbeiten',
      });
      liveArea.value = editor?.value || '';
      const applyBtn = el('button', { type: 'button', class: 'primary', text: 'Änderungen ins Manuskript übernehmen & Diff aktualisieren' });
      applyBtn.addEventListener('click', async () => {
        await setSource?.(liveArea.value, liveArea.selectionStart || 0);
        if (firebaseSync?.commitCloudRevision) {
          await firebaseSync.commitCloudRevision(liveArea.value, { summary: `Review-Überarbeitung (${activeItem?.code || round.label})` }).catch(() => {});
        }
        await refreshDiff(round);
        hint('Manuskript aktualisiert.');
      });
      rightBody.append(
        el('div', { class: 'review-edit-bar' },
          el('span', { class: 'muted', text: activeItem ? `Aktiver Punkt: ${activeItem.code} (${activeItem.reviewer})` : 'Manuskript-Quelltext' }),
          applyBtn
        ),
        liveArea
      );
    } else {
      const diffHead = el('div', { class: 'review-diff-meta tabular-nums' },
        el('span', { text: `Vergleichsbasis: ${baselineLabel || 'Kein eingefrorener Stand'}` }),
        lastDiff
          ? el('span', { text: `+${lastDiff.addedWords} / −${lastDiff.removedWords} Wörter · ${lastDiff.changedParagraphs} geänderte Absätze` })
          : null
      );
      rightBody.append(diffHead);

      if (!lastDiff || !lastDiff.hunks?.length) {
        rightBody.append(
          el('div', { class: 'review-diff-empty' },
            el('strong', { text: baselineLabel ? 'Noch keine Textänderungen gegenüber dem eingefrorenen Stand' : 'Noch kein Einreichungsstand eingefroren' }),
            el('p', { class: 'muted', text: baselineLabel ? 'Wechsle oben auf „Textstelle bearbeiten“ oder bearbeite dein Manuskript — jede Änderung erscheint hier sofort als Wort-für-Wort-Diff.' : 'Klicke oben auf „Stand einfrieren (v1)“, um die Ausgangsversion deiner Einreichung festzuhalten.' })
          )
        );
      } else {
        for (const hunk of lastDiff.hunks) {
          const rendered = el('div', { class: 'review-diff-text' });
          for (const seg of hunk.segments) {
            if (seg.type === 'ins') rendered.append(el('ins', { class: 'diff-ins', text: seg.text }));
            else if (seg.type === 'del') rendered.append(el('del', { class: 'diff-del', text: seg.text }));
            else rendered.append(document.createTextNode(seg.text));
          }
          const adoptBtn = el('button', {
            type: 'button',
            class: 'quiet',
            text: activeItem ? `Geänderte Passage in ${activeItem.code} übernehmen` : 'Passage übernehmen',
            disabled: !activeItem,
          });
          adoptBtn.addEventListener('click', async () => {
            if (!activeItem) return;
            activeItem.changedExcerpt = hunk.newText.slice(0, 2000);
            await saveItemPatch(round.id, { id: activeItem.id, changedExcerpt: activeItem.changedExcerpt });
            hint(`Geänderte Passage an ${activeItem.code} angehängt.`);
            renderStudio();
          });
          rightBody.append(
            el('section', { class: 'review-diff-hunk' },
              el('div', { class: 'review-diff-hunk-head' },
                el('span', { class: 'muted tabular-nums', text: `Absatz ${hunk.paragraphIndex}` }),
                adoptBtn
              ),
              rendered
            )
          );
        }
      }
    }

    const rightCol = el('div', { class: 'review-right-col' },
      el('div', { class: 'review-right-tabs' }, segEdit, segDiff),
      rightBody
    );

    studioRoot.append(el('div', { class: 'review-split-grid' }, leftCol, rightCol));
  }

  return {
    open: () => setReviewModeActive(true),
    close: () => setReviewModeActive(false),
    freezeSubmission: triggerFreezeBaseline,
    isActive: () => active,
  };
}
