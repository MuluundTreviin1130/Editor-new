// Global 5-region UI internationalization engine with flags, native names, RTL support & 100% UI DOM translation

const STORAGE_KEY = 'manuskript_ui_lang_v2';
const PACK_CACHE_VERSION = 'v3';

const DEFAULT_DE = {
  code: 'de',
  flag: '🇩🇪',
  name: 'Deutsch',
  english: 'German',
  region: 'Europa',
  dir: 'ltr',
  strings: {
    tab_start: 'Start',
    tab_insert: 'Einfügen',
    tab_references: 'Referenzen',
    tab_review: 'Überprüfen',
    tab_layout: 'Layout',
    tab_view: 'Ansicht',
    btn_connections: 'Verbindungen',
    btn_find: 'Suchen',
    btn_push_sync: 'Push / Sync',
    btn_account: 'Konto',
    btn_language: 'Sprache',
    mode_latex: 'LaTeX',
    mode_word: 'Word',
    mode_peer_review: 'Review',
    side_notes: 'Kommentare',
    side_tasks: 'Aufgaben',
    side_team: 'Team',
    side_changes: 'Änderungen',
    side_check: 'Prüfung',
    side_ai: 'KI',
    group_submission: 'Einreichung',
    btn_preflight: 'Einreichungs-Check',
    btn_freeze_v1: 'Stand einfrieren (v1)',
    btn_github_templates: 'GitHub Vorlagen-Sync',
    preflight_title: 'Einreichungs-Check',
    pf_tab_overview: 'Übersicht',
    pf_tab_journal: 'Journal-Checkliste',
    pf_tab_critique: 'KI-Gutachten',
    pf_tab_code: 'Code & Ergebnisse',
    pf_tab_team: 'Team & Kommentare',
    pf_tab_blind: 'Double-Blind',
    pf_tab_mandatory: 'Pflichtabschnitte',
    review_studio_title: 'Peer-Review & Revision Studio',
    review_import_email: 'Reviewer-E-Mail importieren',
    review_split_ai: 'In Punkte zerlegen',
    review_export_docx: 'Response Letter (.docx)',
    review_export_tex: 'Response Letter (.tex)',
    review_export_diff: 'Änderungsvergleich',
    review_tab_edit: 'Textstelle bearbeiten',
    review_tab_diff: 'Diff zu Eingereicht v1',
    chat_placeholder: 'Nachricht an das Team (@Name) …',
    chat_send: 'Senden',
    chat_attach_passage: 'Textstelle anhängen',
    chat_channel_general: 'Projekt-Chat',
    chat_channel_review: 'Review-Runde',
    chat_channel_tasks: 'Aufgaben',
    auth_title: 'Team-Konto & Cloud-Sync',
    auth_google: 'Mit Google anmelden',
    auth_email_login: 'Mit E-Mail anmelden',
    auth_email_register: 'Registrieren',
    auth_logout: 'Abmelden',
    sync_local: 'Lokal',
    sync_cloud_live: 'Cloud-Sync aktiv',
    sync_conflict: 'Konflikt lösen',
    btn_close: 'Schließen',
    btn_save: 'Speichern',
  },
  phrases: {},
};

const REGION_ORDER = ['Europa', 'Amerika', 'Asien', 'Westasien & Nordafrika', 'Afrika'];
const REGION_LABELS_EN = {
  Europa: 'Europe',
  Amerika: 'Americas',
  Asien: 'Asia',
  'Westasien & Nordafrika': 'West Asia & North Africa',
  Afrika: 'Africa',
};

const cache = new Map([['de', DEFAULT_DE]]);
let catalogCache = null;
let currentPack = DEFAULT_DE;
const listeners = new Set();

// WeakMaps preserving original German UI text & attributes so switching languages (and back to Deutsch) is lossless
const origTextMap = new WeakMap();
const origAttrMap = new WeakMap();
let domObserver = null;
let domTranslateTimer = 0;

const SKIP_SELECTOR = [
  '#word-prose',
  '#source',
  '#pages',
  '#preview',
  '#pdf-canvas',
  'textarea',
  'pre',
  'code',
  '[contenteditable="true"]',
  '.lit-results-list',
  '.web-results-list',
  '.ws-si-editor',
  '.ws-subkit-pre',
  '.review-quote',
  '.review-card-excerpt',
  '#lang-picker-popover',
].join(',');

export function getCurrentLanguage() {
  return currentPack;
}

export function t(key, fallback = '') {
  return currentPack?.strings?.[key] || DEFAULT_DE.strings[key] || fallback || key;
}

