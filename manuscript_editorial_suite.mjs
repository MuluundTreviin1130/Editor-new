// 4writing Editorial & Submission Suite:
// - 28 Official Journal Guidelines Catalog + 4-Stage Verification + Journal Full-Sync
// - Supplementary Information (SI) Workspace (supplementary.tex with S1 numbering & cross-refs)
// - AI Declaration Statement Generator (Elsevier, Springer, IEEE, Nature, Wiley, ACM, PLOS, ACL)
// - Dual-Lens IdeaLens + ProseLens AI Detector (ideadetector.ai-inspired)
// - Complete Journal-Specific Submission Kit + Suggested Reviewers (with Co-Author Conflict Filter)
// - Reviewer #2 Multi-Persona Simulator
// - Journal Word Budget Tracker in #status-bar

const PROFILE_STORAGE_KEY = 'manuscript.active.journal.profile.v2';
const MANUAL_CHECK_KEY = 'manuscript.guidelines.manual.v2';
const BUDGET_STORAGE_KEY = 'manuscript.word.budget.v2';

export function installEditorialSuite(ctx) {
  const { el, button, get, post, editor, setSource, hint, wordMode, shared, openConnectionsHub } = ctx;
  const appendSafe = (parent, ...kids) => {
    if (!parent) return parent;
    parent.append(...kids.flat().filter((k) => k != null && k !== false && k !== ''));
    return parent;
  };
  const projectScopeKey = () => {
    const docParam = new URLSearchParams(window.location.search).get('doc') || '';
    const fp = (document.querySelector('#filepath')?.textContent || '').trim();
    return (docParam || fp || 'default').slice(0, 120);
  };
  const scopedKey = (base) => `${base}:${projectScopeKey()}`;
  let catalogCache = null;
  let activeProfileId = localStorage.getItem(scopedKey(PROFILE_STORAGE_KEY)) || '';

  function loadManualChecks() {
    try { return JSON.parse(localStorage.getItem(scopedKey(MANUAL_CHECK_KEY)) || '{}'); } catch { return {}; }
  }
  function saveManualCheck(profileId, ruleId, val) {
    const map = loadManualChecks();
    if (!map[profileId]) map[profileId] = {};
    map[profileId][ruleId] = Boolean(val);
    try { localStorage.setItem(scopedKey(MANUAL_CHECK_KEY), JSON.stringify(map)); } catch {}
  }

  function loadBudget() {
    try {
      const saved = JSON.parse(localStorage.getItem(scopedKey(BUDGET_STORAGE_KEY)) || 'null');
      if (saved && typeof saved === 'object') return saved;
    } catch {}
    return { totalMax: null, abstractMax: null };
  }
  function saveBudget(b) {
    try { localStorage.setItem(scopedKey(BUDGET_STORAGE_KEY), JSON.stringify(b)); } catch {}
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
    try { localStorage.setItem(scopedKey(PROFILE_STORAGE_KEY), profile.id); } catch {}
    if (profile.wordBudget) {
      saveBudget({
        totalMax: profile.wordBudget.totalMax || null,
        abstractMax: profile.wordBudget.abstractMax || null,
      });
    }
    updateStatusChips();
    document.dispatchEvent(new CustomEvent('manuscript-journal-sync', { detail: { profile } }));
    if (!silent) {
      const siLabel = profile.siMode === 'appended' ? 'SI angehängt' : profile.siMode === 'separate_zip' ? 'SI als ZIP' : 'SI separat';
      const limitStr = profile.wordBudget?.totalMax ? `Budget ≤ ${profile.wordBudget.totalMax} W.` : (profile.pageLimit?.initial ? `Seitenlimit ≤ ${profile.pageLimit.initial} S.` : 'Kein festes Wortlimit');
      hint(`Journal synchronisiert: ${profile.name} (${profile.columns}-spaltig, ${profile.citationStyle}, ${limitStr}, ${siLabel}).`);
    }
  }

  // ---- 1. Word Budget Modal ----
  function openWordBudgetModal() {
    document.getElementById('ws-budget-modal')?.remove();
    const cur = loadBudget();
    const dlg = el('dialog', { id: 'ws-budget-modal', class: 'ws-modal' });
    const totalInput = el('input', { type: 'number', min: 0, max: 100000, step: 250, placeholder: 'Kein Limit', value: cur.totalMax ? String(cur.totalMax) : '' });
    const absInput = el('input', { type: 'number', min: 0, max: 2000, step: 25, placeholder: 'Kein Limit', value: cur.abstractMax ? String(cur.abstractMax) : '' });
    const wordsNow = countWordsFast(editor.value);
    const absMatch = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/i.exec(editor.value);
    const absNow = absMatch ? absMatch[1].replace(/\\[a-zA-Z]+(\{[^}]*\})?/g, ' ').trim().split(/\s+/).filter(Boolean).length : 0;

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {}, el('h2', { text: 'Journal-Wortbudget' }), el('p', { class: 'muted', text: 'Wird aus dem Profil übernommen (leer lassen, wenn das Journal kein festes Wortlimit vorgibt).' })),
        button('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      el('div', { style: 'padding:14px 18px;display:flex;flex-direction:column;gap:12px' },
        el('div', { class: 'ws-grid2' },
          el('label', { class: 'ws-field' }, `Gesamtlimit (aktuell: ${wordsNow} Wörter)`, totalInput),
          el('label', { class: 'ws-field' }, `Abstract-Limit (aktuell: ${absNow} Wörter)`, absInput)
        ),
        el('div', { class: 'actions' },
          button('Budget speichern', () => {
            const tVal = Number(totalInput.value);
            const aVal = Number(absInput.value);
            saveBudget({ totalMax: tVal > 0 ? tVal : null, abstractMax: aVal > 0 ? aVal : null });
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

    const searchInput = el('input', { type: 'search', placeholder: '29 offizielle Profile filtern (PLOS, IEEE, Elsevier, Nature, ACL, ICML, UAI, PVLDB …)' });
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

      // Live verification box for official publisher website (zero hallucination!)
      let verifiedGuidelineText = '';
      let verifiedGuidelineUrl = '';
      const liveBox = el('div', { class: 'ws-gl-live-box' });
      const liveStatus = el('div', { class: 'muted', text: 'Richtlinien können direkt live von der offiziellen Verlags-Website abgerufen und geprüft werden.' });
      const aiCheckResults = el('div', { class: 'ws-gl-ai-results' });
      const manualPasteWrap = el('details', { class: 'ws-gl-manual-paste' },
        el('summary', { text: 'Oder Richtlinientext / PDF manuell einfügen (falls Verlag automatischen Abruf blockiert)' })
      );
      const manualTextArea = el('textarea', {
        rows: 4,
        placeholder: 'Offiziellen Richtlinientext von der Verlagsseite hier einfügen …',
      });
      const manualUseBtn = button('Eingefügten Text als verifiziert übernehmen', () => {
        const txt = manualTextArea.value.trim();
        if (txt.length < 80) {
          liveStatus.textContent = 'Bitte mindestens einen Absatz der offiziellen Autorenrichtlinien einfügen.';
          return;
        }
        verifiedGuidelineText = txt;
        verifiedGuidelineUrl = prof.sources?.[0]?.url || 'Manuell hochgeladen';
        aiAuditBtn.disabled = false;
        liveStatus.innerHTML = '';
        liveStatus.append(el('span', { class: 'ws-gl-verified-badge', text: '✓ Manuell verifizierte Richtlinien geladen' }), ` (${txt.length} Zeichen)`);
      });
      manualPasteWrap.append(manualTextArea, el('div', { class: 'tools', style: 'margin-top:6px' }, manualUseBtn));

      const aiAuditBtn = button('KI-Abgleich gegen verifizierte Richtlinien', async () => {
        if (!verifiedGuidelineText) {
          liveStatus.textContent = 'Bitte zuerst die offizielle Website live abrufen oder den Richtlinientext einfügen.';
          return;
        }
        aiAuditBtn.disabled = true;
        aiAuditBtn.textContent = 'KI prüft streng nach Richtlinie …';
        aiCheckResults.replaceChildren(el('p', { class: 'muted', text: 'Manuskript wird streng anhand des abgerufenen Richtlinientexts geprüft …' }));
        try {
          const chosenModel = window.manuscriptAiModel?.get?.() || document.getElementById('ai-model')?.value || '';
          const audit = await post('/api/guidelines/ai-verify-check', {
            text: editor.value,
            verifiedText: verifiedGuidelineText,
            sourceUrl: verifiedGuidelineUrl,
            journalName: prof.name,
            model: chosenModel,
          }, 'guidelines-ai-verify');
          const rows = (audit.checks || []).map((c) => {
            const cls = c.status === 'pass' ? 'is-pass' : c.status === 'fail' ? 'is-fail' : 'is-warn';
            const tag = c.status === 'pass' ? 'Erfüllt ✓' : c.status === 'fail' ? 'Abweichung ✕' : 'Prüfen';
            return el('div', { class: `ws-gl-rule ${cls}` },
              el('div', { class: 'ws-gl-rule-main' },
                el('div', { class: 'ws-gl-rule-head' }, el('strong', { text: c.rule }), el('span', { class: 'ws-gl-badge', text: tag })),
                c.quote ? el('div', { class: 'muted', text: `Beleg aus Richtlinie: „${c.quote}“` }) : null,
                el('div', { text: c.finding }),
                c.action ? el('div', { class: 'muted', text: `Empfehlung: ${c.action}` }) : null
              )
            );
          });
          aiCheckResults.replaceChildren(
            el('p', { style: 'margin:6px 0;font-weight:500', text: audit.summary || 'Abgleich abgeschlossen.' }),
            ...rows
          );
        } catch (err) {
          aiCheckResults.replaceChildren(el('p', { class: 'ws-state-err', text: err.message }));
        } finally {
          aiAuditBtn.disabled = false;
          aiAuditBtn.textContent = 'KI-Abgleich gegen verifizierte Richtlinien';
        }
      }, { class: 'primary ws-btn-sm', disabled: true });

      const primaryUrl = prof.sources?.[0]?.url || '';
      const verifyBtn = button('Offizielle Richtlinien live abrufen', async () => {
        if (!primaryUrl) {
          liveStatus.textContent = 'Für dieses Profil ist keine offizielle URL hinterlegt.';
          return;
        }
        verifyBtn.disabled = true;
        verifyBtn.textContent = 'Rufe Verlags-Website ab …';
        liveStatus.textContent = `Verbinde mit ${primaryUrl} …`;
        try {
          const res = await post('/api/guidelines/verify-live', { url: primaryUrl, journalName: prof.name }, 'guidelines-verify-live');
          liveStatus.replaceChildren();
          if (res.verified && res.fullText) {
            verifiedGuidelineText = res.fullText;
            verifiedGuidelineUrl = res.finalUrl || res.url;
            aiAuditBtn.disabled = false;
            const stamp = new Date(res.fetchedAt).toLocaleString('de-DE');
            liveStatus.append(
              el('span', { class: 'ws-gl-verified-badge', text: '✓ Live verifiziert' }),
              ` · ${res.pageTitle || prof.name} (${res.charCount} Zeichen, Stand ${stamp}) · `,
              el('a', { href: verifiedGuidelineUrl, target: '_blank', rel: 'noopener noreferrer', text: 'Quelle öffnen ↗' })
            );
          } else {
            verifiedGuidelineText = '';
            aiAuditBtn.disabled = true;
            manualPasteWrap.open = true;
            liveStatus.append(
              el('span', { class: 'ws-gl-unverified-badge', text: '⚠ Manueller Abruf erforderlich' }),
              ' ',
              res.reason || 'Die Verlagsseite konnte nicht automatisch gelesen werden.'
            );
          }
        } catch (err) {
          liveStatus.textContent = err.message || 'Live-Abruf fehlgeschlagen.';
        } finally {
          verifyBtn.disabled = false;
          verifyBtn.textContent = 'Offizielle Richtlinien live abrufen';
        }
      }, { class: 'ws-btn-sm' });

      liveBox.append(
        el('div', { class: 'tools' }, verifyBtn, aiAuditBtn),
        liveStatus,
        manualPasteWrap,
        aiCheckResults
      );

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
        el('div', { class: 'ws-gl-block-label', text: 'Offizielle Originalquellen & Live-Verifizierung:' }),
        linksWrap,
        liveBox,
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

    const siAuditBox = el('div', { class: 'si-audit-box', hidden: true });

    const runSiConsistencyCheck = async () => {
      siAuditBox.hidden = false;
      siAuditBox.replaceChildren(el('p', { class: 'muted', text: 'Prüfe SI-Konsistenz gegen das Hauptmanuskript (Duplikate, S-Verweise, Klarheit) …' }));
      const mainTex = String(editor?.value || '');
      const siTex = String(area.value || '');
      const siLabels = extractSiLabelsLocal(siTex);
      const findings = [];
      for (const lbl of siLabels) {
        const refPat = new RegExp(`\\\\(?:eq|auto|page|[cC])?ref\\*?\\{${lbl.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`);
        if (!refPat.test(mainTex) && !mainTex.includes(lbl.display)) {
          findings.push({ kind: 'warn', text: `${lbl.display} (${lbl.id}) ist im SI angelegt, wird aber im Hauptmanuskript noch nicht zitiert.` });
        }
      }
      const mainSRefs = [...mainTex.matchAll(/(?:Figure|Fig\.|Table|Tab\.|Section|Eq\.)\s*S(\d+)/gi)].map((m) => m[0]);
      for (const refTxt of new Set(mainSRefs)) {
        const num = refTxt.match(/S(\d+)/i)?.[1];
        if (num && !siLabels.some((l) => l.display.endsWith(`S${num}`))) {
          findings.push({ kind: 'err', text: `Das Hauptmanuskript verweist auf „${refTxt}“, im SI wurde dafür aber kein passendes Element gefunden.` });
        }
      }
      const mainParas = mainTex.split(/\n\s*\n+/).map((p) => p.replace(/\\[a-zA-Z]+\*?\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim()).filter((p) => p.length > 90);
      const siParas = siTex.split(/\n\s*\n+/).map((p) => p.replace(/\\[a-zA-Z]+\*?\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim()).filter((p) => p.length > 90);
      for (const sp of siParas) {
        if (mainParas.some((mp) => mp.includes(sp.slice(0, 80)) || sp.includes(mp.slice(0, 80)))) {
          findings.push({ kind: 'warn', text: `Mögliches Text-Duplikat zum Hauptmanuskript entdeckt: „${sp.slice(0, 90)} …“` });
        }
      }

      const nodes = [];
      if (!findings.length) {
        nodes.push(el('p', { class: 'ws-state-ok', text: 'Lokale SI-Prüfung: Alle S-Verweise sind konsistent und es wurden keine Text-Duplikate zum Hauptmanuskript gefunden.' }));
      } else {
        for (const f of findings) {
          nodes.push(el('div', { class: f.kind === 'err' ? 'ws-state-err' : 'ws-state-warn', style: 'margin:4px 0;font-size:12.5px', text: f.text }));
        }
      }
      if (window.manuscriptAiModel?.hasReady?.()) {
        try {
          const aiRes = await post('/authoring/ask', {
            question: `Prüfe das folgende Supplementary Information Dokument im Kontext des Hauptmanuskripts auf (1) doppelte Inhalte, (2) fehlende oder unklare Querverweise (Fig. S / Tab. S / Eq. S) und (3) Klarheit & Vollständigkeit. Antworte kompakt als Aufzählung auf Deutsch.\n\n=== SUPPLEMENTARY INFORMATION ===\n${siTex.slice(0, 6000)}`,
            sourceText: mainTex.slice(0, 8000),
            model: window.manuscriptAiModel?.get?.() || '',
          }, 'si-ai-check');
          const txt = String(aiRes?.answer || aiRes?.text || '').trim();
          if (txt) {
            nodes.push(el('div', { class: 'ws-qa-card', style: 'margin-top:8px' },
              el('strong', { text: 'KI-Prüfung (mit Kontext des Hauptmanuskripts)' }),
              el('p', { style: 'white-space:pre-wrap;margin-top:4px', text: txt })
            ));
          }
        } catch {}
      }
      siAuditBox.replaceChildren(
        el('div', { class: 'ws-snap-diff-head', style: 'margin-bottom:4px' },
          el('strong', { text: 'SI-Konsistenzprüfung' }),
          button('Ausblenden', () => { siAuditBox.hidden = true; }, { class: 'quiet ws-btn-sm' })
        ),
        ...nodes
      );
    };

    const head = el('header', { class: 'si-ws-header' },
      el('div', { class: 'si-ws-title-group' },
        button('← Zurück zum Hauptmanuskript', () => setSiMode(false), { class: 'ws-btn-sm primary' }),
        el('h2', { text: 'Supplementary Information (SI) · supplementary.tex' }),
        journalNote
      ),
      el('div', { class: 'si-ws-actions' },
        button('+ SI-Abschnitt', () => insertSnippet('\\section{Additional Analysis}\n\\label{sec:s-analysis}\nErgänzende Auswertung und Sensitivitätsanalyse.'), { class: 'ws-btn-sm' }),
        button('+ Fig. S', () => insertSnippet('\\begin{figure}[h]\n\\centering\n% \\includegraphics[width=0.85\\linewidth]{fig_s1.pdf}\n\\caption{Supplementary sensitivity comparison.}\n\\label{fig:s-extra}\n\\end{figure}'), { class: 'ws-btn-sm' }),
        button('+ Tab. S', () => insertSnippet('\\begin{table}[h]\n\\centering\n\\caption{Supplementary dataset parameters.}\n\\label{tab:s-params}\n\\begin{tabular}{ll}\n\\toprule\nParameter & Value \\\\\n\\midrule\nSample size & 120 \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}'), { class: 'ws-btn-sm' }),
        button('+ Gl. S', () => insertSnippet('\\begin{equation}\n\\label{eq:s-model}\n\\eta_{\\mathrm{sys}} = \\frac{E_{\\mathrm{out}}}{E_{\\mathrm{in}}}\n\\end{equation}'), { class: 'ws-btn-sm' }),
        button('SI prüfen', runSiConsistencyCheck, { class: 'ws-btn-sm', title: 'Prüft Duplikate, S-Verweise und Klarheit im Kontext des Hauptmanuskripts' }),
        button('SI speichern', saveSi, { class: 'primary ws-btn-sm' })
      )
    );

    const split = el('div', { class: 'si-ws-split' },
      el('div', { class: 'si-ws-col si-ws-editor-col' },
        el('div', { class: 'si-col-bar' }, el('strong', { text: 'SI-Quelltext (supplementary.tex)' }), status),
        area
      ),
      el('div', { class: 'si-ws-col si-ws-preview-col' },
        el('div', { class: 'si-col-bar' }, el('strong', { text: 'Live-Vorschau (automatische S1-Nummerierung)' })),
        siAuditBox,
        previewPane,
        labelsWrap
      )
    );

    siShell.append(head, split);
    main.append(siShell);

    let lastLoadedProject = '';
    siShell._load = async () => {
      try {
        const curProj = projectScopeKey();
        const data = await get('/api/project/si');
        if (!siLoaded || lastLoadedProject !== curProj || !area.value.trim()) {
          area.value = data.text || '';
          siLoaded = true;
          lastLoadedProject = curProj;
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
        } else {
          journalNote.textContent = 'S1-Nummerierung aktiv · Neutral';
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
    document.body.classList.toggle('mode-si', on);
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
          el('h2', { text: 'KI-Herkunftsprüfung' }),
          el('p', { class: 'muted', text: 'Trennt sprachliche Glättung von KI-generierter Argumentationsstruktur — mit Diskurs-Gliederung und absatzgenauer Hervorhebung.' })
        ),
        button('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      el('div', { class: 'ws-gl-toolbar' },
        fmtSel,
        fprSel,
        el('label', { class: 'wfr-inline-chk' }, privacyChk, ' Text nicht speichern'),
        button('Neu analysieren', runScan, { class: 'primary ws-btn-sm' }),
        button('KI-Endpunkt verwalten', () => { dlg.close(); openConnectionsHub?.('ai'); }, { class: 'ws-btn-sm' })
      ),
      body
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    runScan();
  }

  // ---- 6. Complete Journal-Specific Submission Kit + Suggested Reviewers + AI Generators + Unified Export/Cloud ----
  async function openSubmissionKitModal(initialProfileId = activeProfileId) {
    document.getElementById('ws-subkit-modal')?.remove();
    const dlg = el('dialog', { id: 'ws-subkit-modal', class: 'ws-modal ws-subkit-modal' });
    const cat = await ensureCatalog();
    const profiles = cat.profiles || [];
    const profileSel = el('select', {}, ...profiles.map((p) => el('option', { value: p.id, text: `${p.name} (${p.publisher})`, selected: p.id === initialProfileId })));
    const tabsBar = el('div', { class: 'ws-pf-tabs' });
    const body = el('div', { class: 'ws-qa-body' });

    const stripLatexUi = (raw = '') => String(raw || '')
      .replace(/\bnullnull\b/gi, '')
      .replace(/^(?:null|undefined)$/i, '')
      .replace(/\\(?:title|textbf|textit|emph|texttt|textrm)\{([^{}]*)\}/g, '$1')
      .replace(/\\(?:begin|end)\{[^{}]*\}/g, '')
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    let curTab = 'overview';
    let kitData = null;
    let suggestedReviewers = [];
    let reviewerSearchInfo = '';
    let editedHighlights = null;
    let aiTitles = [];
    let aiKeywords = [];
    let editedTitlePage = null;
    let editedAbstract = null;
    let editedCoverLetter = null;
    let editedDoi = null;
    let editedFundingData = null;
    let editedCredit = null;
    let editedAiDecl = null;
    let aiToolsVal = '';
    const variationCounts = { title: 0, abstract: 0, highlights: 0, seo_keywords: 0, cover_letter: 0 };

    const getCentralModel = () => window.manuscriptAiModel?.get?.() || '';

    const runSubAi = async (kind, btnEl, busyLabel, { another = false, previous = [] } = {}) => {
      const orig = btnEl.textContent;
      btnEl.disabled = true;
      btnEl.textContent = busyLabel || 'KI generiert …';
      if (another) variationCounts[kind] = (variationCounts[kind] || 0) + 1;
      try {
        const res = await post('/api/submission/generate-ai', {
          kind,
          text: editor.value,
          profileId: profileSel.value,
          model: getCentralModel(),
          variation: another ? variationCounts[kind] : 0,
          previous: Array.isArray(previous) ? previous : [previous].filter(Boolean),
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

    const currentOverrides = () => ({
      ...(editedTitlePage !== null ? { titlePage: editedTitlePage } : {}),
      ...(editedAbstract !== null ? { abstract: editedAbstract } : {}),
      ...(editedCoverLetter !== null ? { coverLetter: editedCoverLetter } : {}),
      ...(editedDoi !== null ? { declarationOfInterests: editedDoi } : {}),
      ...(editedFundingData !== null ? { fundingDataStatement: editedFundingData } : {}),
      ...(editedCredit !== null ? { creditStatement: editedCredit } : {}),
      ...(editedAiDecl !== null ? { aiDeclarationStatement: editedAiDecl } : {}),
    });

    const loadKit = async () => {
      body.replaceChildren(el('p', { class: 'muted', text: 'Erstelle journalspezifisches Einreichungspaket …' }));
      const res = await post('/api/submission/kit', {
        profileId: profileSel.value,
        text: editor.value,
        aiTools: aiToolsVal.trim(),
        suggestedReviewers,
        highlights: editedHighlights,
        overrides: currentOverrides(),
      }, 'build-subkit');
      kitData = res.kit;
      paint();
    };

    const copyText = async (txt, label) => {
      try { await navigator.clipboard.writeText(txt); hint(`${label} kopiert.`); } catch { hint('Kopieren im Browser blockiert.'); }
    };

    const downloadSingleTxt = (filename, content) => {
      const blob = new Blob([String(content || '')], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    };

    const downloadZip = async () => {
      try {
        const resp = await fetch('/api/submission/kit-zip', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profileId: profileSel.value,
            text: editor.value,
            aiTools: aiToolsVal.trim(),
            suggestedReviewers,
            highlights: editedHighlights,
            overrides: currentOverrides(),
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

    const openExportDestinationDialog = async () => {
      document.getElementById('ws-subkit-export-dlg')?.remove();
      const expDlg = el('dialog', { id: 'ws-subkit-export-dlg', class: 'ws-modal', style: 'max-width:560px' });
      let cloud = {};
      let ghStatus = {};
      let zenStatus = {};
      try {
        const [cRes, gRes, zRes] = await Promise.all([
          fetch('/services/cloud').then((r) => r.json()).catch(() => ({})),
          fetch('/github/status').then((r) => r.json()).catch(() => ({})),
          fetch('/api/zenodo/status').then((r) => r.json()).catch(() => ({})),
        ]);
        cloud = cRes || {};
        ghStatus = gRes || {};
        zenStatus = zRes || {};
      } catch {}

      const destRow = (title, desc, statusText, actionLabel, onClick, isPrimary = false) =>
        el('div', { class: 'ws-pf-item' },
          el('div', {},
            el('strong', { text: title }),
            el('div', { class: 'muted', style: 'font-size:12px', text: desc }),
            statusText ? el('div', { style: 'font-size:11.5px;color:#195e54;margin-top:2px', text: statusText }) : null
          ),
          button(actionLabel, () => { expDlg.close(); onClick(); }, { class: isPrimary ? 'primary ws-btn-sm' : 'ws-btn-sm' })
        );

      const openCloud = (provider) => {
        dlg.close();
        if (typeof openConnectionsHub === 'function') openConnectionsHub('cloud');
        else window.manuscriptOpenConnections?.('cloud', provider);
      };

      expDlg.append(
        el('div', { class: 'ws-modal-head' },
          el('div', {},
            el('h2', { text: 'Exportieren & In Cloud speichern' }),
            el('p', { class: 'muted', text: 'Wähle das Ziel für dein vollständiges Einreichungspaket.' })
          ),
          button('Schließen', () => expDlg.close(), { class: 'quiet' })
        ),
        el('div', { style: 'padding:14px 18px;display:flex;flex-direction:column;gap:8px' },
          destRow('Lokal als ZIP herunterladen', 'Alle 5 Einzelerklärungen, Titelseite, Abstract, Highlights, Gutachter-Liste & Manuskript.', 'Sofort verfügbar', 'ZIP laden', downloadZip, true),
          destRow('GitHub Repository', 'Manuskript & Einreichungsstand direkt in ein GitHub-Repository pushen.', ghStatus.connected ? `Verbunden${ghStatus.user?.login ? ` (@${ghStatus.user.login})` : ''}` : 'Noch nicht verbunden', ghStatus.connected ? 'Auf GitHub pushen' : 'Verbinden', () => { dlg.close(); if (ghStatus.connected) window.manuscriptOpenGitHubPush?.(); else window.manuscriptOpenConnections?.('github'); }),
          destRow('Zenodo (DOI-Archivierung)', 'Versionierte Archivierung mit zitierfähiger DOI (Produktiv oder Sandbox).', zenStatus.connected ? `Verbunden (${zenStatus.sandbox ? 'Sandbox' : 'Live'})` : 'Noch nicht verbunden', zenStatus.connected ? 'Auf Zenodo sichern' : 'Verbinden', () => { dlg.close(); if (zenStatus.connected) window.manuscriptOpenZenodoPush?.(); else window.manuscriptOpenConnections?.('zenodo'); }),
          destRow('Google Drive', 'Einreichungspaket im verknüpften Google-Drive-Ordner ablegen.', cloud.googleDrive?.connected || cloud.provider === 'google-drive' ? 'Verbunden' : 'In Verbindungen einrichten', 'Google Drive', () => openCloud('google-drive')),
          destRow('OneDrive', 'Einreichungspaket im verknüpften OneDrive-Ordner ablegen.', cloud.oneDrive?.connected || cloud.provider === 'onedrive' ? 'Verbunden' : 'In Verbindungen einrichten', 'OneDrive', () => openCloud('onedrive')),
          destRow('Dropbox', 'Einreichungspaket im verknüpften Dropbox-Ordner ablegen.', cloud.dropbox?.connected || cloud.provider === 'dropbox' ? 'Verbunden' : 'In Verbindungen einrichten', 'Dropbox', () => openCloud('dropbox'))
        )
      );
      expDlg.addEventListener('close', () => expDlg.remove());
      document.body.append(expDlg);
      expDlg.showModal();
    };

    const paint = () => {
      const tabs = [
        ['overview', 'Übersicht & Checkliste'],
        ['title', 'Titel & Titelseite'],
        ['abstract', 'Abstract, Highlights & Keywords'],
        ['letters', 'Cover Letter & 4 Einzelerklärungen'],
        ['figures', `Abbildungen (${kitData?.figurePackage?.count || 0}) & SI`],
        ['reviewers', `Gutachter-Vorschläge (${suggestedReviewers.length})`],
      ];
      tabsBar.replaceChildren(...tabs.map(([id, label]) => button(label, () => { curTab = id; paint(); }, { class: curTab === id ? 'is-active' : '' })));
      body.innerHTML = '';
      if (!kitData) return;

      if (curTab === 'overview') {
        appendSafe(body,
          el('p', { class: 'muted', text: `Zielprofil: ${kitData.profile.name} · SI-Modus: ${kitData.siPackage.modeLabel} · Aktives KI-Modell: ${window.manuscriptAiModel?.getLabel?.() || 'Standard'}` }),
          kitData.isSplitTemplate
            ? el('div', { style: 'background:#f4f8f7;border:1px solid #195e54;border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:12.5px;color:#14332f', text: 'Getrennter Ersteinreichungs-Export aktiv: Im ZIP-Export werden automatisch eine separate Titelseite (title_page.tex) und ein anonymisiertes Hauptmanuskript mit durchgehenden Zeilennummern (manuscript_anonymized_linenumbers.tex) erzeugt.' })
            : null,
          ...kitData.checklist.map((c) =>
            el('div', { class: `ws-pf-item ${c.ready ? '' : 'ws-pf-warn'}` },
              el('span', {}, el('strong', { text: c.item }), c.required ? ' (Pflicht)' : ' (Optional)'),
              el('span', { class: c.ready ? 'ws-state-ok' : 'ws-state-warn', text: c.ready ? '✓ Bereit' : 'Prüfen' })
            )
          )
        );
      } else if (curTab === 'title') {
        const tpArea = el('textarea', { rows: 10, style: 'width:100%', value: editedTitlePage !== null ? editedTitlePage : kitData.titlePageText });
        tpArea.addEventListener('input', () => { editedTitlePage = tpArea.value; });

        const fetchTitles = async (btnEl, another = false) => {
          const res = await runSubAi('title', btnEl, another ? 'Generiere neue Vorschläge …' : 'Generiere Titel-Vorschläge …', { another, previous: aiTitles });
          if (!res) return;
          const rawList = Array.isArray(res.items) && res.items.length
            ? res.items
            : String(res.text || '').split(/\r?\n/).map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim()).filter((s) => s.length > 8);
          aiTitles = rawList.map(stripLatexUi).filter(Boolean);
          paint();
        };
        const genTitleBtn = button('KI-Titelvorschläge', () => fetchTitles(genTitleBtn, false), { class: 'primary ws-btn-sm' });
        const anotherTitleBtn = button('Anderer Vorschlag', () => fetchTitles(anotherTitleBtn, true), { class: 'ws-btn-sm' });

        const titleCards = aiTitles.length
          ? el('div', { class: 'ws-qa-section' },
              el('div', { class: 'ws-snap-diff-head' },
                el('h4', { text: 'KI-Titelvorschläge' }),
                anotherTitleBtn
              ),
              ...aiTitles.map((t) =>
                el('div', { class: 'ws-pf-item' },
                  el('span', { text: t }),
                  el('div', { class: 'tools' },
                    button('Kopieren', () => copyText(t, 'Titel'), { class: 'ws-btn-sm' }),
                    button('Titel übernehmen', () => {
                      const cleanT = stripLatexUi(t);
                      const next = /\\title\{[\s\S]*?\}/.test(editor.value)
                        ? editor.value.replace(/\\title\{[\s\S]*?\}/, `\\title{${cleanT}}`)
                        : `\\title{${cleanT}}\n` + editor.value;
                      editor.value = next;
                      editor.dispatchEvent(new Event('input', { bubbles: true }));
                      editedTitlePage = null;
                      hint('Titel im Manuskript aktualisiert.');
                      loadKit();
                    }, { class: 'primary ws-btn-sm' })
                  )
                )
              )
            )
          : null;

        appendSafe(body,
          el('div', { class: 'ws-snap-diff-head' },
            el('h4', { text: 'Titel & Separate Titelseite' }),
            el('div', { class: 'tools' },
              genTitleBtn,
              anotherTitleBtn,
              button('Kopieren', () => copyText(tpArea.value, 'Titelseite'), { class: 'ws-btn-sm' }),
              button('.txt laden', () => downloadSingleTxt('01_Title_Page.txt', tpArea.value), { class: 'ws-btn-sm' })
            )
          ),
          titleCards,
          tpArea
        );
      } else if (curTab === 'abstract') {
        const absVal = editedAbstract !== null ? editedAbstract : kitData.separateAbstract;
        const absArea = el('textarea', { rows: 7, style: 'width:100%', value: absVal });
        absArea.addEventListener('input', () => { editedAbstract = absArea.value; });
        const curAbsWords = absArea.value.trim().split(/\s+/).filter(Boolean).length;
        const hasAbsLimit = Boolean(kitData.abstractLimit);
        const overAbs = hasAbsLimit && curAbsWords > kitData.abstractLimit;

        const fetchAbstract = async (btnEl, another = false) => {
          const res = await runSubAi('abstract', btnEl, another ? 'Erstelle Alternative …' : 'Erstelle Abstract …', { another, previous: absArea.value });
          if (!res) return;
          const txt = stripLatexUi(res.text || '');
          if (txt) {
            editedAbstract = txt;
            paint();
            hint(another ? 'Alternativer Abstract erstellt.' : 'KI-Abstract erstellt.');
          }
        };
        const genAbsBtn = button('KI-Abstract erstellen', () => fetchAbstract(genAbsBtn, false), { class: 'primary ws-btn-sm' });
        const anotherAbsBtn = button('Anderer Vorschlag', () => fetchAbstract(anotherAbsBtn, true), { class: 'ws-btn-sm' });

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

        const fetchHighlights = async (btnEl, another = false) => {
          const prevHl = (editedHighlights || (kitData.highlights || []).map((h) => h.text)).filter(Boolean);
          const res = await runSubAi('highlights', btnEl, another ? 'Neue Highlights …' : 'Generiere Highlights …', { another, previous: prevHl });
          if (!res) return;
          const list = (Array.isArray(res.items) && res.items.length
            ? res.items
            : String(res.text || '').split(/\r?\n/).map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim()).filter((s) => s.length > 10)
          ).map(stripLatexUi).filter(Boolean);
          if (list.length) {
            editedHighlights = list.slice(0, 5);
            kitData.highlights = editedHighlights.map((t) => ({ text: t, length: t.length, withinLimit: t.length <= 85 }));
            paint();
            hint(`${editedHighlights.length} Highlights generiert.`);
          }
        };
        const genHlBtn = button('KI-Highlights (3–5 Punkte ≤ 85 Z.)', () => fetchHighlights(genHlBtn, false), { class: 'primary ws-btn-sm' });
        const anotherHlBtn = button('Anderer Vorschlag', () => fetchHighlights(anotherHlBtn, true), { class: 'ws-btn-sm' });

        const fetchKeywords = async (btnEl, another = false) => {
          const res = await runSubAi('seo_keywords', btnEl, another ? 'Neue Keywords …' : 'Generiere Keywords …', { another, previous: aiKeywords });
          if (!res) return;
          const list = (Array.isArray(res.items) && res.items.length
            ? res.items
            : String(res.text || '').split(/[\n,;]+/).map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim()).filter(Boolean)
          ).map(stripLatexUi).filter(Boolean);
          aiKeywords = list;
          paint();
        };
        const genKwBtn = button('KI-Keywords generieren', () => fetchKeywords(genKwBtn, false), { class: 'primary ws-btn-sm' });
        const anotherKwBtn = button('Anderer Vorschlag', () => fetchKeywords(anotherKwBtn, true), { class: 'ws-btn-sm' });

        body.append(
          el('div', { class: 'ws-snap-diff-head' },
            el('h4', { text: hasAbsLimit ? `Separater Abstract (${curAbsWords} / ${kitData.abstractLimit} Wörter)` : `Separater Abstract (${curAbsWords} Wörter)` }),
            el('div', { class: 'tools' }, genAbsBtn, anotherAbsBtn, applyAbsBtn, button('Kopieren', () => copyText(absArea.value, 'Abstract'), { class: 'ws-btn-sm' }))
          ),
          hasAbsLimit
            ? el('p', { class: overAbs ? 'ws-state-err' : 'ws-state-ok', text: overAbs ? `Achtung: Abstract überschreitet das Limit um ${curAbsWords - kitData.abstractLimit} Wörter.` : 'Abstract liegt im Wortlimit des Journals.' })
            : el('p', { class: 'muted', text: 'Kein festes Abstract-Wortlimit im gewählten Profil hinterlegt.' }),
          absArea,
          el('div', { class: 'ws-snap-diff-head', style: 'margin-top:14px' },
            el('h4', { text: 'Highlights (3–5 Kernaussagen ≤ 85 Zeichen)' }),
            el('div', { class: 'tools' }, genHlBtn, anotherHlBtn, button('Kopieren', () => copyText((editedHighlights || (kitData.highlights || []).map((h) => h.text)).map((x) => `• ${x}`).join('\n'), 'Highlights'), { class: 'ws-btn-sm' }))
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
            el('div', {},
              el('h4', { style: 'margin:0', text: 'Keywords' }),
              el('span', { class: 'muted', style: 'font-size:12px', text: 'SEO-optimiert für Scopus, Web of Science & Google Scholar' })
            ),
            el('div', { class: 'tools' },
              genKwBtn,
              anotherKwBtn,
              aiKeywords.length ? button('Kopieren', () => copyText(aiKeywords.join('; '), 'Keywords'), { class: 'ws-btn-sm' }) : null,
              aiKeywords.length ? button('Ins Manuskript einfügen', () => {
                const kwBlock = `\n\\begin{keyword}\n${aiKeywords.join(' \\sep ')}\n\\end{keyword}\n`;
                const idx = editor.value.indexOf('\\end{abstract}');
                editor.value = idx >= 0
                  ? editor.value.slice(0, idx + '\\end{abstract}'.length) + kwBlock + editor.value.slice(idx + '\\end{abstract}'.length)
                  : editor.value + kwBlock;
                editor.dispatchEvent(new Event('input', { bubbles: true }));
                hint('Keywords ins Manuskript eingefügt.');
              }, { class: 'ws-btn-sm' }) : null
            )
          ),
          aiKeywords.length
            ? el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;margin-top:6px' },
                ...aiKeywords.map((kw) => el('span', { style: 'background:#f4f8f7;border:1px solid #195e54;color:#14332f;border-radius:6px;padding:3px 8px;font-size:12px', text: kw }))
              )
            : el('p', { class: 'muted', text: 'Klicke auf „KI-Keywords generieren“, um suchmaschinenoptimierte Fach-Schlagwörter vorzuschlagen.' })
        );
      } else if (curTab === 'letters') {
        // 5 separate standalone cards matching the user's 4 reference PDFs + AI Declaration!
        const makeStatementCard = ({ title, subtitle, value, rows = 6, filename, onInput, extraHeader = [], topNotice = null }) => {
          const area = el('textarea', { rows, style: 'width:100%', value });
          area.addEventListener('input', () => onInput(area.value));
          return el('div', { class: 'ws-qa-card', style: 'display:flex;flex-direction:column;gap:8px;margin-bottom:12px' },
            el('div', { class: 'ws-snap-diff-head' },
              el('div', {},
                el('h4', { style: 'margin:0', text: title }),
                subtitle ? el('div', { class: 'muted', style: 'font-size:12px', text: subtitle }) : null
              ),
              el('div', { class: 'tools' },
                ...extraHeader,
                button('Kopieren', () => copyText(area.value, title), { class: 'ws-btn-sm' }),
                button('.txt laden', () => downloadSingleTxt(filename, area.value), { class: 'ws-btn-sm' })
              )
            ),
            topNotice,
            area
          );
        };

        const fetchCoverLetter = async (btnEl, another = false) => {
          const curVal = editedCoverLetter !== null ? editedCoverLetter : kitData.coverLetter;
          const res = await runSubAi('cover_letter', btnEl, another ? 'Neuen Entwurf erstellen …' : 'Verfasse Cover Letter …', { another, previous: curVal });
          if (!res) return;
          const txt = String(res.text || '').trim();
          if (txt) {
            editedCoverLetter = txt;
            paint();
            hint(another ? 'Alternativer Cover Letter erstellt.' : 'KI Cover Letter erstellt.');
          }
        };
        const genClBtn = button('KI Cover Letter', () => fetchCoverLetter(genClBtn, false), { class: 'primary ws-btn-sm' });
        const anotherClBtn = button('Anderer Vorschlag', () => fetchCoverLetter(anotherClBtn, true), { class: 'ws-btn-sm' });

        // AI tools input placed inside the AI Declaration card with clear explanation
        const aiToolsField = el('input', {
          type: 'text',
          value: aiToolsVal,
          placeholder: 'z. B. ChatGPT / Claude / DeepL (leer lassen = Keine KI genutzt)',
          style: 'flex:1;min-width:220px',
        });
        const updateAiToolsBtn = button('Erklärung aktualisieren', () => {
          aiToolsVal = aiToolsField.value.trim();
          editedAiDecl = null;
          loadKit();
        }, { class: 'ws-btn-sm' });

        const aiToolsBar = el('div', { style: 'background:#f7faf9;border:1px solid #d5e2df;border-radius:6px;padding:8px 10px;display:flex;flex-direction:column;gap:6px' },
          el('div', { class: 'muted', style: 'font-size:12px', text: 'Gib hier optional an, welche KI-Werkzeuge beim sprachlichen Überarbeiten eingesetzt wurden — daraus wird automatisch die verlagsgerechte AI Declaration erzeugt. Bleibt das Feld leer, wird bestätigt, dass keine generative KI verwendet wurde.' }),
          el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, aiToolsField, updateAiToolsBtn)
        );

        body.append(
          makeStatementCard({
            title: '1. Cover Letter (Anschreiben an Editor-in-Chief)',
            subtitle: 'Formelles Anschreiben nach Verlagsstandard (ohne automatisch eingefügte Gutachter-Liste).',
            value: editedCoverLetter !== null ? editedCoverLetter : kitData.coverLetter,
            rows: 11,
            filename: '02_Cover_Letter.txt',
            onInput: (v) => { editedCoverLetter = v; },
            extraHeader: [genClBtn, anotherClBtn],
          }),
          makeStatementCard({
            title: '2. Declaration of Interests',
            subtitle: 'Eigenständige Erklärung zu möglichen Interessenkonflikten (COI).',
            value: editedDoi !== null ? editedDoi : kitData.declarationOfInterests,
            rows: 5,
            filename: '05_Declaration_of_Interests.txt',
            onInput: (v) => { editedDoi = v; },
          }),
          makeStatementCard({
            title: '3. Funding and Data Availability Statement',
            subtitle: 'Eigenständige Erklärung zu Fördermitteln, Forschungsdaten und Code-Verfügbarkeit.',
            value: editedFundingData !== null ? editedFundingData : kitData.fundingDataStatement,
            rows: 7,
            filename: '06_Funding_and_Data_Availability.txt',
            onInput: (v) => { editedFundingData = v; },
          }),
          makeStatementCard({
            title: '4. CRediT Author Statement',
            subtitle: 'Eigenständige Rollenverteilung aller beteiligten Autorinnen und Autoren.',
            value: editedCredit !== null ? editedCredit : kitData.creditStatement,
            rows: 6,
            filename: '07_CRediT_Author_Statement.txt',
            onInput: (v) => { editedCredit = v; },
          }),
          makeStatementCard({
            title: '5. AI Declaration Statement',
            subtitle: `Offizielle Offenlegung nach Vorgabe von ${kitData.profile.publisher}.`,
            value: editedAiDecl !== null ? editedAiDecl : (kitData.aiDeclarationStatement || kitData.aiDeclarationLatex),
            rows: 5,
            filename: '08_AI_Declaration_Statement.txt',
            onInput: (v) => { editedAiDecl = v; },
            topNotice: aiToolsBar,
          })
        );
      } else if (curTab === 'figures') {
        body.append(
          el('div', { class: 'ws-pf-item' }, el('strong', { text: 'Abbildungs-Vorgabe:' }), el('span', { text: kitData.figurePackage.recommendedFormat })),
          el('div', { class: 'ws-pf-item' }, el('strong', { text: 'SI-Exportmodus:' }), el('span', { text: `${kitData.siPackage.modeLabel} (${kitData.siPackage.hasSi ? 'SI vorhanden' : 'noch kein SI angelegt'})` })),
          button('SI-Bereich öffnen', () => { dlg.close(); window.manuscriptSetSiMode?.(true); }, { class: 'ws-btn-sm' }),
          ...(kitData.figurePackage.items.length
            ? kitData.figurePackage.items.map((f) => el('div', { class: 'ws-qa-card' }, el('strong', { text: `Abbildung ${f.index} · ${f.file}` }), el('p', { class: 'muted', text: f.caption || '(keine Beschriftung)' })))
            : [el('p', { class: 'muted', text: 'Keine Abbildungen im Manuskript erkannt.' })])
        );
      } else if (curTab === 'reviewers') {
        const revBox = el('div', { class: 'ws-qa-deep-out' });
        const searchBtn = button('Unabhängige Gutachter suchen', async () => {
          searchBtn.disabled = true;
          revBox.replaceChildren(el('p', { class: 'muted', text: 'Suche fachlich passende Forschende über OpenAlex und filtere Manuskript-Autoren & Koautoren heraus …' }));
          try {
            const res = await post('/api/submission/reviewers', { text: editor.value }, 'find-reviewers');
            suggestedReviewers = res.reviewers || [];
            reviewerSearchInfo = res.reviewers?.length
              ? `${res.reviewers.length} unabhängige Gutachter gefunden (Suchbegriffe: „${res.query}“, ${res.excludedConflicts || 0} mögliche Konflikte gefiltert).`
              : `Keine passenden Einträge für „${res.query || 'Manuskript'}“ gefunden. Prüfe Titel und Keywords im Manuskript.`;
            paint();
          } catch (err) {
            revBox.replaceChildren(el('p', { class: 'ws-state-err', text: err.message }));
          } finally { searchBtn.disabled = false; }
        }, { class: 'primary ws-btn-sm' });

        const copyAllReviewersBtn = suggestedReviewers.length
          ? button('Liste kopieren', () => {
              const txt = suggestedReviewers
                .map((r, i) => `${i + 1}. ${r.name} — ${r.institution}\n   Fachgebiet: ${r.field || '—'}\n   Referenz: ${r.recentWork || '—'} (${r.year || '—'})\n   ORCID: ${r.orcid || '—'}`)
                .join('\n\n');
              copyText(txt, 'Gutachter-Liste');
            }, { class: 'ws-btn-sm' })
          : null;

        appendSafe(body,
          el('p', { class: 'muted', text: 'Sucht fachlich passende Gutachter direkt über OpenAlex und schließt Manuskript-Autoren sowie deren Koautoren automatisch aus. Die Ergebnisse werden ausschließlich hier angezeigt und nicht automatisch in den Cover Letter eingefügt.' }),
          el('div', { class: 'tools' }, searchBtn, copyAllReviewersBtn),
          reviewerSearchInfo ? el('p', { class: suggestedReviewers.length ? 'ws-state-ok' : 'ws-state-warn', style: 'font-size:12.5px;margin-top:6px', text: reviewerSearchInfo }) : null,
          revBox
        );
        if (suggestedReviewers.length) {
          for (const r of suggestedReviewers) {
            const singleTxt = `${r.name} — ${r.institution}${r.orcid ? ` (${r.orcid})` : ''}\n${r.rationale}`;
            revBox.append(el('div', { class: 'ws-qa-card' },
              el('div', { class: 'ws-snap-diff-head' },
                el('div', {},
                  el('strong', { text: `${r.name} — ${r.institution}` }),
                  r.field ? el('div', { class: 'muted', style: 'font-size:12px', text: `Fachgebiet: ${r.field}` }) : null
                ),
                el('div', { class: 'tools' },
                  el('span', { class: r.conflictStatus === 'clear' ? 'ws-state-ok' : 'ws-state-warn', style: 'font-size:12px', text: r.conflictStatus === 'clear' ? 'Kein Konflikt erkannt' : 'Nachname prüfen' }),
                  button('Kopieren', () => copyText(singleTxt, r.name), { class: 'ws-btn-sm' })
                )
              ),
              el('div', { class: 'muted', style: 'margin-top:4px', text: r.rationale }),
              el('div', { style: 'display:flex;gap:12px;margin-top:4px;font-size:12px' },
                r.orcid ? el('a', { href: r.orcid, target: '_blank', rel: 'noopener noreferrer', text: `ORCID: ${r.orcid}` }) : null,
                r.doi ? el('a', { href: r.doi, target: '_blank', rel: 'noopener noreferrer', text: 'Referenz-Publikation öffnen ↗' }) : null
              )
            ));
          }
        }
      }
    };

    profileSel.addEventListener('change', () => {
      editedTitlePage = null;
      editedCoverLetter = null;
      editedDoi = null;
      editedFundingData = null;
      editedCredit = null;
      editedAiDecl = null;
      loadKit();
    });

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: 'Einreichungspaket (Submission Kit)' }),
          el('p', { class: 'muted', text: 'Titel, Titelseite, Abstract, Highlights, Keywords, Cover Letter, 4 Einzelerklärungen, Abbildungen, SI & unabhängige Gutachter.' })
        ),
        el('div', { class: 'tools' },
          button('Exportieren / In Cloud speichern', openExportDestinationDialog, { class: 'primary ws-btn-sm' }),
          button('Schließen', () => dlg.close(), { class: 'quiet' })
        )
      ),
      el('div', { class: 'ws-gl-toolbar' }, profileSel),
      tabsBar,
      body
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    loadKit();
  }

  // ---- 7. Bundled Abgabe- & Export-Hub (generalized for Papers, Theses, Scripts, Books) ----
  async function openDeliveryExportHub(initialTab = 'export') {
    document.getElementById('ws-delivery-hub')?.remove();
    const dlg = el('dialog', { id: 'ws-delivery-hub', class: 'ws-modal ws-qa-modal', tabindex: '-1' });
    const tabs = [
      { id: 'export', label: 'Exportieren' },
      { id: 'guidelines', label: 'Journal-Richtlinien' },
      { id: 'declaration', label: 'KI-Erklärung' },
      { id: 'package', label: 'Abgabepaket' },
      { id: 'cloud', label: 'Cloud & Archivierung' },
    ];
    let activeTab = initialTab;
    const body = el('div', { class: 'ws-qa-body', style: 'min-height:260px' });
    const tabBar = el('div', { class: 'ws-qa-tabs', role: 'tablist' });

    const renderTab = () => {
      tabBar.replaceChildren(...tabs.map((t) =>
        button(t.label, () => { activeTab = t.id; renderTab(); }, {
          class: activeTab === t.id ? 'primary ws-btn-sm' : 'quiet ws-btn-sm',
          role: 'tab',
          'aria-selected': String(activeTab === t.id),
        })
      ));
      if (activeTab === 'export') {
        body.replaceChildren(
          el('div', { class: 'ws-qa-card' },
            el('strong', { text: 'Dokument exportieren (PDF, LaTeX, Word, ZIP)' }),
            el('p', { class: 'muted', text: 'Erstelle eine saubere Abgabe- oder Druckversion deines aktuellen Dokuments — neutral oder in deiner gewählten Verlagsvorlage.' }),
            el('div', { class: 'tools', style: 'margin-top:10px;flex-wrap:wrap;gap:8px' },
              button('Export-Dialog öffnen (PDF / LaTeX / Word / ZIP)', () => { dlg.close(); ctx.openExportFiles?.(); }, { class: 'primary' }),
              button('Direkt als Word (.docx) herunterladen', () => { dlg.close(); document.getElementById('open-native')?.click(); }),
              button('Supplementary Information (SI) öffnen', () => { dlg.close(); setSiMode(true); })
            )
          )
        );
      } else if (activeTab === 'guidelines') {
        body.replaceChildren(
          el('div', { class: 'ws-qa-card' },
            el('strong', { text: 'Offizielle Journal- & Verlagsrichtlinien (quellenverifiziert)' }),
            el('p', { class: 'muted', text: 'Wähle ein Journal, rufe die offizielle Verlags-Website live ab und lasse dein Manuskript ausschließlich gegen verifizierte Richtlinien prüfen.' }),
            el('div', { class: 'tools', style: 'margin-top:10px' },
              button('Journal-Richtlinien & KI-Abgleich öffnen', () => { dlg.close(); openJournalGuidelinesModal(); }, { class: 'primary' })
            )
          )
        );
      } else if (activeTab === 'declaration') {
        body.replaceChildren(
          el('div', { class: 'ws-qa-card' },
            el('strong', { text: 'Offizielle KI-Nutzungserklärung (AI Declaration Statement)' }),
            el('p', { class: 'muted', text: 'Erstelle mit einem Klick eine transparente Erklärung zur KI-Nutzung nach Vorgaben von Elsevier, Springer, IEEE, Nature, Wiley, Hochschulen u. a.' }),
            el('div', { class: 'tools', style: 'margin-top:10px' },
              button('KI-Erklärung erstellen & einfügen', () => { dlg.close(); openAiDeclarationModal(); }, { class: 'primary' })
            )
          )
        );
      } else if (activeTab === 'package') {
        body.replaceChildren(
          el('div', { class: 'ws-qa-card' },
            el('strong', { text: 'Vollständiges Abgabe- & Einreichungspaket' }),
            el('p', { class: 'muted', text: 'Bündelt Titel, Zusammenfassung, Highlights, Anschreiben/Begleitbrief, Erklärungen, optional SI und fertige Dateien in einem Paket.' }),
            el('div', { class: 'tools', style: 'margin-top:10px;gap:8px;flex-wrap:wrap' },
              button('Abgabepaket zusammenstellen', () => { dlg.close(); openSubmissionKitModal(); }, { class: 'primary' }),
              button('Abschluss-Prüfung in Seitenleiste starten', () => { dlg.close(); window.manuscriptOpenDockedReview?.('manuscript'); })
            )
          )
        );
      } else if (activeTab === 'cloud') {
        body.replaceChildren(
          el('div', { class: 'ws-qa-card' },
            el('strong', { text: 'Cloud-Synchronisation, GitHub & Zenodo (DOI)' }),
            el('p', { class: 'muted', text: 'Sichere dein Projekt in Google Drive, OneDrive, Dropbox oder GitHub — oder archiviere eine zitierfähige Version mit DOI auf Zenodo.' }),
            el('div', { class: 'tools', style: 'margin-top:10px;gap:8px;flex-wrap:wrap' },
              button('Cloud & Google Drive', () => { dlg.close(); ctx.openCloudDialog?.(); }, { class: 'primary' }),
              button('Auf GitHub synchronisieren', () => { dlg.close(); document.getElementById('open-github')?.click(); }),
              button('Auf Zenodo veröffentlichen (DOI)', () => { dlg.close(); ctx.openZenodoDialog?.(); }),
              button('Obsidian Markdown exportieren', () => { dlg.close(); window.manuscriptExportObsidian?.(); })
            )
          )
        );
      }
    };

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: 'Abgabe & Export' }),
          el('p', { class: 'muted', text: 'Alle Werkzeuge für Export, Journal-Richtlinien, KI-Erklärung, Abgabepaket und Cloud-Archivierung an einem Ort.' })
        ),
        button('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      tabBar,
      body
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    try { window.getSelection?.()?.removeAllRanges?.(); } catch {}
    dlg.showModal();
    renderTab();
  }

  // ---- 8. Docked Manuscript Review trigger (replaces old modal Reviewer #2 simulator) ----
  async function openReviewer2SimulatorModal() {
    if (typeof window.manuscriptOpenDockedReview === 'function') {
      window.manuscriptOpenDockedReview('manuscript');
      return;
    }
    hint('Manuskript-Prüfung wird in der rechten Seitenleiste geöffnet.');
  }

  return {
    openJournalGuidelinesModal,
    openSiWorkspaceModal,
    openAiDeclarationModal,
    openIdeaLensModal,
    openSubmissionKitModal,
    openDeliveryExportHub,
    openReviewer2SimulatorModal,
    openWordBudgetModal,
    getActiveProfileId: () => activeProfileId,
  };
}
