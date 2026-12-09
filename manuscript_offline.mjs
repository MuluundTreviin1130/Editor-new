// IndexedDB Offline Store, Selective Mobile Offline Pinning, Persistent Sync Queue,
// Offline Feature Marking, Offline Package Manager, and BYO-Cloud Sync UI.

const DB_NAME = 'fourwriting_offline_v1';
const DB_VERSION = 1;
const STORE_PINS = 'pinned_items';
const STORE_QUEUE = 'sync_queue';
const DEFAULT_BUDGET_BYTES = 150 * 1024 * 1024; // 150 MB default budget

function openOfflineDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB nicht verfügbar.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PINS)) {
        db.createObjectStore(STORE_PINS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB konnte nicht geöffnet werden.'));
  });
}

async function idbGetAll(storeName) {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function idbPut(storeName, record) {
  const db = await openOfflineDb();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName, id) {
  const db = await openOfflineDb();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export function formatBytesCompact(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function getOfflineBudgetBytes() {
  try {
    const mb = Number(localStorage.getItem('4writing_offline_budget_mb'));
    if (Number.isFinite(mb) && mb >= 25 && mb <= 2048) return mb * 1024 * 1024;
  } catch {}
  return DEFAULT_BUDGET_BYTES;
}

export function setOfflineBudgetMb(mb) {
  const clamped = Math.max(25, Math.min(2048, Math.round(Number(mb) || 150)));
  try {
    localStorage.setItem('4writing_offline_budget_mb', String(clamped));
  } catch {}
  return clamped * 1024 * 1024;
}

export async function listPinnedItems() {
  return await idbGetAll(STORE_PINS);
}

export async function getOfflineUsageSummary() {
  const pins = await listPinnedItems();
  const queue = await idbGetAll(STORE_QUEUE);
  const usedBytes = pins.reduce((acc, item) => acc + (Number(item.sizeBytes) || 0), 0);
  const budgetBytes = getOfflineBudgetBytes();
  return {
    pins,
    queueCount: queue.length,
    usedBytes,
    budgetBytes,
    percent: Math.min(100, Math.round((usedBytes / Math.max(1, budgetBytes)) * 100)),
  };
}

export async function pinProjectOffline({ projectId, name, tex, bib = '', pdfBlob = null }) {
  const id = `project:${projectId || 'active'}`;
  const texBytes = new Blob([String(tex || '')]).size;
  const bibBytes = new Blob([String(bib || '')]).size;
  const pdfBytes = pdfBlob ? pdfBlob.size : 0;
  const totalNew = texBytes + bibBytes + pdfBytes;
  const summary = await getOfflineUsageSummary();
  const existing = summary.pins.find((p) => p.id === id);
  const projected = summary.usedBytes - (existing?.sizeBytes || 0) + totalNew;
  if (projected > summary.budgetBytes) {
    throw new Error(
      `Offline-Speicherlimit (${formatBytesCompact(summary.budgetBytes)}) überschritten. Entferne zuerst ein angepinntes Projekt oder erhöhe das Limit.`
    );
  }
  return await idbPut(STORE_PINS, {
    id,
    kind: 'project',
    projectId: projectId || 'active',
    name: String(name || 'Aktuelles Projekt'),
    tex: String(tex || ''),
    bib: String(bib || ''),
    hasPdf: Boolean(pdfBlob),
    pdfBlob: pdfBlob || null,
    sizeBytes: totalNew,
    pinnedAt: new Date().toISOString(),
  });
}

export async function unpinOfflineItem(id) {
  return await idbDelete(STORE_PINS, id);
}

export async function enqueueOfflineMutation(mutation) {
  const item = {
    id: crypto.randomUUID ? crypto.randomUUID() : `q-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    queuedAt: new Date().toISOString(),
    ...mutation,
  };
  await idbPut(STORE_QUEUE, item);
  return item;
}

export async function listOfflineQueue() {
  return await idbGetAll(STORE_QUEUE);
}

export async function clearOfflineQueueIds(ids = []) {
  for (const id of ids) {
    await idbDelete(STORE_QUEUE, id);
  }
}

export function installOfflineAndSyncController({ el, button, get, post, hint, editor, ctx, pwaController }) {
  let isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  let lastSyncStatus = null;
  const listeners = new Set();

  // Subtle calm offline status bar (no pulsing dot per design rules)
  const banner = el('div', { id: 'offline-status-banner', class: 'offline-banner', role: 'status', 'aria-live': 'polite', hidden: true });
  const bannerText = el('span', { class: 'offline-banner-text', text: 'Offline-Modus · Änderungen werden lokal gepuffert' });
  const bannerUpgradeBtn = button('Offline-Upgrade einrichten', () => openOfflinePackageManager(), { class: 'offline-upgrade-btn' });
  const bannerSyncBtn = button('Sync & Speicher', () => openSyncAndPinsDialog(), { class: 'offline-upgrade-btn' });
  banner.append(bannerText, bannerUpgradeBtn, bannerSyncBtn);
  document.body.append(banner);

  const ONLINE_ONLY_SELECTORS = [
    '#ribbon-search',
    '#ribbon-grounded-evidence',
    '#ribbon-plagiarism',
    '#ribbon-critique',
    '#ribbon-ai-detect',
    '#ribbon-chat',
    '#ribbon-translate',
  ];

  function markOnlineOnlyControls(offline) {
    document.body.classList.toggle('is-offline', offline);
    banner.hidden = !offline;
    for (const sel of ONLINE_ONLY_SELECTORS) {
      const node = document.querySelector(sel);
      if (!node) continue;
      if (offline) {
        if (!node.dataset.origTitle) node.dataset.origTitle = node.getAttribute('title') || '';
        const isUpgradeable = sel === '#ribbon-translate' || sel === '#ribbon-chat' || sel === '#ribbon-critique';
        node.dataset.offlineTag = isUpgradeable ? 'Offline-Upgrade möglich' : 'Nur online verfügbar';
        node.setAttribute(
          'title',
          (node.dataset.origTitle ? `${node.dataset.origTitle} · ` : '') +
            (isUpgradeable ? 'Offline-Upgrade möglich (Ollama / Sprachpaket)' : 'Nur online verfügbar')
        );
      } else {
        delete node.dataset.offlineTag;
        if (node.dataset.origTitle !== undefined) {
          node.setAttribute('title', node.dataset.origTitle);
        }
      }
    }
    notifyListeners();
  }

  function notifyListeners() {
    const state = { isOnline, lastSyncStatus };
    for (const fn of listeners) {
      try {
        fn(state);
      } catch {}
    }
  }

  async function flushSyncQueue(resolution = 'detect') {
    if (!isOnline) return { ok: false, offline: true };
    const queue = await listOfflineQueue();
    if (!queue.length) return { ok: true, applied: 0, conflicts: [] };
    try {
      const result = await post('/api/sync/flush', { items: queue, resolution, deviceId: 'web-browser' }, 'cloud-sync');
      if (result.conflicts && result.conflicts.length > 0) {
        hint('Sync-Konflikt erkannt — bitte Version wählen (nichts wurde überschrieben).');
        openSyncAndPinsDialog(result.conflicts);
        return result;
      }
      await clearOfflineQueueIds(queue.map((q) => q.id));
      lastSyncStatus = result;
      hint(`${result.applied || queue.length} gepufferte Offline-Änderung(en) synchronisiert.`);
      notifyListeners();
      return result;
    } catch {
      return { ok: false };
    }
  }

  // Queue local source snapshot automatically when editing offline
  let offlineQueueTimer = null;
  if (editor) {
    editor.addEventListener('input', () => {
      if (isOnline) return;
      clearTimeout(offlineQueueTimer);
      offlineQueueTimer = setTimeout(() => {
        enqueueOfflineMutation({
          type: 'source-update',
          projectId: ctx?.projectId || 'active',
          tex: editor.value,
        }).then(() => {
          bannerText.textContent = 'Offline-Modus · Entwurf sicher lokal in der Sync-Warteschlange gepuffert';
        }).catch(() => {});
      }, 900);
    });
  }

  window.addEventListener('offline', () => {
    isOnline = false;
    markOnlineOnlyControls(true);
    hint('Offline-Modus aktiv — lokale Bearbeitung & Warteschlange laufen weiter.');
  });

  window.addEventListener('online', () => {
    isOnline = true;
    markOnlineOnlyControls(false);
    flushSyncQueue('detect').catch(() => {});
  });

  // Apply initial state
  markOnlineOnlyControls(!isOnline);

  async function openOfflinePackageManager() {
    const dlg = el('dialog', { class: 'planning-dialog offline-manager-dialog', 'aria-label': 'Offline-Paket-Manager' });
    const body = el('div', { class: 'work-body' });
    const status = el('p', { class: 'muted', role: 'status' });
    dlg.append(
      el('header', {}, el('h2', { text: 'Offline-Paket-Manager & Upgrades' }), button('Schließen', () => dlg.close())),
      body,
      status
    );
    dlg.addEventListener('close', () => dlg.remove(), { once: true });
    document.body.append(dlg);
    dlg.showModal();

    const paint = async () => {
      body.replaceChildren(el('p', { class: 'muted', text: 'Prüfe lokale Pakete, TinyTeX und Ollama …' }));
      let data = null;
      try {
        data = await get('/api/offline/status');
      } catch {
        data = {
          packages: [],
          onlineOnlyFeatures: [],
          hasPublisherTemplates: true,
          nativeLatexAvailable: false,
        };
      }
      body.replaceChildren();

      const summaryLine = el('p', {
        class: 'muted',
        text: `Verbindung: ${isOnline ? 'Online' : 'Offline'} · Verlagsvorlagen: ${data.hasPublisherTemplates ? 'Im Produkt enthalten' : 'Nicht gefunden'} · Natives LaTeX: ${data.nativeLatexAvailable ? 'Bereit' : 'Arbeits-PDF aktiv (TinyTeX am Desktop nachladbar)'}`,
      });
      body.append(summaryLine);

      const list = el('div', { class: 'offline-pack-list' });
      for (const pkg of data.packages || []) {
        const row = el('article', { class: 'offline-pack-row' });
        const meta = el(
          'div',
          { class: 'offline-pack-meta' },
          el('strong', { text: pkg.title }),
          el('p', { class: 'muted', text: pkg.description }),
          el('small', {
            class: 'muted',
            text: `${pkg.sizeMb > 0 ? `~${String(pkg.sizeMb).replace('.', ',')} MB · ` : ''}${pkg.installed ? 'Aktiv' : 'Optional'} · ${pkg.statusNote}`,
          })
        );
        const actionWrap = el('div', { class: 'offline-pack-actions' });
        if (pkg.installable) {
          const btn = button(pkg.installed ? 'Aktualisieren' : 'Offline einrichten', async () => {
            btn.disabled = true;
            status.textContent = `${pkg.title} wird eingerichtet …`;
            try {
              if (pkg.id === 'tinytex-publisher-latex' && window.fourwritingDesktop?.installTinyTex) {
                const res = await window.fourwritingDesktop.installTinyTex();
                status.textContent = res?.message || 'TinyTeX-Einrichtung abgeschlossen.';
              } else {
                const res = await post('/api/offline/packages/install', { packageId: pkg.id }, 'offline-pack');
                status.textContent = res.note || 'Offline-Paket eingerichtet.';
              }
              await paint();
            } catch (err) {
              status.textContent = err?.message || 'Einrichtung fehlgeschlagen.';
            } finally {
              btn.disabled = false;
            }
          }, { class: pkg.installed ? '' : 'primary' });
          actionWrap.append(btn);
        }
        row.append(meta, actionWrap);
        list.append(row);
      }
      body.append(el('h3', { text: 'Lokal nachrüstbare Offline-Pakete' }), list);

      if ((data.onlineOnlyFeatures || []).length) {
        const onlineList = el('ul', { class: 'offline-online-list' });
        for (const feat of data.onlineOnlyFeatures) {
          onlineList.append(
            el('li', {
              text: `${feat.label} — ${feat.upgradeable ? 'Offline-Upgrade möglich' : 'Nur online verfügbar'}`,
            })
          );
        }
        body.append(el('h3', { text: 'Funktionen mit Internetbedarf' }), onlineList);
      }
    };

    await paint();
  }

  async function openSyncAndPinsDialog(initialConflicts = []) {
    const dlg = el('dialog', { class: 'planning-dialog sync-pins-dialog', 'aria-label': 'Cloud-Sync & Mobiler Offline-Speicher' });
    const body = el('div', { class: 'work-body' });
    const status = el('p', { class: 'muted', role: 'status' });
    dlg.append(
      el('header', {}, el('h2', { text: 'Cloud-Sync & Offline-Speicher' }), button('Schließen', () => dlg.close())),
      body,
      status
    );
    dlg.addEventListener('close', () => dlg.remove(), { once: true });
    document.body.append(dlg);
    dlg.showModal();

    const paint = async () => {
      const usage = await getOfflineUsageSummary();
      let syncInfo = { providers: [], lastSyncedAt: null, provider: 'local-folder' };
      try {
        syncInfo = await get('/api/sync/status');
      } catch {}

      body.replaceChildren();

      // 1. Selective Offline Pinning & Budget
      const budgetMb = Math.round(usage.budgetBytes / (1024 * 1024));
      const budgetInput = el('input', { type: 'number', min: '25', max: '2048', value: String(budgetMb), style: 'width:90px' });
      const activeId = ctx?.projectId || 'active';
      const activeName = document.querySelector('#filename')?.textContent?.trim() || 'Aktuelles Projekt';
      const isPinned = usage.pins.some((p) => p.id === `project:${activeId}`);

      const pinSection = el(
        'section',
        { class: 'offline-section' },
        el('h3', { text: 'Für unterwegs offline sichern (Selektive Pins)' }),
        el('p', {
          class: 'muted',
          text: `Belegt: ${formatBytesCompact(usage.usedBytes)} / ${formatBytesCompact(usage.budgetBytes)} (${usage.percent} %) · Sync-Warteschlange: ${usage.queueCount} ausstehend`,
        }),
        el(
          'div',
          { class: 'tools' },
          button(isPinned ? 'Aktuelles Projekt aus Offline-Speicher lösen' : 'Aktuelles Projekt für unterwegs sichern', async () => {
            try {
              if (isPinned) {
                await unpinOfflineItem(`project:${activeId}`);
                status.textContent = 'Offline-Pin entfernt.';
              } else {
                await pinProjectOffline({ projectId: activeId, name: activeName, tex: editor?.value || '' });
                status.textContent = `„${activeName}“ wurde lokal für unterwegs gesichert.`;
              }
              await paint();
            } catch (err) {
              status.textContent = err?.message || 'Fehler beim Speichern.';
            }
          }, { class: isPinned ? '' : 'primary' }),
          el('label', { style: 'display:inline-flex;align-items:center;gap:6px;margin:0' }, 'Limit (MB):', budgetInput),
          button('Limit speichern', async () => {
            setOfflineBudgetMb(budgetInput.value);
            status.textContent = 'Offline-Speicherlimit aktualisiert.';
            await paint();
          })
        )
      );

      if (usage.pins.length) {
        const pinUl = el('ul', { class: 'offline-pin-list' });
        for (const p of usage.pins) {
          pinUl.append(
            el(
              'li',
              {},
              el('span', { text: `${p.name} · ${formatBytesCompact(p.sizeBytes)}` }),
              button('Entfernen', async () => {
                await unpinOfflineItem(p.id);
                await paint();
              })
            )
          );
        }
        pinSection.append(pinUl);
      }
      body.append(pinSection);

      // 2. Pending Sync Queue & Conflict Resolution
      if (initialConflicts.length > 0 || usage.queueCount > 0) {
        const qSection = el(
          'section',
          { class: 'offline-section' },
          el('h3', { text: initialConflicts.length ? 'Sync-Konflikt lösen (kein stilles Überschreiben)' : 'Offline-Sync-Warteschlange' }),
          el('p', {
            class: 'muted',
            text: initialConflicts.length
              ? 'Beide Versionen wurden seit dem letzten Abgleich geändert. Wähle, wie vorgegangen werden soll:'
              : `${usage.queueCount} lokale Änderung(en) warten auf den Abgleich.`,
          }),
          el(
            'div',
            { class: 'tools' },
            button('Jetzt abgleichen', async () => {
              const res = await flushSyncQueue('detect');
              status.textContent = res.conflicts?.length
                ? 'Konflikt erkannt — bitte unten eine Strategie wählen.'
                : 'Warteschlange abgeglichen.';
              await paint();
            }, { class: 'primary' }),
            button('Beide behalten (Konfliktkopie anlegen)', async () => {
              await flushSyncQueue('keep-both');
              initialConflicts = [];
              status.textContent = 'Konfliktkopie wurde sicher im Projektordner angelegt.';
              await paint();
            }),
            button('Lokale Version behalten', async () => {
              await flushSyncQueue('keep-local');
              initialConflicts = [];
              status.textContent = 'Lokale Version beibehalten.';
              await paint();
            })
          )
        );
        body.append(qSection);
      }

      // 3. BYO-Cloud & Pro-Cloud Overview
      const provList = el('div', { class: 'offline-pack-list' });
      for (const prov of syncInfo.providers || []) {
        provList.append(
          el(
            'article',
            { class: 'offline-pack-row' },
            el(
              'div',
              { class: 'offline-pack-meta' },
              el('strong', { text: prov.label }),
              el('p', { class: 'muted', text: prov.description }),
              el('small', { class: 'muted', text: `${prov.costLabel}${prov.features ? ' · ' + prov.features.join(' · ') : ''}` })
            )
          )
        );
      }
      body.append(el('h3', { text: 'Eigene Cloud gratis (0 €) & Pro-Cloud optional' }), provList);

      // 4. PWA Install Button inside the app
      if (pwaController) {
        const pwaState = pwaController.getState();
        if (!pwaState.isInstalled) {
          const pwaBox = el(
            'section',
            { class: 'offline-section' },
            el('h3', { text: 'App auf diesem Gerät installieren' }),
            el('p', {
              class: 'muted',
              text: pwaState.isIos
                ? 'iPhone / iPad (Safari): Tippe unten auf Teilen und wähle „Zum Home-Bildschirm“.'
                : 'Installiere 4writing als eigenständige App mit Offline-Start und Vollbildansicht.',
            })
          );
          if (pwaState.canInstall) {
            pwaBox.append(
              button('4writing als App installieren', async () => {
                await pwaController.promptInstall();
                await paint();
              }, { class: 'primary' })
            );
          }
          body.append(pwaBox);
        }
      }
    };

    await paint();
  }

  return {
    isOnline: () => isOnline,
    subscribe: (fn) => {
      listeners.add(fn);
      fn({ isOnline, lastSyncStatus });
      return () => listeners.delete(fn);
    },
    openOfflinePackageManager,
    openSyncAndPinsDialog,
    flushSyncQueue,
    pinCurrentProject: () =>
      pinProjectOffline({
        projectId: ctx?.projectId || 'active',
        name: document.querySelector('#filename')?.textContent?.trim() || 'Aktuelles Projekt',
        tex: editor?.value || '',
      }),
  };
}