function mapPhraseString(trimmed, phrases) {
  if (!trimmed) return null;
  if (phrases[trimmed]) return phrases[trimmed];
  // Handle counted labels like "Rechtschreibung (4)" or "Alle (12)"
  const parenM = /^(.+?)\s*(\(\d+(?:\s*%)?\))$/.exec(trimmed);
  if (parenM && phrases[parenM[1].trim()]) {
    return `${phrases[parenM[1].trim()]} ${parenM[2]}`;
  }
  // Handle colon-prefixed status counters like "Wörter: 1.240" or "Abstract: 210"
  const colonM = /^([^:]{2,32}):\s*(.+)$/.exec(trimmed);
  if (colonM && phrases[colonM[1].trim()]) {
    return `${phrases[colonM[1].trim()]}: ${colonM[2]}`;
  }
  // Handle trailing number like "Seiten 8" or "Wörter 420"
  const numTailM = /^([A-Za-zÄÖÜäöüß&\-\s]{2,28}?)\s+(\d[\d.,]*)$/.exec(trimmed);
  if (numTailM && phrases[numTailM[1].trim()]) {
    return `${phrases[numTailM[1].trim()]} ${numTailM[2]}`;
  }
  return null;
}

export function translatePhrase(raw) {
  const s = String(raw ?? '');
  if (!s.trim() || currentPack.code === 'de') return s;
  const trimmed = s.trim();
  const mapped = mapPhraseString(trimmed, currentPack?.phrases || {});
  return mapped ? s.replace(trimmed, mapped) : s;
}

export function onLanguageChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function listSupportedLanguages() {
  if (catalogCache) return catalogCache;
  try {
    const res = await fetch('/api/i18n/languages', { cache: 'no-store' });
    const data = await res.json();
    if (Array.isArray(data?.languages) && data.languages.length) {
      catalogCache = data.languages;
      return catalogCache;
    }
  } catch {
    // fallback minimal
  }
  return [
    { code: 'de', flag: '🇩🇪', name: 'Deutsch', english: 'German', region: 'Europa', dir: 'ltr' },
    { code: 'en', flag: '🇬🇧', name: 'English (UK)', english: 'English (UK)', region: 'Europa', dir: 'ltr' },
    { code: 'en-US', flag: '🇺🇸', name: 'English (US)', english: 'English (US)', region: 'Amerika', dir: 'ltr' },
  ];
}

export async function setLanguage(code, { persist = true } = {}) {
  const clean = String(code || 'de').trim();
  let pack = cache.get(clean);
  if (!pack) {
    try {
      const stored = localStorage.getItem(`manuskript_i18n_${PACK_CACHE_VERSION}_${clean}`);
      if (stored) {
        pack = JSON.parse(stored);
        if (pack?.strings && pack?.flag) cache.set(clean, pack);
        else pack = null;
      }
    } catch {
      // ignore storage error
    }
  }
  if (!pack) {
    const res = await fetch(`/api/i18n/${encodeURIComponent(clean)}`, { cache: 'no-store' });
    const data = await res.json();
    if (data?.ok && data.strings) {
      pack = data;
      cache.set(clean, pack);
      try {
        localStorage.setItem(`manuskript_i18n_${PACK_CACHE_VERSION}_${clean}`, JSON.stringify(pack));
      } catch {
        // ignore quota
      }
    } else {
      pack = DEFAULT_DE;
    }
  }
  currentPack = pack;
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, pack.code);
    } catch {
      // ignore
    }
  }
  document.documentElement.lang = pack.code;
  document.documentElement.dir = pack.dir === 'rtl' ? 'rtl' : 'ltr';
  document.body.classList.toggle('rtl-layout', pack.dir === 'rtl');
  applyTranslationsToDom();
  for (const fn of listeners) {
    try {
      fn(pack);
    } catch {
      // ignore listener error
    }
  }
  document.dispatchEvent(new CustomEvent('manuscript-lang-changed', { detail: pack }));
  return pack;
}

