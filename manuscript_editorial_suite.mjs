// 4writing Editorial & Submission Suite:
// - 28 Official Journal Guidelines Catalog + 4-Stage Verification + Journal Full-Sync
// - Supplementary Information (SI) Workspace (supplementary.tex with S1 numbering & cross-refs)
// - AI Declaration Statement Generator (Elsevier, Springer, IEEE, Nature, Wiley, ACM, PLOS, ACL)
// - Dual-Lens IdeaLens + ProseLens AI Detector (ideadetector.ai-inspired)
// - Complete Journal-Specific Submission Kit + Suggested Reviewers (with Co-Author Conflict Filter)
// - Reviewer #2 Multi-Persona Simulator
// - Journal Word Budget Tracker in #status-bar

const PROFILE_STORAGE_KEY = 'manuscript.active.journal.profile.v1';
const MANUAL_CHECK_KEY = 'manuscript.guidelines.manual.v1';
const BUDGET_STORAGE_KEY = 'manuscript.word.budget.v1';

export function installEditorialSuite(ctx) {
  const { el, button, get, post, editor, setSource, hint, wordMode, shared, openConnectionsHub } = ctx;
  let catalogCache = null;
  let activeProfileId = localStorage.getItem(PROFILE_STORAGE_KEY) || 'elsevier-cas';

  function loadManualChecks() {
    try { return JSON.parse(localStorage.getItem(MANUAL_CHECK_KEY) || '{}'); } catch { return {}; }
  }
  function saveManualCheck(profileId, ruleId, val) {
    const map = loadManualChecks();
    if (!map[profileId]) map[profileId] = {};
    map[profileId][ruleId] = Boolean(val);
    try { localStorage.setItem(MANUAL_CHECK_KEY, JSON.stringify(map)); } catch {}
  }

  function loadBudget() {
    try {
      const saved = JSON.parse(localStorage.getItem(BUDGET_STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') return saved;
    } catch {}
    return { totalMax: 8000, abstractMax: 250 };
  }
  function saveBudget(b) {
    try { localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify(b)); } catch {}
    updateStatusChips();
  }

  async function ensureCatalog() {
    if (catalogCache) return catalogCache;
    const data = await get('/api/guidelines/catalog');
    catalogCache = data;
    return data;
  }

  function countWordsFast(latex) {
    const body = String(latex || '').replace(/^[\s\S]*?\\begin\{document\}/, '').replace(/\\end\{document\}[\s\S]*$/, '');
    const clean = body
      .replace(/%[^\n]*/g, ' ')
      .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?(?:\{[^{}]*\})?/g, ' ')
      .replace(/[{}~]/g, ' ');
    return clean.trim() ? clean.trim().split(/\s+/).filter((w) => /[A-Za-zÄÖÜäöüß0-9]/.test(w)).length : 0;
  }

  function jumpToOffset(start, end = start + 24, type = 'consistency') {
    if (wordMode() && shared?.focusRange) {
      shared.focusRange(start, Math.max(start + 1, end), true, type);
    } else {
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(start, Math.max(start, end));
      const line = editor.value.slice(0, start).split('\n').length;
      const lh = parseFloat(getComputedStyle(editor).lineHeight) || 20;
      try { editor.scrollTo({ top: Math.max(0, line * lh - editor.clientHeight * 0.32), behavior: 'smooth' }); } catch { editor.scrollTop = Math.max(0, line * lh - editor.clientHeight * 0.32); }
    }
  }

  // ---- Calm Status-Bar Chips: Active Journal Profile + Word Budget + SI Switcher ----
  const statusBar = document.getElementById('status-bar');
  const journalChip = el('button', {
    type: 'button',
    id: 'status-journal-chip',
    class: 'status-journal-chip',
    title: 'Aktives Journal-Profil & Offizielle Autorenrichtlinien öffnen (Synchronisiert Vorlage, Zitierstil, Budget & Einreichungspaket)',
  });
  journalChip.addEventListener('click', () => openJournalGuidelinesModal(activeProfileId));

  const budgetChip = el('button', {
    type: 'button',
    id: 'status-budget-chip',
    class: 'status-budget-chip',
    title: 'Journal-Wortbudget anzeigen und anpassen',
  });
  budgetChip.addEventListener('click', () => openWordBudgetModal());

  const siChip = el('button', {
    type: 'button',
    id: 'status-si-chip',
    class: 'status-journal-chip',
    text: 'SI (Anhang)',
    title: 'Supplementary Information Workspace (supplementary.tex mit automatischer S1-Nummerierung) öffnen',
  });
  siChip.addEventListener('click', () => openSiWorkspaceModal());

  if (statusBar) {
    statusBar.append(journalChip, budgetChip, siChip);
  }

  async function updateStatusChips() {
    const words = countWordsFast(editor.value);
    const budget = loadBudget();
    const pct = budget.totalMax ? Math.round((words / budget.totalMax) * 100) : 0;
    budgetChip.textContent = budget.totalMax ? `Budget: ${words.toLocaleString('de-DE')} / ${budget.totalMax.toLocaleString('de-DE')} W. (${pct}%)` : `${words.toLocaleString('de-DE')} Wörter`;
    budgetChip.dataset.over = String(Boolean(budget.totalMax && words > budget.totalMax));
    const cat = catalogCache;
    const prof = cat?.profiles?.find((p) => p.id === activeProfileId);
    journalChip.textContent = `Journal: ${prof ? prof.name : activeProfileId}`;
  }

  ensureCatalog().then(() => updateStatusChips()).catch(() => updateStatusChips());
  let wcTimer = 0;
  editor.addEventListener('input', () => {
    clearTimeout(wcTimer);
    wcTimer = setTimeout(updateStatusChips, 500);
  });

  // Synchronize whenever user applies a template via Layout -> Verlagsvorlagen
  document.addEventListener('manuscript-template', async (ev) => {
    const tpl = String(ev.detail?.template || ev.detail?.title || '').toLowerCase();
    if (!tpl) return;
    try {
      const cat = await ensureCatalog();
      const matched = (cat.profiles || []).find((p) =>
        p.id === tpl ||
        p.name.toLowerCase().includes(tpl) ||
        (p.templateHints || []).some((h) => tpl.includes(h) || h.includes(tpl))
      );
      if (matched) {
        await applyJournalFullSync(matched, { silent: false });
      }
    } catch {}
  });

  async function applyJournalFullSync(profile, { silent = false } = {}) {
    if (!profile) return;
    activeProfileId = profile.id;
    try { localStorage.setItem(PROFILE_STORAGE_KEY, profile.id); } catch {}
    if (profile.wordBudget) {
      saveBudget({
        totalMax: profile.wordBudget.totalMax || 8000,
        abstractMax: profile.wordBudget.abstractMax || 250,
      });
    }
    updateStatusChips();
    document.dispatchEvent(new CustomEvent('manuscript-journal-sync', { detail: { profile } }));
    if (!silent) {
      const siLabel = profile.siMode === 'appended' ? 'SI angehängt' : profile.siMode === 'separate_zip' ? 'SI als ZIP' : 'SI separat';
      hint(`Journal synchronisiert: ${profile.name} (${profile.columns}-spaltig, ${profile.citationStyle}, Budget ≤ ${profile.wordBudget?.totalMax || '—'} W., ${siLabel}).`);
    }
  }

  // ---- 1. Word Budget Modal ----
  function openWordBudgetModal() {
    document.getElementById('ws-budget-modal')?.remove();
    const cur = loadBudget();
    const dlg = el('dialog', { id: 'ws-budget-modal', class: 'ws-modal' });
    const totalInput = el('input', { type: 'number', min: 500, max: 100000, step: 250, value: String(cur.totalMax || 8000) });
    const absInput = el('input', { type: 'number', min: 50, max: 2000, step: 25, value: String(cur.abstractMax || 250) });
    const wordsNow = countWordsFast(editor.value);
    const absMatch = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/i.exec(editor.value);
    const absNow = absMatch ? absMatch[1].replace(/\\[a-zA-Z]+(\{[^}]*\})?/g, ' ').trim().split(/\s+/).filter(Boolean).length : 0;

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {}, el('h2', { text: 'Journal-Wortbudget' }), el('p', { class: 'muted', text: 'Wird automatisch mit dem gewählten Journal-Profil synchronisiert oder manuell angepasst.' })),
        button('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      el('div', { style: 'padding:14px 18px;display:flex;flex-direction:column;gap:12px' },
        el('div', { class: 'ws-grid2' },
          el('label', { class: 'ws-field' }, `Gesamtlimit (aktuell: ${wordsNow} Wörter)`, totalInput),
          el('label', { class: 'ws-field' }, `Abstract-Limit (aktuell: ${absNow} Wörter)`, absInput)
        ),
        el('div', { class: 'actions' },
          button('Budget speichern', () => {
            saveBudget({ totalMax: Number(totalInput.value) || 8000, abstractMax: Number(absInput.value) || 250 });
            hint('Wortbudget aktualisiert.');
            dlg.close();
          }, { class: 'primary' }),
          button('Abbrechen', () => dlg.close(), { class: 'quiet' })
        )
      )
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  // ---- 2. 28 Official Journal Guidelines & Full-Sync Modal ----
  async function openJournalGuidelinesModal(initialId = activeProfileId) {
    document.getElementById('ws-guidelines-modal')?.remove();
    const dlg = el('dialog', { id: 'ws-guidelines-modal', class: 'ws-modal ws-guidelines-modal' });
    const cat = await ensureCatalog();
    const profiles = cat.profiles || [];
    let selectedId = profiles.some((p) => p.id === initialId) ? initialId : (profiles[0]?.id || 'elsevier-cas');
    let phase = 'initial';
    let filterText = '';

    const searchInput = el('input', { type: 'search', placeholder: '28 offizielle Profile filtern (PLOS, IEEE, Elsevier, Nature, ACL, ICML, UAI, PVLDB …)' });
    const phaseSel = el('select', { 'aria-label': 'Einreichungsphase' },
      el('option', { value: 'initial', text: 'Phase: Ersteinreichung' }),
      el('option', { value: 'revision', text: 'Phase: Revision' }),
      el('option', { value: 'final', text: 'Phase: Finale Abgabe (Camera-Ready)' })
    );
    const listEl = el('div', { class: 'ws-gl-list' });
    const detailEl = el('div', { class: 'ws-gl-detail' });

    const renderDetail = async () => {
      const prof = profiles.find((p) => p.id === selectedId) || profiles[0];
      if (!prof) return;
      detailEl.replaceChildren(el('p', { class: 'muted', text: `Prüfe Manuskript gegen ${prof.name} …` }));
      const manualMap = loadManualChecks()[prof.id] || {};
      let evalRes = null;
      try {
        evalRes = await post('/api/guidelines/evaluate', {
          profileId: prof.id,
          phase,
          text: editor.value,
          manualConfirmed: manualMap,
        }, 'guidelines-eval');
      } catch (e) {
        detailEl.replaceChildren(el('p', { class: 'ws-state-err', text: e.message }));
        return;
      }

      const linksWrap = el('div', { class: 'ws-gl-links' },
        ...(prof.sources || []).map((s) =>
          el('a', {
            href: s.url,
            target: '_blank',
            rel: 'noopener noreferrer',
            class: 'ws-gl-link',
            text: `${s.kind} · ${s.label} ↗`,
          })
        )
      );

      const syncMeta = el('div', { class: 'ws-gl-sync-meta' },
        el('span', { text: `Stand: ${prof.validAsOf}` }),
        el('span', { text: `Layout: ${prof.columns}-spaltig` }),
        el('span', { text: `Zitierstil: ${prof.citationStyle}` }),
        el('span', { text: `Review: ${prof.anonymization}` }),
        el('span', { text: `SI: ${prof.siMode === 'appended' ? 'Im Haupt-PDF' : prof.siMode === 'separate_zip' ? 'Supplement-ZIP' : 'Separates SI-PDF'}` }),
        el('span', { text: `Abstract: ≤ ${prof.wordBudget?.abstractMax || '—'} W.` })
      );

      const rulesList = el('div', { class: 'ws-gl-rules' });
      for (const r of evalRes.rules || []) {
        const statusMeta = {
          pass: { cls: 'is-pass', badge: 'Auto ✓' },
          fail: { cls: 'is-fail', badge: 'Auto ✕' },
          manual_confirmed: { cls: 'is-pass', badge: 'Manuell ✓' },
          manual_pending: { cls: 'is-warn', badge: 'Manuell prüfen' },
          open: { cls: 'is-open', badge: 'Offen (PDF/Call)' },
          not_applicable: { cls: 'is-na', badge: 'Andere Phase' },
        }[r.status] || { cls: 'is-open', badge: 'Offen' };

        const row = el('div', { class: `ws-gl-rule ${statusMeta.cls}` });
        const left = el('div', { class: 'ws-gl-rule-main' },
          el('div', { class: 'ws-gl-rule-head' },
            el('code', { text: r.id }),
            el('strong', { text: r.title }),
            el('span', { class: 'ws-gl-badge', text: statusMeta.badge })
          ),
          el('div', { class: 'muted', text: `${r.section} · Soll: ${r.expected || '—'} · Befund: ${r.measured}` })
        );
        row.append(left);
        if (r.checkType === 'manual') {
          const chk = el('input', { type: 'checkbox', checked: r.status === 'manual_confirmed', 'aria-label': `Bestätigen: ${r.title}` });
          chk.addEventListener('change', () => {
            saveManualCheck(prof.id, r.id, chk.checked);
            renderDetail();
          });
          row.append(el('label', { class: 'ws-gl-manual-chk' }, chk, 'Bestätigt'));
        }
        rulesList.append(row);
      }

      detailEl.replaceChildren(
        el('div', { class: 'ws-gl-detail-head' },
          el('div', {},
            el('h3', { text: prof.name }),
            el('div', { class: 'muted', text: `${prof.publisher} · ${prof.isLocalTemplate ? 'Lokale Vorlage' : 'Offizieller Katalog'}` })
          ),
          el('div', { class: 'tools' },
            button('Journal vollständig synchronisieren', async () => {
              await applyJournalFullSync(prof);
              renderList();
            }, { class: 'primary ws-btn-sm' }),
            button('Einreichungspaket öffnen', () => { dlg.close(); openSubmissionKitModal(prof.id); }, { class: 'ws-btn-sm' })
          )
        ),
        el('p', { class: 'ws-gl-summary', text: prof.summary }),
        syncMeta,
        el('div', { class: 'ws-gl-block-label', text: 'Offizielle Originalquellen (direkt anklickbar):' }),
        linksWrap,
        el('div', { class: 'ws-gl-block-label', text: `4-Stufen-Prüfung (${evalRes.summary.autoPassed}/${evalRes.summary.autoTotal} auto bestanden · ${evalRes.summary.manualPending} manuell · ${evalRes.summary.openCount} offen):` }),
        rulesList
      );
    };

    const renderList = () => {
      const q = filterText.trim().toLowerCase();
      const filtered = q
        ? profiles.filter((p) => `${p.name} ${p.publisher} ${p.summary}`.toLowerCase().includes(q))
        : profiles;
      listEl.replaceChildren(...filtered.map((p) => {
        const btn = button('', () => { selectedId = p.id; renderList(); renderDetail(); }, {
          class: `ws-gl-item${p.id === selectedId ? ' is-selected' : ''}${p.id === activeProfileId ? ' is-synced' : ''}`,
        });
        btn.append(
          el('strong', { text: p.name + (p.id === activeProfileId ? ' ★' : '') }),
          el('small', { class: 'muted', text: `${p.publisher} · ${p.sources?.length || 0} Quellen` })
        );
        return btn;
      }));
    };

    searchInput.addEventListener('input', () => { filterText = searchInput.value; renderList(); });
    phaseSel.addEventListener('change', () => { phase = phaseSel.value; renderDetail(); });

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: `Offizielle Autorenrichtlinien & Checklisten (${profiles.length} Profile)` }),
          el('p', { class: 'muted', text: 'Originalquellen (Stand 2026-12-03) mit ehrlicher 4-Stufen-Prüfung (Auto / Manuell / Offen) und 1-Klick-Synchronisation aller Funktionen.' })
        ),
        el('div', { class: 'tools' },
          button('GitHub-Sync', () => { dlg.close(); window.manuscriptWorkspace?.openGitHubTemplatesSyncModal?.('guidelines'); }, { class: 'ws-btn-sm' }),
          button('Schließen', () => dlg.close(), { class: 'quiet' })
        )
      ),
      el('div', { class: 'ws-gl-toolbar' }, searchInput, phaseSel),
      el('div', { class: 'ws-gl-grid' }, listEl, detailEl)
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    renderList();
    renderDetail();
  }

  // ---- 3. Dedicated Supplementary Information (SI) Workspace Mode ----
  let siShell = null;
  let siLoaded = false;

  function renderSiPreviewHtml(rawTex) {
    const src = String(rawTex || '');
    const bodyMatch = /\\begin\{document\}([\s\S]*?)\\end\{document\}/.exec(src);
    const body = bodyMatch ? bodyMatch[1] : src;
    const frag = document.createDocumentFragment();
    let secNum = 0, figNum = 0, tabNum = 0, eqNum = 0;

    const cleanInline = (s) =>
      String(s || '')
        .replace(/\\textbf\{([^{}]*)\}/g, '$1')
        .replace(/\\textit\{([^{}]*)\}|\\emph\{([^{}]*)\}/g, '$1$2')
        .replace(/\\label\{[^{}]*\}/g, '')
        .replace(/\\ref\{([^{}]*)\}/g, '[$1]')
        .replace(/\\cite[a-zA-Z]*\*?(?:\[[^\]]*\])*\{([^{}]*)\}/g, '[$1]')
        .replace(/~/g, ' ')
        .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, '')
        .replace(/[{}]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    const blocks = body.split(/\n\s*\n+/).map((b) => b.trim()).filter(Boolean);
    if (!blocks.length) {
      frag.append(el('p', { class: 'muted', text: 'Noch kein Inhalt im Supplementary Information Dokument.' }));
      return frag;
    }

    for (const blk of blocks) {
      if (/^%/.test(blk) && !blk.includes('\n')) continue;
      const secM = /\\section\*?\{([^{}]+)\}/.exec(blk);
      if (secM) {
        secNum += 1;
        const h = el('h3', { class: 'si-prev-h', text: `Section S${secNum}: ${cleanInline(secM[1])}` });
        frag.append(h);
        const rest = blk.replace(/\\section\*?\{[^{}]+\}/, '').replace(/\\label\{[^{}]+\}/g, '').trim();
        if (rest) frag.append(el('p', { class: 'si-prev-p', text: cleanInline(rest) }));
        continue;
      }
      const subM = /\\subsection\*?\{([^{}]+)\}/.exec(blk);
      if (subM) {
        const h = el('h4', { class: 'si-prev-h2', text: `S${secNum || 1}.${subM[1] ? cleanInline(subM[1]) : ''}` });
        frag.append(h);
        continue;
      }
      if (/\\begin\{figure/.test(blk)) {
        figNum += 1;
        const capM = /\\caption\{([\s\S]*?)\}/.exec(blk);
        const lblM = /\\label\{([^{}]+)\}/.exec(blk);
        const figBox = el('div', { class: 'si-prev-float' },
          el('div', { class: 'si-prev-float-tag', text: `Figure S${figNum}${lblM ? ' · ' + lblM[1] : ''}` }),
          el('p', { text: capM ? cleanInline(capM[1]) : 'Supplementary Figure' })
        );
        frag.append(figBox);
        continue;
      }
      if (/\\begin\{table/.test(blk)) {
        tabNum += 1;
        const capM = /\\caption\{([\s\S]*?)\}/.exec(blk);
        const lblM = /\\label\{([^{}]+)\}/.exec(blk);
        const tabBox = el('div', { class: 'si-prev-float' },
          el('div', { class: 'si-prev-float-tag', text: `Table S${tabNum}${lblM ? ' · ' + lblM[1] : ''}` }),
          el('p', { text: capM ? cleanInline(capM[1]) : 'Supplementary Table' })
        );
        frag.append(tabBox);
        continue;
      }
      if (/\\begin\{(?:equation|align)/.test(blk)) {
        eqNum += 1;
        const eqText = blk.replace(/\\begin\{[^}]+\}|\\end\{[^}]+\}|\\label\{[^{}]+\}/g, '').trim();
        frag.append(el('div', { class: 'si-prev-eq' },
          el('code', { text: eqText }),
          el('span', { class: 'si-prev-eq-num', text: `(S${eqNum})` })
        ));
        continue;
      }
      if (/^\\(?:maketitle|tableofcontents|renewcommand|setcounter|documentclass|usepackage)/.test(blk)) continue;
      const cleaned = cleanInline(blk);
      if (cleaned) frag.append(el('p', { class: 'si-prev-p', text: cleaned }));
    }
    return frag;
  }

  function extractSiLabelsLocal(rawTex) {
    const labels = [];
    let figIdx = 0, tabIdx = 0, secIdx = 0, eqIdx = 0;
    const text = String(rawTex || '');
    for (const m of text.matchAll(/\\label\{([^{}]+)\}/g)) {
      const id = m[1].trim();
      if (!id) continue;
      let prefix = 'S';
      if (id.startsWith('fig:')) { figIdx += 1; prefix = `Figure S${figIdx}`; }
      else if (id.startsWith('tab:')) { tabIdx += 1; prefix = `Table S${tabIdx}`; }
      else if (id.startsWith('eq:')) { eqIdx += 1; prefix = `Eq. (S${eqIdx})`; }
      else { secIdx += 1; prefix = `Section S${secIdx}`; }
      labels.push({ id, display: prefix });
    }
    return labels;
  }

  async function ensureSiWorkspaceShell() {
    if (siShell && document.body.contains(siShell)) return siShell;
    const main = document.querySelector('main');
    if (!main) return null;

    siShell = el('section', { id: 'si-workspace-shell', class: 'si-workspace-shell', hidden: true, 'aria-label': 'Supplementary Information Arbeitsbereich' });
    const area = el('textarea', { id: 'si-editor-textarea', class: 'si-editor-textarea', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' });
    const previewPane = el('div', { class: 'si-preview-paper' });
    const labelsWrap = el('div', { class: 'si-labels-bar' });
    const status = el('span', { class: 'muted si-status-txt', text: 'Lade supplementary.tex …' });
    const journalNote = el('span', { class: 'si-journal-badge', text: 'S1-Nummerierung aktiv' });

    const refreshPreviewAndLabels = () => {
      previewPane.replaceChildren(renderSiPreviewHtml(area.value));
      const labels = extractSiLabelsLocal(area.value);
      labelsWrap.replaceChildren(
        el('strong', { text: 'Querverweise ins Hauptmanuskript: ' }),
        ...(labels.length
          ? labels.map((item) =>
              button(`+ ${item.display} (${item.id})`, async () => {
                const readable = `${item.display.replace(/\s+/g, '~')} (\\ref{${item.id}})`;
                const pos = editor.selectionStart ?? editor.value.length;
                await setSource(editor.value.slice(0, pos) + readable + editor.value.slice(pos), pos + readable.length);
                hint(`SI-Querverweis ${readable} im Hauptmanuskript eingefügt.`);
              }, { class: 'ws-btn-sm' })
            )
          : [el('span', { class: 'muted', text: 'Füge ein \\label{fig:s1} oder \\label{tab:s1} hinzu, um 1-Klick-Querverweise zu erzeugen.' })])
      );
    };

    const insertSnippet = (snippet) => {
      const anchor = area.value.indexOf('\\end{document}');
      const at = anchor > 0 ? anchor : area.value.length;
      area.value = area.value.slice(0, at) + '\n' + snippet + '\n\n' + area.value.slice(at);
      area.focus();
      refreshPreviewAndLabels();
    };

    const saveSi = async () => {
      status.textContent = 'Speichere supplementary.tex …';
      try {
        const res = await post('/api/project/si', { text: area.value }, 'save-si');
        status.textContent = `Gespeichert · ${(res.labels || []).length} SI-Labels erkannt.`;
        refreshPreviewAndLabels();
        hint('Supplementary Information (supplementary.tex) gespeichert.');
      } catch (err) {
        status.textContent = err.message || 'Fehler beim Speichern.';
      }
    };

    area.addEventListener('input', refreshPreviewAndLabels);

    const head = el('header', { class: 'si-ws-header' },
      el('div', { class: 'si-ws-title-group' },
        el('h2', { text: 'Supplementary Information (SI) · supplementary.tex' }),
        journalNote
      ),
      el('div', { class: 'si-ws-actions' },
        button('+ SI-Abschnitt', () => insertSnippet('\\section{Additional Analysis}\n\\label{sec:s-analysis}\nErgänzende Auswertung und Sensitivitätsanalyse.'), { class: 'ws-btn-sm' }),
        button('+ Fig. S', () => insertSnippet('\\begin{figure}[h]\n\\centering\n% \\includegraphics[width=0.85\\linewidth]{fig_s1.pdf}\n\\caption{Supplementary sensitivity comparison.}\n\\label{fig:s-extra}\n\\end{figure}'), { class: 'ws-btn-sm' }),
        button('+ Tab. S', () => insertSnippet('\\begin{table}[h]\n\\centering\n\\caption{Supplementary dataset parameters.}\n\\label{tab:s-params}\n\\begin{tabular}{ll}\n\\toprule\nParameter & Value \\\\\n\\midrule\nSample size & 120 \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}'), { class: 'ws-btn-sm' }),
        button('+ Gl. S', () => insertSnippet('\\begin{equation}\n\\label{eq:s-model}\n\\eta_{\\mathrm{sys}} = \\frac{E_{\\mathrm{out}}}{E_{\\mathrm{in}}}\n\\end{equation}'), { class: 'ws-btn-sm' }),
        button('SI speichern', saveSi, { class: 'primary ws-btn-sm' }),
        button('← Zurück zum Manuskript', () => setSiMode(false), { class: 'ws-btn-sm quiet' })
      )
    );

    const split = el('div', { class: 'si-ws-split' },
      el('div', { class: 'si-ws-col si-ws-editor-col' },
        el('div', { class: 'si-col-bar' }, el('strong', { text: 'SI-Quelltext (supplementary.tex)' }), status),
        area
      ),
      el('div', { class: 'si-ws-col si-ws-preview-col' },
        el('div', { class: 'si-col-bar' }, el('strong', { text: 'Live-Vorschau (automatische S1-Nummerierung)' })),
        previewPane,
        labelsWrap
      )
    );

    siShell.append(head, split);
    main.append(siShell);

    siShell._load = async () => {
      try {
        const data = await get('/api/project/si');
        if (!siLoaded || !area.value.trim()) {
          area.value = data.text || '';
          siLoaded = true;
        }
        status.textContent = data.exists
          ? `supplementary.tex geladen (${(data.labels || []).length} Labels).`
          : 'Neu vorbereitet mit automatischer S1-Nummerierung.';
        const cat = await ensureCatalog().catch(() => null);
        const prof = cat?.profiles?.find((p) => p.id === activeProfileId);
        if (prof) {
          journalNote.textContent =
            prof.siMode === 'appended'
              ? `${prof.name}: SI wird an das Haupt-PDF angehängt`
              : prof.siMode === 'separate_zip'
                ? `${prof.name}: SI als separates Supplement-ZIP`
                : `${prof.name}: SI als separates SI-PDF`;
        }
        refreshPreviewAndLabels();
      } catch (err) {
        status.textContent = err.message || 'Konnte SI nicht laden.';
      }
    };
    return siShell;
  }

  async function setSiMode(active) {
    const on = Boolean(active);
    const shell = on ? await ensureSiWorkspaceShell() : siShell;
    document.body.classList.toggle('si-mode', on);
    if (shell) shell.hidden = !on;
    const siTab = document.getElementById('switch-to-si');
    const latexTab = document.getElementById('switch-to-latex');
    const wordTab = document.getElementById('switch-to-word');
    const reviewTab = document.getElementById('switch-to-review');
    if (on) {
      [latexTab, wordTab, reviewTab].forEach((a) => {
        if (!a) return;
        if (a.getAttribute('aria-current') === 'page') a.dataset.prevCurrent = '1';
        a.removeAttribute('aria-current');
      });
      siTab?.setAttribute('aria-current', 'page');
      await shell?._load?.();
    } else {
      siTab?.removeAttribute('aria-current');
      const restore = [latexTab, wordTab, reviewTab].find((a) => a?.dataset?.prevCurrent === '1') || (wordMode() ? wordTab : latexTab);
      [latexTab, wordTab, reviewTab].forEach((a) => { if (a?.dataset) delete a.dataset.prevCurrent; });
      restore?.setAttribute('aria-current', 'page');
    }
  }

  window.manuscriptSetSiMode = setSiMode;
  document.getElementById('switch-to-si')?.addEventListener('click', (e) => {
    e.preventDefault();
    setSiMode(true);
  });
  for (const id of ['switch-to-latex', 'switch-to-word', 'switch-to-review']) {
    document.getElementById(id)?.addEventListener('click', () => {
      if (document.body.classList.contains('si-mode')) setSiMode(false);
    });
  }

  async function openSiWorkspaceModal() {
    await setSiMode(true);
  }

  // ---- 4. AI Declaration Statement Modal ----
  async function openAiDeclarationModal() {
    document.getElementById('ws-aidecl-modal')?.remove();
    const dlg = el('dialog', { id: 'ws-aidecl-modal', class: 'ws-modal' });
    const cat = await ensureCatalog();
    const presets = cat.aiDeclarationPresets || [];
    const presetSel = el('select', {}, ...presets.map((p) => el('option', { value: p.id, text: `${p.publisher} — ${p.title}` })));
    const toolsInput = el('input', { type: 'text', value: '4writing AI Assistant', placeholder: 'z. B. ChatGPT / Gemini / Claude / DeepL (leer lassen = Keine KI genutzt)' });
    const chkLang = el('input', { type: 'checkbox', checked: true });
    const chkTrans = el('input', { type: 'checkbox' });
    const chkStyle = el('input', { type: 'checkbox', checked: true });
    const chkCode = el('input', { type: 'checkbox' });
    const preview = el('textarea', { rows: 6, style: 'width:100%' });

    const refreshPreview = async () => {
      const purposes = [];
      if (chkLang.checked) purposes.push('language polishing and grammar checking');
      if (chkStyle.checked) purposes.push('improving readability and conciseness');
      if (chkTrans.checked) purposes.push('draft translation assistance');
      if (chkCode.checked) purposes.push('formatting and LaTeX table structuring');
      const res = await post('/api/guidelines/ai-declaration', {
        presetId: presetSel.value,
        tools: toolsInput.value.trim(),
        purpose: purposes.join(', ') || 'language editing',
      }, 'ai-decl-preview');
      preview.value = res.latex || '';
    };

    for (const c of [presetSel, toolsInput, chkLang, chkTrans, chkStyle, chkCode]) {
      c.addEventListener('change', refreshPreview);
    }
    toolsInput.addEventListener('input', refreshPreview);

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {}, el('h2', { text: 'AI Declaration Statement einfügen' }), el('p', { class: 'muted', text: 'Offizielle Verlagsformulierungen (Elsevier, Springer Nature, IEEE, Nature, Wiley, ACM, PLOS, ACL) – direkt neben Danksagung & Pflichtabschnitten.' })),
        button('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      el('div', { style: 'padding:14px 18px;display:flex;flex-direction:column;gap:10px' },
        el('label', { class: 'ws-field' }, 'Verlagsvorlage', presetSel),
        el('label', { class: 'ws-field' }, 'Genutzte KI-Werkzeuge (leer lassen für „Keine KI verwendet“)', toolsInput),
        el('div', { class: 'wfr-checks-grid' },
          el('label', {}, chkLang, ' Sprach- & Grammatikprüfung'),
          el('label', {}, chkStyle, ' Lesbarkeit & Stilglättung'),
          el('label', {}, chkTrans, ' Übersetzungshilfe'),
          el('label', {}, chkCode, ' LaTeX-/Tabellen-Formatierung')
        ),
        el('label', { class: 'ws-field' }, 'Vorschau (frei editierbar)', preview),
        el('div', { class: 'actions' },
          button('Am Manuskriptende einfügen', async () => {
            const text = preview.value.trim();
            if (!text) return;
            const endAt = editor.value.indexOf('\\end{document}');
            const block = '\n\n' + text + '\n\n';
            const next = endAt > 0 ? editor.value.slice(0, endAt) + block + editor.value.slice(endAt) : editor.value + block;
            await setSource(next);
            hint('AI Declaration Statement im Manuskript eingefügt.');
            dlg.close();
          }, { class: 'primary' }),
          button('Abbrechen', () => dlg.close(), { class: 'quiet' })
        )
      )
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    refreshPreview();
  }

  // ---- 5. Dual-Lens IdeaLens + ProseLens AI Detector (ideadetector.ai style) ----
  async function openIdeaLensModal() {
    document.getElementById('ws-idealens-modal')?.remove();
    const dlg = el('dialog', { id: 'ws-idealens-modal', class: 'ws-modal ws-idealens-modal' });
    const fprSel = el('select', { 'aria-label': 'FPR-Schwelle' },
      el('option', { value: '0.1', text: 'FPR 0.1 % (streng)' }),
      el('option', { value: '1', text: 'FPR 1 % (Standard)', selected: true }),
      el('option', { value: '5', text: 'FPR 5 % (sensitiv)' })
    );
    const fmtSel = el('select', { 'aria-label': 'Textformat' },
      el('option', { value: 'academic', text: 'Format: Academic Writing' }),
      el('option', { value: 'review', text: 'Format: Literature Review' }),
      el('option', { value: 'grant', text: 'Format: Grant Proposal' })
    );
    const privacyChk = el('input', { type: 'checkbox', checked: true });
    const body = el('div', { class: 'ws-il-body' });

    const runScan = async () => {
      body.replaceChildren(el('p', { class: 'muted', text: 'Extrahiere Diskurs-Gliederung (IdeaLens) und prüfe Sprach-Provenienz (ProseLens) …' }));
      try {
        const report = await post('/svc/ai-detect', {
          text: editor.value,
          useLlm: true,
          fprThreshold: Number(fprSel.value) || 1,
          format: fmtSel.value,
          noStore: privacyChk.checked,
        }, 'idealens-scan');

        const q = report.quadrant || { title: report.verdict, badge: 'Info', tone: 'ok', explanation: '' };
        const idea = report.ideaLens || { score: 0, label: '—', signals: [] };
        const prose = report.proseLens || { score: report.overallConfidence || 0, label: '—', signals: [] };

        const meterCard = (title, subtitle, lens, accent) =>
          el('div', { class: 'ws-il-lens-card' },
            el('div', { class: 'ws-il-lens-head' },
              el('div', {}, el('strong', { text: title }), el('div', { class: 'muted', text: subtitle })),
              el('span', { class: 'ws-il-score', style: `color:${accent}`, text: `${lens.score} %` })
            ),
            el('div', { class: 'ws-il-bar' }, el('div', { class: 'ws-il-bar-fill', style: `width:${lens.score}%;background:${accent}` })),
            el('div', { class: 'ws-il-lens-label', text: lens.label }),
            el('ul', { class: 'ws-il-signals' }, ...(lens.signals || []).map((s) => el('li', { text: s })))
          );

        const outlineSection = el('div', { class: 'ws-il-section' },
          el('h3', { text: `De-Prosed Discourse Outline (${(report.outline || []).length} Argumentationsschritte)` }),
          el('p', { class: 'muted', text: 'IdeaLens abstrahiert den Text zunächst auf seine reine Argumentationsstruktur (unabhängig vom Sprachstil). Klicke auf einen Knoten, um direkt zur Passage zu springen.' }),
          el('div', { class: 'ws-il-outline' },
            ...(report.outline || []).map((node) =>
              el('button', { type: 'button', class: 'ws-il-node' },
                el('span', { class: 'ws-il-role', style: `background:${node.roleColor}`, text: `${node.index}. ${node.roleLabel}` }),
                el('span', { class: 'ws-il-prop', text: node.proposition }),
                el('span', { class: 'ws-il-node-score muted', text: `Prosa ${node.proseScore}%` })
              )
            )
          )
        );
        // Wire click handlers on outline nodes
        [...outlineSection.querySelectorAll('.ws-il-node')].forEach((btnNode, idx) => {
          const item = report.outline[idx];
          btnNode.addEventListener('click', () => { dlg.close(); jumpToOffset(item.start, item.end, 'clarity'); });
        });

        const flaggedSection = el('div', { class: 'ws-il-section' },
          el('h3', { text: `Auffällige Sprach-Passagen · ProseLens (${(report.flagged || []).length})` })
        );
        if (!report.flagged?.length) {
          flaggedSection.append(el('p', { class: 'ws-state-ok', text: 'Keine Absätze oberhalb der gewählten Schwelle auffällig.' }));
        } else {
          for (const p of report.flagged) {
            const card = el('div', { class: 'ws-qa-card' },
              el('div', { class: 'ws-snap-diff-head' },
                el('strong', { text: `ProseLens: ${p.confidence} % KI-Wahrscheinlichkeit (${p.wordCount} Wörter)` }),
                el('div', { class: 'tools' },
                  button('Im Text zeigen', () => { dlg.close(); jumpToOffset(p.start, p.end, 'clarity'); }, { class: 'ws-btn-sm' }),
                  button('Natürlich umformulieren', async () => {
                    const snippet = editor.value.slice(p.start, p.end);
                    try {
                      const res = await post('/authoring/generate', { feature: 'humanize', text: snippet }, 'humanize-passage');
                      const nextText = String(res?.suggestion || res?.answer || '').trim();
                      if (nextText && nextText !== snippet) {
                        await setSource(editor.value.slice(0, p.start) + nextText + editor.value.slice(p.end), p.start);
                        hint('Passage natürlich überarbeitet.');
                        runScan();
                      }
                    } catch (err) { hint(err.message); }
                  }, { class: 'primary ws-btn-sm' })
                )
              ),
              el('div', { class: 'ws-qa-excerpt', text: p.quote }),
              el('div', { class: 'muted', text: (p.reasons || []).join(' · ') })
            );
            flaggedSection.append(card);
          }
        }

        body.replaceChildren(
          el('div', { class: `ws-il-verdict tone-${q.tone || 'ok'}` },
            el('div', { class: 'ws-il-verdict-head' }, el('strong', { text: q.title }), el('span', { class: 'ws-gl-badge', text: q.badge })),
            el('p', { text: q.explanation }),
            el('small', { class: 'muted', text: `Methode: ${report.method} · ${report.scannedParagraphs} Absätze geprüft` })
          ),
          el('div', { class: 'ws-grid2' },
            meterCard('IdeaLens · Ideen-Provenienz', 'Bewertet Argumentationsstruktur & Originalität unabhängig vom Sprachstil', idea, '#0f766e'),
            meterCard('ProseLens · Sprach-Provenienz', 'Bewertet Satz-Burstiness, Übergangsmuster & stilistische KI-Marker', prose, '#6d28d9')
          ),
          outlineSection,
          flaggedSection
        );
      } catch (err) {
        body.replaceChildren(el('p', { class: 'ws-state-err', text: err.message }));
      }
    };

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: 'IdeaLens + ProseLens · Dual-Lens KI-Detektor' }),
          el('p', { class: 'muted', text: 'Trennt faire KI-Sprachglättung (ProseLens) von KI-generierter Ideenstruktur (IdeaLens) – inklusive Diskurs-Gliederung & optionalem LoRA-GPU-Endpunkt.' })
        ),
        button('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      el('div', { class: 'ws-gl-toolbar' },
        fmtSel,
        fprSel,
        el('label', { class: 'wfr-inline-chk' }, privacyChk, ' Text nicht speichern'),
        button('Neu analysieren', runScan, { class: 'primary ws-btn-sm' }),
        button('IdeaLens LoRA-Endpunkt', () => { dlg.close(); openConnectionsHub?.('ai'); }, { class: 'ws-btn-sm' })
      ),
      body
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    runScan();
  }

  // ---- 6. Complete Journal-Specific Submission Kit + Suggested Reviewers + AI Generators + Zenodo ----
  async function openSubmissionKitModal(initialProfileId = activeProfileId) {
    document.getElementById('ws-subkit-modal')?.remove();
    const dlg = el('dialog', { id: 'ws-subkit-modal', class: 'ws-modal ws-subkit-modal' });
    const cat = await ensureCatalog();
    const profiles = cat.profiles || [];
    const profileSel = el('select', {}, ...profiles.map((p) => el('option', { value: p.id, text: `${p.name} (${p.publisher})`, selected: p.id === initialProfileId })));
    const aiToolsInput = el('input', { type: 'text', placeholder: 'Genutzte KI-Tools (leer = Keine KI)' });
    const tabsBar = el('div', { class: 'ws-pf-tabs' });
    const body = el('div', { class: 'ws-qa-body' });

    let curTab = 'overview';
    let kitData = null;
    let suggestedReviewers = [];
    let editedHighlights = null;
    let aiTitles = [];
    let aiSeoKeywords = [];
    let editedAbstract = null;
    let editedCoverLetter = null;

    const getCentralModel = () => window.manuscriptAiModel?.get?.() || '';

    const runSubAi = async (kind, btnEl, busyLabel) => {
      const orig = btnEl.textContent;
      btnEl.disabled = true;
      btnEl.textContent = busyLabel || 'KI generiert …';
      try {
        const res = await post('/api/submission/generate-ai', {
          kind,
          text: editor.value,
          profileId: profileSel.value,
          model: getCentralModel(),
        }, `sub-ai-${kind}`);
        return res;
      } catch (err) {
        hint(err.message || 'KI-Generierung fehlgeschlagen.');
        return null;
      } finally {
        btnEl.disabled = false;
        btnEl.textContent = orig;
      }
    };

    const loadKit = async () => {
      body.replaceChildren(el('p', { class: 'muted', text: 'Erstelle journalspezifisches Einreichungspaket …' }));
      const res = await post('/api/submission/kit', {
        profileId: profileSel.value,
        text: editor.value,
        aiTools: aiToolsInput.value.trim(),
        suggestedReviewers,
        highlights: editedHighlights,
      }, 'build-subkit');
      kitData = res.kit;
      paint();
    };

    const copyText = async (txt, label) => {
      try { await navigator.clipboard.writeText(txt); hint(`${label} kopiert.`); } catch { hint('Kopieren im Browser blockiert.'); }
    };

    const paint = () => {
      const tabs = [
        ['overview', 'Übersicht & Paket'],
        ['title', 'Titel, Titelseite & Anonymisierung'],
        ['abstract', 'Abstract, Highlights & SEO-Keywords'],
        ['letters', 'Cover Letter & Erklärungen'],
        ['figures', `Abbildungen (${kitData?.figurePackage?.count || 0}) & SI`],
        ['reviewers', `Suggested Reviewers (${suggestedReviewers.length})`],
      ];
      tabsBar.replaceChildren(...tabs.map(([id, label]) => button(label, () => { curTab = id; paint(); }, { class: curTab === id ? 'is-active' : '' })));
      body.innerHTML = '';
      if (!kitData) return;

      if (curTab === 'overview') {
        body.append(
          el('p', { class: 'muted', text: `Zielprofil: ${kitData.profile.name} · Anonymisierung: ${kitData.profile.anonymization} · SI-Modus: ${kitData.siPackage.modeLabel} · Aktives KI-Modell: ${window.manuscriptAiModel?.getLabel?.() || 'Standard'}` }),
          ...kitData.checklist.map((c) =>
            el('div', { class: `ws-pf-item ${c.ready ? '' : 'ws-pf-warn'}` },
              el('span', {}, el('strong', { text: c.item }), c.required ? ' (Pflicht)' : ' (Optional)'),
              el('span', { class: c.ready ? 'ws-state-ok' : 'ws-state-warn', text: c.ready ? '✓ Bereit' : 'Prüfen' })
            )
          )
        );
      } else if (curTab === 'title') {
        const tpArea = el('textarea', { rows: 9, style: 'width:100%', value: kitData.titlePageText });
        const anonArea = el('textarea', { rows: 8, style: 'width:100%', value: kitData.anonymizedLatex.slice(0, 2500) });
        const genTitleBtn = button('KI Titel-Vorschläge generieren', async () => {
          const res = await runSubAi('title', genTitleBtn, 'Generiere Titel-Vorschläge …');
          if (!res) return;
          aiTitles = Array.isArray(res.items) && res.items.length
            ? res.items
            : String(res.text || '').split(/\r?\n/).map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim()).filter((s) => s.length > 8);
          paint();
        }, { class: 'primary ws-btn-sm' });

        const titleCards = aiTitles.length
          ? el('div', { class: 'ws-qa-section' },
              el('h4', { text: 'KI-Titelvorschläge (1-Klick übernehmen)' }),
              ...aiTitles.map((t) =>
                el('div', { class: 'ws-pf-item' },
                  el('span', { text: t }),
                  el('div', { class: 'tools' },
                    button('Kopieren', () => copyText(t, 'Titel'), { class: 'ws-btn-sm' }),
                    button('Als \\title übernehmen', () => {
                      const next = /\\title\{[\s\S]*?\}/.test(editor.value)
                        ? editor.value.replace(/\\title\{[\s\S]*?\}/, `\\title{${t}}`)
                        : `\\title{${t}}\n` + editor.value;
                      editor.value = next;
                      editor.dispatchEvent(new Event('input', { bubbles: true }));
                      hint('Titel im Manuskript aktualisiert.');
                      loadKit();
                    }, { class: 'primary ws-btn-sm' })
                  )
                )
              )
            )
          : null;

        body.append(
          el('div', { class: 'ws-snap-diff-head' }, el('h4', { text: 'Titel & Separate Titelseite' }), el('div', { class: 'tools' }, genTitleBtn, button('Titelseite kopieren', () => copyText(tpArea.value, 'Titelseite'), { class: 'ws-btn-sm' }))),
          titleCards || '',
          tpArea,
          el('div', { class: 'ws-snap-diff-head' }, el('h4', { text: 'Anonymisierte Manuskript-Vorschau (Double-Blind)' }), button('Vollständig kopieren', () => copyText(kitData.anonymizedLatex, 'Anonymisiertes LaTeX'), { class: 'ws-btn-sm' })),
          anonArea
        );
      } else if (curTab === 'abstract') {
        const absVal = editedAbstract !== null ? editedAbstract : kitData.separateAbstract;
        const absArea = el('textarea', { rows: 7, style: 'width:100%', value: absVal });
        absArea.addEventListener('input', () => { editedAbstract = absArea.value; });
        const curAbsWords = absArea.value.trim().split(/\s+/).filter(Boolean).length;
        const overAbs = curAbsWords > kitData.abstractLimit;

        const genAbsBtn = button('KI Abstract generieren / optimieren', async () => {
          const res = await runSubAi('abstract', genAbsBtn, 'Erstelle Abstract …');
          if (!res) return;
          const txt = String(res.text || '').trim();
          if (txt) {
            editedAbstract = txt;
            paint();
            hint('KI-Abstract erstellt.');
          }
        }, { class: 'primary ws-btn-sm' });

        const applyAbsBtn = button('Ins Manuskript übernehmen', () => {
          const val = absArea.value.trim();
          if (!val) return;
          const next = /\\begin\{abstract\}[\s\S]*?\\end\{abstract\}/.test(editor.value)
            ? editor.value.replace(/\\begin\{abstract\}[\s\S]*?\\end\{abstract\}/, `\\begin{abstract}\n${val}\n\\end{abstract}`)
            : editor.value.replace(/\\begin\{document\}/, `\\begin{document}\n\\begin{abstract}\n${val}\n\\end{abstract}\n`);
          editor.value = next;
          editor.dispatchEvent(new Event('input', { bubbles: true }));
          hint('Abstract im Manuskript aktualisiert.');
        }, { class: 'ws-btn-sm' });

        const genHlBtn = button('KI Highlights generieren (3–5 Punkte ≤ 85 Z.)', async () => {
          const res = await runSubAi('highlights', genHlBtn, 'Generiere Highlights …');
          if (!res) return;
          const list = Array.isArray(res.items) && res.items.length
            ? res.items
            : String(res.text || '').split(/\r?\n/).map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim()).filter((s) => s.length > 10);
          if (list.length) {
            editedHighlights = list.slice(0, 5);
            kitData.highlights = editedHighlights.map((t) => ({ text: t, length: t.length, withinLimit: t.length <= 85 }));
            paint();
            hint(`${editedHighlights.length} KI-Highlights generiert.`);
          }
        }, { class: 'primary ws-btn-sm' });

        const genSeoBtn = button('KI SEO-Keywords generieren', async () => {
          const res = await runSubAi('seo_keywords', genSeoBtn, 'Generiere SEO-Keywords …');
          if (!res) return;
          aiSeoKeywords = Array.isArray(res.items) && res.items.length
            ? res.items
            : String(res.text || '').split(/[\n,;]+/).map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim()).filter(Boolean);
          paint();
        }, { class: 'primary ws-btn-sm' });

        body.append(
          el('div', { class: 'ws-snap-diff-head' },
            el('h4', { text: `Separater Abstract (${curAbsWords} / ${kitData.abstractLimit} Wörter)` }),
            el('div', { class: 'tools' }, genAbsBtn, applyAbsBtn, button('Kopieren', () => copyText(absArea.value, 'Abstract'), { class: 'ws-btn-sm' }))
          ),
          el('p', { class: overAbs ? 'ws-state-err' : 'ws-state-ok', text: overAbs ? `Achtung: Abstract überschreitet das Limit um ${curAbsWords - kitData.abstractLimit} Wörter.` : 'Abstract liegt im Wortlimit des Journals.' }),
          absArea,
          el('div', { class: 'ws-snap-diff-head', style: 'margin-top:14px' },
            el('h4', { text: 'Highlights (3–5 Kernaussagen ≤ 85 Zeichen · keine Keywords!)' }),
            genHlBtn
          )
        );
        const hlList = kitData.highlights && kitData.highlights.length ? kitData.highlights : [{ text: '', length: 0, withinLimit: true }];
        const hlInputs = hlList.map((h, idx) => {
          const inp = el('input', { type: 'text', value: h.text, style: 'flex:1' });
          const counter = el('span', { class: h.withinLimit ? 'ws-state-ok' : 'ws-state-err', text: `${h.length}/85` });
          inp.addEventListener('input', () => {
            const len = inp.value.trim().length;
            counter.textContent = `${len}/85`;
            counter.className = len <= 85 ? 'ws-state-ok' : 'ws-state-err';
            editedHighlights = hlInputs.map((x) => x.inp.value);
          });
          return { row: el('div', { class: 'ws-pop-row' }, el('span', { text: `${idx + 1}.` }), inp, counter), inp };
        });
        body.append(
          ...hlInputs.map((x) => x.row),
          el('div', { class: 'ws-snap-diff-head', style: 'margin-top:16px' },
            el('h4', { text: 'SEO-Keywords (getrennt von Highlights · für Scopus / WoS / Google Scholar)' }),
            el('div', { class: 'tools' },
              genSeoBtn,
              aiSeoKeywords.length ? button('Kopieren', () => copyText(aiSeoKeywords.join('; '), 'SEO-Keywords'), { class: 'ws-btn-sm' }) : '',
              aiSeoKeywords.length ? button('Als \\begin{keyword} einfügen', () => {
                const kwBlock = `\n\\begin{keyword}\n${aiSeoKeywords.join(' \\sep ')}\n\\end{keyword}\n`;
                const idx = editor.value.indexOf('\\end{abstract}');
                editor.value = idx >= 0
                  ? editor.value.slice(0, idx + '\\end{abstract}'.length) + kwBlock + editor.value.slice(idx + '\\end{abstract}'.length)
                  : editor.value + kwBlock;
                editor.dispatchEvent(new Event('input', { bubbles: true }));
                hint('SEO-Keywords ins Manuskript eingefügt.');
              }, { class: 'ws-btn-sm' }) : ''
            )
          ),
          aiSeoKeywords.length
            ? el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;margin-top:6px' },
                ...aiSeoKeywords.map((kw) => el('span', { style: 'background:#f4f8f7;border:1px solid #195e54;color:#14332f;border-radius:6px;padding:3px 8px;font-size:12px', text: kw }))
              )
            : el('p', { class: 'muted', text: 'Klicke auf „KI SEO-Keywords generieren“, um suchmaschinenoptimierte Fach-Schlagwörter vorzuschlagen.' })
        );
      } else if (curTab === 'letters') {
        const cl = el('textarea', { rows: 10, style: 'width:100%', value: editedCoverLetter !== null ? editedCoverLetter : kitData.coverLetter });
        cl.addEventListener('input', () => { editedCoverLetter = cl.value; });
        const decl = el('textarea', { rows: 10, style: 'width:100%', value: `${kitData.creditStatement}\n\n${kitData.fundingCoiStatement}\n\n${kitData.aiDeclarationLatex}` });
        const genClBtn = button('KI Cover Letter verfassen', async () => {
          const res = await runSubAi('cover_letter', genClBtn, 'Verfasse Cover Letter …');
          if (!res) return;
          const txt = String(res.text || '').trim();
          if (txt) {
            editedCoverLetter = txt;
            paint();
            hint('KI Cover Letter erstellt.');
          }
        }, { class: 'primary ws-btn-sm' });

        body.append(
          el('div', { class: 'ws-snap-diff-head' }, el('h4', { text: 'Cover Letter (Anschreiben an Editor-in-Chief)' }), el('div', { class: 'tools' }, genClBtn, button('Kopieren', () => copyText(cl.value, 'Cover Letter'), { class: 'ws-btn-sm' }))),
          cl,
          el('div', { class: 'ws-snap-diff-head' }, el('h4', { text: 'CRediT, Funding, COI & AI Declaration' }), button('Kopieren', () => copyText(decl.value, 'Erklärungen'), { class: 'ws-btn-sm' })),
          decl
        );
      } else if (curTab === 'figures') {
        body.append(
          el('div', { class: 'ws-pf-item' }, el('strong', { text: 'Abbildungs-Vorgabe:' }), el('span', { text: kitData.figurePackage.recommendedFormat })),
          el('div', { class: 'ws-pf-item' }, el('strong', { text: 'SI-Exportmodus:' }), el('span', { text: `${kitData.siPackage.modeLabel} (${kitData.siPackage.hasSi ? 'SI vorhanden' : 'noch kein SI angelegt'})` })),
          button('SI-Bereich öffnen', () => { dlg.close(); window.manuscriptSetSiMode?.(true); }, { class: 'ws-btn-sm' }),
          ...(kitData.figurePackage.items.length
            ? kitData.figurePackage.items.map((f) => el('div', { class: 'ws-qa-card' }, el('strong', { text: `Figure ${f.index} · ${f.file} [${f.label}]` }), el('p', { class: 'muted', text: f.caption || '(keine Caption)' })))
            : [el('p', { class: 'muted', text: 'Keine \\begin{figure}-Umgebungen im Manuskript erkannt.' })])
        );
      } else if (curTab === 'reviewers') {
        const revBox = el('div', { class: 'ws-qa-deep-out' });
        const searchBtn = button('Unabhängige Gutachter suchen (OpenAlex + Konfliktfilter)', async () => {
          searchBtn.disabled = true;
          revBox.replaceChildren(el('p', { class: 'muted', text: 'Suche fachlich passende Forschende und filtere Manuskript-Autoren & Koautoren heraus …' }));
          try {
            const res = await post('/api/submission/reviewers', { text: editor.value }, 'find-reviewers');
            suggestedReviewers = res.reviewers || [];
            paint();
          } catch (err) {
            revBox.replaceChildren(el('p', { class: 'ws-state-err', text: err.message }));
          } finally { searchBtn.disabled = false; }
        }, { class: 'primary ws-btn-sm' });
        body.append(
          el('p', { class: 'muted', text: 'Findet 5–8 fachlich passende Gutachter über OpenAlex und schließt Manuskript-Autoren sowie deren Koautoren automatisch aus (Interessenkonflikt-Filter).' }),
          el('div', { class: 'tools' }, searchBtn),
          revBox
        );
        if (suggestedReviewers.length) {
          for (const r of suggestedReviewers) {
            revBox.append(el('div', { class: 'ws-qa-card' },
              el('div', { class: 'ws-snap-diff-head' },
                el('strong', { text: `${r.name} — ${r.institution}` }),
                el('span', { class: 'ws-state-ok', text: 'Kein Koautoren-Konflikt' })
              ),
              el('div', { class: 'muted', text: `Begründung: ${r.rationale}` }),
              r.orcid ? el('a', { href: r.orcid, target: '_blank', rel: 'noopener noreferrer', text: r.orcid }) : ''
            ));
          }
        }
      }
    };

    const downloadZip = async () => {
      try {
        const resp = await fetch('/api/submission/kit-zip', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profileId: profileSel.value,
            text: editor.value,
            aiTools: aiToolsInput.value.trim(),
            suggestedReviewers,
            highlights: editedHighlights,
          }),
        });
        if (!resp.ok) throw new Error('ZIP-Download fehlgeschlagen.');
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `4writing-submission-kit-${profileSel.value}.zip`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        hint('Komplettes Einreichungspaket (.zip) heruntergeladen.');
      } catch (err) { hint(err.message); }
    };

    profileSel.addEventListener('change', loadKit);
    aiToolsInput.addEventListener('change', loadKit);

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: 'Einreichungs-Begleitpaket (Submission Kit)' }),
          el('p', { class: 'muted', text: 'Separate Titelseite, anonymisiertes Manuskript, KI-Titel/Abstract/Highlights/SEO-Keywords/Cover Letter, CRediT, COI, AI-Declaration, SI, Suggested Reviewers & Zenodo DOI.' })
        ),
        el('div', { class: 'tools' },
          button('Auf Zenodo archivieren (DOI)', () => { dlg.close(); window.manuscriptOpenZenodoPush?.(); }, { class: 'ws-btn-sm' }),
          button('Komplett als .zip herunterladen', downloadZip, { class: 'primary ws-btn-sm' }),
          button('Schließen', () => dlg.close(), { class: 'quiet' })
        )
      ),
      el('div', { class: 'ws-gl-toolbar' }, profileSel, aiToolsInput),
      tabsBar,
      body
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    loadKit();
  }

  // ---- 7. Reviewer #2 Multi-Persona Simulator (Central AI Model + Reliable Text Jump) ----
  async function openReviewer2SimulatorModal() {
    document.getElementById('ws-rev2-modal')?.remove();
    const dlg = el('dialog', { id: 'ws-rev2-modal', class: 'ws-modal ws-qa-modal' });
    const activeModelLabel = () => window.manuscriptAiModel?.getLabel?.() || 'Zentrales KI-Modell';
    const body = el('div', { class: 'ws-qa-body' });

    const runSimulation = async () => {
      body.replaceChildren(el('p', { class: 'muted', text: `Simuliere 3 kritische Gutachter-Perspektiven mit „${activeModelLabel()}“ (Methodik, Daten & Statistik, Neuheit & Journal-Fit) …` }));
      try {
        const res = await post('/api/review/simulate-reviewer2', {
          text: editor.value,
          profileId: activeProfileId,
          useAi: true,
          model: window.manuscriptAiModel?.get?.() || '',
        }, 'reviewer2-sim');
        body.innerHTML = '';
        if (res.aiPerspective) {
          body.append(
            el('div', { class: 'ws-qa-card' },
              el('strong', { text: `KI-Gutachter-Synthese (${res.model || activeModelLabel()})` }),
              el('p', { style: 'white-space:pre-wrap;margin-top:6px', text: res.aiPerspective })
            )
          );
        }
        for (const persona of res.personas || []) {
          const block = el('div', { class: 'ws-qa-section' },
            el('div', { class: 'ws-snap-diff-head' },
              el('h4', { text: persona.persona }),
              el('span', { class: persona.verdict === 'Major Revision' ? 'ws-state-warn' : 'ws-state-ok', text: `Tendenz: ${persona.verdict}` })
            )
          );
          for (const c of persona.comments || []) {
            block.append(el('div', { class: 'ws-qa-card' },
              el('strong', { text: `[${c.severity === 'major' ? 'Major' : 'Minor'}] ${c.title}` }),
              c.quote ? el('div', { class: 'ws-qa-excerpt', style: 'margin:6px 0;font-size:12px', text: `„${c.quote}“` }) : '',
              el('p', { text: c.detail }),
              el('div', { class: 'tools' },
                button('Im Text zeigen', () => {
                  dlg.close();
                  const start = Number(c.start) || 0;
                  const end = Number(c.end) || (start + 40);
                  if (typeof window.manuscriptJumpToRange === 'function') {
                    window.manuscriptJumpToRange(start, end, 'clarity', c.quote || c.title || '');
                  } else {
                    jumpToOffset(start, end, 'clarity');
                  }
                }, { class: 'ws-btn-sm' }),
                button('Als Aufgabe anlegen', () => {
                  document.dispatchEvent(new CustomEvent('manuscript-add-task', { detail: { title: `[Reviewer #2] ${c.title}`, note: c.detail } }));
                  hint(`Aufgabe „${c.title}“ angelegt.`);
                }, { class: 'primary ws-btn-sm' })
              )
            ));
          }
          body.append(block);
        }
      } catch (err) {
        body.replaceChildren(el('p', { class: 'ws-state-err', text: err.message }));
      }
    };

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: 'Reviewer-#2-Simulator (KI-Vorab-Gutachten)' }),
          el('p', { class: 'muted', text: `Nutzt dein zentral gewähltes KI-Modell (${activeModelLabel()}) – deckt typische Ablehnungsgründe vor Einreichung auf, inkl. Sprung direkt zur Textstelle.` })
        ),
        el('div', { class: 'tools' },
          button('Neu simulieren', runSimulation, { class: 'primary ws-btn-sm' }),
          button('Schließen', () => dlg.close(), { class: 'quiet' })
        )
      ),
      body
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    runSimulation();
  }

  return {
    openJournalGuidelinesModal,
    openSiWorkspaceModal,
    openAiDeclarationModal,
    openIdeaLensModal,
    openSubmissionKitModal,
    openReviewer2SimulatorModal,
    openWordBudgetModal,
    getActiveProfileId: () => activeProfileId,
  };
}
