// Responsive Mobile Touch Shell (<= 768px)
// Leaves Desktop (>= 960px) completely untouched.
// Provides 4-tab bottom navigation (Schreiben, PDF & Vorschau, Leseliste, KI & Prüfen),
// compact mobile header, and thumb-friendly Bottom Sheets.

export function installMobileTouchShell({ el, button, offlineController, pwaController, openNewProject }) {
  if (typeof window === 'undefined' || !document.body) return null;

  let activeTab = 'write'; // 'write' | 'preview' | 'reading' | 'assist'

  // Compact mobile top bar (only visible <= 768px via CSS)
  const mobileHeader = el('div', { id: 'mobile-top-bar', class: 'mobile-only-bar', role: 'banner' });
  const mobileTitle = el('span', { id: 'mobile-doc-title', class: 'mobile-doc-title', text: '4writing' });
  const mobileSheetBtn = button('Menü', () => openMobileSheet(), {
    class: 'mobile-action-btn',
    'aria-label': 'Projekte, Sync und Export öffnen',
  });
  mobileHeader.append(mobileTitle, mobileSheetBtn);

  // Fixed 4-tab bottom navigation bar (<= 768px only)
  const tabs = [
    { id: 'write', label: 'Schreiben' },
    { id: 'preview', label: 'PDF & Vorschau' },
    { id: 'reading', label: 'Leseliste' },
    { id: 'assist', label: 'KI & Prüfen' },
  ];
  const tabBar = el('nav', {
    id: 'mobile-tab-bar',
    class: 'mobile-tab-bar',
    'aria-label': 'Mobile Hauptnavigation',
  });

  const tabButtons = new Map();

  function applyTab(tabId) {
    activeTab = tabId;
    document.body.dataset.mobileTab = tabId;
    for (const [id, btn] of tabButtons.entries()) {
      btn.setAttribute('aria-current', id === tabId ? 'page' : 'false');
      btn.classList.toggle('is-active', id === tabId);
    }

    // Trigger corresponding existing desktop panels cleanly when switching tabs on mobile
    if (tabId === 'reading') {
      const readBtn = document.querySelector('#ribbon-reading, [data-side-tab="reading"]');
      if (readBtn && document.body.classList.contains('mobile-viewport')) {
        readBtn.click();
      }
    } else if (tabId === 'assist') {
      const aiBtn = document.querySelector('#ribbon-chat, #ribbon-check-all');
      if (aiBtn && document.body.classList.contains('mobile-viewport')) {
        aiBtn.click();
      }
    }
  }

  for (const t of tabs) {
    const btn = el('button', {
      type: 'button',
      class: 'mobile-tab-btn',
      'data-mobile-tab': t.id,
      'aria-current': t.id === activeTab ? 'page' : 'false',
      text: t.label,
    });
    btn.addEventListener('click', () => applyTab(t.id));
    tabButtons.set(t.id, btn);
    tabBar.append(btn);
  }

  document.body.append(mobileHeader, tabBar);

  // Sync active document title into compact mobile bar
  const syncDocTitle = () => {
    const srcTitle = document.querySelector('#filename')?.textContent?.trim();
    if (srcTitle) mobileTitle.textContent = srcTitle;
  };
  syncDocTitle();
  const titleEl = document.querySelector('#filename');
  if (titleEl && typeof MutationObserver !== 'undefined') {
    new MutationObserver(syncDocTitle).observe(titleEl, { childList: true, characterData: true, subtree: true });
  }

  const updateViewportFlag = () => {
    const mobile = window.innerWidth <= 768;
    document.body.classList.toggle('mobile-viewport', mobile);
    if (mobile && !document.body.dataset.mobileTab) {
      applyTab('write');
    }
  };
  updateViewportFlag();
  window.addEventListener('resize', updateViewportFlag);

  function openMobileSheet() {
    const existing = document.getElementById('mobile-bottom-sheet');
    if (existing) existing.remove();
    const sheet = el('dialog', { id: 'mobile-bottom-sheet', class: 'mobile-bottom-sheet', 'aria-label': 'Schnellmenü' });
    const list = el('div', { class: 'mobile-sheet-actions' });

    const addItem = (label, onClick) => {
      list.append(
        button(label, () => {
          sheet.close();
          onClick();
        }, { class: 'mobile-sheet-item' })
      );
    };

    addItem('Neues Projekt (Arbeitsart wählen)', () => {
      if (typeof openNewProject === 'function') openNewProject('new');
      else document.querySelector('#new-project')?.click();
    });
    addItem('Projekte & Dateien wechseln', () => {
      document.body.classList.toggle('mobile-rail-open');
    });
    addItem('Cloud-Sync & Offline-Pins', () => {
      offlineController?.openSyncAndPinsDialog?.();
    });
    addItem('Offline-Paket-Manager', () => {
      offlineController?.openOfflinePackageManager?.();
    });
    addItem('Zur Startseite (/start)', () => {
      window.location.assign('/start');
    });

    if (pwaController) {
      const st = pwaController.getState();
      if (!st.isInstalled && st.canInstall) {
        addItem('Als App installieren (PWA)', () => {
          pwaController.promptInstall();
        });
      }
    }

    sheet.append(
      el('div', { class: 'mobile-sheet-handle', 'aria-hidden': 'true' }),
      el('h2', { text: '4writing · Schnellmenü' }),
      list,
      button('Schließen', () => sheet.close(), { class: 'mobile-sheet-close' })
    );
    sheet.addEventListener('close', () => sheet.remove(), { once: true });
    document.body.append(sheet);
    sheet.showModal();
  }

  return {
    setTab: applyTab,
    openMobileSheet,
  };
}