function translateUiSubtree(root) {
  if (!root) return;
  const phrases = currentPack?.phrases || {};
  const isGerman = currentPack.code === 'de';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return NodeFilter.FILTER_REJECT;
      if (parent.closest(SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
      if (parent.id === 'top-lang-btn') return NodeFilter.FILTER_REJECT;
      const txt = node.nodeValue || '';
      if (!txt.trim()) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes = [];
  let n;
  while ((n = walker.nextNode())) textNodes.push(n);

  for (const node of textNodes) {
    let orig = origTextMap.get(node);
    if (orig === undefined) {
      orig = node.nodeValue || '';
      origTextMap.set(node, orig);
    }
    if (isGerman) {
      if (node.nodeValue !== orig) node.nodeValue = orig;
      continue;
    }
    const trimmed = orig.trim();
    const mapped = mapPhraseString(trimmed, phrases);
    if (mapped) {
      const nextVal = orig.replace(trimmed, mapped);
      if (node.nodeValue !== nextVal) node.nodeValue = nextVal;
    }
  }

  // Translate placeholder, title & aria-label on UI elements outside manuscript content
  if (root.querySelectorAll) {
    root.querySelectorAll('[placeholder], [title], [aria-label]').forEach((elNode) => {
      if (elNode.id === 'top-lang-btn' || elNode.closest?.(SKIP_SELECTOR)) return;
      let saved = origAttrMap.get(elNode);
      if (!saved) {
        saved = {
          placeholder: elNode.getAttribute('placeholder'),
          title: elNode.getAttribute('title'),
          'aria-label': elNode.getAttribute('aria-label'),
        };
        origAttrMap.set(elNode, saved);
      }
      for (const attr of ['placeholder', 'title', 'aria-label']) {
        const origVal = saved[attr];
        if (!origVal) continue;
        if (isGerman) {
          if (elNode.getAttribute(attr) !== origVal) elNode.setAttribute(attr, origVal);
          continue;
        }
        const mapped = mapPhraseString(origVal.trim(), phrases);
        if (mapped && elNode.getAttribute(attr) !== mapped) {
          elNode.setAttribute(attr, mapped);
        }
      }
    });
  }
}

export function applyTranslationsToDom(root = document.body) {
  // 1. Explicit [data-i18n] attributes
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    if (!key) return;
    const val = t(key, node.textContent || '');
    if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA') {
      node.setAttribute('placeholder', val);
    } else {
      node.textContent = val;
    }
  });

  // 2. Ribbon tabs
  const tabMap = {
    Start: 'tab_start',
    'Einfügen': 'tab_insert',
    Referenzen: 'tab_references',
    'Überprüfen': 'tab_review',
    Layout: 'tab_layout',
    Ansicht: 'tab_view',
  };
  document.querySelectorAll('[role="tab"][data-tab]').forEach((btn) => {
    const key = tabMap[btn.dataset.tab];
    if (key) btn.textContent = t(key, btn.dataset.tab);
  });

  // 3. Connections & Find buttons
  const connSpan = document.querySelector('#connections-tab-btn > span:not(.conn-dot):not(.conn-count)');
  if (connSpan) connSpan.textContent = t('btn_connections', 'Verbindungen');
  const findBtn = document.getElementById('find-open');
  if (findBtn) findBtn.textContent = t('btn_find', 'Suchen');

  // 4. Right sidebar tabs (preserve badge span!)
  const sideMap = {
    notes: 'side_notes',
    tasks: 'side_tasks',
    talk: 'side_team',
    changes: 'side_changes',
    review: 'side_check',
    chat: 'side_ai',
  };
  document.querySelectorAll('#side .side-tabs [role="tab"]').forEach((btn) => {
    const sideKey = btn.dataset.sideKey;
    if (!sideKey || !sideMap[sideKey]) return;
    const badge = btn.querySelector('.badge');
    const firstText = [...btn.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
    const label = t(sideMap[sideKey]);
    if (firstText) firstText.textContent = label;
    else btn.prepend(document.createTextNode(label));
    if (badge && !badge.parentNode) btn.append(badge);
  });

  // 5. Mode switcher labels (LaTeX | Word | Review)
  const reviewBtn = document.getElementById('mode-review-btn');
  if (reviewBtn) reviewBtn.textContent = t('mode_peer_review', 'Review');

  // 6. Full UI phrase pass across chrome, ribbons, sidebars, status bar, and open dialogs (never manuscript prose)
  translateUiSubtree(root);

  // 7. Top language button: Flag + full native language name (NO short codes like DE/EN!)
  const langBtn = document.getElementById('top-lang-btn');
  if (langBtn) {
    const flag = currentPack.flag || '🌐';
    langBtn.textContent = `${flag} ${currentPack.name}`;
    langBtn.title = `${t('btn_language', 'Sprache')}: ${currentPack.name} (${currentPack.english})`;
  }
}

function ensureDomObserver() {
  if (domObserver || !document.body) return;
  domObserver = new MutationObserver((mutations) => {
    if (currentPack.code === 'de') return;
    let shouldRun = false;
    for (const m of mutations) {
      if (m.type === 'childList' && m.addedNodes.length) {
        for (const added of m.addedNodes) {
          if (added.nodeType === Node.ELEMENT_NODE && !added.closest?.(SKIP_SELECTOR)) {
            shouldRun = true;
            break;
          }
        }
      }
      if (shouldRun) break;
    }
    if (!shouldRun) return;
    clearTimeout(domTranslateTimer);
    domTranslateTimer = setTimeout(() => {
      translateUiSubtree(document.body);
    }, 60);
  });
  domObserver.observe(document.body, { childList: true, subtree: true });
}

export async function openLanguagePicker(anchorBtn) {
  const existing = document.getElementById('lang-picker-popover');
  if (existing) {
    existing.remove();
    return;
  }
  const langs = await listSupportedLanguages();
  const pop = document.createElement('div');
  pop.id = 'lang-picker-popover';
  pop.className = 'ws-popover lang-picker-popover';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', t('btn_language', 'Sprache wählen'));

  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'lang-search-input';
  search.placeholder = currentPack.code === 'de'
    ? `Sprache suchen (${langs.length} Weltsprachen) …`
    : `Search language (${langs.length} world languages) …`;

  const listWrap = document.createElement('div');
  listWrap.className = 'lang-picker-list';

  const renderList = (query = '') => {
    const q = query.trim().toLowerCase();
    listWrap.innerHTML = '';
    const filtered = langs.filter(
      (l) =>
        !q ||
        l.name.toLowerCase().includes(q) ||
        l.english.toLowerCase().includes(q) ||
        l.region.toLowerCase().includes(q)
    );
    const byRegion = new Map();
    for (const r of REGION_ORDER) byRegion.set(r, []);
    for (const l of filtered) {
      if (!byRegion.has(l.region)) byRegion.set(l.region, []);
      byRegion.get(l.region).push(l);
    }
    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = currentPack.code === 'de' ? 'Keine passende Sprache gefunden.' : 'No matching language found.';
      listWrap.append(empty);
      return;
    }
    for (const [region, items] of byRegion.entries()) {
      if (!items.length) continue;
      const heading = document.createElement('div');
      heading.className = 'lang-region-title';
      heading.textContent = currentPack.code === 'de' ? region : (REGION_LABELS_EN[region] || region);
      listWrap.append(heading);
      const grid = document.createElement('div');
      grid.className = 'lang-region-grid';
      for (const l of items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lang-choice-btn' + (l.code === currentPack.code ? ' is-active' : '');
        const nativeSpan = document.createElement('span');
        nativeSpan.className = 'lang-native';
        nativeSpan.textContent = `${l.flag || '🌐'} ${l.name}`;
        btn.append(nativeSpan);
        if (l.dir === 'rtl') {
          const rtlBadge = document.createElement('span');
          rtlBadge.className = 'lang-meta';
          rtlBadge.textContent = 'RTL';
          btn.append(rtlBadge);
        }
        btn.addEventListener('click', async () => {
          pop.remove();
          await setLanguage(l.code, { persist: true });
        });
        grid.append(btn);
      }
      listWrap.append(grid);
    }
  };

  search.addEventListener('input', () => renderList(search.value));
  renderList('');

  const head = document.createElement('div');
  head.className = 'lang-picker-head';
  const title = document.createElement('strong');
  title.textContent = `${t('btn_language', 'Sprache')} (${langs.length})`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'quiet';
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => pop.remove());
  head.append(title, closeBtn);

  pop.append(head, search, listWrap);
  document.body.append(pop);

  if (anchorBtn) {
    const rect = anchorBtn.getBoundingClientRect();
    pop.style.top = `${Math.min(window.innerHeight - 440, rect.bottom + 6)}px`;
    const isRtl = document.documentElement.dir === 'rtl';
    if (isRtl) {
      pop.style.left = `${Math.max(12, rect.left)}px`;
    } else {
      pop.style.right = `${Math.max(12, window.innerWidth - rect.right)}px`;
    }
  }
  search.focus();

  const onOutside = (e) => {
    if (!pop.contains(e.target) && e.target !== anchorBtn) {
      pop.remove();
      document.removeEventListener('mousedown', onOutside);
    }
  };
  setTimeout(() => document.addEventListener('mousedown', onOutside), 0);
}

export async function initI18n() {
  ensureDomObserver();
  const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('manuskript_ui_lang_v1') || 'de';
  if (saved && saved !== 'de') {
    await setLanguage(saved, { persist: false });
  } else {
    applyTranslationsToDom();
  }
}
