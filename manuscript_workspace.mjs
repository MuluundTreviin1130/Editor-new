// Modular Workspace Suite:
// - Google Workspace Sign-In (Firebase Auth, in-memory token cache), Google Docs Sync & Calendar Export
// - Top-Bar Push/Sync Popover (GitHub, Google Docs, Cloud providers)
// - Slim Left Sidebar (Organisation, Team & Rollen, Einstellungen, Plan & Credits)
// - Transparent Hybrid & Pay-as-you-go Pricing Modal
// - 12+ Editable Academic Word Formatvorlagen Designer + Live CSS
// - Automatic Local Snapshots (Zeitreise) + Pre-Flight Submission Check
// - Word Mini-Toolbar, Slash Command Menu (/), Gemini Audio Dictation
// - Extended Todoist-Style Task Planner, Team Review Diff, Deduplicated Reminders & Submission Milestone

const GOOGLE_ICON_SVG = `<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style="display:block;width:18px;height:18px"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path><path fill="none" d="M0 0h48v48H0z"></path></svg>`;

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'text') node.textContent = String(v);
    else if (k === 'class') node.className = String(v);
    else if (k === 'data') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k in node && k !== 'list') node[k] = v;
    else node.setAttribute(k, String(v));
  }
  for (const kid of kids) {
    if (kid != null && kid !== false) node.append(kid);
  }
  return node;
}

function appendSafe(parent, ...kids) {
  if (!parent) return parent;
  parent.append(...kids.flat().filter((k) => k != null && k !== false && k !== ''));
  return parent;
}

function btn(label, onClick, props = {}) {
  const b = el('button', { type: 'button', text: label, ...props });
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

function safeFormatDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return String(iso);
  }
}

function todayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysYmd(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------------- Inline Word Diff (Safe DOM Nodes, No raw HTML injection) ----------------
export function computeWordDiff(beforeText = '', afterText = '') {
  const a = String(beforeText || '').trim().split(/\s+/).filter(Boolean);
  const b = String(afterText || '').trim().split(/\s+/).filter(Boolean);
  const n = a.length;
  const m = b.length;
  if (n * m > 40000) {
    return [
      ...(beforeText ? [{ type: 'del', text: beforeText }] : []),
      ...(afterText ? [{ type: 'ins', text: afterText }] : []),
    ];
  }
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const tokens = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      tokens.push({ type: 'eq', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ type: 'del', text: a[i++] });
    } else {
      tokens.push({ type: 'ins', text: b[j++] });
    }
  }
  while (i < n) tokens.push({ type: 'del', text: a[i++] });
  while (j < m) tokens.push({ type: 'ins', text: b[j++] });
  const merged = [];
  for (const t of tokens) {
    const prev = merged.at(-1);
    if (prev && prev.type === t.type) prev.text += ' ' + t.text;
    else merged.push({ ...t });
  }
  return merged;
}

function renderDiffBox(beforeText, afterText) {
  const wrap = el('div', { class: 'ws-diff-box' });
  const chunks = computeWordDiff(beforeText, afterText);
  if (!chunks.length) {
    wrap.append(el('span', { class: 'muted', text: 'Keine Textänderung erkannt.' }));
    return wrap;
  }
  for (const ch of chunks) {
    if (ch.type === 'del') wrap.append(el('del', { class: 'ws-diff-del', text: ch.text }), ' ');
    else if (ch.type === 'ins') wrap.append(el('ins', { class: 'ws-diff-ins', text: ch.text }), ' ');
    else wrap.append(document.createTextNode(ch.text + ' '));
  }
  return wrap;
}

// ---------------- Todoist-Style Quick-Add Parser ----------------
export function parseQuickTaskInput(raw, teamNames = []) {
  let text = String(raw || '').trim();
  let assignee = '';
  let dueDate = '';
  let priority = 3; // 1=Hoch, 2=Mittel, 3=Normal, 4=Niedrig
  let milestone = '';

  // Priority !1.. !4 or p1..p4
  text = text.replace(/(?:^|\s)[!p]([1-4])(?=\s|$)/gi, (_m, p) => {
    priority = Number(p);
    return ' ';
  });

  // Milestone #Einreichung / #submission
  text = text.replace(/(?:^|\s)#(einreichung|submission|review|meilenstein)(?=\s|$)/gi, (_m, tag) => {
    milestone = /einreichung|submission/i.test(tag) ? 'submission' : tag.toLowerCase();
    return ' ';
  });

  // Assignee @Name
  text = text.replace(/(?:^|\s)@([^\s,;]+)/g, (_m, handle) => {
    const clean = handle.trim();
    const matched = teamNames.find((n) => n.toLowerCase().includes(clean.toLowerCase()));
    assignee = matched || clean;
    return ' ';
  });

  // Date tokens: heute, morgen, übermorgen, DD.MM. or YYYY-MM-DD
  text = text.replace(/(?:^|\s)(heute|today)(?=\s|$)/gi, () => {
    dueDate = todayYmd();
    return ' ';
  });
  text = text.replace(/(?:^|\s)(morgen|tomorrow)(?=\s|$)/gi, () => {
    dueDate = addDaysYmd(1);
    return ' ';
  });
  text = text.replace(/(?:^|\s)(übermorgen|uebermorgen)(?=\s|$)/gi, () => {
    dueDate = addDaysYmd(2);
    return ' ';
  });
  text = text.replace(/(?:^|\s)(\d{4}-\d{2}-\d{2})(?=\s|$)/g, (_m, iso) => {
    dueDate = iso;
    return ' ';
  });
  text = text.replace(/(?:^|\s)(\d{1,2})\.(\d{1,2})\.(?:(\d{2,4}))?(?=\s|$)/g, (_m, dd, mm, yy) => {
    const year = yy ? (yy.length === 2 ? 2000 + Number(yy) : Number(yy)) : new Date().getFullYear();
    dueDate = `${year}-${String(Number(mm)).padStart(2, '0')}-${String(Number(dd)).padStart(2, '0')}`;
    return ' ';
  });

  return {
    text: text.replace(/\s+/g, ' ').trim(),
    assignee,
    dueDate,
    priority,
    milestone,
  };
}

// ---------------- Safe Confirmation Modal (Mandatory before Google Workspace writes) ----------------
function confirmWorkspaceAction({ title, description, confirmLabel = 'Bestätigen', cancelLabel = 'Abbrechen' }) {
  return new Promise((resolve) => {
    const dlg = el('dialog', { class: 'ws-modal ws-confirm-modal' });
    const done = (val) => {
      dlg.close();
      dlg.remove();
      resolve(val);
    };
    dlg.append(
      el('div', { class: 'ws-modal-head' }, el('h3', { text: title }), btn('×', () => done(false), { class: 'quiet' })),
      el('p', { class: 'ws-confirm-desc', text: description }),
      el(
        'div',
        { class: 'ws-modal-actions' },
        btn(cancelLabel, () => done(false), { class: 'quiet' }),
        btn(confirmLabel, () => done(true), { class: 'primary' })
      )
    );
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      done(false);
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}

// ---------------- Google Workspace Auth Client (Firebase Auth + In-Memory Token Cache) ----------------
function createGoogleWorkspaceClient(getJson, hint) {
  let firebaseLoaded = null;
  let cachedAccessToken = null; // STRICTLY in-memory — never stored in localStorage/sessionStorage
  let currentUser = null;
  let isSigningIn = false;
  let enabledScopes = [];
  const listeners = new Set();

  const notify = () => {
    for (const fn of listeners) {
      try {
        fn({ signedIn: Boolean(cachedAccessToken && currentUser), user: currentUser });
      } catch {}
    }
  };

  async function ensureInit() {
    if (firebaseLoaded) return firebaseLoaded;
    firebaseLoaded = (async () => {
      const cfg = await getJson('/api/google/config');
      if (!cfg?.ok || !cfg?.configured || !cfg.firebaseConfig) {
        throw new Error('Google-Anmeldung ist noch nicht konfiguriert.');
      }
      enabledScopes = Array.isArray(cfg.scopes) ? cfg.scopes : [];
      const [appMod, authMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js'),
      ]);
      const existingApps = appMod.getApps ? appMod.getApps() : [];
      const app = existingApps.length ? existingApps[0] : appMod.initializeApp(cfg.firebaseConfig);
      const auth = authMod.getAuth(app);
      const provider = new authMod.GoogleAuthProvider();
      for (const s of enabledScopes) provider.addScope(s);
      authMod.onAuthStateChanged(auth, (user) => {
        if (user && cachedAccessToken) {
          currentUser = user;
        } else if (!isSigningIn) {
          currentUser = null;
          cachedAccessToken = null;
        }
        notify();
      });
      return { auth, authMod, provider };
    })();
    return firebaseLoaded;
  }

  async function signIn() {
    const { auth, authMod, provider } = await ensureInit();
    isSigningIn = true;
    try {
      const result = await authMod.signInWithPopup(auth, provider);
      const cred = authMod.GoogleAuthProvider.credentialFromResult(result);
      if (!cred?.accessToken) {
        throw new Error('Google hat kein Zugriffstoken zurückgegeben.');
      }
      cachedAccessToken = cred.accessToken;
      currentUser = result.user;
      notify();
      return { user: currentUser, accessToken: cachedAccessToken };
    } finally {
      isSigningIn = false;
    }
  }

  async function signOut() {
    if (!firebaseLoaded) return;
    const { auth } = await firebaseLoaded;
    await auth.signOut();
    cachedAccessToken = null;
    currentUser = null;
    notify();
  }

  function makeGoogleSignInButton(onSuccess) {
    const button = el('button', { type: 'button', class: 'gsi-material-button' });
    const iconWrap = el('div', { class: 'gsi-material-button-icon' });
    iconWrap.innerHTML = GOOGLE_ICON_SVG;
    button.append(
      el('div', { class: 'gsi-material-button-state' }),
      el(
        'div',
        { class: 'gsi-material-button-content-wrapper' },
        iconWrap,
        el('span', { class: 'gsi-material-button-contents', text: 'Sign in with Google' })
      )
    );
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const res = await signIn();
        hint('Mit Google verbunden (' + (res.user?.email || 'Konto aktiv') + ').');
        if (onSuccess) onSuccess(res);
      } catch (err) {
        hint('Google-Anmeldung fehlgeschlagen: ' + (err?.message || 'Abgebrochen'));
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }

  async function exportToGoogleDocs({ title, plainText }) {
    if (!cachedAccessToken) {
      await signIn();
    }
    const cleanTitle = String(title || 'Manuskript').trim();
    const ok = await confirmWorkspaceAction({
      title: 'Als Google Doc erstellen?',
      description: `Soll ein neues Google Doc mit dem Titel „${cleanTitle}“ in deinem Google-Konto angelegt und mit dem aktuellen Manuskripttext befüllt werden?`,
      confirmLabel: 'Google Doc erstellen',
    });
    if (!ok) return null;

    const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cachedAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: cleanTitle }),
    });
    if (!createRes.ok) {
      if (createRes.status === 401) {
        cachedAccessToken = null;
        notify();
      }
      const errBody = await createRes.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || `Google Docs Fehler (HTTP ${createRes.status}).`);
    }
    const doc = await createRes.json();
    const docId = doc.documentId;
    const bodyText = String(plainText || '').trim();
    if (bodyText && docId) {
      const updRes = await fetch(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cachedAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: bodyText.slice(0, 95000),
              },
            },
          ],
        }),
      });
      if (!updRes.ok) {
        const errBody = await updRes.json().catch(() => ({}));
        throw new Error(errBody?.error?.message || `Google Docs Inhalt konnte nicht geschrieben werden (HTTP ${updRes.status}).`);
      }
    }
    return {
      documentId: docId,
      url: `https://docs.google.com/document/d/${encodeURIComponent(docId)}/edit`,
      title: cleanTitle,
    };
  }

  async function addCalendarEvent({ summary, description = '', dateYmd }) {
    if (!cachedAccessToken) {
      await signIn();
    }
    const day = dateYmd || todayYmd();
    const ok = await confirmWorkspaceAction({
      title: 'Termin in Google Kalender eintragen?',
      description: `Soll der Termin „${summary}“ am ${day} in deinem primären Google Kalender angelegt werden?`,
      confirmLabel: 'In Google Kalender speichern',
    });
    if (!ok) return null;

    const nextDay = (() => {
      const d = new Date(`${day}T12:00:00`);
      d.setDate(d.getDate() + 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();

    const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cachedAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary,
        description,
        start: { date: day },
        end: { date: nextDay },
      }),
    });
    if (!res.ok) {
      if (res.status === 401) {
        cachedAccessToken = null;
        notify();
      }
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || `Google Kalender Fehler (HTTP ${res.status}).`);
    }
    return res.json();
  }

  return {
    get state() {
      return { signedIn: Boolean(cachedAccessToken && currentUser), user: currentUser };
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    signIn,
    signOut,
    makeGoogleSignInButton,
    exportToGoogleDocs,
    addCalendarEvent,
  };
}

// ---------------- Main Workspace Suite Initializer ----------------
export function initWorkspaceSuite({
  editor,
  get,
  post,
  hint,
  setSource,
  reveal,
  side,
  dialogs,
  openConnectionsHub,
  reviewDataRef,
  queueReview,
}) {
  const googleClient = createGoogleWorkspaceClient(get, hint);
  let billingState = null;
  let projectStyles = [];
  const THEME_MIGRATION = {
    'academic-light': 'petrol-standard',
    'nordic-studio': 'petrol-standard',
    'obsidian-night': 'night',
    'slate-dark': 'night',
    'midnight-ink': 'night',
    'high-contrast': 'hc-light',
  };

  const DESIGN_THEMES = [
    {
      id: 'petrol-standard',
      name: 'Standard (Petrol)',
      shortName: 'Standard',
      desc: 'Der vertraute ruhige 4writing-Look mit Petrol-Akzent und klarem Weiß.',
      dark: false,
      highContrast: false,
      defaultAccent: '#16665b',
      preview: { canvas: '#f6f8f7', paper: '#ffffff', ink: '#1f2d2e', accent: '#16665b' },
    },
    {
      id: 'night',
      name: 'Nachtmodus',
      shortName: 'Nachtmodus',
      desc: 'Angenehm dunkles Manuskript mit sanft-weißer Schrift ohne Blenden.',
      dark: true,
      highContrast: false,
      defaultAccent: '#1f7a69',
      preview: { canvas: '#14171c', paper: '#1c2027', ink: '#e8e5dd', accent: '#1f7a69' },
    },
    {
      id: 'warm-paper',
      name: 'Warmes Papier',
      shortName: 'Warmes Papier',
      desc: 'Sanfter Elfenbein- und Pergamentton für augenschonendes Lesen.',
      dark: false,
      highContrast: false,
      defaultAccent: '#8c4a27',
      preview: { canvas: '#ece4d5', paper: '#faf6ec', ink: '#2b241d', accent: '#8c4a27' },
    },
    {
      id: 'hc-light',
      name: 'Hoher Kontrast · Hell',
      shortName: 'Hoher Kontrast · Hell',
      desc: 'WCAG 2.2 AA/AAA: Maximaler Kontrast auf reinweißem Grund mit klarem Petrol.',
      dark: false,
      highContrast: true,
      defaultAccent: '#0c594f',
      preview: { canvas: '#e8efed', paper: '#ffffff', ink: '#0a0f10', accent: '#0c594f' },
    },
    {
      id: 'hc-dark',
      name: 'Hoher Kontrast · Dunkel',
      shortName: 'Hoher Kontrast · Dunkel',
      desc: 'WCAG 2.2 AA/AAA: Tiefdunkle Fläche, reinweiße Schrift und leuchtendes Petrol.',
      dark: true,
      highContrast: true,
      defaultAccent: '#39d5be',
      preview: { canvas: '#090d0e', paper: '#111719', ink: '#ffffff', accent: '#39d5be' },
    },
  ];

  const ACCENT_SWATCHES = [
    { label: 'Petrol (4writing)', hex: '#16665b' },
    { label: 'Fjordblau', hex: '#1d4ed8' },
    { label: 'Indigo', hex: '#4338ca' },
    { label: 'Burgunder', hex: '#9f1239' },
    { label: 'Bernstein', hex: '#b45309' },
    { label: 'Graphit', hex: '#334155' },
  ];

  const DEFAULT_APPEARANCE = {
    theme: 'petrol-standard',
    darkKeepWhitePaper: false,
    largeUiText: false,
    reducedMotion: 'system', // system | on | off
    brightness: 100, // 70..115
    accentColor: '',
    statusBarMode: 'accent', // accent | neutral | custom
    statusBarColor: '#1f2d2e',
    paperTint: 'theme', // theme | white | ivory | soft-gray | custom
    paperCustomColor: '#ffffff',
    density: 'normal', // compact | normal | spacious
    cornerStyle: 'default', // sharp | default | soft
    railPos: 'left', // left | right | hidden
    railWidth: 220,
    sidePos: 'right', // right | left
    sideWidth: 370,
    ribbonMode: 'full', // full | compact | hidden
    ribbonPos: 'top', // top | bottom
    statusPos: 'bottom', // bottom | top | hidden
    paneOrder: 'editor-first', // editor-first | pdf-first
    visible: {
      titlePath: true,
      titleSave: true,
      titleReading: true,
      titleLang: true,
      titleMode: true,
      statusActivity: true,
      statusState: true,
      statusPdf: true,
      statusWordCount: true,
      statusLang: true,
      statusStyle: true,
      statusTemplate: true,
      statusCloud: true,
      statusGithub: true,
      statusAutosave: true,
      railOrg: true,
      railBilling: true,
    },
    hiddenRibbonTabs: [],
  };

  function parseHexRgb(hex) {
    const clean = String(hex || '').trim().replace(/^#/, '');
    if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }

  function pickContrastInk(hex) {
    const rgb = parseHexRgb(hex);
    if (!rgb) return '#ffffff';
    const [r, g, b] = rgb.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return lum > 0.42 ? '#0f172a' : '#ffffff';
  }

  function makeSoftTint(hex, isDark) {
    const rgb = parseHexRgb(hex);
    if (!rgb) return '';
    return isDark
      ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.22)`
      : `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.13)`;
  }

  let appearance = (() => {
    try {
      const raw = JSON.parse(localStorage.getItem('manuscript-ws-appearance') || '{}');
      const migratedTheme = THEME_MIGRATION[raw.theme] || raw.theme || DEFAULT_APPEARANCE.theme;
      const validTheme = DESIGN_THEMES.some((t) => t.id === migratedTheme) ? migratedTheme : DEFAULT_APPEARANCE.theme;
      return {
        ...DEFAULT_APPEARANCE,
        ...raw,
        theme: validTheme,
        visible: { ...DEFAULT_APPEARANCE.visible, ...(raw.visible || {}) },
        hiddenRibbonTabs: Array.isArray(raw.hiddenRibbonTabs) ? raw.hiddenRibbonTabs : [],
      };
    } catch {
      return { ...DEFAULT_APPEARANCE, visible: { ...DEFAULT_APPEARANCE.visible }, hiddenRibbonTabs: [] };
    }
  })();

  const saveAppearance = () => {
    try {
      localStorage.setItem('manuscript-ws-appearance', JSON.stringify(appearance));
    } catch {}
    applyWorkspaceAppearance();
  };

  const setElVisible = (elOrSelector, show) => {
    const node = typeof elOrSelector === 'string' ? document.querySelector(elOrSelector) : elOrSelector;
    if (!node) return;
    node.classList.toggle('ws-user-hidden', !show);
  };

  const motionMediaQuery = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function isReducedMotionActive() {
    if (appearance.reducedMotion === 'on') return true;
    if (appearance.reducedMotion === 'off') return false;
    return Boolean(motionMediaQuery?.matches);
  }

  if (motionMediaQuery && !window.__wsMotionListenerWired) {
    window.__wsMotionListenerWired = true;
    motionMediaQuery.addEventListener?.('change', () => {
      if (appearance.reducedMotion === 'system') applyWorkspaceAppearance();
    });
  }

  function applyWorkspaceAppearance() {
    const body = document.body;
    const root = document.documentElement;
    if (!body) return;
    const themeId = THEME_MIGRATION[appearance.theme] || appearance.theme;
    const themeObj = DESIGN_THEMES.find((t) => t.id === themeId) || DESIGN_THEMES[0];
    const isDark = Boolean(themeObj.dark);
    const isHC = Boolean(themeObj.highContrast);

    body.dataset.theme = themeObj.id;
    body.classList.toggle('theme-dark', isDark);
    body.classList.toggle('theme-hc', isHC);
    body.classList.toggle('dark-white-paper', isDark && !isHC && Boolean(appearance.darkKeepWhitePaper));
    body.classList.toggle('large-ui-text', Boolean(appearance.largeUiText));
    body.classList.toggle('reduced-motion', isReducedMotionActive());
    body.dataset.density = appearance.density || 'normal';
    body.dataset.corners = appearance.cornerStyle || 'default';
    body.dataset.railPos = appearance.railPos || 'left';
    body.dataset.sidePos = appearance.sidePos || 'right';
    body.dataset.ribbonMode = appearance.ribbonMode || 'full';
    body.dataset.ribbonPos = appearance.ribbonPos || 'top';
    body.dataset.statusPos = appearance.statusPos || 'bottom';
    body.dataset.paneOrder = appearance.paneOrder || 'editor-first';

    // Colors (in high-contrast modes keep guaranteed WCAG AAA/AA tokens untouched by custom overrides)
    const effAccent = !isHC && /^#[0-9a-f]{6}$/i.test(appearance.accentColor || '') ? appearance.accentColor : '';
    if (effAccent) {
      body.style.setProperty('--accent', effAccent);
      body.style.setProperty('--accent-soft', makeSoftTint(effAccent, isDark));
      body.style.setProperty('--accent-ink', pickContrastInk(effAccent));
    } else {
      body.style.removeProperty('--accent');
      body.style.removeProperty('--accent-soft');
      body.style.removeProperty('--accent-ink');
    }

    const activeAccentHex = effAccent || themeObj.defaultAccent;
    if (appearance.statusBarMode === 'neutral') {
      body.style.setProperty('--status-bg', isDark ? '#151c29' : '#243637');
      body.style.setProperty('--status-ink', '#f8fafc');
    } else if (appearance.statusBarMode === 'custom' && /^#[0-9a-f]{6}$/i.test(appearance.statusBarColor || '')) {
      body.style.setProperty('--status-bg', appearance.statusBarColor);
      body.style.setProperty('--status-ink', pickContrastInk(appearance.statusBarColor));
    } else {
      body.style.setProperty('--status-bg', activeAccentHex);
      body.style.setProperty('--status-ink', pickContrastInk(activeAccentHex));
    }

    // Brightness (safe overlay dimming / gentle brightening — never breaks position:fixed in Reading Mode!)
    const brightPct = Math.max(70, Math.min(115, Number(appearance.brightness) || 100));
    const dimAlpha = brightPct < 100 ? ((100 - brightPct) / 100) * 1.15 : 0;
    const brightAlpha = brightPct > 100 ? ((brightPct - 100) / 100) * 0.55 : 0;
    root.style.setProperty('--dim-alpha', dimAlpha.toFixed(3));
    root.style.setProperty('--bright-alpha', brightAlpha.toFixed(3));
    root.dataset.brightnessMode = brightPct < 100 ? 'dim' : brightPct > 100 ? 'bright' : 'normal';

    const paperMap = {
      white: '#ffffff',
      ivory: '#faf6ec',
      'soft-gray': '#f3f5f6',
    };
    const isCustomPaper = appearance.paperTint === 'custom' && /^#[0-9a-f]{6}$/i.test(appearance.paperCustomColor || '');
    const isLightPaperOverride = Boolean(paperMap[appearance.paperTint]) && !(isDark && !appearance.darkKeepWhitePaper);
    if (isCustomPaper) {
      const ink = pickContrastInk(appearance.paperCustomColor);
      body.style.setProperty('--surface-page', appearance.paperCustomColor);
      body.style.setProperty('--surface-page-ink', ink);
      body.style.setProperty('--doc-ink', ink);
      body.style.setProperty('--doc-muted', ink === '#ffffff' ? '#a6b2c2' : '#4a5c63');
    } else if (isLightPaperOverride) {
      body.style.setProperty('--surface-page', paperMap[appearance.paperTint]);
      body.style.setProperty('--surface-page-ink', '#1c2728');
      body.style.removeProperty('--doc-ink');
      body.style.removeProperty('--doc-muted');
    } else {
      body.style.removeProperty('--surface-page');
      body.style.removeProperty('--surface-page-ink');
      body.style.removeProperty('--doc-ink');
      body.style.removeProperty('--doc-muted');
    }

    // Sidebar widths
    const railW = Math.max(180, Math.min(340, Number(appearance.railWidth) || 220));
    const sideW = Math.max(280, Math.min(540, Number(appearance.sideWidth) || 370));
    root.style.setProperty('--rail', `${railW}px`);
    root.style.setProperty('--side', `${sideW}px`);

    // Grid arrangement using named areas (all combinations of railPos x sidePos x statusPos x ribbonPos)
    const railPos = appearance.railPos || 'left';
    const sidePos = appearance.sidePos || 'right';
    const statusPos = appearance.statusPos || 'bottom';
    const ribbonPos = appearance.ribbonPos || 'top';

    const middleRow = sidePos === 'left' ? 'side main' : 'main side';
    const topBand = ribbonPos === 'bottom'
      ? (statusPos === 'top' ? ['status status', middleRow, 'header header'] : [middleRow, 'header header', 'status status'])
      : (statusPos === 'top' ? ['status status', 'header header', middleRow] : ['header header', middleRow, 'status status']);

    const rowsDef = topBand.map((r) => (r === middleRow ? 'minmax(0,1fr)' : 'auto')).join(' ');
    let colsDef = '';
    let areasDef = '';
    if (railPos === 'hidden') {
      colsDef = sidePos === 'left' ? 'auto minmax(0,1fr)' : 'minmax(0,1fr) auto';
      areasDef = topBand.map((r) => `"${r}"`).join(' ');
    } else if (railPos === 'right') {
      colsDef = sidePos === 'left'
        ? 'auto minmax(0,1fr) var(--rail-gap,6px) var(--rail-eff,var(--rail,220px))'
        : 'minmax(0,1fr) auto var(--rail-gap,6px) var(--rail-eff,var(--rail,220px))';
      areasDef = topBand.map((r) => `"${r} railsize rail"`).join(' ');
    } else {
      colsDef = sidePos === 'left'
        ? 'var(--rail-eff,var(--rail,220px)) var(--rail-gap,6px) auto minmax(0,1fr)'
        : 'var(--rail-eff,var(--rail,220px)) var(--rail-gap,6px) minmax(0,1fr) auto';
      areasDef = topBand.map((r) => `"rail railsize ${r}"`).join(' ');
    }

    body.style.gridTemplateColumns = colsDef;
    body.style.gridTemplateRows = rowsDef;
    body.style.gridTemplateAreas = areasDef;

    // Show restore button in title bar whenever project rail is hidden
    const restoreBtn = document.getElementById('rail-restore-btn');
    if (restoreBtn) restoreBtn.hidden = railPos !== 'hidden';

    // Element visibility toggles
    const v = appearance.visible || DEFAULT_APPEARANCE.visible;
    setElVisible('#filepath', v.titlePath !== false);
    setElVisible('#save-chip', v.titleSave !== false);
    setElVisible('#title-reading-btn', v.titleReading !== false);
    setElVisible('#top-lang-btn', v.titleLang !== false);
    setElVisible('#title-row .editor-mode', v.titleMode !== false);

    setElVisible('#activity-indicator', v.statusActivity !== false);
    setElVisible('#status-bar #state', v.statusState !== false);
    setElVisible('#status-pdf-chip', v.statusPdf !== false);
    setElVisible('#status-bar .word-count', v.statusWordCount !== false);
    setElVisible('#status-lang-chip', v.statusLang !== false);
    setElVisible('#status-style-chip', v.statusStyle !== false);
    setElVisible('#status-template-chip', v.statusTemplate !== false);
    setElVisible('#status-cloud-chip', v.statusCloud !== false);
    setElVisible('#status-bar #github-who', v.statusGithub !== false);
    setElVisible('#status-autosave-label', v.statusAutosave !== false);

    setElVisible('#ws-rail-org', v.railOrg !== false);
    setElVisible('#ws-rail-billing', v.railBilling !== false);

    const hiddenTabs = new Set(appearance.hiddenRibbonTabs || []);
    document.querySelectorAll('#tab-row [role="tab"]').forEach((tabBtn) => {
      const label = (tabBtn.dataset.tabName || tabBtn.textContent || '').trim();
      if (!tabBtn.dataset.tabName && label) tabBtn.dataset.tabName = label;
      tabBtn.classList.toggle('ws-user-hidden', hiddenTabs.has(label));
    });

    try {
      document.dispatchEvent(new CustomEvent('manuscript-appearance-changed', { detail: { ...appearance } }));
    } catch {}
  }

  window.manuscriptAppearance = {
    get: () => ({ ...appearance }),
    themes: DESIGN_THEMES,
    update: (patch = {}) => {
      if (patch && typeof patch === 'object') {
        if (patch.theme && patch.theme !== appearance.theme) {
          const nextId = THEME_MIGRATION[patch.theme] || patch.theme;
          patch.theme = nextId;
          const nextTheme = DESIGN_THEMES.find((t) => t.id === nextId);
          if (nextTheme?.dark && appearance.paperTint !== 'theme') {
            appearance.paperTint = 'theme';
          }
        }
        Object.assign(appearance, patch);
        saveAppearance();
      }
    },
    open: (tab = 'design') => openAppearanceModal(tab),
    openDarstellung: () => openDarstellungModal(),
  };

  // Compact ribbon peek behavior: clicking any tab reveals ribbon; clicking editor folds it back
  if (!window.__wsCompactRibbonWired) {
    window.__wsCompactRibbonWired = true;
    document.addEventListener('click', (ev) => {
      if (document.body.dataset.ribbonMode !== 'compact') return;
      if (ev.target?.closest?.('#tab-row [role="tab"]')) {
        document.body.classList.add('ribbon-peek');
      } else if (!ev.target?.closest?.('#ribbon') && !ev.target?.closest?.('#tab-row')) {
        document.body.classList.remove('ribbon-peek');
      }
    });
  }

  let settings = (() => {
    try {
      return {
        autoSave: true,
        autoSnapshots: true,
        fastWordMode: true,
        remindersEnabled: true,
        ...JSON.parse(localStorage.getItem('manuscript-ws-settings') || '{}'),
      };
    } catch {
      return { autoSave: true, autoSnapshots: true, fastWordMode: true, remindersEnabled: true };
    }
  })();

  const saveSettings = () => {
    try {
      localStorage.setItem('manuscript-ws-settings', JSON.stringify(settings));
    } catch {}
    document.body.classList.toggle('ws-fast-mode', Boolean(settings.fastWordMode));
  };
  saveSettings();

  // =========================================================================
  // 1. LIVE PROJECT FORMATVORLAGEN CSS + 12+ STYLE DESIGNER MODAL
  // =========================================================================
  let styleTag = document.getElementById('project-word-styles');
  if (!styleTag) {
    styleTag = document.createElement('style');
    styleTag.id = 'project-word-styles';
    document.head.append(styleTag);
  }

  async function loadProjectStyles() {
    try {
      const data = await get('/project/styles');
      if (data?.ok) {
        projectStyles = data.styles || [];
        styleTag.textContent = data.css || '';
      }
    } catch {}
    return projectStyles;
  }
  loadProjectStyles();

  function applyStyleToCurrentParagraph(styleId) {
    const prose = document.getElementById('word-prose');
    const sel = window.getSelection();
    const row = sel?.anchorNode
      ? (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest?.('#word-prose [data-block]')
      : prose?.querySelector('[data-editable-row]');
    if (!row) {
      hint('Bitte zuerst einen Absatz im Manuskript anklicken.');
      return;
    }
    // Instant 0-ms visual update on the active DOM paragraph (no full DOM rebuild!)
    row.dataset.wordStyle = styleId;
    // Also persist % word-p: style=<id> in LaTeX source smoothly
    const text = row.innerText.trim().slice(0, 50);
    const src = editor.value || '';
    const idx = text ? src.indexOf(text) : -1;
    if (idx >= 0) {
      const lineStart = src.lastIndexOf('\n', idx) + 1;
      const prevLineStart = lineStart > 1 ? src.lastIndexOf('\n', lineStart - 2) + 1 : 0;
      const prevLine = src.slice(prevLineStart, lineStart).trim();
      let nextSrc = src;
      if (/^%\s*word-p:/i.test(prevLine)) {
        const cleaned = prevLine.replace(/,?\s*style=[a-z0-9_-]+/gi, '').replace(/^%\s*word-p:\s*,?/, '% word-p: ');
        const updatedLine = `${cleaned}${cleaned.trim().endsWith(':') ? '' : ', '}style=${styleId}\n`;
        nextSrc = src.slice(0, prevLineStart) + updatedLine + src.slice(lineStart);
      } else {
        nextSrc = src.slice(0, lineStart) + `% word-p: style=${styleId}\n` + src.slice(lineStart);
      }
      editor.value = nextSrc;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const found = projectStyles.find((s) => s.id === styleId);
    hint(`Formatvorlage „${found?.name || styleId}“ angewendet.`);
  }

  async function openStylesDesigner() {
    await loadProjectStyles();
    const dlg = el('dialog', { class: 'ws-modal ws-styles-modal', id: 'word-styles-designer' });
    let activeId = projectStyles[0]?.id || 'standard';
    let draft = { ...(projectStyles.find((s) => s.id === activeId) || projectStyles[0]) };

    const listCol = el('div', { class: 'ws-styles-list' });
    const formCol = el('div', { class: 'ws-styles-editor' });
    const previewBox = el('div', { class: 'ws-style-preview' });
    const statusLine = el('div', { class: 'ws-modal-status' });

    const FONT_MAP = {
      times: '"Times New Roman", "Liberation Serif", Times, serif',
      serif: 'Georgia, "Liberation Serif", serif',
      palatino: '"Palatino Linotype", Palatino, serif',
      sans: '"Liberation Sans", "Segoe UI", Arial, sans-serif',
      calibri: 'Calibri, "Segoe UI", sans-serif',
      mono: '"JetBrains Mono", Consolas, monospace',
    };

    const paintPreview = () => {
      previewBox.textContent =
        draft.id === 'title'
          ? 'Nachhaltige Materialsysteme in der modernen Fertigung'
          : draft.id === 'code'
            ? 'const convergence = iterateModel(matrix, 1e-6);'
            : 'Beispielabsatz in deiner Formatvorlage: Alle Schrift-, Absatz-, Rahmen- und Ausrichtungseigenschaften wirken 1:1 in der Word-Ansicht und im kompilierten PDF.';
      previewBox.style.fontFamily = FONT_MAP[draft.fontFamily] || FONT_MAP.times;
      previewBox.style.fontSize = `${draft.fontSizePt}pt`;
      previewBox.style.fontWeight = draft.bold ? '700' : '400';
      previewBox.style.fontStyle = draft.italic ? 'italic' : 'normal';
      previewBox.style.textDecoration = [draft.underline ? 'underline' : '', draft.strike ? 'line-through' : ''].filter(Boolean).join(' ') || 'none';
      previewBox.style.textTransform = draft.textTransform || 'none';
      previewBox.style.color = draft.color || '#1b2428';
      previewBox.style.backgroundColor = draft.highlight || draft.shading || '#ffffff';
      previewBox.style.textAlign = draft.align || 'left';
      previewBox.style.lineHeight = String(draft.lineHeight || 1.45);
      previewBox.style.paddingLeft = `${0.8 + Number(draft.indentLeftEm || 0)}em`;
      previewBox.style.textIndent = `${Number(draft.firstLineEm || 0)}em`;
      previewBox.style.border =
        draft.border === 'box' ? '1px solid #9aa4ad' : '1px solid #e1e7e5';
      previewBox.style.borderBottom = draft.border === 'bottom' ? '2px solid #4d5d63' : '';
      previewBox.style.borderTop = draft.border === 'top' ? '2px solid #4d5d63' : '';
      previewBox.style.borderLeft = draft.border === 'left' ? '2px solid #16665b' : '';
    };

    const paintList = () => {
      listCol.replaceChildren(
        el(
          'div',
          { class: 'ws-styles-list-head' },
          el('strong', { text: `Vorlagen (${projectStyles.length})` }),
          btn('+ Neu', () => {
            const customId = 'eigen-' + Date.now().toString(36).slice(-4);
            draft = {
              ...projectStyles[0],
              id: customId,
              name: 'Eigene Vorlage',
              builtIn: false,
              latexTarget: 'prose',
            };
            activeId = customId;
            paintList();
            paintForm();
          }, { class: 'primary ws-btn-sm', id: 'ws-new-style-btn' })
        ),
        ...projectStyles.map((s) => {
          const item = el(
            'button',
            {
              type: 'button',
              class: 'ws-style-item' + (s.id === activeId ? ' active' : ''),
              onclick: () => {
                activeId = s.id;
                draft = { ...s };
                paintList();
                paintForm();
              },
            },
            el('span', { class: 'ws-style-item-name', text: s.name }),
            el('span', { class: 'ws-style-item-meta', text: `${s.fontSizePt} pt · ${s.builtIn ? 'Standard' : 'Eigene'}` })
          );
          return item;
        })
      );
    };

    const fieldRow = (label, ctrl) => el('label', { class: 'ws-field' }, el('span', { text: label }), ctrl);

    const paintForm = () => {
      const nameInput = el('input', {
        type: 'text',
        value: draft.name || '',
        oninput: (e) => {
          draft.name = e.target.value;
        },
      });
      const familySel = el(
        'select',
        {
          onchange: (e) => {
            draft.fontFamily = e.target.value;
            paintPreview();
          },
        },
        ...[
          ['times', 'Times New Roman'],
          ['serif', 'Georgia (Serif)'],
          ['palatino', 'Palatino'],
          ['sans', 'Arial / Liberation Sans'],
          ['calibri', 'Calibri'],
          ['mono', 'JetBrains Mono (Code)'],
        ].map(([val, lbl]) => el('option', { value: val, text: lbl, selected: draft.fontFamily === val }))
      );
      const sizeInput = el('input', {
        type: 'number',
        min: 7,
        max: 36,
        step: 0.5,
        value: draft.fontSizePt,
        oninput: (e) => {
          draft.fontSizePt = Number(e.target.value) || 11;
          paintPreview();
        },
      });
      const sizeDownBtn = btn('A↓', () => {
        draft.fontSizePt = Math.max(7, Number((Number(draft.fontSizePt || 11) - 1).toFixed(1)));
        sizeInput.value = String(draft.fontSizePt);
        paintPreview();
      }, { class: 'ws-btn-sm', title: 'Schriftgrad verkleinern' });
      const sizeUpBtn = btn('A↑', () => {
        draft.fontSizePt = Math.min(36, Number((Number(draft.fontSizePt || 11) + 1).toFixed(1)));
        sizeInput.value = String(draft.fontSizePt);
        paintPreview();
      }, { class: 'ws-btn-sm', title: 'Schriftgrad vergrößern' });
      const sizeGroup = el('div', { style: 'display:flex;gap:4px;align-items:center' }, sizeInput, sizeDownBtn, sizeUpBtn);
      const toggleBtn = (lbl, prop, title, exclusiveProp = '') => {
        const b = btn(
          lbl,
          () => {
            draft[prop] = !draft[prop];
            if (draft[prop] && exclusiveProp) draft[exclusiveProp] = false;
            paintForm();
          },
          { 'aria-pressed': String(Boolean(draft[prop])), title }
        );
        return b;
      };
      const alignSel = el(
        'select',
        {
          onchange: (e) => {
            draft.align = e.target.value;
            paintPreview();
          },
        },
        ...[
          ['left', 'Linksbündig'],
          ['center', 'Zentriert'],
          ['right', 'Rechtsbündig'],
          ['justify', 'Blocksatz'],
        ].map(([val, lbl]) => el('option', { value: val, text: lbl, selected: draft.align === val }))
      );
      const caseSel = el(
        'select',
        {
          onchange: (e) => {
            draft.textTransform = e.target.value;
            paintPreview();
          },
        },
        ...[
          ['none', 'Normal'],
          ['uppercase', 'GROSSBUCHSTABEN'],
          ['lowercase', 'kleinbuchstaben'],
          ['capitalize', 'Jedes Wort Groß'],
        ].map(([val, lbl]) => el('option', { value: val, text: lbl, selected: draft.textTransform === val }))
      );
      const colorInput = el('input', {
        type: 'color',
        value: draft.color || '#1b2428',
        oninput: (e) => {
          draft.color = e.target.value;
          paintPreview();
        },
      });
      const highlightSel = el(
        'select',
        {
          onchange: (e) => {
            draft.highlight = e.target.value;
            paintPreview();
          },
        },
        ...[
          ['', 'Keine Hervorhebung'],
          ['#fff380', 'Gelb'],
          ['#c8f7c5', 'Hellgrün'],
          ['#bae6fd', 'Hellblau'],
          ['#fbcfe8', 'Rosa'],
          ['#fed7aa', 'Pfirsich'],
        ].map(([val, lbl]) => el('option', { value: val, text: lbl, selected: (draft.highlight || '') === val }))
      );
      const shadingSel = el(
        'select',
        {
          onchange: (e) => {
            draft.shading = e.target.value;
            paintPreview();
          },
        },
        ...[
          ['', 'Keine Schattierung'],
          ['#f6f8f7', 'Sanftes Grau'],
          ['#eef5f3', 'Petrol-Tönung'],
          ['#fef9c3', 'Warmgelb'],
          ['#eff6ff', 'Eisblau'],
        ].map(([val, lbl]) => el('option', { value: val, text: lbl, selected: (draft.shading || '') === val }))
      );
      const borderSel = el(
        'select',
        {
          onchange: (e) => {
            draft.border = e.target.value;
            paintPreview();
          },
        },
        ...[
          ['none', 'Kein Rahmen'],
          ['bottom', 'Linie unten'],
          ['top', 'Linie oben'],
          ['left', 'Akzentlinie links'],
          ['box', 'Kompletter Rahmen'],
        ].map(([val, lbl]) => el('option', { value: val, text: lbl, selected: (draft.border || 'none') === val }))
      );
      const listStyleSel = el(
        'select',
        {
          onchange: (e) => {
            draft.listStyle = e.target.value;
            paintPreview();
          },
        },
        ...[
          ['none', 'Keine Liste'],
          ['bullet', '• Aufzählungszeichen'],
          ['number', '1. Nummerierung'],
          ['letter', 'a) Buchstaben'],
          ['arrow', '→ Pfeile'],
        ].map(([val, lbl]) => el('option', { value: val, text: lbl, selected: (draft.listStyle || 'none') === val }))
      );
      const lhInput = el('input', {
        type: 'number',
        min: 1,
        max: 3,
        step: 0.05,
        value: draft.lineHeight || 1.45,
        oninput: (e) => {
          draft.lineHeight = Number(e.target.value) || 1.45;
          paintPreview();
        },
      });
      const spaceBefore = el('input', {
        type: 'number',
        min: 0,
        max: 48,
        value: draft.spaceBeforePt || 0,
        oninput: (e) => {
          draft.spaceBeforePt = Number(e.target.value) || 0;
          paintPreview();
        },
      });
      const spaceAfter = el('input', {
        type: 'number',
        min: 0,
        max: 48,
        value: draft.spaceAfterPt || 6,
        oninput: (e) => {
          draft.spaceAfterPt = Number(e.target.value) || 0;
          paintPreview();
        },
      });
      const indentLeft = el('input', {
        type: 'number',
        min: 0,
        max: 6,
        step: 0.2,
        value: draft.indentLeftEm || 0,
        oninput: (e) => {
          draft.indentLeftEm = Number(e.target.value) || 0;
          paintPreview();
        },
      });
      const firstLine = el('input', {
        type: 'number',
        min: 0,
        max: 4,
        step: 0.2,
        value: draft.firstLineEm || 0,
        oninput: (e) => {
          draft.firstLineEm = Number(e.target.value) || 0;
          paintPreview();
        },
      });

      const saveBtn = btn(
        'Formatvorlage speichern',
        async () => {
          statusLine.textContent = 'Wird gespeichert …';
          try {
            const res = await post('/project/styles', { style: draft }, 'save-style');
            projectStyles = res.styles || projectStyles;
            styleTag.textContent = res.css || styleTag.textContent;
            activeId = res.style?.id || activeId;
            draft = { ...res.style };
            paintList();
            statusLine.textContent = `„${draft.name}“ gespeichert und sofort in Word & PDF aktiv.`;
            document.dispatchEvent(new CustomEvent('manuscript-live-preview-refresh'));
          } catch (err) {
            statusLine.textContent = err.message;
          }
        },
        { class: 'primary' }
      );

      const applyBtn = btn('Auf Absatz anwenden', async () => {
        try {
          const res = await post('/project/styles', { style: draft }, 'save-style');
          projectStyles = res.styles || projectStyles;
          styleTag.textContent = res.css || styleTag.textContent;
          applyStyleToCurrentParagraph(res.style.id);
          dlg.close();
        } catch (err) {
          statusLine.textContent = err.message;
        }
      });

      const delBtn = !draft.builtIn
        ? btn(
            'Löschen',
            async () => {
              const res = await fetch(`/project/styles/${encodeURIComponent(draft.id)}`, { method: 'DELETE' }).then((r) => r.json());
              if (res?.ok) {
                projectStyles = res.styles || [];
                styleTag.textContent = res.css || '';
                activeId = projectStyles[0]?.id || 'standard';
                draft = { ...projectStyles[0] };
                paintList();
                paintForm();
                statusLine.textContent = 'Eigene Formatvorlage entfernt.';
              }
            },
            { class: 'quiet' }
          )
        : null;

      formCol.replaceChildren(
        el('div', { class: 'ws-grid2' }, fieldRow('Name der Formatvorlage', nameInput), fieldRow('Schriftart', familySel)),
        el(
          'div',
          { class: 'ws-grid3' },
          fieldRow('Größe (pt)', sizeGroup),
          fieldRow('Ausrichtung', alignSel),
          fieldRow('Groß-/Kleinschreibung', caseSel)
        ),
        el(
          'div',
          { class: 'ws-toggle-strip' },
          toggleBtn('F', 'bold', 'Fett'),
          toggleBtn('K', 'italic', 'Kursiv'),
          toggleBtn('U', 'underline', 'Unterstrichen'),
          toggleBtn('abc', 'strike', 'Durchgestrichen'),
          toggleBtn('x₂', 'subscript', 'Tiefgestellt', 'superscript'),
          toggleBtn('x²', 'superscript', 'Hochgestellt', 'subscript'),
          el('label', { class: 'ws-inline-color' }, el('span', { text: 'Farbe' }), colorInput)
        ),
        el(
          'div',
          { class: 'ws-grid3' },
          fieldRow('Texthervorhebung', highlightSel),
          fieldRow('Schattierung', shadingSel),
          fieldRow('Rahmenlinie', borderSel)
        ),
        el(
          'div',
          { class: 'ws-grid3' },
          fieldRow('Zeilenabstand', lhInput),
          fieldRow('Abstand vor (pt)', spaceBefore),
          fieldRow('Abstand nach (pt)', spaceAfter)
        ),
        el(
          'div',
          { class: 'ws-grid3' },
          fieldRow('Einzug links (em)', indentLeft),
          fieldRow('Erstzeileneinzug (em)', firstLine),
          fieldRow('Listenstil', listStyleSel)
        ),
        el('div', { class: 'ws-preview-label', text: 'Live-Vorschau (Word & PDF)' }),
        previewBox,
        statusLine,
        el('div', { class: 'ws-modal-actions' }, delBtn, applyBtn, saveBtn)
      );
      paintPreview();
    };

    dlg.append(
      el(
        'div',
        { class: 'ws-modal-head' },
        el(
          'div',
          {},
          el('h2', { text: 'Formatvorlagen (Akademisches Set + Eigene)' }),
          el('p', { class: 'muted', text: 'Bearbeite alle 12 Standardvorlagen oder erstelle eigene Vorlagen mit sämtlichen Word-Formatfunktionen.' })
        ),
        el(
          'div',
          { class: 'ws-head-btns' },
          btn(
            'Zurücksetzen',
            async () => {
              const res = await post('/project/styles/reset', {}, 'reset-styles');
              projectStyles = res.styles || [];
              styleTag.textContent = res.css || '';
              activeId = projectStyles[0]?.id || 'standard';
              draft = { ...projectStyles[0] };
              paintList();
              paintForm();
              statusLine.textContent = 'Alle 12 akademischen Standardvorlagen wurden wiederhergestellt.';
            },
            { class: 'quiet' }
          ),
          btn('Schließen', () => dlg.close(), { class: 'quiet' })
        )
      ),
      el('div', { class: 'ws-styles-split' }, listCol, formCol)
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    paintList();
    paintForm();
    dlg.showModal();
  }

  // Wire existing "Formatvorlagen" button in Word Start ribbon (or add one if absent)
  const wireStylesBtn = () => {
    const existing = [...document.querySelectorAll('#word-tools button, .ribbon button')].find((b) =>
      /formatvorlag/i.test(b.textContent || '')
    );
    if (existing && !existing.dataset.wsDesigner) {
      existing.dataset.wsDesigner = '1';
      existing.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          openStylesDesigner();
        },
        true
      );
    }
  };
  setTimeout(wireStylesBtn, 250);

  // =========================================================================
  // 2. TOP-BAR PUSH / SYNC BUTTON & POPOVER (GitHub + Google Docs + Clouds)
  // =========================================================================
  function mountTopBarSyncButton() {
    const statusBar = document.getElementById('status-bar');
    if (!statusBar || document.getElementById('quick-push-btn')) return;

    const pushBtn = btn('Push / Sync ▴', () => toggleSyncPopover(), {
      id: 'quick-push-btn',
      class: 'ws-push-btn',
      'data-i18n': 'btn_push_sync',
      title: 'Direkt auf GitHub (Repo/Branch), Google Docs oder Cloud-Ordner pushen',
    });
    const autoLabel = document.getElementById('status-autosave-label');
    if (autoLabel) autoLabel.before(pushBtn);
    else statusBar.append(pushBtn);
  }

  let activePopover = null;
  async function toggleSyncPopover() {
    if (activePopover) {
      activePopover.remove();
      activePopover = null;
      return;
    }
    const anchor = document.getElementById('quick-push-btn');
    const pop = el('div', { class: 'ws-popover', id: 'quick-sync-popover', role: 'dialog', 'aria-label': 'Push und Sync' });
    const status = el('div', { class: 'ws-pop-status' });
    const body = el('div', { class: 'ws-pop-body' }, el('p', { class: 'muted', text: 'Lade verbundene Ziele …' }));
    pop.append(
      el('div', { class: 'ws-pop-head' }, el('strong', { text: 'Push & Sync' }), btn('×', () => { pop.remove(); activePopover = null; }, { class: 'quiet ws-btn-sm' })),
      body,
      status
    );
    document.body.append(pop);
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.55) {
        pop.style.bottom = `${Math.round(window.innerHeight - r.top + 8)}px`;
        pop.style.top = 'auto';
      } else {
        pop.style.top = `${Math.round(r.bottom + 6)}px`;
      }
      pop.style.right = `${Math.max(12, Math.round(window.innerWidth - r.right))}px`;
    }
    activePopover = pop;

    const closeOnOutside = (e) => {
      if (!pop.contains(e.target) && e.target !== anchor) {
        pop.remove();
        activePopover = null;
        document.removeEventListener('pointerdown', closeOnOutside);
      }
    };
    setTimeout(() => document.addEventListener('pointerdown', closeOnOutside), 0);

    try {
      const [gh, conn] = await Promise.all([
        get('/github/who').catch(() => ({})),
        get('/api/connections').catch(() => ({})),
      ]);

      // Section A: GitHub
      const ghSec = el('div', { class: 'ws-pop-section' });
      const ghTitle = el('div', { class: 'ws-pop-sec-head' }, el('strong', { text: 'GitHub Repository' }), el('span', { class: gh.logged_in ? 'ws-state-ok' : 'ws-state-off', text: gh.logged_in ? (gh.account || 'Verbunden') : 'Nicht verbunden' }));
      ghSec.append(ghTitle);
      if (gh.logged_in) {
        const repoText = el('div', { class: 'ws-pop-meta', text: gh.repository || 'Kein Repository gewählt' });
        const msgInput = el('input', { type: 'text', placeholder: 'Commit-Nachricht (z. B. Abschnitt 3 aktualisiert)', value: 'Manuskript aktualisiert' });
        const pushGhBtn = btn(
          'Jetzt auf GitHub pushen',
          async () => {
            pushGhBtn.disabled = true;
            status.textContent = 'Pushe auf GitHub …';
            try {
              const res = await post('/github/push', { message: msgInput.value.trim() || 'Manuskript aktualisiert' }, 'github-push');
              status.textContent = res.message || 'Erfolgreich auf GitHub gepusht.';
              hint('Manuskript erfolgreich auf GitHub gepusht.');
            } catch (err) {
              status.textContent = err.message;
            } finally {
              pushGhBtn.disabled = false;
            }
          },
          { class: 'primary ws-btn-sm' }
        );
        const repoBtn = btn('Repo / Branch wählen', () => {
          pop.remove();
          activePopover = null;
          document.getElementById('open-github')?.click();
        }, { class: 'quiet ws-btn-sm' });
        ghSec.append(repoText, msgInput, el('div', { class: 'ws-pop-row' }, pushGhBtn, repoBtn));
      } else {
        ghSec.append(
          el('p', { class: 'muted', text: 'Einmal unter Verbindungen anmelden – Zugangsdaten bleiben ab sofort dauerhaft gespeichert.' }),
          btn('GitHub verbinden', () => { pop.remove(); activePopover = null; openConnectionsHub('apps'); }, { class: 'quiet ws-btn-sm' })
        );
      }

      // Section A2: Zenodo (First-class equal to GitHub · DOI & Open Science)
      const zenSec = el('div', { class: 'ws-pop-section' });
      const zen = await get('/api/zenodo/status').catch(() => ({ connected: false }));
      zenSec.append(
        el(
          'div',
          { class: 'ws-pop-sec-head' },
          el('strong', { text: 'Zenodo (DOI-Archiv)' }),
          el('span', {
            class: zen.connected ? 'ws-state-ok' : 'ws-state-off',
            text: zen.connected ? (zen.sandbox ? 'Sandbox' : 'Verbunden') : 'Nicht verbunden',
          })
        )
      );
      if (zen.connected) {
        const pushZenBtn = btn('Auf Zenodo hochladen (DOI)', () => {
          pop.remove();
          activePopover = null;
          window.manuscriptOpenZenodoPush?.();
        }, { class: 'primary ws-btn-sm' });
        zenSec.append(
          el('p', { class: 'muted', text: 'Lädt .tex, .bib, supplementary.tex, .zenodo.json & CITATION.cff als DOI-Entwurf hoch.' }),
          el('div', { class: 'ws-pop-row' }, pushZenBtn)
        );
      } else {
        zenSec.append(
          el('p', { class: 'muted', text: 'Gleichwertige Open-Science-Alternative zu GitHub mit automatischer DOI-Reservierung.' }),
          btn('Zenodo verbinden', () => { pop.remove(); activePopover = null; openConnectionsHub('apps'); }, { class: 'quiet ws-btn-sm' })
        );
      }

      // Section B: Google Docs (Real Firebase Auth + Google Docs API)
      const gdocsSec = el('div', { class: 'ws-pop-section' });
      const gState = googleClient.state;
      gdocsSec.append(
        el(
          'div',
          { class: 'ws-pop-sec-head' },
          el('strong', { text: 'Google Docs Sync' }),
          el('span', { class: gState.signedIn ? 'ws-state-ok' : 'ws-state-off', text: gState.signedIn ? (gState.user?.email || 'Aktiv') : 'Anmelden' })
        )
      );
      if (gState.signedIn) {
        const exportGdocBtn = btn(
          'Als Google Doc exportieren',
          async () => {
            exportGdocBtn.disabled = true;
            status.textContent = 'Erstelle Google Doc …';
            try {
              const title = document.querySelector('#filename')?.textContent?.trim() || 'Wissenschaftliches Manuskript';
              const proseText = document.getElementById('word-prose')?.innerText?.trim() || editor.value;
              const res = await googleClient.exportToGoogleDocs({ title, plainText: proseText });
              if (res) {
                status.replaceChildren(
                  document.createTextNode('Google Doc erstellt: '),
                  el('a', { href: res.url, target: '_blank', rel: 'noopener noreferrer', text: res.title })
                );
                hint(`Google Doc „${res.title}“ erstellt.`);
              } else {
                status.textContent = 'Vorgang abgebrochen.';
              }
            } catch (err) {
              status.textContent = err.message;
            } finally {
              exportGdocBtn.disabled = false;
            }
          },
          { class: 'primary ws-btn-sm' }
        );
        const outBtn = btn('Abmelden', async () => {
          await googleClient.signOut();
          pop.remove();
          activePopover = null;
          hint('Von Google abgemeldet.');
        }, { class: 'quiet ws-btn-sm' });
        gdocsSec.append(el('div', { class: 'ws-pop-row' }, exportGdocBtn, outBtn));
      } else {
        gdocsSec.append(
          el('p', { class: 'muted', text: 'Synchronisiere dein Manuskript direkt als Google Doc oder übertrage Deadlines in Google Kalender.' }),
          googleClient.makeGoogleSignInButton(() => {
            pop.remove();
            activePopover = null;
            toggleSyncPopover();
          })
        );
      }

      // Section C: Cloud Storage Providers (OneDrive, Dropbox, Nextcloud)
      const cloudSec = el('div', { class: 'ws-pop-section' });
      const cloud = conn?.cloud || {};
      const connectedClouds = [
        cloud.onedrive?.connected ? { id: 'onedrive', label: 'OneDrive' } : null,
        cloud.dropbox?.connected ? { id: 'dropbox', label: 'Dropbox' } : null,
        cloud.nextcloud?.connected ? { id: 'nextcloud', label: 'Nextcloud (WebDAV)' } : null,
      ].filter(Boolean);
      cloudSec.append(
        el('div', { class: 'ws-pop-sec-head' }, el('strong', { text: 'Cloud-Ordner' }), el('span', { class: 'muted', text: connectedClouds.length ? `${connectedClouds.length} bereit` : 'Einrichtbar' }))
      );
      if (connectedClouds.length) {
        const providerSel = el('select', {}, ...connectedClouds.map((c) => el('option', { value: c.id, text: c.label })));
        const folderInput = el('input', { type: 'text', placeholder: 'Zielordner (z. B. /Manuskripte)', value: '/Manuskripte' });
        const pushCloudBtn = btn(
          'In Cloud sichern',
          async () => {
            pushCloudBtn.disabled = true;
            status.textContent = 'Lade in Cloud hoch …';
            try {
              const res = await post('/svc/cloud/push', { provider: providerSel.value, folder: folderInput.value.trim() }, 'cloud-push');
              status.textContent = res.message || 'In Cloud gesichert.';
              hint('Manuskript in Cloud gesichert.');
            } catch (err) {
              status.textContent = err.message;
            } finally {
              pushCloudBtn.disabled = false;
            }
          },
          { class: 'ws-btn-sm' }
        );
        cloudSec.append(el('div', { class: 'ws-pop-row' }, providerSel, folderInput), pushCloudBtn);
      } else {
        cloudSec.append(
          btn('OneDrive / Dropbox / Nextcloud einrichten', () => {
            pop.remove();
            activePopover = null;
            openConnectionsHub('cloud');
          }, { class: 'quiet ws-btn-sm' })
        );
      }

      body.replaceChildren(ghSec, zenSec, gdocsSec, cloudSec);
    } catch (err) {
      body.replaceChildren(el('p', { class: 'muted', text: err.message }));
    }
  }

  // =========================================================================
  // 3. SLIM LEFT SIDEBAR (Organisation, Einstellungen, Plan & Credits)
  // =========================================================================
  let billingFooterCredits = null;
  let billingFooterPlan = null;

  async function refreshBilling() {
    try {
      const data = await get('/api/billing');
      if (data?.ok) {
        billingState = data;
        if (billingFooterPlan) billingFooterPlan.textContent = data.plan?.name || 'Free';
        if (billingFooterCredits) {
          billingFooterCredits.textContent = `${Number(data.totalCredits || 0).toLocaleString('de-DE')} Credits`;
        }
      }
    } catch {}
    return billingState;
  }

  function mountSlimLeftSidebar() {
    const rail = document.getElementById('project-rail');
    if (!rail || document.getElementById('ws-rail-org')) return;

    // Organize slim sections with flat 1px dividers (NO Vorlagen-Bibliothek, NO Verbindungen, NO Zitierstil here!)
    const teamInviteBtn = document.getElementById('team-invite');
    const orgSection = el(
      'div',
      { class: 'ws-rail-section', id: 'ws-rail-org' },
      el('div', { class: 'ws-rail-label', text: 'Team & Arbeitsbereich' })
    );
    if (teamInviteBtn) {
      teamInviteBtn.className = 'ws-rail-item';
      orgSection.append(teamInviteBtn);
    }
    orgSection.append(
      btn('Autorenprofil & ORCID', () => dialogs?.people?.(), { class: 'ws-rail-item' })
    );

    const langBtn = document.getElementById('top-lang-btn') || window.manuscriptTopLangBtn;
    if (langBtn) {
      langBtn.className = 'ws-rail-item rail-lang-btn';
    }
    const toolsSection = el(
      'div',
      { class: 'ws-rail-section', id: 'ws-rail-settings' },
      el('div', { class: 'ws-rail-label', text: 'Einstellungen & Design' }),
      btn('Design', () => openAppearanceModal('design'), { class: 'ws-rail-item', id: 'rail-design-btn' }),
      btn('Allgemeine Einstellungen', () => openGeneralSettingsModal(), { class: 'ws-rail-item', id: 'rail-general-settings-btn' }),
      ...(langBtn ? [langBtn] : []),
      btn('Datenschutz', () => openPrivacyModal(), { class: 'ws-rail-item', id: 'rail-privacy-btn' })
    );

    const helpSection = el(
      'div',
      { class: 'ws-rail-section', id: 'ws-rail-help' },
      el('div', { class: 'ws-rail-label', text: 'Hilfe & Einführung' }),
      btn('Hilfe & Guide', () => openHelpGuideModal('tour'), { class: 'ws-rail-item', id: 'rail-help-guide-btn' })
    );

    billingFooterPlan = el('span', { class: 'ws-plan-name', text: 'Free' });
    billingFooterCredits = el('span', { class: 'ws-plan-credits', text: '50 Credits' });

    const planFooter = el(
      'div',
      { class: 'ws-rail-billing', id: 'ws-rail-billing' },
      el('div', { class: 'ws-rail-billing-meta' }, billingFooterPlan, el('span', { class: 'ws-plan-dot', text: '·' }), billingFooterCredits),
      el('div', { class: 'ws-rail-billing-links' },
        btn('Tarife & Pakete', () => openPricingModal('plans'), { class: 'ws-rail-item', id: 'open-pricing-btn' }),
        btn('Credits & Verbrauch', () => openPricingModal('costs'), { class: 'ws-rail-item' })
      )
    );

    rail.append(orgSection, toolsSection, helpSection, planFooter);
    applyWorkspaceAppearance();
    refreshBilling();
  }

  function openPrivacyModal() {
    document.getElementById('ws-privacy-modal')?.remove();
    const dlg = el('dialog', { class: 'ws-modal', id: 'ws-privacy-modal', 'aria-labelledby': 'ws-privacy-title' });
    const statusLine = el('div', { class: 'ws-modal-status' });
    const cards = [
      ['Lokale Speicherung', 'Manuskripte, Entwürfe, Snapshots, Design-Einstellungen und dein persönliches Wörterbuch bleiben lokal auf diesem Rechner bzw. im Browser gespeichert.'],
      ['Verschlüsselte Zugangsdaten', 'API-Schlüssel und Tokens (OpenRouter, GitHub, Zenodo, Zotero, Cloud) werden im lokalen Server-Tresor verschlüsselt abgelegt und niemals im Klartext an den Browser gesendet.'],
      ['Explizite KI-Übertragung', 'Textpassagen werden ausschließlich dann an dein zentral gewähltes KI-Modell gesendet, wenn du eine KI-Funktion bewusst auslöst. Im reinen Schreibmodus und bei lokalem Ollama verlassen keine Daten deinen Rechner.'],
      ['Wörterbuch & Schreibprüfung', 'Die lokale Schreib- und Stilprüfung läuft im Browser. Wörter, die du ins Projekt-Wörterbuch aufnimmst, werden lokal in data/user_dictionary.json gespeichert.'],
      ['Literatursuche & Repositories', 'Suchanfragen an OpenAlex, Crossref, Semantic Scholar oder arXiv übertragen nur den jeweiligen Suchbegriff. Uploads zu GitHub, Zenodo oder Cloud erfolgen erst nach deiner ausdrücklichen Bestätigung.'],
      ['Sprachdiktat & Cookies', 'Das Mikrofon wird nur bei aktivem Klick auf „Diktat“ genutzt. Es werden keine Werbe-Tracker oder Drittanbieter-Analyse-Cookies gesetzt.'],
    ];
    const clearCacheBtn = btn('Lokale Caches & Sitzungsdaten zurücksetzen', () => {
      try {
        const keepKeys = ['manuscript-ws-appearance', 'manuscript.centralAiModel'];
        const saved = {};
        for (const k of keepKeys) {
          const v = localStorage.getItem(k);
          if (v !== null) saved[k] = v;
        }
        localStorage.clear();
        for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v);
        statusLine.textContent = 'Lokale Zwischenspeicher bereinigt (Design & zentrales KI-Modell behalten).';
      } catch {
        statusLine.textContent = 'Lokale Caches konnten im Browser nicht vollständig geleert werden.';
      }
    }, { class: 'quiet' });
    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { id: 'ws-privacy-title', text: 'Datenschutz & Datentransparenz' }),
          el('p', { class: 'muted', text: 'Klare Übersicht, welche Daten lokal bleiben und wann externe Dienste genutzt werden.' })
        ),
        btn('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      el('div', { class: 'ws-privacy-grid' },
        ...cards.map(([t, d]) => el('div', { class: 'ws-privacy-card' }, el('h4', { text: t }), el('p', { text: d })))
      ),
      statusLine,
      el('div', { class: 'ws-modal-actions' }, clearCacheBtn, btn('Verstanden', () => dlg.close(), { class: 'primary' }))
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  // Dedicated WCAG 2.2 AA Darstellung modal (legacy alias -> opens unified Design modal)
  function openDarstellungModal() {
    document.getElementById('ws-darstellung-modal')?.remove();
    const prevFocus = document.activeElement;
    const dlg = el('dialog', {
      class: 'ws-modal ws-darstellung-modal',
      id: 'ws-darstellung-modal',
      'aria-labelledby': 'ws-darstellung-title',
    });
    const liveStatus = el('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    const body = el('div', { class: 'ws-ap-body' });

    const render = () => {
      const radioGroup = el(
        'fieldset',
        { class: 'ws-darstellung-fieldset' },
        el('legend', { text: 'Darstellungsmodus (wird pro Person gespeichert)' }),
        el(
          'div',
          { class: 'ws-darstellung-radios', role: 'radiogroup', 'aria-label': 'Darstellungsmodus wählen' },
          ...DESIGN_THEMES.map((t) => {
            const checked = appearance.theme === t.id;
            const radio = el('input', {
              type: 'radio',
              name: 'ws-darstellung-theme',
              value: t.id,
              checked,
              onchange: () => {
                appearance.theme = t.id;
                if (t.dark && appearance.paperTint !== 'theme') appearance.paperTint = 'theme';
                saveAppearance();
                liveStatus.textContent = `Darstellung gewechselt zu: ${t.name}`;
                render();
              },
            });
            const swatch = el('span', { class: 'ws-darstellung-dot', 'aria-hidden': 'true' });
            swatch.style.background = `linear-gradient(135deg, ${t.preview.paper} 50%, ${t.preview.accent} 50%)`;
            return el(
              'label',
              { class: 'ws-darstellung-opt' + (checked ? ' is-selected' : '') },
              radio,
              swatch,
              el('span', { class: 'ws-darstellung-opt-text' },
                el('strong', { text: t.name }),
                el('small', { class: 'muted', text: t.desc })
              )
            );
          })
        )
      );

      const largeCb = el('input', {
        type: 'checkbox',
        id: 'ws-large-ui-cb',
        checked: Boolean(appearance.largeUiText),
        onchange: () => {
          appearance.largeUiText = largeCb.checked;
          saveAppearance();
          liveStatus.textContent = largeCb.checked ? 'Größere Oberflächenschrift aktiviert.' : 'Standard-Oberflächenschrift aktiviert.';
        },
      });

      const motionSel = el(
        'select',
        {
          id: 'ws-reduced-motion-sel',
          'aria-label': 'Bewegungseinstellung',
          onchange: () => {
            appearance.reducedMotion = motionSel.value;
            saveAppearance();
            liveStatus.textContent = `Bewegungseinstellung: ${motionSel.selectedOptions[0]?.textContent || motionSel.value}`;
          },
        },
        el('option', { value: 'system', text: `Systemeinstellung beachten (${motionMediaQuery?.matches ? 'derzeit reduziert' : 'Standard'})`, selected: appearance.reducedMotion === 'system' }),
        el('option', { value: 'on', text: 'Reduzierte Bewegung erzwingen', selected: appearance.reducedMotion === 'on' }),
        el('option', { value: 'off', text: 'Normale Übergänge erlauben', selected: appearance.reducedMotion === 'off' })
      );

      const brightVal = el('span', { class: 'ws-num muted', text: `${Math.max(70, Math.min(115, Number(appearance.brightness) || 100))} %` });
      const brightSlider = el('input', {
        type: 'range',
        min: 70,
        max: 115,
        step: 5,
        'aria-label': 'Bildschirmhelligkeit in Prozent',
        value: Math.max(70, Math.min(115, Number(appearance.brightness) || 100)),
        oninput: () => {
          appearance.brightness = Number(brightSlider.value);
          brightVal.textContent = `${appearance.brightness} %`;
          saveAppearance();
        },
      });

      body.replaceChildren(
        radioGroup,
        el('div', { class: 'ws-ap-section' },
          el('h3', { text: 'Lesbarkeit & Bewegung (unabhängig vom Modus)' }),
          el('label', { class: 'ws-ap-check-row', for: 'ws-large-ui-cb' },
            largeCb,
            el('span', {},
              el('strong', { text: 'Größere Oberflächenschrift' }),
              el('small', { class: 'muted', text: 'Vergrößert Menüs, Seitenleisten, Dialoge und Bedienelemente auf eine angenehm lesbare Größe.' })
            )
          ),
          el('div', { class: 'ws-ap-row' },
            el('div', {},
              el('label', { for: 'ws-reduced-motion-sel' }, el('strong', { text: 'Reduzierte Bewegung' })),
              el('div', { class: 'muted', text: 'Deaktiviert sanfte Übergänge und Animationen in der Oberfläche und im Erklärvideo.' })
            ),
            motionSel
          ),
          el('div', { class: 'ws-ap-row' },
            el('div', {}, el('strong', { text: 'Bildschirmhelligkeit' }), el('div', { class: 'muted', text: 'Gilt im Normal- und Lesemodus' })),
            el('div', { class: 'ws-ap-inline' }, brightSlider, brightVal)
          )
        ),
        el('p', {
          class: 'ws-darstellung-note muted',
          text: 'Hinweis: Diese Einstellungen betreffen ausschließlich die 4writing-Oberfläche und Bildschirmansicht. LaTeX-Quelltext, Journalformat und exportierte Dateien behalten unverändert ihr Originalformat.',
        })
      );
    };

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { id: 'ws-darstellung-title', text: 'Ansicht → Darstellung' }),
          el('p', { class: 'muted', text: 'Standard (Petrol), Hoher Kontrast Hell/Dunkel (WCAG 2.2 AA), Nachtmodus & Warmes Papier.' })
        ),
        btn('Schließen', () => dlg.close(), { class: 'quiet', 'aria-label': 'Darstellungsdialog schließen' })
      ),
      body,
      liveStatus,
      el('div', { class: 'ws-modal-actions' },
        btn('HTML-/MathML-Ansicht öffnen', () => { dlg.close(); window.manuscriptShell?.openAccessibleHtmlPreview?.(); }, { class: 'quiet' }),
        btn('Alle Design- & Layout-Optionen …', () => { dlg.close(); openAppearanceModal('design'); }, { class: 'quiet' }),
        btn('Fertig', () => dlg.close(), { class: 'primary' })
      )
    );
    dlg.addEventListener('close', () => {
      dlg.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
    });
    document.body.append(dlg);
    render();
    dlg.showModal();
  }

  // =========================================================================
  // 3B. HILFE & GUIDE (Interaktive Tour, 6-Kapitel Canvas-Erklärvideo, KI-Hilfe)
  // =========================================================================
  function startInteractiveSpotlightTour() {
    document.getElementById('ws-tour-card')?.remove();
    document.getElementById('ws-tour-backdrop')?.remove();
    document.querySelectorAll('.ws-tour-spotlight, .ws-tour-spotlight-target').forEach((n) => {
      n.classList.remove('ws-tour-spotlight', 'ws-tour-spotlight-target');
    });

    const steps = [
      {
        selector: '#project-rail',
        tab: null,
        openRail: true,
        title: 'Projekt- & Navigationsleiste',
        text: 'Am linken Rand verwaltest du alle deine Manuskripte, dein Autorenprofil, Design, Sprache, Datenschutz und Hilfe.',
        details: 'Die Leiste lässt sich jederzeit bewusst über den Menü-Schalter links oben ein- und ausblenden, damit dein Text im Mittelpunkt bleibt.',
        shortcut: 'Oben links: ☰ Seitenleiste ein-/ausblenden',
      },
      {
        selector: '#title-row .editor-mode',
        tab: 'Format',
        title: 'Word-Ansicht, LaTeX-Quelltext & Datei-Menü',
        text: 'Wechsle mit einem Klick zwischen gewohnter Word-Ansicht und LaTeX-Quelltext. Über „Datei ▾“ erreichst du Export, Einreichen, Cloud-Sync und Snapshots.',
        details: 'Alle Ansichten bleiben automatisch synchron. Im Reiter „Layout“ findest du Verlagsvorlagen, Seitenlayout und den SI-Bereich.',
        shortcut: 'Kopfzeile: Datei ▾ · Word | LaTeX · 🔍 Suchen',
      },
      {
        selector: '#status-ai-chip',
        tab: 'Format',
        title: 'Zentrale KI-Modellauswahl',
        text: 'Wähle hier einmal dein bevorzugtes Sprachmodell — alle KI-Funktionen in 4writing nutzen diese Auswahl automatisch.',
        details: 'Ob Stil-Überarbeitung, Faktenabgleich, Tiefenprüfung, Reviewer-#2-Simulation oder Einreichungspaket: Du musst das Modell nirgends doppelt einstellen.',
        shortcut: 'Unten in der Statusleiste: KI-Modell',
      },
      {
        selector: '#ribbon',
        tab: 'Format',
        revealRibbon: true,
        title: 'Schwebendes Menüband & 5 klare Reiter',
        text: 'Das Menüband bleibt per Standard ausgeblendet, öffnet sich sanft beim Überfahren eines Reiters und lässt sich rechts per Pin dauerhaft anheften.',
        details: 'Alle Werkzeuge sind logisch auf fünf Reiter verteilt: Format, Einfügen (inkl. Diktat & KI-Text), Quellen, Prüfen (inkl. Einreichen) und Layout.',
        shortcut: 'Hover über Reiter · 📌 Anheften · Strg+F (Suchen)',
      },
      {
        selector: '#side',
        tab: 'Prüfen',
        openSide: 'review',
        title: 'Rechte Schnellleiste, Schreibprüfung & Wissenschafts-QA',
        text: 'Über die schlanke rechte Schnellleiste öffnest du jederzeit Gliederung, Kommentare, Änderungen/Aufgaben, Schreibprüfung, KI-Chat oder die Fokus-Ansicht.',
        details: 'Ein Klick auf „Zeigen“ springt zuverlässig zur Textstelle. Die Wissenschaftliche Qualitäts- & Konsistenzprüfung auditiert zusätzlich Strenge, Belege und Roten Faden.',
        shortcut: 'Rechts: Schnellleiste · Prüfen → Schreibprüfung',
      },
      {
        selector: '#ribbon',
        tab: 'Prüfen',
        revealRibbon: true,
        title: 'Stelle prüfen vs. Stil überarbeiten',
        text: 'Zwei klar getrennte Werkzeuge für jede Textstelle: „Stelle prüfen“ gleicht Fakten und Quellen gegen dein Literaturverzeichnis und OpenAlex ab.',
        details: '„Stil überarbeiten“ schlägt dir direkt anwendbare, sauber lesbare Formulierungsvarianten vor — ohne technische Rohzeichen im Vorschlag.',
        shortcut: 'Text markieren → Prüfen → Stelle prüfen / Stil überarbeiten',
      },
      {
        selector: '#ribbon-preflight-btn',
        tab: 'Prüfen',
        revealRibbon: true,
        title: 'Einreichungs-Check & 29 offizielle Richtlinien',
        text: 'Prüfe dein Manuskript vor der Einreichung gegen 29 offizielle Verlags- und Konferenzprofile (IEEE, Elsevier, Springer Nature, PLOS, ACM, ACL u. a.) sowie dein eigenes GitHub-Richtlinien-Repo.',
        details: 'Technik, Pflichtabschnitte, direkt lesbare Autorenrichtlinien & LaTeX-Hinweise, Code-Abgleich und Keywords sind an einem Ort vereint.',
        shortcut: 'Prüfen → Einreichungs-Check · Datei ▾ → Einreichen & Export',
      },
      {
        selector: '#ai-detect-btn',
        tab: 'Prüfen',
        revealRibbon: true,
        title: 'IdeaLens KI-Detektor & Plagiatscheck',
        text: 'Prüfe deinen Text transparent auf sprachliche KI-Auffälligkeiten und Eigenständigkeit der Argumentationsstruktur sowie auf Textähnlichkeiten.',
        details: 'Unter „Einfügen → Bausteine“ fügst du zudem das passende AI Declaration Statement deines Zielverlags direkt neben der Danksagung ein.',
        shortcut: 'Prüfen → IdeaLens KI-Detektor / Plagiatscheck',
      },
      {
        selector: '#ribbon-subkit-btn',
        tab: 'Prüfen',
        revealRibbon: true,
        title: 'Einreichungspaket & Reviewer-#2-Simulator',
        text: 'Stelle dein komplettes Einreichungspaket mit einem Klick zusammen: KI-Titelvorschläge, Abstract, 85-Zeichen-Highlights, Cover Letter, Erklärungen, Abbildungs-Manifest, SI und Gutachtervorschläge.',
        details: 'Vor dem Versand deckt der Reviewer-#2-Simulator mit deinem gewählten KI-Modell typische Ablehnungsgründe auf — inklusive Direkt-Sprung zur Textstelle.',
        shortcut: 'Prüfen → Einreichungspaket / Reviewer-#2-Simulator',
      },
      {
        selector: '#web-research-btn',
        tab: 'Quellen',
        revealRibbon: true,
        title: 'Literatursuche & korrekte Zitierstile',
        text: 'Durchsuche 10 kostenlose Wissenschaftsdatenbanken (OpenAlex, Crossref, IEEE Xplore, ScienceDirect, Springer, arXiv u. a.) und übernimm Quellen direkt ins Literaturverzeichnis.',
        details: 'Wechsle jederzeit sauber zwischen IEEE, Harvard, APA 7, Chicago und Vancouver — alle Zitate und Umlaute werden exakt dargestellt.',
        shortcut: 'Quellen → Literatur suchen · Zitierstil',
      },
      {
        selector: '#connections-tab-btn',
        tab: 'Format',
        title: 'Verbindungen: KI, Literaturdatenbanken, GitHub & Zenodo',
        text: 'Verbinde hier dein KI-Modell, Zotero, deine Cloud-Speicher sowie gleichwertig GitHub und Zenodo (inklusive DOI-Reservierung für Manuskripte und Daten).',
        details: 'Alle kostenlosen Literaturdatenbanken stehen im eigenen Reiter „Literaturdatenbanken“ dauerhaft ohne Zugangsdaten bereit.',
        shortcut: 'Reiterleiste rechts: Verbindungen',
      },
      {
        selector: '#top-lang-btn',
        tab: 'Format',
        openRail: true,
        title: '41 Weltsprachen, Datenschutz & Fokus-Ansicht',
        text: 'Schalte die gesamte Benutzeroberfläche jederzeit auf 41 Sprachen um — dein Manuskripttext bleibt dabei unverändert.',
        details: 'Im Datenschutz-Center siehst du transparent, was lokal bleibt. Und rechts in der Schnellleiste wechselst du in die dunkle Fokus-Ansicht mit Absatz-Betonung.',
        shortcut: 'Links: Einstellungen → Sprache · Rechts: Fokus-Ansicht',
      },
    ];

    let idx = 0;
    const backdrop = el('div', { id: 'ws-tour-backdrop', 'aria-hidden': 'true' });
    const card = el('aside', {
      id: 'ws-tour-popover',
      class: 'ws-tour-card',
      role: 'dialog',
      'aria-label': 'Geführte Tour durch 4writing',
    });

    const updateSpotlightCutout = (target) => {
      if (!target) {
        backdrop.style.clipPath = '';
        card.style.top = '50%';
        card.style.left = '50%';
        card.style.transform = 'translate(-50%, -50%)';
        return;
      }
      const r = target.getBoundingClientRect();
      const pad = 6;
      const x1 = Math.max(0, Math.round(r.left - pad));
      const y1 = Math.max(0, Math.round(r.top - pad));
      const x2 = Math.min(window.innerWidth, Math.round(r.right + pad));
      const y2 = Math.min(window.innerHeight, Math.round(r.bottom + pad));
      backdrop.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x1}px ${y1}px, ${x2}px ${y1}px, ${x2}px ${y2}px, ${x1}px ${y2}px, ${x1}px ${y1}px)`;

      card.style.transform = 'none';
      const cardW = Math.min(430, window.innerWidth - 28);
      const cardH = 290;
      let top = y2 + 14;
      let left = x1;
      if (top + cardH > window.innerHeight - 16) {
        top = Math.max(16, y1 - cardH - 14);
      }
      if (left + cardW > window.innerWidth - 16) {
        left = Math.max(16, window.innerWidth - cardW - 16);
      }
      if (left < 16) left = 16;
      card.style.top = `${top}px`;
      card.style.left = `${left}px`;
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') cleanup();
      else if (e.key === 'ArrowRight') showStep(idx + 1);
      else if (e.key === 'ArrowLeft') showStep(idx - 1);
    };

    const cleanup = () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('rail-hover-open', 'ribbon-hover-open');
      document.querySelectorAll('.ws-tour-spotlight, .ws-tour-spotlight-target').forEach((n) => {
        n.classList.remove('ws-tour-spotlight', 'ws-tour-spotlight-target');
      });
      backdrop.remove();
      card.remove();
    };

    backdrop.addEventListener('click', cleanup);

    const showStep = (nextIdx) => {
      idx = Math.max(0, Math.min(steps.length - 1, nextIdx));
      document.querySelectorAll('.ws-tour-spotlight, .ws-tour-spotlight-target').forEach((n) => {
        n.classList.remove('ws-tour-spotlight', 'ws-tour-spotlight-target');
      });
      const st = steps[idx];
      if (st.tab) window.manuscriptShell?.openTab?.(st.tab);
      document.body.classList.toggle('ribbon-hover-open', Boolean(st.revealRibbon));
      if (st.openRail) {
        document.body.classList.remove('rail-collapsed');
        document.getElementById('left-rail-toggle')?.setAttribute('aria-expanded', 'true');
      }
      if (st.openSide) side?.show?.(st.openSide);

      setTimeout(() => {
        const target = document.querySelector(st.selector);
        if (target) {
          target.classList.add('ws-tour-spotlight', 'ws-tour-spotlight-target');
          try {
            target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
          } catch {}
        }
        updateSpotlightCutout(target);
      }, 60);

      const backBtn = btn('← Zurück', () => showStep(idx - 1), { class: 'quiet ws-btn-sm', disabled: idx === 0 });
      const exitBtn = btn('Tour beenden', cleanup, { class: 'quiet ws-btn-sm' });
      const nextBtn = idx < steps.length - 1
        ? btn('Weiter →', () => showStep(idx + 1), { class: 'primary ws-btn-sm' })
        : btn('Tour abschließen', cleanup, { class: 'primary ws-btn-sm' });

      card.replaceChildren(
        el('div', { class: 'ws-tour-head', style: 'align-items:flex-start;gap:10px' },
          el('div', {},
            el('div', { style: 'font-size:11.5px;font-weight:700;color:#195e54;letter-spacing:0.03em;text-transform:uppercase;margin-bottom:2px', text: `Schritt ${idx + 1} von ${steps.length}` }),
            el('strong', { style: 'font-size:15px;line-height:1.3;color:#14332f', text: st.title })
          ),
          btn('×', cleanup, { class: 'quiet ws-btn-sm', 'aria-label': 'Tour beenden' })
        ),
        el('p', { style: 'margin:10px 0 0;font-size:13.5px;line-height:1.55;color:#1e2c2a', text: st.text }),
        el('div', { class: 'ws-tour-details', style: 'margin-top:10px;font-size:12.5px;line-height:1.5' },
          el('div', { text: st.details }),
          st.shortcut ? el('span', { class: 'ws-tour-shortcut', style: 'display:inline-block;margin-top:6px', text: st.shortcut }) : null
        ),
        el('div', { class: 'ws-tour-actions', style: 'margin-top:14px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap' },
          el('div', { style: 'display:flex;gap:6px' }, backBtn, exitBtn),
          nextBtn
        )
      );
    };

    document.addEventListener('keydown', onKeyDown);
    document.body.append(backdrop, card);
    showStep(0);
  }

  function openHelpGuideModal(initialTab = 'tour') {
    document.getElementById('ws-help-guide-modal')?.remove();
    const prevFocus = document.activeElement;
    const dlg = el('dialog', {
      class: 'ws-modal ws-help-modal',
      id: 'ws-help-guide-modal',
      'aria-labelledby': 'ws-help-title',
    });
    const body = el('div', { class: 'ws-help-body' });
    let activeTab = initialTab;
    let rafId = 0;

    // Expanded Video: 10 comprehensive chapters × 8s = 80s covering ALL features
    const CHAPTERS = [
      {
        title: '1. Auto-Hide Seitenleiste & 5 Designs',
        start: 0,
        end: 8,
        subtitle: 'Die linke Seitenleiste öffnet sanft am linken Rand (Rechtsklick pinnt sie an) — mit Petrol-Standard und 4 weiteren Designs.',
        accent: '#16665b',
        zone: [34, 68, 110, 230],
        highlights: ['Sanftes Auto-Hide links + Anpinnen', 'Petrol-Standard mit klarem Kontrast', 'Projektwechsel, Profil & Hilfe'],
      },
      {
        title: '2. Word, LaTeX & Suchen/Ersetzen',
        start: 8,
        end: 16,
        subtitle: 'Schreibe synchron in Word oder LaTeX und nutze den Word-Dialog „Suchen & Ersetzen“ (Strg+F / Strg+H / Strg+G).',
        accent: '#0f766e',
        zone: [156, 30, 320, 44],
        highlights: ['Word- & LaTeX-Live-Sync', 'Suchen, Ersetzen & Gehe zu (3 Reiter)', 'Erweiterte Optionen & Platzhalter'],
      },
      {
        title: '3. 5-Kat-Schreibprüfung & QA-Suite',
        start: 16,
        end: 24,
        subtitle: '5 farbcodierte Kategorien im reinen Word-Text plus Wissenschaftliche QA-Suite für Belege, Abkürzungen, Zahlen & Roten Faden.',
        accent: '#2563eb',
        zone: [490, 68, 156, 230],
        highlights: ['Rechtschreibung · Grammatik · Stil · Klarheit · Konsistenz', 'Sanfter Sprung ins obere Mittelfeld', 'Beleg-Audit, Nomenklatur & Roter Faden'],
      },
      {
        title: '4. 28 Journal-Richtlinien & Vollsync',
        start: 24,
        end: 32,
        subtitle: 'Alle 28 offiziellen Verlags- und Konferenzprofile mit anklickbaren Originalquellen, ehrlicher 4-Stufen-Prüfung und 1-Klick-Sync.',
        accent: '#047857',
        zone: [156, 68, 320, 120],
        highlights: ['28 offizielle Profile (PLOS, IEEE, Elsevier, Nature, ACL …)', 'Anklickbare Original-Richtlinien & Checklisten', 'Synchronisiert Wort-Budget, Pre-Flight & Export'],
      },
      {
        title: '5. SI-Workspace & AI Declaration',
        start: 32,
        end: 40,
        subtitle: 'Bearbeite deine Supplementary Information getrennt mit S1-Nummerierung und füge verlagsgerechte AI Declarations ein.',
        accent: '#0e7490',
        zone: [164, 72, 310, 224],
        highlights: ['Separates supplementary.tex (S1, Table S1, Fig. S1)', '1-Klick-Querverweise ins Hauptmanuskript', 'AI Declaration Statement (Elsevier, IEEE, Nature, Springer)'],
      },
      {
        title: '6. Dual-Lens IdeaLens + ProseLens',
        start: 40,
        end: 48,
        subtitle: 'Trennt Ideen-Herkunft über de-proste Diskurs-Gliederung von sprachlicher Polierung — plus optionaler eigener LoRA-GPU-Endpoint.',
        accent: '#7c3aed',
        zone: [490, 68, 156, 230],
        highlights: ['IdeaLens (Ideen) vs. ProseLens (Sprachstil)', 'De-Prosed Discourse Outline & 4-Quadranten-Urteil', 'Optionaler IdeaLens-LoRA-GPU-Server'],
      },
      {
        title: '7. Einreichungspaket & Reviewer #2',
        start: 48,
        end: 56,
        subtitle: 'Generiere dein journalspezifisches Einreichungs-ZIP inkl. Suggested Reviewers und teste dein Paper mit 4 Reviewer-#2-Personas.',
        accent: '#b45309',
        zone: [164, 72, 310, 224],
        highlights: ['Cover Letter, Highlights, Title Page, Figures & ZIP', 'OpenAlex Suggested Reviewers + Koautoren-Filter', 'Reviewer-#2-Stresstest + 1-Klick-Aufgaben'],
      },
      {
        title: '8. Peer-Review-Studio & Ton-Check',
        start: 56,
        end: 64,
        subtitle: 'Zerlege Gutachter-Mails in Aufgaben, vergleiche Diffs zu Eingereicht v1 und prüfe den diplomatischen Ton deiner Antworten.',
        accent: '#be123c',
        zone: [156, 30, 320, 260],
        highlights: ['Gutachter-Import & Response Letter (.docx/.tex)', 'Diff gegen eingefrorenen Stand v1', 'Rebuttal-Ton-Check mit 1-Klick-Umschreibung'],
      },
      {
        title: '9. Tiefe Literatur, Zotero & Google KI-Modus',
        start: 64,
        end: 72,
        subtitle: 'Bis zu 100 Treffer/Seite mit Gesamttreffer-Anzeige, Q1–Q4-Filter, 1-Klick-Lokal-Zotero und Web-Recherche inkl. Google KI-Modus.',
        accent: '#1d4ed8',
        zone: [490, 68, 156, 175],
        highlights: ['10 freie Datenbanken · 100/Seite · Q1–Q4', '1-Klick lokales Zotero / Better BibTeX & .bib/.ris', 'Internet-Recherche + Google KI-Modus ohne API-Key'],
      },
      {
        title: '10. Live-Diktat, 41 Sprachen & Lesemodus',
        start: 72,
        end: 80,
        subtitle: 'Diktiere kostenlos direkt am Cursor, wechsle die gesamte Oberfläche in 41 Weltsprachen (5 Regionen) und lies ruhig im Fokus-Lesemodus.',
        accent: '#0c594f',
        zone: [34, 68, 612, 230],
        highlights: ['Kostenloses Browser-Sprachdiktat am Cursor', '41 Sprachen in 5 neutralen UN-Regionen mit Fahne', 'Fokus-Lesemodus mit Hover-Menüleiste'],
      },
    ];
    const TOTAL_SEC = CHAPTERS.length * 8;
    let videoPlaying = false;
    let videoSec = 0;
    let lastTick = 0;
    let showSubtitles = true;

    // AI Help chat state
    const helpHistory = [];
    let helpBusy = false;

    const stopVideoLoop = () => {
      videoPlaying = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const drawVideoFrame = (canvas, sec) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const chapterIdx = Math.min(CHAPTERS.length - 1, Math.floor(sec / 8));
      const ch = CHAPTERS[chapterIdx];
      const localT = (sec - ch.start) / 8; // 0..1
      const reduced = isReducedMotionActive();
      const anim = reduced ? 1 : Math.min(1, localT * 2.2);

      // Background
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#0f2020');
      grad.addColorStop(1, '#163532');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle mock 4writing window frame
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.96;
      ctx.beginPath();
      ctx.roundRect(28, 24, w - 56, h - 78, 12);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Top header strip inside mockup
      ctx.fillStyle = ch.accent;
      ctx.beginPath();
      ctx.roundRect(28, 24, w - 56, 36, [12, 12, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('4writing · ' + ch.title, 44, 47);
      ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(`Kapitel ${chapterIdx + 1} / ${CHAPTERS.length}`, w - 128, 47);

      // Mock left rail + center paper + right panel
      ctx.fillStyle = '#e5eeec';
      ctx.fillRect(28, 60, 122, h - 114);
      ctx.fillStyle = '#ecf3f1';
      ctx.fillRect(w - 196, 60, 168, h - 114);

      // Animated highlight box depending on chapter
      const pulse = reduced ? 1 : 0.72 + 0.28 * Math.sin(localT * Math.PI * 4);
      const [zx, zy, zw, zh] = ch.zone || [164, 72, 310, h - 136];
      ctx.save();
      ctx.strokeStyle = ch.accent;
      ctx.lineWidth = 3;
      ctx.globalAlpha = pulse;
      ctx.strokeRect(zx, zy, zw, zh);
      ctx.fillStyle = ch.accent;
      ctx.globalAlpha = 0.08 * pulse;
      ctx.fillRect(zx, zy, zw, zh);
      ctx.restore();

      // Manuscript paper lines in center
      ctx.fillStyle = '#1f2d2e';
      ctx.font = '700 15px Georgia, serif';
      ctx.fillText(ch.title.replace(/^\d+\.\s*/, ''), 172, 98);
      for (let i = 0; i < 4; i++) {
        const lineW = (i === 3 ? 170 : 255) * Math.min(1, anim * 1.4 - i * 0.12);
        if (lineW > 0) {
          ctx.fillStyle = '#cbd6d3';
          ctx.fillRect(172, 116 + i * 16, lineW, 7);
        }
      }

      // Feature callout badges at bottom of mockup
      ch.highlights.forEach((label, i) => {
        const bx = 170;
        const by = 194 + i * 30;
        const slideX = reduced ? 0 : (1 - Math.min(1, anim * 1.5 - i * 0.18)) * 18;
        ctx.save();
        ctx.globalAlpha = Math.max(0.2, Math.min(1, anim * 1.5 - i * 0.15));
        ctx.fillStyle = '#f5f9f8';
        ctx.strokeStyle = ch.accent;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(bx + slideX, by, 300, 24, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#142625';
        ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillText('✓  ' + label, bx + 10 + slideX, by + 16);
        ctx.restore();
      });

      // Bottom progress bar on canvas
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(28, h - 36, w - 56, 6);
      ctx.fillStyle = '#5eead4';
      ctx.fillRect(28, h - 36, (w - 56) * (sec / TOTAL_SEC), 6);
    };

    const render = () => {
      stopVideoLoop();
      const tabBar = el(
        'div',
        { class: 'ws-pf-tabs', role: 'tablist', 'aria-label': 'Hilfe & Guide Bereiche' },
        btn('Oberfläche entdecken (12 Schritte)', () => { activeTab = 'tour'; render(); }, { role: 'tab', 'aria-selected': String(activeTab === 'tour'), class: activeTab === 'tour' ? 'is-active' : '' }),
        btn('Erklärvideo (10 Kapitel)', () => { activeTab = 'video'; render(); }, { role: 'tab', 'aria-selected': String(activeTab === 'video'), class: activeTab === 'video' ? 'is-active' : '' }),
        btn('KI-Hilfe-Assistent', () => { activeTab = 'ai'; render(); }, { role: 'tab', 'aria-selected': String(activeTab === 'ai'), class: activeTab === 'ai' ? 'is-active' : '' })
      );

      const panel = el('div', { class: 'ws-help-panel' });

      if (activeTab === 'tour') {
        const cards = [
          {
            title: 'Schreiben in Word, LaTeX, Review & SI',
            desc: 'Arbeite wahlweise im klaren Dokument-Modus oder direkt im LaTeX-Quelltext, organisiere Gutachterrunden im Review-Studio und pflege deine Supplementary Information im eigenen SI-Bereich.',
            action: () => { dlg.close(); openAppearanceModal('design'); },
            cta: 'Design & Arbeitsbereich',
          },
          {
            title: 'Literatursuche, Zitierstile & Zotero',
            desc: 'Durchsuche 10 kostenlose Wissenschaftsdatenbanken (OpenAlex, Crossref, IEEE Xplore, ScienceDirect, Springer u. a.), verbinde lokales Zotero und wechsle sauber zwischen IEEE, Harvard, APA 7, Chicago und Vancouver.',
            action: () => { dlg.close(); openConnectionsHub('lit'); },
            cta: 'Literaturdatenbanken öffnen',
          },
          {
            title: 'Schreibprüfung, Wörterbuch & Wissenschafts-QA',
            desc: 'Kategorisierte Prüfung für Rechtschreibung, Grammatik, Stil, Klarheit und Konsistenz mit US-/UK-Angleichung, projektübergreifendem Wörterbuch sowie strenger Qualitäts- und Belegprüfung.',
            action: () => { dlg.close(); window.manuscriptOpenQaSuite?.('rigor'); },
            cta: 'Wissenschafts-QA öffnen',
          },
          {
            title: 'Stelle prüfen, Stil überarbeiten & KI-Entwürfe',
            desc: 'Wähle dein KI-Modell zentral in der Kopfleiste: Gleiche Aussagen gegen Literatur ab, verfeinere Formulierungen lesefreundlich oder entwirf und übersetze Abschnitte direkt im Manuskript.',
            action: () => { dlg.close(); openConnectionsHub('ai'); },
            cta: 'KI-Modelle verwalten',
          },
          {
            title: 'Einreichungs-Check & 29 offizielle Richtlinien',
            desc: 'Prüfe dein Manuskript vor der Abgabe gegen 29 offizielle Verlags- und Konferenzprofile sowie dein eigenes GitHub-Richtlinien-Repo — inkl. direkt lesbarer LaTeX-Hinweise, Code-Abgleich und Keywords.',
            action: () => { dlg.close(); openPreFlightModal(); },
            cta: 'Einreichungs-Check öffnen',
          },
          {
            title: 'Einreichungspaket, Reviewer #2, GitHub & Zenodo',
            desc: 'Stelle Titel, Abstract, 85-Zeichen-Highlights, Cover Letter, AI Declaration und Gutachtervorschläge als ZIP zusammen, teste dein Paper mit Reviewer #2 und archiviere es auf GitHub oder Zenodo (DOI).',
            action: () => { dlg.close(); window.manuscriptEditorial?.openSubmissionKitModal?.(); },
            cta: 'Einreichungspaket öffnen',
          },
        ];

        panel.append(
          el('div', { class: 'ws-help-hero' },
            el('div', {},
              el('h3', { text: '4writing — Die Schreib- und Publikationsumgebung für wissenschaftliche Manuskripte' }),
              el('p', { class: 'muted', text: 'Von der ersten Idee bis zur einreichungsfertigen Journal-Abgabe: 4writing verbindet Word-Komfort, professionellen LaTeX-Satz, Literaturrecherche, strenge Qualitätsprüfung, KI-Assistenz und fertige Einreichungspakete in einer ruhigen Oberfläche.' })
            ),
            btn('Live-Tour starten (12 Schritte)', () => { dlg.close(); startInteractiveSpotlightTour(); }, { class: 'primary' })
          ),
          el('div', { class: 'ws-help-grid' },
            ...cards.map((c) =>
              el('article', { class: 'ws-help-card' },
                el('strong', { text: c.title }),
                el('p', { class: 'muted', text: c.desc }),
                btn(c.cta, c.action, { class: 'quiet ws-btn-sm' })
              )
            )
          )
        );
      } else if (activeTab === 'video') {
        const canvas = el('canvas', {
          class: 'ws-video-canvas',
          width: 680,
          height: 360,
          role: 'img',
          'aria-label': 'Animiertes 4writing-Erklärvideo mit 10 Kapiteln',
        });
        const subBox = el('div', { class: 'ws-video-subtitle', 'aria-live': 'polite' });
        const timeLabel = el('span', { class: 'ws-num muted' });
        const scrubber = el('input', {
          type: 'range',
          min: 0,
          max: TOTAL_SEC,
          step: 0.1,
          value: videoSec,
          class: 'ws-video-scrubber',
          'aria-label': 'Position im Erklärvideo in Sekunden',
        });
        const playBtn = btn('▶ Abspielen', () => togglePlay(), { class: 'primary ws-btn-sm' });
        const subBtn = btn('Untertitel: Ein', () => {
          showSubtitles = !showSubtitles;
          subBtn.textContent = showSubtitles ? 'Untertitel: Ein' : 'Untertitel: Aus';
          subBox.hidden = !showSubtitles;
        }, { class: 'quiet ws-btn-sm', 'aria-pressed': String(showSubtitles) });

        const chapterBtns = CHAPTERS.map((ch, i) =>
          btn(`${i + 1}. ${ch.title.replace(/^\d+\.\s*/, '')}`, () => {
            videoSec = ch.start;
            syncFrame();
          }, { class: 'ws-video-ch-btn' })
        );

        const fmtTime = (s) => {
          const total = Math.floor(s);
          const m = Math.floor(total / 60);
          const rem = total % 60;
          return `${m}:${String(rem).padStart(2, '0')}`;
        };
        const fmtSec = (s) => `${fmtTime(s)} / ${fmtTime(TOTAL_SEC)}`;

        const syncFrame = () => {
          drawVideoFrame(canvas, videoSec);
          const chIdx = Math.min(CHAPTERS.length - 1, Math.floor(videoSec / 8));
          const ch = CHAPTERS[chIdx];
          subBox.textContent = ch.subtitle;
          subBox.hidden = !showSubtitles;
          timeLabel.textContent = fmtSec(videoSec);
          scrubber.value = String(videoSec);
          chapterBtns.forEach((b, i) => b.classList.toggle('is-active', i === chIdx));
        };

        const tick = (now) => {
          if (!videoPlaying) return;
          if (!lastTick) lastTick = now;
          const dt = Math.min(0.1, (now - lastTick) / 1000);
          lastTick = now;
          videoSec += dt;
          if (videoSec >= TOTAL_SEC) {
            videoSec = TOTAL_SEC;
            syncFrame();
            stopVideoLoop();
            playBtn.textContent = '↻ Nochmal';
            return;
          }
          syncFrame();
          rafId = requestAnimationFrame(tick);
        };

        const togglePlay = () => {
          if (videoPlaying) {
            stopVideoLoop();
            playBtn.textContent = '▶ Weiter';
          } else {
            if (videoSec >= TOTAL_SEC - 0.1) videoSec = 0;
            videoPlaying = true;
            lastTick = 0;
            playBtn.textContent = '❚❚ Pause';
            rafId = requestAnimationFrame(tick);
          }
        };

        scrubber.addEventListener('input', () => {
          videoSec = Number(scrubber.value) || 0;
          syncFrame();
        });

        const transcript = el(
          'details',
          { class: 'ws-video-transcript' },
          el('summary', { text: 'Vollständiges Transkript anzeigen (barrierefrei)' }),
          el('ol', {}, ...CHAPTERS.map((ch) => el('li', {}, el('strong', { text: `${ch.title}: ` }), document.createTextNode(ch.subtitle))))
        );

        panel.append(
          el('div', { class: 'ws-video-stage' }, canvas, subBox),
          el('div', { class: 'ws-video-controls' },
            playBtn,
            btn('⏮', () => { videoSec = Math.max(0, Math.floor(videoSec / 8) * 8 - 8); syncFrame(); }, { class: 'quiet ws-btn-sm', title: 'Vorheriges Kapitel', 'aria-label': 'Vorheriges Kapitel' }),
            btn('⏭', () => { videoSec = Math.min(TOTAL_SEC - 0.2, (Math.floor(videoSec / 8) + 1) * 8); syncFrame(); }, { class: 'quiet ws-btn-sm', title: 'Nächstes Kapitel', 'aria-label': 'Nächstes Kapitel' }),
            scrubber,
            timeLabel,
            subBtn
          ),
          el('div', { class: 'ws-video-chapters' }, ...chapterBtns),
          transcript
        );
        syncFrame();
      } else {
        // Tab 3: AI + Offline Help Assistant
        const log = el('div', { class: 'ws-help-chat-log', role: 'log', 'aria-live': 'polite' });
        const input = el('textarea', {
          rows: 2,
          placeholder: 'Stelle eine Frage zur Bedienung von 4writing (z. B. „Wie verbinde ich Zotero?“ oder „Wie nutze ich projektübergreifenden KI-Kontext?“)',
          'aria-label': 'Frage an den 4writing Hilfe-Assistenten',
        });
        const sendBtn = btn('Fragen', () => askHelp(input.value), { class: 'primary' });

        const paintLog = () => {
          if (!helpHistory.length) {
            log.replaceChildren(
              el('p', {
                class: 'muted',
                text: 'Stelle beliebige Fragen zur 4writing-Oberfläche, zu Tastenkürzeln, Literatursuche, Zitierprogrammen, GitHub, KI-Kontext oder Barrierefreiheit. Funktioniert mit deinem gewählten KI-Modell und zusätzlich komplett offline.',
              })
            );
            return;
          }
          log.replaceChildren(
            ...helpHistory.map((m) =>
              el('div', { class: `ws-help-msg ${m.role === 'user' ? 'is-user' : 'is-bot'}` },
                el('div', { class: 'ws-help-msg-text', text: m.text }),
                m.meta ? el('small', { class: 'muted', text: m.meta }) : null
              )
            )
          );
          log.scrollTop = log.scrollHeight;
        };

        const askHelp = async (rawQ) => {
          const question = String(rawQ || '').trim();
          if (!question || helpBusy) return;
          helpBusy = true;
          sendBtn.disabled = true;
          input.value = '';
          helpHistory.push({ role: 'user', text: question });
          paintLog();
          try {
            const activeModel = document.querySelector('#ai-model')?.value || '';
            const res = await post('/svc/help-guide', {
              question,
              history: helpHistory.slice(-6).map((h) => ({ role: h.role, text: h.text })),
              model: activeModel,
            }, 'help-guide');
            helpHistory.push({
              role: 'assistant',
              text: res.answer || 'Keine Antwort erhalten.',
              meta: res.provider === 'offline-guide' ? 'Integrierte 4writing-Wissensbasis (offline)' : `KI-Assistent · ${res.provider || activeModel}`,
            });
          } catch (err) {
            helpHistory.push({ role: 'assistant', text: 'Antwort fehlgeschlagen: ' + err.message });
          } finally {
            helpBusy = false;
            sendBtn.disabled = false;
            paintLog();
            input.focus();
          }
        };

        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            askHelp(input.value);
          }
        });

        const quickChips = [
          'Wie reduziere ich das Menüband?',
          'Wie verbinde ich Zotero, Mendeley oder JabRef?',
          'Wie funktioniert der projektübergreifende KI-Kontext?',
          'Wie aktiviere ich Hohen Kontrast (WCAG)?',
          'Wie funktioniert der Lesemodus?',
        ];

        panel.append(
          el('div', { class: 'ws-help-chips' },
            ...quickChips.map((q) => btn(q, () => askHelp(q), { class: 'quiet ws-btn-sm' }))
          ),
          log,
          el('div', { class: 'ws-help-composer' }, input, sendBtn)
        );
        paintLog();
      }

      body.replaceChildren(tabBar, panel);
    };

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { id: 'ws-help-title', text: 'Hilfe & Guide zu 4writing' }),
          el('p', { class: 'muted', text: 'Interaktive Oberflächentour, 6-Kapitel-Erklärvideo und KI-gestützter Hilfe-Assistent.' })
        ),
        btn('Schließen', () => dlg.close(), { class: 'quiet', 'aria-label': 'Hilfe und Guide schließen' })
      ),
      body
    );
    dlg.addEventListener('close', () => {
      stopVideoLoop();
      dlg.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
    });
    document.body.append(dlg);
    render();
    dlg.showModal();
  }

  window.manuscriptOpenHelpGuide = openHelpGuideModal;

  function openAppearanceModal(initialTab = 'design') {
    document.getElementById('ws-appearance-modal')?.remove();
    const dlg = el('dialog', { class: 'ws-modal ws-appearance-modal', id: 'ws-appearance-modal' });
    const body = el('div', { class: 'ws-ap-body' });
    let activeTab = initialTab;

    const resetAll = () => {
      appearance = {
        ...DEFAULT_APPEARANCE,
        visible: { ...DEFAULT_APPEARANCE.visible },
        hiddenRibbonTabs: [],
      };
      saveAppearance();
      render();
      hint('Design & Arbeitsbereich auf Standard zurückgesetzt.');
    };

    const makeSeg = (options, currentValue, onPick) =>
      el(
        'div',
        { class: 'ws-seg' },
        ...options.map((opt) =>
          btn(
            opt.label,
            () => {
              onPick(opt.value);
              saveAppearance();
              render();
            },
            { 'aria-pressed': String(currentValue === opt.value) }
          )
        )
      );

    const makeVisRow = (key, title, desc) => {
      const cb = el('input', {
        type: 'checkbox',
        checked: appearance.visible[key] !== false,
        onchange: () => {
          appearance.visible[key] = cb.checked;
          saveAppearance();
        },
      });
      return el(
        'label',
        { class: 'ws-ap-check-row' },
        cb,
        el('span', {}, el('strong', { text: title }), desc ? el('small', { class: 'muted', text: desc }) : null)
      );
    };

    const render = () => {
      const tabBar = el(
        'div',
        { class: 'ws-pf-tabs', role: 'tablist' },
        btn('Design-Modus & Farben', () => { activeTab = 'design'; render(); }, { role: 'tab', class: activeTab === 'design' ? 'is-active' : '' }),
        btn('Leisten & Anordnung', () => { activeTab = 'layout'; render(); }, { role: 'tab', class: activeTab === 'layout' ? 'is-active' : '' }),
        btn('Sichtbare Elemente', () => { activeTab = 'visibility'; render(); }, { role: 'tab', class: activeTab === 'visibility' ? 'is-active' : '' })
      );

      const panel = el('div', { class: 'ws-ap-panel' });

      if (activeTab === 'design') {
        const themeGrid = el(
          'div',
          { class: 'ws-theme-grid' },
          ...DESIGN_THEMES.map((t) => {
            const active = appearance.theme === t.id;
            const swatch = el(
              'div',
              { class: 'ws-theme-swatch' },
              el('span', { class: 'ws-sw-rail' }),
              el('span', { class: 'ws-sw-page' }),
              el('span', { class: 'ws-sw-bar' })
            );
            swatch.style.setProperty('--sw-canvas', t.preview.canvas);
            swatch.style.setProperty('--sw-paper', t.preview.paper);
            swatch.style.setProperty('--sw-accent', t.preview.accent);
            swatch.style.setProperty('--sw-ink', t.preview.ink);

            return el(
              'button',
              {
                type: 'button',
                class: 'ws-theme-card' + (active ? ' active' : ''),
                'aria-pressed': String(active),
                onclick: () => {
                  appearance.theme = t.id;
                  if (t.dark && appearance.paperTint !== 'theme') {
                    appearance.paperTint = 'theme';
                  }
                  saveAppearance();
                  render();
                },
              },
              swatch,
              el('div', { class: 'ws-theme-info' },
                el('strong', { text: t.name }),
                el('span', { class: 'muted', text: t.desc })
              )
            );
          })
        );

        const activeThemeObj = DESIGN_THEMES.find((t) => t.id === appearance.theme) || DESIGN_THEMES[0];
        const brightVal = el('span', { class: 'ws-num muted', text: `${Math.max(70, Math.min(115, Number(appearance.brightness) || 100))} %` });
        const brightSlider = el('input', {
          type: 'range',
          min: 70,
          max: 115,
          step: 5,
          value: Math.max(70, Math.min(115, Number(appearance.brightness) || 100)),
          oninput: () => {
            appearance.brightness = Number(brightSlider.value);
            brightVal.textContent = `${appearance.brightness} %`;
            saveAppearance();
          },
        });
        const brightResetBtn = btn('100 %', () => {
          appearance.brightness = 100;
          brightSlider.value = '100';
          brightVal.textContent = '100 %';
          saveAppearance();
        }, { class: 'ws-btn-sm quiet' });

        const accentPicker = el('input', {
          type: 'color',
          value: /^#[0-9a-f]{6}$/i.test(appearance.accentColor || '') ? appearance.accentColor : activeThemeObj.defaultAccent,
          title: 'Eigene Akzentfarbe wählen',
          oninput: () => {
            appearance.accentColor = accentPicker.value;
            saveAppearance();
          },
        });
        const accentRow = el(
          'div',
          { class: 'ws-swatch-row' },
          btn('Standard', () => {
            appearance.accentColor = '';
            saveAppearance();
            render();
          }, { class: 'ws-btn-sm' + (!appearance.accentColor ? ' primary' : ' quiet') }),
          ...ACCENT_SWATCHES.map((sw) => {
            const b = el('button', {
              type: 'button',
              class: 'ws-color-dot' + (appearance.accentColor === sw.hex ? ' active' : ''),
              title: sw.label,
              'aria-label': sw.label,
              onclick: () => {
                appearance.accentColor = sw.hex;
                saveAppearance();
                render();
              },
            });
            b.style.backgroundColor = sw.hex;
            return b;
          }),
          accentPicker
        );

        const statusPicker = el('input', {
          type: 'color',
          value: appearance.statusBarColor || '#1f2d2e',
          title: 'Eigene Statusleisten-Farbe',
          oninput: () => {
            appearance.statusBarMode = 'custom';
            appearance.statusBarColor = statusPicker.value;
            saveAppearance();
          },
        });

        const paperPicker = el('input', {
          type: 'color',
          value: appearance.paperCustomColor || '#ffffff',
          title: 'Eigene Papierfarbe',
          oninput: () => {
            appearance.paperTint = 'custom';
            appearance.paperCustomColor = paperPicker.value;
            saveAppearance();
          },
        });

        const darkWhiteCb = el('input', {
          type: 'checkbox',
          checked: Boolean(appearance.darkKeepWhitePaper),
          onchange: () => {
            appearance.darkKeepWhitePaper = darkWhiteCb.checked;
            saveAppearance();
          },
        });

        panel.append(
          el('div', { class: 'ws-ap-section' },
            el('h3', { text: 'Design-Modus' }),
            themeGrid,
            activeThemeObj.dark
              ? el('label', { class: 'ws-ap-check-row' }, darkWhiteCb, el('span', {}, el('strong', { text: 'Manuskriptseite im Dark Mode weiß lassen' }), el('small', { class: 'muted', text: 'Aus = dunkles Manuskript mit angenehm heller Schrift. Ein = klassisches weißes Papier mit dunkler Oberfläche rundherum.' })))
              : null
          ),
          el('div', { class: 'ws-ap-section' },
            el('h3', { text: 'Helligkeit & Farben' }),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Helligkeit (auch im Lesemodus einstellbar)' }), el('div', { class: 'muted', text: 'Sanftes Abdunkeln oder Aufhellen für entspanntes Lesen & Schreiben' })),
              el('div', { class: 'ws-ap-inline' }, brightSlider, brightVal, brightResetBtn)
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Akzentfarbe' }), el('div', { class: 'muted', text: 'Aktive Reiter, Buttons und Hervorhebungen' })),
              accentRow
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Farbe der Statusleiste' }), el('div', { class: 'muted', text: 'Untere/obere Status- und Aktivitätsleiste' })),
              el('div', { class: 'ws-ap-inline' },
                makeSeg(
                  [
                    { label: 'Wie Akzent', value: 'accent' },
                    { label: 'Neutral Dunkel', value: 'neutral' },
                    { label: 'Eigene Farbe', value: 'custom' },
                  ],
                  appearance.statusBarMode,
                  (val) => { appearance.statusBarMode = val; }
                ),
                statusPicker
              )
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Schreibflächen-Hintergrund' }), el('div', { class: 'muted', text: 'Farbton der Manuskript-Schreibfläche' })),
              el('div', { class: 'ws-ap-inline' },
                makeSeg(
                  [
                    { label: 'Vom Modus', value: 'theme' },
                    { label: 'Reinweiß', value: 'white' },
                    { label: 'Elfenbein', value: 'ivory' },
                    { label: 'Sanftgrau', value: 'soft-gray' },
                  ],
                  appearance.paperTint,
                  (val) => { appearance.paperTint = val; }
                ),
                paperPicker
              )
            )
          ),
          el('div', { class: 'ws-ap-section' },
            el('h3', { text: 'Dichte & Stil' }),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Oberflächen-Dichte' }), el('div', { class: 'muted', text: 'Abstände in Menüs, Seitenleisten und Werkzeugen' })),
              makeSeg(
                [
                  { label: 'Kompakt', value: 'compact' },
                  { label: 'Standard', value: 'normal' },
                  { label: 'Großzügig', value: 'spacious' },
                ],
                appearance.density,
                (val) => { appearance.density = val; }
              )
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Ecken-Stil' }), el('div', { class: 'muted', text: 'Abrundung von Buttons, Feldern und Karten' })),
              makeSeg(
                [
                  { label: 'Scharf', value: 'sharp' },
                  { label: 'Standard', value: 'default' },
                  { label: 'Weich', value: 'soft' },
                ],
                appearance.cornerStyle,
                (val) => { appearance.cornerStyle = val; }
              )
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Größere Oberflächenschrift' }), el('div', { class: 'muted', text: 'Vergrößert Menüs, Leisten und Dialoge für entspannteres Lesen' })),
              el('input', {
                type: 'checkbox',
                checked: Boolean(appearance.largeUiText),
                onchange: (e) => { appearance.largeUiText = e.target.checked; saveAppearance(); },
              })
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Reduzierte Bewegung' }), el('div', { class: 'muted', text: 'Deaktiviert sanfte Übergänge und Animationen in der Oberfläche' })),
              makeSeg(
                [
                  { label: 'System', value: 'system' },
                  { label: 'Reduziert', value: 'on' },
                  { label: 'Normal', value: 'off' },
                ],
                appearance.reducedMotion || 'system',
                (val) => { appearance.reducedMotion = val; }
              )
            )
          )
        );
      } else if (activeTab === 'layout') {
        const railSliderVal = el('span', { class: 'ws-num muted', text: `${appearance.railWidth} px` });
        const railSlider = el('input', {
          type: 'range',
          min: 180,
          max: 320,
          step: 10,
          value: appearance.railWidth,
          oninput: () => {
            appearance.railWidth = Number(railSlider.value);
            railSliderVal.textContent = `${appearance.railWidth} px`;
            saveAppearance();
          },
        });
        const sideSliderVal = el('span', { class: 'ws-num muted', text: `${appearance.sideWidth} px` });
        const sideSlider = el('input', {
          type: 'range',
          min: 280,
          max: 520,
          step: 10,
          value: appearance.sideWidth,
          oninput: () => {
            appearance.sideWidth = Number(sideSlider.value);
            sideSliderVal.textContent = `${appearance.sideWidth} px`;
            saveAppearance();
          },
        });

        panel.append(
          el('div', { class: 'ws-ap-section' },
            el('h3', { text: 'Anordnung der Leisten' }),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Projekt-Seitenleiste' }), el('div', { class: 'muted', text: 'Manuskripte, Einstellungen & Tarife' })),
              makeSeg(
                [
                  { label: 'Links', value: 'left' },
                  { label: 'Rechts', value: 'right' },
                  { label: 'Ausblenden', value: 'hidden' },
                ],
                appearance.railPos,
                (val) => { appearance.railPos = val; }
              )
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Breite Projekt-Seitenleiste' })),
              el('div', { class: 'ws-ap-inline' }, railSlider, railSliderVal)
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Werkzeug-Seitenleiste' }), el('div', { class: 'muted', text: 'Schreibprüfung, Literatur, KI-Chat, Kommentare & Team' })),
              makeSeg(
                [
                  { label: 'Rechts', value: 'right' },
                  { label: 'Links', value: 'left' },
                ],
                appearance.sidePos,
                (val) => { appearance.sidePos = val; }
              )
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Breite Werkzeug-Seitenleiste' })),
              el('div', { class: 'ws-ap-inline' }, sideSlider, sideSliderVal)
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Menüband (Ribbon)' }), el('div', { class: 'muted', text: 'Vollständig, kompakt (klappt bei Klick auf) oder minimal' })),
              makeSeg(
                [
                  { label: 'Vollständig', value: 'full' },
                  { label: 'Kompakt', value: 'compact' },
                  { label: 'Ausblenden', value: 'hidden' },
                ],
                appearance.ribbonMode,
                (val) => { appearance.ribbonMode = val; }
              )
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Position von Kopf- & Menüband' }), el('div', { class: 'muted', text: 'Klassisch oben oder als untere Werkzeugleiste' })),
              makeSeg(
                [
                  { label: 'Oben', value: 'top' },
                  { label: 'Unten', value: 'bottom' },
                ],
                appearance.ribbonPos,
                (val) => { appearance.ribbonPos = val; }
              )
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Status- & Aktivitätsleiste' }), el('div', { class: 'muted', text: 'Mit Live-Fortschritt links, Wortzahl & PDF-Status' })),
              makeSeg(
                [
                  { label: 'Unten', value: 'bottom' },
                  { label: 'Oben', value: 'top' },
                  { label: 'Ausblenden', value: 'hidden' },
                ],
                appearance.statusPos,
                (val) => { appearance.statusPos = val; }
              )
            ),
            el('div', { class: 'ws-ap-row' },
              el('div', {}, el('strong', { text: 'Editor & PDF-Vorschau' }), el('div', { class: 'muted', text: 'Reihenfolge der beiden Hauptbereiche' })),
              makeSeg(
                [
                  { label: 'Text links · PDF rechts', value: 'editor-first' },
                  { label: 'PDF links · Text rechts', value: 'pdf-first' },
                ],
                appearance.paneOrder,
                (val) => { appearance.paneOrder = val; }
              )
            )
          )
        );
      } else {
        const ribbonTabNodes = [...document.querySelectorAll('#tab-row [role="tab"]')];
        const hiddenSet = new Set(appearance.hiddenRibbonTabs || []);
        const ribbonChecks = ribbonTabNodes.map((tb) => {
          const name = (tb.dataset.tabName || tb.textContent || '').trim();
          const cb = el('input', {
            type: 'checkbox',
            checked: !hiddenSet.has(name),
            onchange: () => {
              const next = new Set(appearance.hiddenRibbonTabs || []);
              if (cb.checked) next.delete(name);
              else next.add(name);
              appearance.hiddenRibbonTabs = [...next];
              saveAppearance();
            },
          });
          return el('label', { class: 'ws-ap-chip-check' }, cb, el('span', { text: name }));
        });

        panel.append(
          el('div', { class: 'ws-ap-section' },
            el('h3', { text: 'Untere Statusleiste' }),
            el('div', { class: 'ws-ap-check-grid' },
              makeVisRow('statusActivity', 'Live-Aktivitätsanzeige (ganz links)', 'Zeigt laufende Prozesse wie PDF-Kompilierung & Plagiatscheck'),
              makeVisRow('statusState', 'Status-Meldungen', 'Hinweise nach Aktionen'),
              makeVisRow('statusPdf', 'PDF-Status-Button', 'Aktuell / Fehler + Build-Protokoll'),
              makeVisRow('statusWordCount', 'Wortzahl-Zähler', 'Abstract & Haupttext inkl. Abschnittsliste'),
              makeVisRow('statusLang', 'Schreibprüfungs-Sprache', 'Aktive Korrektursprache'),
              makeVisRow('statusStyle', 'Zitierstil', 'Schnellzugriff auf Zitierstil'),
              makeVisRow('statusTemplate', 'Aktive Journal-Vorlage', 'Anzeige der Dokumentklasse'),
              makeVisRow('statusCloud', 'Cloud-Abgleich', 'Status & Einrichtung'),
              makeVisRow('statusGithub', 'GitHub-Verbindung', 'Angemeldetes Konto'),
              makeVisRow('statusAutosave', '„Automatisch speichern“-Schalter', 'Direkt umschaltbar')
            )
          ),
          el('div', { class: 'ws-ap-section' },
            el('h3', { text: 'Obere Titelleiste & Projektleiste' }),
            el('div', { class: 'ws-ap-check-grid' },
              makeVisRow('titlePath', 'Dateipfad anzeigen', 'Pfad neben dem Manuskripttitel'),
              makeVisRow('titleSave', 'Speicherstatus', 'Gespeichert / Nicht gespeichert'),
              makeVisRow('titleReading', 'Lesemodus-Button', 'Schnellzugriff auf Fokusansicht'),
              makeVisRow('titleLang', 'Sprachauswahl (🌐)', 'Wechsel der 36 Oberflächensprachen'),
              makeVisRow('titleMode', 'Modus-Umschalter (Word / LaTeX)', 'Direktwechsel der Schreibansicht'),
              makeVisRow('railOrg', 'Abschnitt „Team & Arbeitsbereich“', 'In der Projekt-Seitenleiste'),
              makeVisRow('railBilling', 'Abschnitt „Tarife & Credits“', 'Unten in der Projekt-Seitenleiste')
            )
          ),
          ribbonChecks.length
            ? el('div', { class: 'ws-ap-section' },
                el('h3', { text: 'Sichtbare Reiter im Menüband' }),
                el('div', { class: 'ws-ap-chip-grid' }, ...ribbonChecks)
              )
            : null
        );
      }

      body.replaceChildren(tabBar, panel);
    };

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: 'Design & Arbeitsbereich' }),
          el('p', { class: 'muted', text: 'Design-Modi, Farben, Anordnung der Leisten und sichtbare Werkzeuge – Änderungen wirken sofort live.' })
        ),
        btn('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      body,
      el('div', { class: 'ws-modal-actions' },
        btn('Auf Standard zurücksetzen', resetAll, { class: 'quiet' }),
        btn('Fertig', () => dlg.close(), { class: 'primary' })
      )
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    render();
    dlg.showModal();
  }

  window.manuscriptOpenAppearance = openAppearanceModal;

  function openGeneralSettingsModal() {
    const dlg = el('dialog', { class: 'ws-modal ws-settings-modal' });
    const makeToggle = (key, title, desc) => {
      const cb = el('input', {
        type: 'checkbox',
        checked: Boolean(settings[key]),
        onchange: () => {
          settings[key] = cb.checked;
          saveSettings();
          hint('Einstellung gespeichert.');
        },
      });
      return el('label', { class: 'ws-setting-row' }, cb, el('div', {}, el('strong', { text: title }), el('div', { class: 'muted', text: desc })));
    };
    dlg.append(
      el('div', { class: 'ws-modal-head' }, el('h2', { text: 'Allgemeine Einstellungen' }), btn('Schließen', () => dlg.close(), { class: 'quiet' })),
      el(
        'div',
        { class: 'ws-settings-list' },
        makeToggle('fastWordMode', '0-ms Schreib-Performance-Engine', 'Entkoppelt Wortzählung, Entwurfsspeicherung und Live-PDF vom Tastendruck für sofortige Reaktion wie in Word.'),
        makeToggle('autoSnapshots', 'Automatische lokale Snapshots', 'Sichert bei Änderungen alle 4 Minuten und vor Vorlagenwechseln einen Wiederherstellungspunkt.'),
        makeToggle('autoSave', 'Auto-Save im Hintergrund', 'Speichert Manuskriptänderungen verzögerungsfrei in kurzen Pausen.'),
        makeToggle('remindersEnabled', 'Aufgaben- & Fälligkeits-Erinnerungen', 'Zeigt deduplizierte Hinweise bei Zuweisung und vor Terminen mit Direkt-Sprung zur Textstelle.')
      ),
      el('div', { class: 'ws-modal-actions' },
        btn('Design & Arbeitsbereich öffnen', () => { dlg.close(); openAppearanceModal(); }, { class: 'quiet' }),
        btn('Fertig', () => dlg.close(), { class: 'primary' })
      )
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  // =========================================================================
  // 4. TRANSPARENT HYBRID & PAY-AS-YOU-GO PRICING MODAL
  // =========================================================================
  async function openPricingModal(focusSection = 'plans') {
    await refreshBilling();
    document.getElementById('pricing-modal')?.remove();
    const dlg = el('dialog', { class: 'ws-modal ws-pricing-modal', id: 'pricing-modal' });
    let cycle = billingState?.billingCycle || 'monthly';
    const content = el('div', { class: 'ws-pricing-body' });

    const render = () => {
      const st = billingState || { totalCredits: 50, planId: 'free', plans: [], creditPacks: [], actionCosts: [], usageLog: [], monthlyCapCredits: 1000 };
      const cycleRow = el(
        'div',
        { class: 'ws-pricing-head-bar' },
        el(
          'div',
          { class: 'ws-billing-summary' },
          el('span', { class: 'muted', text: 'Aktiver Tarif: ' }),
          el('strong', { text: st.plan?.name || 'Free' }),
          el('span', { class: 'ws-sep', text: '·' }),
          el('span', { class: 'muted', text: 'Guthaben: ' }),
          el('strong', { class: 'ws-num', text: `${Number(st.totalCredits || 0).toLocaleString('de-DE')} Credits` }),
          el('span', { class: 'ws-sep', text: '·' }),
          el('span', { class: 'ws-byok-note', text: 'BYOK / Ollama immer 0 Credits' })
        ),
        el(
          'div',
          { class: 'ws-seg' },
          btn('Monatlich', () => { cycle = 'monthly'; render(); }, { 'aria-pressed': String(cycle === 'monthly') }),
          btn('Jährlich (−25 %)', () => { cycle = 'yearly'; render(); }, { 'aria-pressed': String(cycle === 'yearly') })
        )
      );

      // 4 Transparent Plans (Free, Pay-as-you-go, Scholar Pro, Team)
      const plansGrid = el(
        'div',
        { class: 'ws-plans-grid', 'data-pricing-section': 'plans' },
        ...(st.plans || []).map((p) => {
          const isActive = st.planId === p.id;
          const price = cycle === 'yearly' ? p.priceYearly : p.priceMonthly;
          const priceText = p.id === 'payg' ? '0 € Grundgebühr' : price === 0 ? '0 €' : `${price} € / Mo.`;
          const card = el(
            'article',
            { class: 'ws-plan-card' + (isActive ? ' active' : '') + (p.recommended ? ' recommended' : '') },
            el(
              'div',
              { class: 'ws-plan-card-head' },
              el('h3', { text: p.name }),
              el('span', { class: 'ws-plan-tag', text: isActive ? 'Aktiv' : p.recommended ? 'Beliebt' : p.managedAiIncluded ? 'KI inkl.' : 'BYOK gratis' })
            ),
            el('div', { class: 'ws-plan-price ws-num', text: priceText }),
            el('div', { class: 'ws-plan-sub', text: p.id === 'payg' ? 'Nur nach Verbrauch · kein Abo' : p.monthlyCredits ? `${p.monthlyCredits.toLocaleString('de-DE')} Credits / Monat` : '50 Credits / Monat' }),
            el(
              'ul',
              { class: 'ws-plan-list' },
              ...(p.highlights || []).map((h) => el('li', { text: h }))
            ),
            btn(
              isActive ? 'Aktiver Tarif' : `${p.name} wählen`,
              async () => {
                const updated = await post('/api/billing/plan', { planId: p.id, billingCycle: cycle }, 'billing-plan');
                billingState = updated;
                await refreshBilling();
                render();
                hint(`Tarif auf „${p.name}“ umgestellt.`);
              },
              { class: isActive ? 'quiet' : 'primary', disabled: isActive }
            )
          );
          return card;
        })
      );

      // Pay-as-you-go Credit Packs + Monthly Cap
      const capInput = el('input', { type: 'number', min: 0, max: 100000, step: 100, value: st.monthlyCapCredits ?? 1000, class: 'ws-num' });
      const capBtn = btn('Limit speichern', async () => {
        billingState = await post('/api/billing/budget', { monthlyCapCredits: Number(capInput.value) || 0 }, 'billing-cap');
        render();
        hint('Monatlicher Kostendeckel gespeichert.');
      }, { class: 'ws-btn-sm' });

      const packsRow = el(
        'div',
        { class: 'ws-packs-section', 'data-pricing-section': 'packs' },
        el(
          'div',
          { class: 'ws-packs-head' },
          el('div', {}, el('h3', { text: 'Pay-as-you-go Credit-Pakete (verfallen nie)' }), el('p', { class: 'muted', text: 'Kombinierbar mit jedem Tarif oder komplett ohne Abo – schaltet den direkten KI-Modellzugang frei.' })),
          el('div', { class: 'ws-cap-box' }, el('span', { text: 'Kostendeckel (Cr./Mo.):' }), capInput, capBtn)
        ),
        el(
          'div',
          { class: 'ws-packs-grid' },
          ...(st.creditPacks || []).map((pk) =>
            el(
              'div',
              { class: 'ws-pack-card' + (pk.popular ? ' popular' : '') },
              el('strong', { class: 'ws-num', text: pk.label }),
              el('span', { class: 'ws-num', text: `${pk.priceEur} € · ${pk.unitPrice}` }),
              btn(
                `+${pk.credits.toLocaleString('de-DE')} Credits aufladen`,
                async () => {
                  billingState = await post('/api/billing/credits', { packId: pk.id }, 'billing-pack');
                  await refreshBilling();
                  render();
                  hint(`${pk.label} gutgeschrieben (kein Verfall).`);
                },
                { class: 'ws-btn-sm' }
              )
            )
          )
        )
      );

      // Transparent Cost Matrix & Usage Ledger
      const costTable = el(
        'table',
        { class: 'ws-cost-table' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Aktion' }), el('th', { text: 'Modellklasse' }), el('th', { text: 'Kosten' }), el('th', { text: 'Hinweis' }))),
        el(
          'tbody',
          {},
          ...(st.actionCosts || []).map((c) =>
            el(
              'tr',
              {},
              el('td', { text: c.action }),
              el('td', { class: 'muted', text: c.modelClass }),
              el('td', { class: 'ws-num', text: c.credits === 0 ? '0 Credits' : `${c.credits} Credits` }),
              el('td', { class: 'muted', text: c.note })
            )
          )
        )
      );

      const logRows = (st.usageLog || []).slice(0, 12);
      const usageBox = el(
        'div',
        { class: 'ws-usage-log' },
        el('h3', { text: 'Live-Verbrauchsprotokoll' }),
        logRows.length
          ? el(
              'table',
              { class: 'ws-cost-table' },
              el('thead', {}, el('tr', {}, el('th', { text: 'Zeit' }), el('th', { text: 'Aktion' }), el('th', { text: 'Modell' }), el('th', { text: 'Abrechnung' }))),
              el(
                'tbody',
                {},
                ...logRows.map((row) =>
                  el(
                    'tr',
                    {},
                    el('td', { class: 'ws-num muted', text: safeFormatDate(row.at) }),
                    el('td', { text: row.action }),
                    el('td', { class: 'muted', text: `${row.provider}${row.model ? ' · ' + row.model : ''}` }),
                    el('td', {
                      class: 'ws-num',
                      text: row.mode === 'byok' ? '0 Credits (BYOK)' : row.mode === 'topup' ? `+${row.credits} Credits` : `−${row.credits} Credits`,
                    })
                  )
                )
              )
            )
          : el('p', { class: 'muted', text: 'Noch keine KI-Aufrufe in dieser Sitzung protokolliert. Jeder Aufruf erscheint hier mit exakten Credits bzw. „0 Credits (BYOK)“.' })
      );

      content.replaceChildren(
        cycleRow,
        plansGrid,
        packsRow,
        el('div', { class: 'ws-cost-section', 'data-pricing-section': 'costs' }, el('h3', { text: '100 % transparente Kostenmatrix' }), costTable),
        usageBox,
        el('p', { class: 'ws-sim-note', text: st.simulationNotice || 'Konfigurierbare lokale Tarif- und Kostenübersicht ohne echten Zahlungseinzug.' })
      );
    };

    dlg.append(
      el(
        'div',
        { class: 'ws-modal-head' },
        el('div', {}, el('h2', { text: 'Preise, Credits & Kostentransparenz' }), el('p', { class: 'muted', text: 'Flexibel vom kostenlosen BYOK-Betrieb über reines Pay-as-you-go bis zum Team-Tarif – alle Bezahlmodelle enthalten den direkten Zugang zu den KI-Sprachmodellen.' })),
        btn('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      content
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    render();
    dlg.showModal();
    if (focusSection && focusSection !== 'plans') {
      requestAnimationFrame(() => {
        const target = content.querySelector(`[data-pricing-section="${focusSection}"]`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  // =========================================================================
  // 5. AUTOMATIC LOCAL SNAPSHOTS (ZEITREISE) & PRE-FLIGHT CHECK MODALS
  // =========================================================================
  let lastAutoSnapHash = '';
  setInterval(() => {
    if (!settings.autoSnapshots || !editor.value) return;
    const sample = `${editor.value.length}:${editor.value.slice(0, 120)}:${editor.value.slice(-120)}`;
    if (sample === lastAutoSnapHash) return;
    lastAutoSnapHash = sample;
    post('/project/snapshots', { text: editor.value, reason: 'auto', label: 'Automatischer Stand' }, 'auto-snapshot').catch(() => {});
  }, 4 * 60 * 1000);

  async function openSnapshotsModal() {
    const dlg = el('dialog', { class: 'ws-modal ws-snapshots-modal', id: 'snapshots-modal' });
    const listWrap = el('div', { class: 'ws-snap-list' });
    const diffWrap = el('div', { class: 'ws-snap-diff' }, el('p', { class: 'muted', text: 'Wähle links einen Snapshot, um den direkten Änderungsvergleich (Zeitreise) zum aktuellen Stand zu sehen.' }));
    const labelInput = el('input', { type: 'text', placeholder: 'Bezeichnung (z. B. Vor Review-Runde 2)' });

    const refreshList = async () => {
      const data = await get('/project/snapshots');
      const snaps = data?.snapshots || [];
      if (!snaps.length) {
        listWrap.replaceChildren(el('p', { class: 'muted', text: 'Noch keine Snapshots gespeichert. Klicke oben auf „Snapshot jetzt sichern“.' }));
        return;
      }
      listWrap.replaceChildren(
        ...snaps.map((s) =>
          el(
            'div',
            { class: 'ws-snap-item' },
            el('div', { class: 'ws-snap-meta' }, el('strong', { text: s.label }), el('span', { class: 'ws-num muted', text: `${safeFormatDate(s.createdAt)} · ${s.words} Wörter` })),
            el(
              'div',
              { class: 'ws-pop-row' },
              btn('Vergleichen', async () => {
                const full = await get(`/project/snapshots/${encodeURIComponent(s.id)}`);
                if (!full?.snapshot) return;
                diffWrap.replaceChildren(
                  el('div', { class: 'ws-snap-diff-head' }, el('strong', { text: `Vergleich: „${s.label}“ → Aktuell` }), btn('Diesen Stand wiederherstellen', async () => {
                    await post('/project/snapshots', { text: editor.value, reason: 'auto', label: 'Vor Wiederherstellung' }, 'pre-restore-snap').catch(() => {});
                    await setSource(full.snapshot.text, 0);
                    hint(`Snapshot „${s.label}“ wiederhergestellt.`);
                    dlg.close();
                  }, { class: 'primary ws-btn-sm' })),
                  renderDiffBox(full.snapshot.text.slice(0, 6000), editor.value.slice(0, 6000))
                );
              }, { class: 'ws-btn-sm' })
            )
          )
        )
      );
    };

    const createBtn = btn('Snapshot jetzt sichern', async () => {
      await post('/project/snapshots', { text: editor.value, reason: 'manual', label: labelInput.value.trim() || 'Manueller Snapshot' }, 'manual-snapshot');
      labelInput.value = '';
      await refreshList();
      hint('Lokaler Snapshot gespeichert.');
    }, { class: 'primary ws-btn-sm' });

    dlg.append(
      el('div', { class: 'ws-modal-head' }, el('div', {}, el('h2', { text: 'Lokale Snapshots (Zeitreise)' }), el('p', { class: 'muted', text: 'Automatische und manuelle Sicherungspunkte deines Manuskripts – mit 1-Klick-Diff und Wiederherstellung.' })), btn('Schließen', () => dlg.close(), { class: 'quiet' })),
      el('div', { class: 'ws-pop-row', style: 'margin-bottom:10px' }, labelInput, createBtn),
      el('div', { class: 'ws-snap-grid' }, listWrap, diffWrap)
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    await refreshList();
  }

  async function openGitHubTemplatesSyncModal(initialTab = 'templates') {
    document.getElementById('gh-templates-sync-modal')?.remove();
    const dlg = el('dialog', { class: 'ws-modal ws-gh-sync-modal', id: 'gh-templates-sync-modal' });
    let activeTab = initialTab;
    const savedRepo = localStorage.getItem('manuskript_gh_tpl_repo') || '';
    const savedBranch = localStorage.getItem('manuskript_gh_tpl_branch') || 'codex/journal-templates';

    const repoInput = el('input', { type: 'text', value: savedRepo, placeholder: 'besitzer/Editor-new (z. B. nutzername/Editor-new)' });
    const branchInput = el('input', { type: 'text', value: savedBranch, placeholder: 'codex/journal-templates' });
    const zipPathInput = el('input', { type: 'text', value: '', placeholder: 'Optional: Pfad zur Checklisten-ZIP im Repo (sonst automatisch)' });
    const verifyChk = el('input', { type: 'checkbox', checked: true });
    const statusBox = el('div', { class: 'ws-gh-sync-status' });

    const tabRow = el('div', { class: 'ws-pf-tabs' });
    const contentWrap = el('div', { class: 'ws-gh-sync-body' });

    const paint = () => {
      tabRow.innerHTML = '';
      for (const [id, label] of [['templates', 'LaTeX-Vorlagen (GitHub + PDF-Prüfung)'], ['guidelines', 'Journal-Checklisten & Richtlinien (.zip)']]) {
        const b = btn(label, () => { activeTab = id; paint(); }, { class: activeTab === id ? 'is-active' : '' });
        tabRow.append(b);
      }

      contentWrap.innerHTML = '';
      if (activeTab === 'templates') {
        const syncBtn = btn('Vorlagen aus Branch abrufen & PDF prüfen', async () => {
          const repository = repoInput.value.trim();
          const branch = branchInput.value.trim() || 'codex/journal-templates';
          if (!repository) {
            statusBox.replaceChildren(el('p', { class: 'ws-state-err', text: 'Bitte zuerst das GitHub-Repository (besitzer/Editor-new) eintragen.' }));
            repoInput.focus();
            return;
          }
          localStorage.setItem('manuskript_gh_tpl_repo', repository);
          localStorage.setItem('manuskript_gh_tpl_branch', branch);
          syncBtn.disabled = true;
          statusBox.replaceChildren(el('p', { class: 'muted', text: `Lade echte Vorlagen aus ${repository}@${branch} und prüfe PDF-Kompilierung …` }));
          try {
            const res = await post('/github/sync-templates', { repository, branch, verifyPdf: verifyChk.checked }, 'gh-sync-tpl');
            const rows = (res.imported || []).map((t) =>
              el('div', { class: `ws-pf-item ${t.pdfVerified ? 'sev-ok' : 'sev-warning'}` },
                el('div', {},
                  el('strong', { text: `${t.label} (${t.docclassName || t.id})` }),
                  el('div', { class: 'muted', text: `${t.sourcePath || ''} · ${t.files || 0} Dateien · ${t.note || ''}` })
                ),
                el('span', { class: t.pdfVerified ? 'ws-state-ok' : 'ws-state-warn', text: t.pdfVerified ? 'PDF verifiziert' : 'Importiert' })
              )
            );
            const errs = (res.errors || []).map((e) =>
              el('div', { class: 'ws-pf-item sev-error' }, el('div', {}, el('strong', { text: e.path }), el('div', { class: 'muted', text: e.message })))
            );
            statusBox.replaceChildren(
              el('p', { class: 'ws-state-ok', text: `${res.imported?.length || 0} echte Vorlagen aus ${res.repository}@${res.branch} synchronisiert (Compiler: ${res.compiler}).` }),
              ...rows,
              ...errs
            );
            hint(`${res.imported?.length || 0} echte LaTeX-Vorlagen aus GitHub synchronisiert.`);
          } catch (err) {
            statusBox.replaceChildren(el('p', { class: 'ws-state-err', text: err.message }));
          } finally {
            syncBtn.disabled = false;
          }
        }, { class: 'primary' });

        contentWrap.append(
          el('p', { class: 'muted', text: 'Lädt deine originalen .cls-, .sty-, .bst- und Vorlagen-ZIPs direkt aus deinem GitHub-Branch (ohne Vorlagen zu erfinden) und prüft jede Vorlage mit dem realen PDF-Compiler.' }),
          el('div', { class: 'ws-gh-grid' },
            el('label', {}, 'GitHub Repository (besitzer/repo)', repoInput),
            el('label', {}, 'Branch', branchInput)
          ),
          el('label', { class: 'ws-check-inline' }, verifyChk, el('span', { text: 'Automatische PDF-Kompilierprüfung je Vorlage ausführen' })),
          el('div', { class: 'actions' }, syncBtn, btn('GitHub verbinden', () => { dlg.close(); openConnectionsHub('apps'); }, { class: 'quiet' })),
          statusBox
        );
      } else {
        const ghGuidelineBtn = btn('Checklisten-ZIP aus GitHub importieren', async () => {
          const repository = repoInput.value.trim();
          const branch = branchInput.value.trim() || 'codex/journal-templates';
          if (!repository) {
            statusBox.replaceChildren(el('p', { class: 'ws-state-err', text: 'Bitte GitHub-Repository (besitzer/repo) angeben.' }));
            return;
          }
          localStorage.setItem('manuskript_gh_tpl_repo', repository);
          localStorage.setItem('manuskript_gh_tpl_branch', branch);
          ghGuidelineBtn.disabled = true;
          statusBox.replaceChildren(el('p', { class: 'muted', text: `Suche und entpacke Journal-Checklisten-ZIP aus ${repository}@${branch} …` }));
          try {
            const res = await post('/github/sync-guidelines', { repository, branch, zipPath: zipPathInput.value.trim() }, 'gh-sync-guidelines');
            statusBox.replaceChildren(
              el('p', { class: 'ws-state-ok', text: `${res.journals?.length || 0} Verlag-/Journal-Checklisten aus GitHub importiert.` }),
              ...(res.journals || []).map((j) =>
                el('div', { class: 'ws-pf-item sev-ok' },
                  el('div', {},
                    el('strong', { text: `${j.publisher} · ${j.journal}` }),
                    el('div', { class: 'muted tabular-nums', text: `${j.itemsCount} Checklistenpunkte · ${(j.files || []).length} Dateien` })
                  )
                )
              )
            );
            hint(`${res.journals?.length || 0} Journal-Checklisten aus GitHub geladen.`);
          } catch (err) {
            statusBox.replaceChildren(el('p', { class: 'ws-state-err', text: err.message }));
          } finally {
            ghGuidelineBtn.disabled = false;
          }
        }, { class: 'primary' });

        const localZipInput = el('input', { type: 'file', accept: '.zip' });
        localZipInput.addEventListener('change', async () => {
          const file = localZipInput.files?.[0];
          if (!file) return;
          statusBox.replaceChildren(el('p', { class: 'muted', text: `Entpacke ${file.name} …` }));
          try {
            const base64 = await new Promise((resolve, reject) => {
              const fr = new FileReader();
              fr.onload = () => resolve(String(fr.result || ''));
              fr.onerror = () => reject(new Error('ZIP konnte nicht gelesen werden.'));
              fr.readAsDataURL(file);
            });
            const res = await post('/project/guidelines/import-zip', { filename: file.name, base64 }, 'import-guidelines-zip');
            statusBox.replaceChildren(
              el('p', { class: 'ws-state-ok', text: `${res.importedCount} Journal-Profile aus „${file.name}“ (${res.filesParsed} Dateien) indiziert.` }),
              ...(res.journals || []).map((j) =>
                el('div', { class: 'ws-pf-item sev-ok' },
                  el('div', {},
                    el('strong', { text: `${j.publisher} · ${j.journal}` }),
                    el('div', { class: 'muted tabular-nums', text: `${j.itemsCount} Checklistenpunkte` })
                  )
                )
              )
            );
            hint(`${res.importedCount} Journal-Checklisten aus ZIP importiert.`);
          } catch (err) {
            statusBox.replaceChildren(el('p', { class: 'ws-state-err', text: err.message }));
          }
        });

        contentWrap.append(
          el('p', { class: 'muted', text: 'Importiere deinen ZIP-Ordner mit Verlag-/Journal-Checklisten und Richtlinien (direkt aus GitHub oder lokal). Der Pre-Flight-Check nutzt diese echten Richtlinien automatisch pro Journal.' }),
          el('div', { class: 'ws-gh-grid' },
            el('label', {}, 'GitHub Repository (besitzer/repo)', repoInput),
            el('label', {}, 'Branch', branchInput)
          ),
          el('label', {}, 'Optionaler ZIP-Pfad im Repository', zipPathInput),
          el('div', { class: 'actions' }, ghGuidelineBtn),
          el('div', { class: 'ws-gh-upload-box' },
            el('strong', { text: 'Oder Checklisten-ZIP direkt von der Festplatte hochladen:' }),
            localZipInput
          ),
          statusBox
        );
      }
    };

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: 'GitHub Vorlagen- & Journal-Checklisten-Sync' }),
          el('p', { class: 'muted', text: 'Authentische LaTeX-Vorlagen (codex/journal-templates) und Journal-Richtlinien-ZIPs ohne Erfindungen.' })
        ),
        btn('Schließen', () => dlg.close(), { class: 'quiet' })
      ),
      tabRow,
      contentWrap
    );
    paint();
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  async function openPreFlightModal() {
    document.getElementById('preflight-modal')?.remove();
    const dlg = el('dialog', { class: 'ws-modal ws-preflight-modal ws-preflight-7pillar', id: 'preflight-modal' });
    const body = el('div', { class: 'ws-preflight-body' }, el('p', { class: 'muted', text: 'Lade offizielle Autorenrichtlinien & Einreichungs-Check …' }));
    const cleanText = (v) => String(v ?? '').replace(/\bnullnull\b/gi, '').replace(/^(?:null|undefined)$/i, '').trim();
    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: 'Einreichungs-Check · Richtlinien & Pre-Flight' }),
          el('p', { class: 'muted', text: 'Offizielle Journal- & Konferenzrichtlinien, GitHub-Synchronisation, Technik, KI-Gutachten, Code-Abgleich, Team & Pflichtabschnitte.' })
        ),
        el('div', { class: 'ws-modal-head-actions' },
          btn('Einreichungspaket öffnen', () => { dlg.close(); window.manuscriptEditorial?.openSubmissionKitModal?.(officialProfileId); }, { class: 'primary' }),
          btn('Schließen', () => dlg.close(), { class: 'quiet' })
        )
      ),
      body
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();

    let activeTab = 'journal';
    let report = null;
    let officialProfiles = [];
    let officialProfileId = window.manuscriptEditorial?.getActiveProfileId?.() || localStorage.getItem('manuskript_official_profile') || 'elsevier-cas';
    let officialEval = null;
    let manualChecks = JSON.parse(localStorage.getItem('manuskript_manual_guideline_checks') || '{}');
    let selectedJournalId = '';
    let customGuidelinesText = '';
    let ghGuideRepo = localStorage.getItem('manuskript_gh_guide_repo') || '';
    let ghGuideBranch = localStorage.getItem('manuskript_gh_guide_branch') || 'main';
    let ghSyncStatus = '';
    let ghSyncBusy = false;
    let aiChecklistResult = null;
    let aiChecklistError = '';
    let aiCritiqueResult = null;
    let aiCritiqueError = '';
    let codeAuditResult = null;
    let codeAuditError = '';
    let seoKeywords = [];
    let seoKeywordsLoading = false;
    let seoKeywordsError = '';

    const activeAiModel = () => window.manuscriptAiModel?.get?.() || document.getElementById('ai-model')?.value || '';
    const makeErrorBanner = (msg) =>
      el('div', { class: 'ws-pf-item sev-error' },
        el('div', {},
          el('strong', { text: 'KI-Analyse konnte nicht abgeschlossen werden' }),
          el('div', { class: 'muted', text: cleanText(msg) })
        ),
        typeof window.manuscriptOpenConnections === 'function'
          ? btn('Verbindungen prüfen', () => { dlg.close(); window.manuscriptOpenConnections('ai'); }, { class: 'ws-btn-sm' })
          : null
      );
    let codeRepo = localStorage.getItem('manuskript_code_audit_repo') || localStorage.getItem('manuskript_gh_tpl_repo') || '';
    let codeBranch = localStorage.getItem('manuskript_code_audit_branch') || 'main';
    let codeFilesList = [];
    let selectedCodePaths = new Set();

    const loadOfficialEval = async () => {
      try {
        const ev = await post('/api/guidelines/evaluate', {
          profileId: officialProfileId,
          text: editor.value,
          manualConfirmed: manualChecks[officialProfileId] || {},
        }, 'guidelines-eval');
        officialEval = ev;
      } catch {
        officialEval = null;
      }
    };

    const loadReport = async () => {
      const [res, catRes] = await Promise.all([
        post('/project/preflight', {
          text: editor.value,
          journalId: selectedJournalId,
          officialProfileId,
          customGuidelines: customGuidelinesText,
        }, 'preflight'),
        officialProfiles.length ? Promise.resolve({ profiles: officialProfiles }) : fetch('/api/guidelines/catalog').then((r) => r.json()).catch(() => ({ profiles: [] })),
      ]);
      report = res.report;
      if (report?.repoConfig?.repository && !ghGuideRepo) {
        ghGuideRepo = report.repoConfig.repository;
        ghGuideBranch = report.repoConfig.branch || 'main';
      }
      if (Array.isArray(catRes?.profiles) && catRes.profiles.length) {
        officialProfiles = catRes.profiles;
        if (!officialProfiles.some((p) => p.id === officialProfileId)) {
          officialProfileId = officialProfiles[0].id;
        }
      }
      if (!selectedJournalId && report?.activeJournal?.id) {
        selectedJournalId = report.activeJournal.id;
      }
      await loadOfficialEval();
      renderHub();
    };

    const locateRangeInEditor = (offset = 0, quote = '', searchToken = '') => {
      const src = editor.value || '';
      if (searchToken) {
        const idx = src.indexOf(searchToken);
        if (idx >= 0) return { start: idx, end: idx + searchToken.length };
      }
      const q = cleanText(quote).replace(/^["'„“]|["'“”]$/g, '').trim();
      if (q.length >= 6) {
        const exact = src.toLowerCase().indexOf(q.toLowerCase());
        if (exact >= 0) return { start: exact, end: exact + q.length };
        // Try matching a contiguous 4-word window ignoring LaTeX inline markup
        const words = q.split(/\s+/).filter((w) => w.length >= 3);
        for (let win = Math.min(5, words.length); win >= 2; win--) {
          const slice = words.slice(0, win).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\S]{1,36}?');
          try {
            const re = new RegExp(slice, 'i');
            const m = re.exec(src);
            if (m) return { start: m.index, end: m.index + m[0].length };
          } catch {}
        }
      }
      const start = Math.max(0, Math.min(src.length, Number(offset) || 0));
      return { start, end: Math.min(src.length, start + Math.max(24, q.length || 32)) };
    };

    const jumpToText = (offset = 0, quote = '', searchToken = '') => {
      const { start, end } = locateRangeInEditor(offset, quote, searchToken);
      dlg.close();
      if (typeof window.manuscriptJumpToRange === 'function') {
        window.manuscriptJumpToRange(start, Math.max(start + 12, end), 'consistency', cleanText(quote));
        return;
      }
      reveal(start, Math.max(start + 12, end));
    };

    const renderHub = () => {
      if (!report) return;
      const p = report.pillars || {};
      const teamGate = p.teamGate || { openNotesCount: 0, openTasksCount: 0, pendingChangesCount: 0, openNotes: [], openTasks: [] };
      const mandatory = p.mandatory || { sections: [], limitChecks: [], missingRequired: 0, limitViolations: 0 };
      const activeProf = officialProfiles.find((x) => x.id === officialProfileId) || officialEval?.profile || null;

      // Official profile + clickable original guideline links banner
      const profSel = el('select', { class: 'ws-pf-select', 'aria-label': 'Offizielles Journal- oder Konferenzprofil wählen' });
      for (const pr of officialProfiles) {
        profSel.add(new Option(`${pr.name} · ${pr.publisher}`, pr.id, false, pr.id === officialProfileId));
      }
      profSel.addEventListener('change', async () => {
        officialProfileId = profSel.value;
        localStorage.setItem('manuskript_official_profile', officialProfileId);
        document.dispatchEvent(new CustomEvent('manuscript-profile-changed', { detail: { profileId: officialProfileId } }));
        await loadReport();
      });

      const sourceLinks = (activeProf?.sources || []).map((s) =>
        el('a', {
          href: s.url,
          target: '_blank',
          rel: 'noopener noreferrer',
          class: 'ws-btn-sm',
          style: 'text-decoration:none;display:inline-flex;align-items:center;gap:4px;border:1px solid #d5e2df;background:#fff;color:#14332f;border-radius:6px;padding:4px 9px;font-size:12px',
          text: `↗ ${s.kind}: ${s.label}`,
        })
      );

      const officialBar = el('div', { style: 'background:#f4f8f7;border:1px solid #d5e2df;border-radius:10px;padding:12px 14px;margin-bottom:12px;display:flex;flex-direction:column;gap:8px' },
        el('div', { style: 'display:flex;flex-wrap:wrap;align-items:center;gap:10px;justify-content:space-between' },
          el('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' },
            el('strong', { text: 'Zielprofil:' }),
            profSel
          ),
          activeProf ? el('span', { class: 'muted', style: 'font-size:12px', text: `Stand: ${activeProf.validAsOf || '2026-12-03'} · Zitierstil: ${activeProf.citationStyle || 'journalabhängig'}` }) : null
        ),
        activeProf?.summary ? el('div', { class: 'muted', style: 'font-size:12.5px', text: activeProf.summary }) : null,
        sourceLinks.length
          ? el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;align-items:center' },
              el('span', { style: 'font-size:12px;font-weight:600;color:#14332f', text: 'Offizielle Originalquellen:' }),
              ...sourceLinks
            )
          : null
      );

      const passedCount = Number.isFinite(report.passedChecks) ? report.passedChecks : 0;
      const totalCount = Number.isFinite(report.totalChecks) ? report.totalChecks : 0;
      const summary = el('div', { class: 'ws-pf-summary' },
        el('div', { class: 'ws-pf-score ws-num', style: 'font-size:15px;font-weight:600', text: totalCount ? `${passedCount} von ${totalCount} Prüfungen erfüllt` : 'Prüfung bereit' }),
        el('div', { class: 'ws-pf-metrics' },
          el('span', { class: 'ws-num', text: `${report.totalWords.toLocaleString('de-DE')} Wörter` }),
          el('span', { class: 'ws-sep', text: '·' }),
          el('span', { class: 'ws-num', text: `Abstract: ${report.abstractWords} W.` }),
          el('span', { class: 'ws-sep', text: '·' }),
          el('span', { class: report.errors ? 'ws-state-err ws-num' : 'ws-state-ok ws-num', text: `${report.errors} Tech-Fehler` }),
          el('span', { class: 'ws-sep', text: '·' }),
          el('span', { class: teamGate.openNotesCount ? 'ws-state-warn ws-num' : 'ws-state-ok ws-num', text: `${teamGate.openNotesCount} offene Kommentare` })
        ),
        btn('Plagiatscheck', () => { dlg.close(); openPlagiarismModal(); }, { class: 'quiet ws-btn-sm' })
      );

      const officialRulesCount = officialEval?.results?.length || activeProf?.rules?.length || 0;
      const tabs = [
        ['journal', `Richtlinien & LaTeX (${officialRulesCount})`],
        ['mandatory', `Pflichtabschnitte & Limits (${mandatory.missingRequired})`],
        ['overview', `Technik (${report.issues.length})`],
        ['critique', 'KI-Gutachten'],
        ['code', `Code & Ergebnisse${codeAuditResult ? ` (${codeAuditResult.mismatches} Abw.)` : ''}`],
        ['team', `Team & Kommentare (${teamGate.openNotesCount + teamGate.openTasksCount})`],
      ];

      const tabsBar = el('div', { class: 'ws-pf-tabs', role: 'tablist' },
        ...tabs.map(([id, lbl]) => btn(lbl, () => { activeTab = id; renderHub(); }, { role: 'tab', class: activeTab === id ? 'is-active' : '' }))
      );

      const panel = el('div', { class: 'ws-pf-panel' });

      if (activeTab === 'overview') {
        panel.append(
          el('h3', { text: 'Technische Integrität (Zitate, Querverweise, Abbildungen, Tabellen & Platzhalter)' }),
          ...(report.issues.length
            ? report.issues.map((iss) =>
                el('div', { class: `ws-pf-item sev-${iss.severity}` },
                  el('div', {},
                    el('strong', { text: `${cleanText(iss.category)}: ${cleanText(iss.title)}` }),
                    el('div', { class: 'muted', text: cleanText(iss.detail) })
                  ),
                  btn('Zur Stelle', () => jumpToText(iss.offset, iss.excerpt, iss.searchToken), { class: 'ws-btn-sm' })
                )
              )
            : [el('p', { class: 'ws-state-ok', text: 'Keine technischen Fehler bei Zitaten, Querverweisen, Abbildungen oder Tabellen gefunden.' })])
        );
      } else if (activeTab === 'journal') {
        // 1. Direct GitHub Guidelines Repo Sync bar
        const repoInp = el('input', { type: 'text', value: ghGuideRepo, placeholder: 'besitzer/richtlinien-repo (z. B. nutzer/journal-guidelines)' });
        const branchInp = el('input', { type: 'text', value: ghGuideBranch, placeholder: 'main', style: 'max-width:160px' });
        const syncGhBtn = btn(ghSyncBusy ? 'Synchronisiere …' : 'Aus GitHub synchronisieren', async () => {
          const repository = repoInp.value.trim();
          const branch = branchInp.value.trim() || 'main';
          if (!repository) return hint('Bitte GitHub-Repository im Format besitzer/repo eingeben.');
          ghGuideRepo = repository;
          ghGuideBranch = branch;
          localStorage.setItem('manuskript_gh_guide_repo', repository);
          localStorage.setItem('manuskript_gh_guide_branch', branch);
          ghSyncBusy = true;
          ghSyncStatus = 'Lade Richtlinien aus GitHub …';
          renderHub();
          try {
            await post('/api/guidelines/repo-config', { repository, branch }, 'save-gh-guide-cfg');
            const res = await post('/github/sync-guidelines', { repository, branch }, 'sync-gh-guide');
            const count = Array.isArray(res.journals) ? res.journals.length : (res.importedCount || 0);
            ghSyncStatus = `Synchronisiert: ${count} Journal-Richtlinien aus ${res.repository}@${res.branch}.`;
            hint(ghSyncStatus);
            await loadReport();
          } catch (err) {
            ghSyncStatus = `Fehler: ${err.message || 'GitHub-Synchronisation fehlgeschlagen.'}`;
            hint(ghSyncStatus);
          } finally {
            ghSyncBusy = false;
            renderHub();
          }
        }, { class: 'primary ws-btn-sm', disabled: ghSyncBusy });

        const ghSyncBox = el('div', { style: 'background:#f7faf9;border:1px solid #d5e2df;border-radius:8px;padding:10px 12px;margin-bottom:12px;display:flex;flex-direction:column;gap:8px' },
          el('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap' },
            el('strong', { text: 'GitHub-Richtlinien-Repository synchronisieren' }),
            report.importedJournalsCount
              ? el('span', { class: 'ws-state-ok', style: 'font-size:12px', text: `${report.importedJournalsCount} synchronisierte Journal-Profile lokal geladen` })
              : el('span', { class: 'muted', style: 'font-size:12px', text: 'Noch kein eigenes Richtlinien-Repo synchronisiert' })
          ),
          el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, repoInp, branchInp, syncGhBtn),
          ghSyncStatus ? el('div', { class: ghSyncStatus.startsWith('Fehler') ? 'ws-state-err' : 'ws-state-ok', style: 'font-size:12px', text: ghSyncStatus }) : null
        );

        // 2. Directly readable Author Guidelines & LaTeX Instructions (NOT just external links!)
        const latexHints = cleanText(activeProf?.latexInstructions || report.activeJournal?.latexInstructions || p.journalChecklist?.latexInstructions || '');
        const limitNote = cleanText(activeProf?.limitNote || report.activeJournal?.limitNote || mandatory.limitNote || '');
        const rawPreview = cleanText(p.journalChecklist?.rawGuidelinesPreview || '');

        const readableBox = el('div', { style: 'background:#ffffff;border:1px solid #d9e2e0;border-radius:8px;padding:12px 14px;margin-bottom:12px;display:flex;flex-direction:column;gap:8px' },
          el('strong', { text: `Autorenrichtlinien & LaTeX-Hinweise · ${activeProf?.name || report.activeJournal?.journal || 'Zieljournal'}` }),
          activeProf?.summary ? el('p', { style: 'margin:0;font-size:13px;line-height:1.5', text: activeProf.summary }) : null,
          limitNote ? el('div', { style: 'font-size:12.5px;color:#334e49;background:#f4f8f7;padding:7px 10px;border-radius:6px', text: `Umfang & Limits: ${limitNote}` }) : null,
          latexHints ? el('div', { style: 'font-size:12.5px;color:#14332f;background:#f7f9fb;padding:7px 10px;border-radius:6px;border-left:3px solid #195e54', text: `LaTeX-Vorgaben: ${latexHints}` }) : null,
          rawPreview
            ? el('details', { style: 'margin-top:4px' },
                el('summary', { style: 'cursor:pointer;font-size:12.5px;font-weight:600;color:#195e54', text: `Synchronisierten Richtlinientext aus ${p.journalChecklist?.importedSource || 'GitHub'} vollständig lesen` }),
                el('pre', { style: 'white-space:pre-wrap;font-family:inherit;font-size:12px;line-height:1.5;max-height:240px;overflow:auto;background:#fafbfa;padding:10px;border:1px solid #e2e8e6;border-radius:6px;margin-top:6px', text: rawPreview })
              )
            : null
        );

        const evalRules = officialEval?.results || [];
        const stageLabels = { auto: 'Automatisch gemessen', manual: 'Manuelle Bestätigung', open: 'Journal-abhängig / Offen' };
        const ruleCards = evalRules.map((r) => {
          const isManual = r.checkType === 'manual';
          const checked = Boolean(manualChecks?.[officialProfileId]?.[r.id]);
          const sevClass = r.status === 'passed' || (isManual && checked) ? 'sev-ok' : r.status === 'failed' ? 'sev-error' : 'sev-warning';
          const rightEl = isManual
            ? el('label', { style: 'display:inline-flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;white-space:nowrap' },
                (() => {
                  const chk = el('input', { type: 'checkbox', checked });
                  chk.addEventListener('change', () => {
                    if (!manualChecks[officialProfileId]) manualChecks[officialProfileId] = {};
                    manualChecks[officialProfileId][r.id] = chk.checked;
                    localStorage.setItem('manuskript_manual_guideline_checks', JSON.stringify(manualChecks));
                    renderHub();
                  });
                  return chk;
                })(),
                el('span', { text: checked ? 'Bestätigt' : 'Bestätigen' })
              )
            : el('span', {
                class: `ws-pf-status-lbl st-${r.status === 'passed' ? 'passed' : r.status === 'failed' ? 'open' : 'warning'}`,
                text: r.status === 'passed' ? 'Erfüllt' : r.status === 'failed' ? 'Nicht erfüllt' : 'Offen',
              });
          return el('div', { class: `ws-pf-item ${sevClass}` },
            el('div', {},
              el('strong', { text: `${cleanText(r.id)} · ${cleanText(r.title)}` }),
              el('div', { class: 'muted', text: `${stageLabels[r.checkType] || cleanText(r.checkType)} · Abschnitt: ${cleanText(r.section) || 'Allgemein'} · Soll: ${cleanText(r.expected) || '—'} · Befund: ${cleanText(r.actual || r.note) || '—'}` })
            ),
            rightEl
          );
        });

        const customArea = el('textarea', {
          rows: 3,
          placeholder: 'Optional: Zusätzliche Author Guidelines oder spezielle Journal-Vorgaben hier einfügen …',
        });
        customArea.value = customGuidelinesText;
        customArea.addEventListener('change', () => { customGuidelinesText = customArea.value; });

        const aiCheckBtn = btn('Zusätzliche KI-Prüfung gegen Richtlinien starten', async () => {
          aiCheckBtn.disabled = true;
          aiCheckBtn.textContent = 'Prüfe gegen Journal-Richtlinien …';
          aiChecklistError = '';
          try {
            const res = await post('/project/preflight/ai-checklist', {
              text: editor.value,
              journalId: selectedJournalId || officialProfileId,
              customGuidelines: [activeProf?.summary || '', latexHints, customArea.value].filter(Boolean).join('\n'),
              language: document.documentElement.lang || 'de',
              model: activeAiModel(),
            }, 'preflight-ai-checklist');
            aiChecklistResult = res;
            renderHub();
          } catch (err) {
            aiChecklistError = err.message || 'KI-Checklistenprüfung fehlgeschlagen.';
            hint('KI-Checklistenprüfung: ' + aiChecklistError);
            renderHub();
          } finally {
            aiCheckBtn.disabled = false;
            aiCheckBtn.textContent = 'Zusätzliche KI-Prüfung gegen Richtlinien starten';
          }
        }, { class: 'primary' });

        appendSafe(panel,
          ghSyncBox,
          readableBox,
          el('h3', { text: `Prüfpunkte: ${activeProf?.name || 'Offizielle Richtlinien'}` }),
          ...(ruleCards.length ? ruleCards : [el('p', { class: 'muted', text: 'Keine Regeln für dieses Profil hinterlegt.' })]),
          el('h4', { style: 'margin-top:16px', text: 'Optionale eigene Journal-Vorgaben & KI-Check' }),
          customArea,
          el('div', { class: 'ws-pf-toolbar' }, aiCheckBtn),
          aiChecklistError ? makeErrorBanner(aiChecklistError) : null,
          aiChecklistResult?.summary ? el('div', { class: 'ws-pf-ai-banner', text: `${cleanText(aiChecklistResult.summary)} (${cleanText(aiChecklistResult.model) || 'KI'})` }) : null,
          ...(aiChecklistResult?.items || []).map((it) =>
            el('div', { class: `ws-pf-item sev-${it.status === 'passed' ? 'ok' : it.status === 'open' ? 'error' : 'warning'}` },
              el('div', {},
                el('strong', { text: cleanText(it.text) }),
                el('div', { class: 'muted', text: cleanText(it.note) })
              ),
              el('span', { class: `ws-pf-status-lbl st-${it.status}`, text: it.status === 'passed' ? 'Erfüllt' : it.status === 'open' ? 'Offen' : it.status === 'warning' ? 'Teilweise' : 'Prüfbar' })
            )
          )
        );
      } else if (activeTab === 'critique') {
        const runCritiqueBtn = btn(aiCritiqueResult ? 'KI-Gesamtgutachten neu erstellen' : 'KI-Gesamtgutachten erstellen („Mock Peer-Review“)', async () => {
          runCritiqueBtn.disabled = true;
          runCritiqueBtn.textContent = 'Analysiere Schreibweise, Struktur, Roten Faden & Literatur …';
          aiCritiqueError = '';
          try {
            const res = await post('/project/preflight/ai-critique', {
              text: editor.value,
              journalName: activeProf?.name || report.activeJournal?.journal || '',
              language: document.documentElement.lang || 'de',
              model: activeAiModel(),
            }, 'preflight-ai-critique');
            aiCritiqueResult = res.critique;
            renderHub();
          } catch (err) {
            aiCritiqueError = err.message || 'KI-Gesamtgutachten fehlgeschlagen.';
            hint('KI-Gutachten: ' + aiCritiqueError);
            renderHub();
          } finally {
            runCritiqueBtn.disabled = false;
            runCritiqueBtn.textContent = aiCritiqueResult ? 'KI-Gesamtgutachten neu erstellen' : 'KI-Gesamtgutachten erstellen („Mock Peer-Review“)';
          }
        }, { class: 'primary' });

        appendSafe(panel,
          el('div', { class: 'ws-pf-toolbar' }, runCritiqueBtn),
          el('p', { class: 'muted', text: 'Erstellt ein konkretes, manuskriptspezifisches Peer-Review-Gutachten mit direkten Textstellen, Stärken, Verbesserungsstellen und wahrscheinlichen Reviewer-Einwänden.' }),
          aiCritiqueError ? makeErrorBanner(aiCritiqueError) : null
        );

        if (aiCritiqueResult) {
          const c = aiCritiqueResult;
          const decisionMap = {
            accept_minor: 'Annahme mit kleinen Korrekturen',
            minor_revision: 'Minor Revision',
            major_revision: 'Major Revision',
            reject_resubmit: 'Grundlegende Überarbeitung empfohlen',
          };
          const dimLabels = [
            ['writingStyle', 'Wissenschaftliche Schreibweise'],
            ['structure', 'Struktur & Aufbau'],
            ['goldenThread', 'Roter Faden (Golden Thread)'],
            ['literature', 'Literatur & Einbettung'],
            ['methodology', 'Methodik & Rigorosität'],
          ];
          panel.append(
            el('div', { class: 'ws-pf-ai-banner' },
              el('strong', { text: `Einschätzung: ${decisionMap[c.overallDecision] || cleanText(c.overallDecision) || 'Peer-Review'}${c.model ? ` (${cleanText(c.model)})` : ''}` }),
              el('p', { style: 'white-space:pre-line;margin-top:6px', text: cleanText(c.executiveSummary) })
            ),
            el('div', { class: 'ws-pf-dims-grid' },
              ...dimLabels.map(([key, label]) => {
                const d = c.dimensions?.[key] || {};
                const imps = (Array.isArray(d.improvements) ? d.improvements : []).map(cleanText).filter(Boolean);
                return el('div', { class: 'ws-pf-dim-card' },
                  el('div', { class: 'ws-pf-dim-head' },
                    el('strong', { text: label }),
                    el('span', { class: 'ws-num ws-pf-dim-score', text: `${d.score ?? '–'} / 10` })
                  ),
                  el('p', { class: 'muted', text: cleanText(d.verdict) }),
                  ...(imps.length ? [el('ul', { class: 'ws-pf-dim-list' }, ...imps.map((imp) => el('li', { text: imp })))] : [])
                );
              })
            ),
            el('h4', { text: 'Stärken des Manuskripts' }),
            el('ul', { class: 'ws-pf-simple-list' }, ...(c.strengths || []).map(cleanText).filter(Boolean).map((s) => el('li', { text: s }))),
            el('h4', { text: 'Konkrete Verbesserungsstellen' }),
            ...(c.findings || []).map((f) => {
              const quoteClean = cleanText(f.quote);
              return el('div', { class: `ws-pf-item sev-${f.severity === 'major' ? 'error' : 'warning'}` },
                el('div', {},
                  el('strong', { text: `[${cleanText(f.dimension) || 'Hinweis'}] ${cleanText(f.title)}` }),
                  el('div', { class: 'muted', text: cleanText(f.detail) }),
                  quoteClean ? el('div', { style: 'font-size:12px;color:#195e54;margin-top:4px;font-style:italic', text: `Textstelle: „${quoteClean}“` }) : null
                ),
                quoteClean ? btn('Zur Stelle', () => jumpToText(0, quoteClean), { class: 'ws-btn-sm' }) : null
              );
            }),
            el('h4', { text: 'Wahrscheinliche Reviewer-Einwände' }),
            el('ul', { class: 'ws-pf-simple-list' }, ...(c.likelyReviewerObjections || []).map(cleanText).filter(Boolean).map((o) => el('li', { text: o })))
          );
        }
      } else if (activeTab === 'code') {
        const repoInp = el('input', { type: 'text', value: codeRepo, placeholder: 'besitzer/forschungs-repo' });
        const branchInp = el('input', { type: 'text', value: codeBranch, placeholder: 'main' });
        const loadFilesBtn = btn('Dateien aus Repo laden', async () => {
          codeRepo = repoInp.value.trim();
          codeBranch = branchInp.value.trim() || 'main';
          if (!codeRepo) return hint('Bitte GitHub-Repository (besitzer/repo) eingeben.');
          localStorage.setItem('manuskript_code_audit_repo', codeRepo);
          localStorage.setItem('manuskript_code_audit_branch', codeBranch);
          loadFilesBtn.disabled = true;
          try {
            const res = await post('/github/codebase-files', { repository: codeRepo, branch: codeBranch }, 'gh-code-files');
            codeFilesList = res.files || [];
            selectedCodePaths = new Set(codeFilesList.slice(0, 8).map((f) => f.path));
            renderHub();
          } catch (err) {
            hint(err.message);
          } finally {
            loadFilesBtn.disabled = false;
          }
        }, { class: 'quiet' });

        const runAuditBtn = btn('Manuskript gegen Codebase & Ergebnisse prüfen', async () => {
          codeRepo = repoInp.value.trim();
          codeBranch = branchInp.value.trim() || 'main';
          if (!codeRepo) return hint('Bitte GitHub-Repository (besitzer/repo) eingeben.');
          localStorage.setItem('manuskript_code_audit_repo', codeRepo);
          localStorage.setItem('manuskript_code_audit_branch', codeBranch);
          runAuditBtn.disabled = true;
          runAuditBtn.textContent = 'Vergleiche Zahlen, Parameter & Ergebnisse …';
          codeAuditError = '';
          try {
            const res = await post('/project/preflight/code-audit', {
              text: editor.value,
              repository: codeRepo,
              branch: codeBranch,
              paths: [...selectedCodePaths],
              useAi: true,
              language: document.documentElement.lang || 'de',
              model: activeAiModel(),
            }, 'preflight-code-audit');
            codeAuditResult = { ...res.audit, mode: res.mode, repository: res.repository, branch: res.branch, files: res.files };
            renderHub();
          } catch (err) {
            codeAuditError = err.message || 'Codebase-Abgleich fehlgeschlagen.';
            hint('Codebase-Abgleich fehlgeschlagen: ' + codeAuditError);
            renderHub();
          } finally {
            runAuditBtn.disabled = false;
            runAuditBtn.textContent = 'Manuskript gegen Codebase & Ergebnisse prüfen';
          }
        }, { class: 'primary' });

        appendSafe(panel,
          el('p', { class: 'muted', text: 'Gleicht Zahlen, Stichprobengrößen, Modellparameter, Tabellen und Kennzahlen im Manuskript direkt gegen deine Ergebnisdateien (.csv, .json, .py, .R, .ipynb) auf GitHub ab.' }),
          el('div', { class: 'ws-gh-grid' },
            el('label', {}, 'GitHub Code-/Ergebnis-Repository', repoInp),
            el('label', {}, 'Branch', branchInp)
          ),
          el('div', { class: 'ws-pf-toolbar' }, loadFilesBtn, runAuditBtn),
          codeAuditError ? makeErrorBanner(codeAuditError) : null
        );

        if (codeFilesList.length) {
          const filesBox = el('div', { class: 'ws-code-files-grid' },
            ...codeFilesList.slice(0, 24).map((f) => {
              const chk = el('input', { type: 'checkbox', checked: selectedCodePaths.has(f.path) });
              chk.addEventListener('change', () => {
                if (chk.checked) selectedCodePaths.add(f.path);
                else selectedCodePaths.delete(f.path);
              });
              return el('label', { class: 'ws-code-file-chip' }, chk, el('span', { text: f.path }));
            })
          );
          panel.append(filesBox);
        }

        if (codeAuditResult) {
          panel.append(
            el('div', { class: 'ws-pf-ai-banner tabular-nums' },
              el('strong', { text: `${codeAuditResult.repository}@${codeAuditResult.branch} · ${codeAuditResult.filesScanned} Dateien (${codeAuditResult.mode === 'ai' ? 'KI + Zahlenabgleich' : 'Deterministisch'})` }),
              el('div', { text: `Übereinstimmungen: ${codeAuditResult.matches} · Abweichungen: ${codeAuditResult.mismatches} · Unbelegt: ${codeAuditResult.unverified}` }),
              codeAuditResult.summary ? el('p', { text: cleanText(codeAuditResult.summary) }) : null
            ),
            ...(codeAuditResult.findings || []).map((f) =>
              el('div', { class: `ws-pf-item sev-${f.status === 'mismatch' ? 'error' : f.status === 'match' ? 'ok' : 'warning'}` },
                el('div', {},
                  el('strong', { text: `${cleanText(f.metric)}: Manuskript „${cleanText(f.manuscriptValue)}“ vs. Repo „${cleanText(f.repoValue)}“` }),
                  el('div', { class: 'muted tabular-nums', text: `${cleanText(f.repoFile)}${f.repoLine ? `:${f.repoLine}` : ''} — ${cleanText(f.explanation)}` })
                ),
                el('span', { class: `ws-pf-status-lbl st-${f.status === 'match' ? 'passed' : f.status === 'mismatch' ? 'open' : 'warning'}`, text: f.status === 'match' ? 'Stimmt überein' : f.status === 'mismatch' ? 'Abweichung' : 'Prüfen' })
              )
            )
          );
        }
      } else if (activeTab === 'team') {
        panel.append(
          el('h3', { text: 'Kollegen-Kommentare, Freigaben & offene Aufgaben' }),
          el('p', { class: teamGate.passed ? 'ws-state-ok' : 'ws-state-warn', text: teamGate.passed ? 'Alle Team-Kommentare, Aufgaben und verfolgten Änderungen sind abgeschlossen.' : `${teamGate.openNotesCount} offene Kommentare · ${teamGate.openTasksCount} offene Aufgaben · ${teamGate.pendingChangesCount} ausstehende Änderungen.` }),
          ...(teamGate.openNotes || []).map((n) =>
            el('div', { class: 'ws-pf-item sev-warning' },
              el('div', {}, el('strong', { text: `Kommentar von ${cleanText(n.author)}` }), el('div', { class: 'muted', text: cleanText(n.body) })),
              btn('Kommentare öffnen', () => { dlg.close(); side.show('notes'); }, { class: 'ws-btn-sm' })
            )
          ),
          ...(teamGate.openTasks || []).map((tk) =>
            el('div', { class: 'ws-pf-item sev-warning' },
              el('div', {}, el('strong', { text: `Aufgabe: ${cleanText(tk.title)}` }), el('div', { class: 'muted', text: `${cleanText(tk.assignee) || 'Nicht zugewiesen'}${tk.due ? ` · Fällig ${tk.due}` : ''}` })),
              btn('Aufgaben öffnen', () => { dlg.close(); side.show('tasks'); }, { class: 'ws-btn-sm' })
            )
          )
        );
      } else if (activeTab === 'mandatory') {
        const genSeoBtn = btn(seoKeywordsLoading ? 'Generiere Keywords …' : 'KI-Keywords vorschlagen', async () => {
          seoKeywordsLoading = true;
          seoKeywordsError = '';
          renderHub();
          try {
            const res = await post('/api/submission/generate-ai', {
              kind: 'seo_keywords',
              text: editor.value,
              profileId: officialProfileId,
              model: activeAiModel(),
              previous: seoKeywords,
            }, 'seo-keywords');
            seoKeywords = Array.isArray(res.items) && res.items.length
              ? res.items
              : String(res.text || '').split(/[\n,;]+/).map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim()).filter(Boolean);
          } catch (err) {
            seoKeywordsError = err.message || 'Keywords konnten nicht generiert werden.';
          } finally {
            seoKeywordsLoading = false;
            renderHub();
          }
        }, { class: 'primary ws-btn-sm', disabled: seoKeywordsLoading });

        const insertKeywordsBlock = () => {
          if (!seoKeywords.length) return;
          const kwLine = `\n\\begin{keyword}\n${seoKeywords.join(' \\sep ')}\n\\end{keyword}\n`;
          const absEnd = editor.value.indexOf('\\end{abstract}');
          const next = absEnd >= 0
            ? editor.value.slice(0, absEnd + '\\end{abstract}'.length) + kwLine + editor.value.slice(absEnd + '\\end{abstract}'.length)
            : editor.value + kwLine;
          editor.value = next;
          editor.dispatchEvent(new Event('input', { bubbles: true }));
          hint('Keywords nach dem Abstract eingefügt.');
          loadReport();
        };

        appendSafe(panel,
          el('h3', { text: 'Pflichtabschnitte & Journal-Limits' }),
          mandatory.limitNote
            ? el('p', { class: 'muted', style: 'font-size:12.5px;margin-bottom:10px', text: mandatory.limitNote })
            : null,
          el('div', { class: 'ws-pf-limits-grid' },
            ...(mandatory.limitChecks || []).map((l) => {
              const hasLimit = l.limit !== null && l.limit !== undefined;
              const cls = hasLimit ? (l.ok ? 'is-ok' : 'is-warn') : '';
              return el('div', { class: `ws-pf-limit-card ${cls}` },
                el('strong', { text: l.label }),
                el('div', { class: 'ws-num', text: hasLimit ? `${l.actual.toLocaleString('de-DE')} / ${l.limit.toLocaleString('de-DE')} ${l.unit}` : `${l.actual.toLocaleString('de-DE')} ${l.unit}` }),
                el('div', { class: 'muted', style: 'font-size:11.5px;margin-top:2px', text: hasLimit ? cleanText(l.note) : 'Nicht im Profil hinterlegt' })
              );
            })
          ),
          el('div', { style: 'background:#f4f8f7;border:1px solid #d5e2df;border-radius:8px;padding:10px 12px;margin:10px 0' },
            el('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap' },
              el('div', {},
                el('strong', { text: 'Keywords' }),
                el('span', { class: 'muted', style: 'font-size:12px;margin-left:6px', text: 'SEO-optimiert für Scopus, Web of Science & Google Scholar' })
              ),
              el('div', { style: 'display:flex;gap:6px' },
                genSeoBtn,
                seoKeywords.length ? btn('Ins Manuskript einfügen', insertKeywordsBlock, { class: 'ws-btn-sm' }) : null
              )
            ),
            seoKeywordsError ? el('p', { class: 'ws-state-err', style: 'margin-top:6px', text: seoKeywordsError }) : null,
            seoKeywords.length
              ? el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;margin-top:8px' },
                  ...seoKeywords.map((kw) => el('span', { style: 'background:#fff;border:1px solid #195e54;color:#14332f;border-radius:6px;padding:3px 8px;font-size:12px;font-weight:500', text: kw }))
                )
              : el('p', { class: 'muted', style: 'margin-top:6px;font-size:12px', text: 'Generiert 6–8 präzise Fach-Schlagwörter auf Basis von Titel, Abstract und Methodik.' })
          ),
          ...(mandatory.sections || []).map((s) =>
            el('div', { class: `ws-pf-item ${s.present ? 'sev-ok' : s.required ? 'sev-error' : 'sev-warning'}` },
              el('div', {}, el('strong', { text: s.label }), el('div', { class: 'muted', text: s.detail })),
              el('span', { class: s.present ? 'ws-state-ok' : s.required ? 'ws-state-err' : 'ws-state-warn', text: s.present ? 'Vorhanden' : s.required ? 'Fehlt (Pflicht)' : 'Optional' })
            )
          )
        );
      }

      body.replaceChildren(officialBar, summary, tabsBar, panel);
    };

    try {
      await loadReport();
    } catch (err) {
      body.replaceChildren(el('p', { class: 'ws-state-err', text: err.message }));
    }
  }

  // =========================================================================
  // 6. GEMINI AUDIO DICTATION (Microphone -> /api/ai/transcribe -> Insert at Cursor)
  // =========================================================================
  let mediaRecorder = null;
  let audioChunks = [];
  let isRecording = false;
  let speechRecognition = null;

  function resolveSpeechLang() {
    const raw = (document.documentElement.lang || 'de').trim();
    const map = {
      de: 'de-DE', en: 'en-GB', 'en-US': 'en-US', fr: 'fr-FR', es: 'es-ES', 'es-419': 'es-MX',
      it: 'it-IT', pt: 'pt-PT', 'pt-BR': 'pt-BR', nl: 'nl-NL', pl: 'pl-PL', sv: 'sv-SE',
      da: 'da-DK', nb: 'nb-NO', fi: 'fi-FI', cs: 'cs-CZ', sk: 'sk-SK', hu: 'hu-HU',
      ro: 'ro-RO', bg: 'bg-BG', hr: 'hr-HR', sr: 'sr-RS', el: 'el-GR', uk: 'uk-UA',
      ru: 'ru-RU', 'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW', ja: 'ja-JP', ko: 'ko-KR',
      hi: 'hi-IN', vi: 'vi-VN', th: 'th-TH', id: 'id-ID', ms: 'ms-MY', tr: 'tr-TR',
      ar: 'ar-SA', he: 'he-IL', fa: 'fa-IR', sw: 'sw-KE', af: 'af-ZA',
    };
    return map[raw] || (raw.includes('-') ? raw : `${raw}-${raw.toUpperCase()}`);
  }

  async function toggleDictation(triggerBtn) {
    const activeBtn = triggerBtn || document.getElementById('dictation-btn');
    const resetBtn = () => {
      isRecording = false;
      if (activeBtn) {
        activeBtn.textContent = '🎙 Diktat';
        activeBtn.setAttribute('aria-pressed', 'false');
      }
    };

    // Stop active dictation (Web Speech or MediaRecorder)
    if (isRecording) {
      if (speechRecognition) {
        try { speechRecognition.stop(); } catch {}
        speechRecognition = null;
        resetBtn();
        hint('Sprachdiktat beendet.');
        return;
      }
      if (mediaRecorder) {
        mediaRecorder.stop();
        resetBtn();
        hint('Sprachaufnahme wird transkribiert …');
        return;
      }
    }

    // 1. Primary path: Free instant native browser Web Speech API (zero API key, live cursor insertion!)
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = resolveSpeechLang();
        rec.continuous = true;
        rec.interimResults = true;
        speechRecognition = rec;
        isRecording = true;
        if (activeBtn) {
          activeBtn.textContent = '⏹ Stopp';
          activeBtn.setAttribute('aria-pressed', 'true');
        }
        hint(`🎙 Live-Diktat aktiv (${rec.lang}) – sprich einfach los, Text erscheint direkt am Cursor.`);

        rec.onresult = (event) => {
          let interim = '';
          let finalChunk = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const transcript = event.results[i][0]?.transcript || '';
            if (event.results[i].isFinal) finalChunk += transcript;
            else interim += transcript;
          }
          if (interim.trim()) {
            hint(`🎙 Erkannt: „${interim.trim().slice(-90)}“ …`);
          }
          if (finalChunk.trim()) {
            insertTextAtCurrentPosition(finalChunk.trim());
            hint(`🎙 Eingefügt: „${finalChunk.trim().slice(-70)}“`);
          }
        };

        rec.onerror = (ev) => {
          const code = ev?.error || '';
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            hint('Mikrofon-Berechtigung wurde verweigert. Bitte Mikrofon im Browser für diese Seite erlauben.');
            speechRecognition = null;
            resetBtn();
          } else if (code !== 'no-speech' && code !== 'aborted') {
            hint(`Sprachdiktat-Hinweis (${code}) – erneut klicken zum Fortsetzen.`);
            speechRecognition = null;
            resetBtn();
          }
        };

        rec.onend = () => {
          if (speechRecognition === rec && isRecording) {
            speechRecognition = null;
            resetBtn();
          }
        };

        rec.start();
        return;
      } catch {
        speechRecognition = null;
        resetBtn();
      }
    }

    // 2. Fallback path: MediaRecorder + server transcription when Web Speech API is unavailable (e.g. Firefox)
    if (!navigator.mediaDevices?.getUserMedia) {
      hint('Sprachdiktat wird von diesem Browser nicht unterstützt (Chrome/Edge/Safari empfohlen).');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunks = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunks.push(ev.data);
      };
      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunks, { type: mimeType });
        const reader = new FileReader();
        reader.onloadend = async () => {
          try {
            const langCode = (document.documentElement.lang || 'de').split('-')[0];
            const res = await post('/api/ai/transcribe', { audio: reader.result, mimeType, language: langCode }, 'dictation');
            if (res?.text) {
              insertTextAtCurrentPosition(res.text);
              refreshBilling();
              hint('Sprachdiktat eingefügt.');
            }
          } catch (err) {
            hint('Diktat-Fehler: ' + err.message);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorder.start();
      isRecording = true;
      if (activeBtn) {
        activeBtn.textContent = '⏹ Stopp';
        activeBtn.setAttribute('aria-pressed', 'true');
      }
      hint('🎙 Aufnahme aktiv – erneut klicken zum Transkribieren & Einfügen.');
    } catch (err) {
      hint('Mikrofon konnte nicht gestartet werden: ' + (err?.message || 'Berechtigung erforderlich'));
    }
  }

  function insertTextAtCurrentPosition(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const prose = document.getElementById('word-prose');
    if (prose && !prose.hidden) {
      prose.focus();
      const inserted = document.execCommand?.('insertText', false, clean + ' ');
      if (inserted) return;
    }
    const start = editor.selectionStart ?? editor.value.length;
    const end = editor.selectionEnd ?? start;
    const next = editor.value.slice(0, start) + clean + ' ' + editor.value.slice(end);
    if (typeof setSource === 'function') {
      setSource(next, start + clean.length + 1);
    } else {
      editor.value = next;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function mountDictationRibbonButton() {
    // Dictation button now lives cleanly inside the Start ribbon ("Bearbeiten & Sprache").
    // Expose toggleDictation on window.manuscriptWorkspace so the Start ribbon & Slash Menu invoke it directly.
  }

  // =========================================================================
  // 7. SLASH COMMAND MENU (/) — Floating selection mini-toolbar removed
  // =========================================================================
  let createTaskFromContext = () => {};

  function mountWordMiniToolbarAndSlashMenu() {
    const prose = document.getElementById('word-prose');
    if (!prose) return;
    document.getElementById('ws-mini-toolbar')?.remove();

    // Slash Command Menu (/) at paragraph start
    const slashMenu = el('div', { id: 'ws-slash-menu', class: 'ws-slash-menu', hidden: true, role: 'menu' });
    document.body.append(slashMenu);
    const SLASH_ITEMS = [
      { id: 'h1', label: 'Überschrift 1', desc: 'Neuer Hauptabschnitt', run: () => document.querySelector('#word-section')?.click() },
      { id: 'h2', label: 'Überschrift 2', desc: 'Unterabschnitt', run: () => document.querySelector('#word-subsection')?.click() },
      { id: 'table', label: 'Tabelle einfügen', desc: 'Wissenschaftliche Tabelle', run: () => document.querySelector('#word-table')?.click() },
      { id: 'figure', label: 'Abbildung einfügen', desc: 'Grafik oder Diagramm', run: () => document.querySelector('#word-figure')?.click() },
      { id: 'math', label: 'Formel (LaTeX)', desc: 'Nummerierte Gleichung', run: () => document.querySelector('#word-formula')?.click() },
      { id: 'cite', label: 'Literaturzitat', desc: 'Quelle aus Bibliothek zitieren', run: () => document.querySelector('#word-cite')?.click() },
      { id: 'style', label: 'Formatvorlage wählen', desc: '12 akademische + eigene Vorlagen', run: () => openStylesDesigner() },
      { id: 'task', label: 'Aufgabe an dieser Stelle', desc: 'Mit Teammitglied & Termin verknüpfen', run: () => createTaskFromContext({ kind: 'paragraph', quote: '' }) },
      { id: 'dictate', label: 'Sprachdiktat (Live am Cursor)', desc: 'Direkt ins Manuskript sprechen', run: () => toggleDictation(document.getElementById('dictation-btn')) },
    ];
    let slashActiveIdx = 0;

    const closeSlash = () => {
      slashMenu.hidden = true;
    };

    const openSlash = (filter = '') => {
      const q = filter.toLowerCase();
      const items = SLASH_ITEMS.filter((it) => !q || it.label.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q));
      if (!items.length) {
        closeSlash();
        return;
      }
      slashActiveIdx = Math.min(slashActiveIdx, items.length - 1);
      slashMenu.replaceChildren(
        ...items.map((it, idx) => {
          const itemBtn = el(
            'button',
            {
              type: 'button',
              class: 'ws-slash-item' + (idx === slashActiveIdx ? ' active' : ''),
              onmousedown: (e) => {
                e.preventDefault();
                // Remove leading "/..." from active paragraph before running command
                const sel = window.getSelection();
                const row = (sel?.anchorNode?.nodeType === 1 ? sel.anchorNode : sel?.anchorNode?.parentElement)?.closest?.('[data-editable-row]');
                if (row && /^\s*\/[^\s]*\s*$/.test(row.innerText || '')) {
                  row.textContent = '';
                }
                closeSlash();
                it.run();
              },
            },
            el('strong', { text: it.label }),
            el('span', { class: 'muted', text: it.desc })
          );
          return itemBtn;
        })
      );
      const sel = window.getSelection();
      const range = sel?.rangeCount ? sel.getRangeAt(0) : null;
      const rect = range?.getBoundingClientRect();
      if (rect) {
        slashMenu.style.left = `${Math.max(16, Math.min(window.innerWidth - 280, rect.left))}px`;
        slashMenu.style.top = `${Math.min(window.innerHeight - 280, rect.bottom + 6)}px`;
      }
      slashMenu.hidden = false;
    };

    prose.addEventListener('keyup', (e) => {
      if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) return;
      const sel = window.getSelection();
      const row = (sel?.anchorNode?.nodeType === 1 ? sel.anchorNode : sel?.anchorNode?.parentElement)?.closest?.('[data-editable-row]');
      const txt = (row?.innerText || '').replace(/\u200b/g, '').trim();
      if (txt.startsWith('/') && txt.length <= 16 && !txt.includes(' ')) {
        openSlash(txt.slice(1));
      } else {
        closeSlash();
      }
    });

    prose.addEventListener('keydown', (e) => {
      if (slashMenu.hidden) return;
      const btns = [...slashMenu.querySelectorAll('.ws-slash-item')];
      if (!btns.length) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSlash();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        slashActiveIdx = (slashActiveIdx + 1) % btns.length;
        btns.forEach((b, i) => b.classList.toggle('active', i === slashActiveIdx));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        slashActiveIdx = (slashActiveIdx - 1 + btns.length) % btns.length;
        btns.forEach((b, i) => b.classList.toggle('active', i === slashActiveIdx));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        btns[slashActiveIdx]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      }
    });

    document.addEventListener('pointerdown', (e) => {
      if (!slashMenu.contains(e.target)) closeSlash();
    });
  }

  // =========================================================================
  // 8. EXTENDED TASK PLANNER, REVIEW DIFF, REMINDERS & SUBMISSION MILESTONE
  // =========================================================================
  function mountExtendedTaskPlanner() {
    const panel = side?.bodies?.tasks;
    if (!panel || panel.dataset.wsTasksEnhanced) return;
    panel.dataset.wsTasksEnhanced = '1';

    let activeView = 'all';
    let teamMembers = [];
    let currentUserName = localStorage.getItem('manuscript-me-name') || 'Ich';
    const seenReminderKeys = new Set();

    const loadTeam = async () => {
      try {
        const data = await get('/team');
        teamMembers = Array.isArray(data?.members) ? data.members : Array.isArray(data) ? data : [];
      } catch {
        teamMembers = [];
      }
    };
    loadTeam();

    const getTasks = () => {
      if (!reviewDataRef.current) reviewDataRef.current = { comments: [], tasks: [], changes: [] };
      if (!Array.isArray(reviewDataRef.current.tasks)) reviewDataRef.current.tasks = [];
      return reviewDataRef.current.tasks;
    };

    const normalizeTask = (t) => {
      if (!t.priority) t.priority = 3;
      if (!Array.isArray(t.subtasks)) t.subtasks = [];
      if (!t.status) t.status = t.done ? 'done' : 'open';
      if (!t.notifiedEvents) t.notifiedEvents = {};
      return t;
    };

    const saveTasks = () => {
      paintPlanner();
      if (typeof queueReview === 'function') queueReview();
    };

    // Quick-Add bar + meta inputs
    const quickInput = el('input', {
      type: 'text',
      class: 'ws-task-quick-input',
      placeholder: 'Schnellerfassung: z. B. Abb. 2 prüfen @Anna morgen !1 #Einreichung',
      'aria-label': 'Aufgabe schnell erfassen',
    });
    const dueInput = el('input', { type: 'date', 'aria-label': 'Fälligkeitsdatum', title: 'Termin' });
    const prioSel = el(
      'select',
      { 'aria-label': 'Priorität' },
      el('option', { value: '1', text: 'P1 Hoch' }),
      el('option', { value: '2', text: 'P2 Mittel' }),
      el('option', { value: '3', text: 'P3 Normal', selected: true }),
      el('option', { value: '4', text: 'P4 Niedrig' })
    );
    const assigneeInput = el('input', { type: 'text', placeholder: 'Zuweisen (z. B. Ich / Co-Autor)', value: currentUserName, 'aria-label': 'Zuständige Person' });
    const milestoneCb = el('input', { type: 'checkbox' });

    const addTaskStructured = (opts = {}) => {
      const parsed = parseQuickTaskInput(opts.rawText ?? quickInput.value, teamMembers.map((m) => m.name || m.email || '').filter(Boolean));
      const title = (opts.text || parsed.text || '').trim();
      if (!title) return;
      const tasks = getTasks();
      const newTask = normalizeTask({
        id: 't-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        text: title,
        done: false,
        status: 'open',
        created: new Date().toISOString(),
        author: currentUserName,
        assignee: opts.assignee || parsed.assignee || assigneeInput.value.trim() || currentUserName,
        dueDate: opts.dueDate || parsed.dueDate || dueInput.value || '',
        priority: opts.priority || parsed.priority || Number(prioSel.value) || 3,
        milestone: opts.milestone || parsed.milestone || (milestoneCb.checked ? 'submission' : ''),
        quote: opts.quote || '',
        anchorKind: opts.kind || (opts.quote ? 'paragraph' : ''),
        start: Number.isInteger(opts.start) ? opts.start : null,
        subtasks: [],
        reviewRequest: null,
        snoozeUntil: '',
        notifiedEvents: {},
      });
      tasks.unshift(newTask);
      quickInput.value = '';
      dueInput.value = '';
      milestoneCb.checked = false;
      saveTasks();
      checkReminders();
      hint(`Aufgabe „${newTask.text}“ erstellt${newTask.assignee ? ' · @' + newTask.assignee : ''}.`);
    };

    createTaskFromContext = ({ kind = 'paragraph', quote = '', start = null, label = '' } = {}) => {
      side.show('tasks');
      const prefix = kind === 'figure' ? 'Abbildung prüfen: ' : kind === 'table' ? 'Tabelle prüfen: ' : kind === 'comment' ? 'Kommentar klären: ' : '';
      quickInput.value = `${prefix}${label || quote.slice(0, 60)}`;
      quickInput.dataset.pendingQuote = quote;
      quickInput.dataset.pendingKind = kind;
      if (Number.isInteger(start)) quickInput.dataset.pendingStart = String(start);
      else delete quickInput.dataset.pendingStart;
      quickInput.focus();
      hint('Aufgabe aus Kontext vorbereitet – Enter zum Speichern.');
    };

    const submitQuick = () => {
      const q = quickInput.dataset.pendingQuote || '';
      const k = quickInput.dataset.pendingKind || '';
      const st = quickInput.dataset.pendingStart ? Number(quickInput.dataset.pendingStart) : null;
      delete quickInput.dataset.pendingQuote;
      delete quickInput.dataset.pendingKind;
      delete quickInput.dataset.pendingStart;
      addTaskStructured({ quote: q, kind: k, start: Number.isInteger(st) ? st : null });
    };

    quickInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitQuick();
      }
    });

    const VIEWS = [
      ['today', 'Heute'],
      ['upcoming', 'Demnächst'],
      ['overdue', 'Überfällig'],
      ['mine', 'Meine'],
      ['waiting', 'Warte auf'],
      ['review', 'Zur Prüfung'],
      ['submission', 'Einreichung'],
      ['all', 'Alle'],
    ];
    const tabsRow = el('div', { class: 'ws-task-tabs', role: 'tablist' });
    const milestoneHeader = el('div', { class: 'ws-milestone-banner', hidden: true });
    const reminderBanner = el('div', { class: 'ws-reminder-banner', hidden: true });
    const taskList = el('div', { class: 'ws-task-list' });

    const matchesView = (t) => {
      const today = todayYmd();
      if (activeView === 'today') return !t.done && t.dueDate === today;
      if (activeView === 'upcoming') return !t.done && t.dueDate && t.dueDate > today;
      if (activeView === 'overdue') return !t.done && t.dueDate && t.dueDate < today;
      if (activeView === 'mine') return !t.done && (!t.assignee || t.assignee.toLowerCase() === currentUserName.toLowerCase() || t.assignee.toLowerCase() === 'ich');
      if (activeView === 'waiting') return !t.done && t.assignee && t.assignee.toLowerCase() !== currentUserName.toLowerCase() && t.assignee.toLowerCase() !== 'ich';
      if (activeView === 'review') return t.status === 'in_review';
      if (activeView === 'submission') return t.milestone === 'submission';
      return true;
    };

    function paintPlanner() {
      const tasks = getTasks().map(normalizeTask);
      const openCount = tasks.filter((t) => !t.done).length;
      if (side?.badges?.tasks) side.badges.tasks.textContent = openCount ? String(openCount) : '';

      tabsRow.replaceChildren(
        ...VIEWS.map(([id, label]) => {
          const cnt = tasks.filter((t) => {
            const prev = activeView;
            activeView = id;
            const ok = matchesView(t);
            activeView = prev;
            return ok;
          }).length;
          return btn(`${label}${cnt ? ' ' + cnt : ''}`, () => {
            activeView = id;
            paintPlanner();
          }, { class: 'ws-task-tab' + (activeView === id ? ' active' : ''), role: 'tab', 'aria-selected': String(activeView === id) });
        })
      );

      // Submission milestone progress banner
      if (activeView === 'submission') {
        const subTasks = tasks.filter((t) => t.milestone === 'submission');
        const doneSub = subTasks.filter((t) => t.done).length;
        const pct = subTasks.length ? Math.round((doneSub / subTasks.length) * 100) : 0;
        milestoneHeader.hidden = false;
        milestoneHeader.replaceChildren(
          el('div', { class: 'ws-milestone-top' }, el('strong', { text: 'Meilenstein: Einreichung' }), el('span', { class: 'ws-num', text: `${doneSub}/${subTasks.length} erledigt (${pct} %)` })),
          el('div', { class: 'ws-progress-track' }, el('div', { class: 'ws-progress-fill', style: `width:${pct}%` })),
          el(
            'div',
            { class: 'ws-pop-row' },
            btn('Pre-Flight-Check starten', () => openPreFlightModal(), { class: 'ws-btn-sm' }),
            btn('Meilenstein in Google Kalender', async () => {
              try {
                const nextDue = subTasks.find((t) => !t.done && t.dueDate)?.dueDate || addDaysYmd(7);
                const docName = document.querySelector('#filename')?.textContent?.trim() || 'Manuskript';
                const ev = await googleClient.addCalendarEvent({
                  summary: `Einreichung: ${docName}`,
                  description: `Offene Punkte: ${subTasks.filter((t) => !t.done).map((t) => '• ' + t.text).join('\n') || 'Keine offenen Blocker'}`,
                  dateYmd: nextDue,
                });
                if (ev) hint('Einreichungs-Meilenstein in Google Kalender gespeichert.');
              } catch (err) {
                hint(err.message);
              }
            }, { class: 'ws-btn-sm' })
          )
        );
      } else {
        milestoneHeader.hidden = true;
      }

      const visible = tasks.filter(matchesView).sort((a, b) => Number(a.done) - Number(b.done) || (a.priority || 3) - (b.priority || 3));
      if (!visible.length) {
        taskList.replaceChildren(el('p', { class: 'empty', text: 'Keine Aufgaben in dieser Ansicht. Tipp: Mit @Name, heute/morgen, !1 und #Einreichung schnell erfassen.' }));
        return;
      }

      taskList.replaceChildren(
        ...visible.map((t) => {
          const card = el('article', { class: 'ws-task-card' + (t.done ? ' done' : '') + (t.status === 'in_review' ? ' in-review' : '') });
          const cb = el('input', {
            type: 'checkbox',
            checked: Boolean(t.done),
            onchange: () => {
              t.done = cb.checked;
              t.status = t.done ? 'done' : 'open';
              t.snoozeUntil = '';
              saveTasks();
            },
          });

          const metaParts = [];
          if (t.assignee) metaParts.push(`@${t.assignee}`);
          if (t.dueDate) metaParts.push(t.dueDate < todayYmd() && !t.done ? `Überfällig (${t.dueDate})` : t.dueDate);
          if (t.priority <= 2) metaParts.push(`P${t.priority}`);
          if (t.milestone === 'submission') metaParts.push('#Einreichung');
          if (t.status === 'in_review') metaParts.push('Zur Prüfung');

          const head = el(
            'div',
            { class: 'ws-task-head' },
            cb,
            el('div', { class: 'ws-task-title-wrap' }, el('span', { class: 'ws-task-title', text: t.text }), el('div', { class: 'ws-task-meta ws-num', text: metaParts.join(' · ') }))
          );
          card.append(head);

          // Subtasks
          if (t.subtasks.length) {
            const subWrap = el('div', { class: 'ws-subtasks' });
            for (const sub of t.subtasks) {
              const scb = el('input', {
                type: 'checkbox',
                checked: Boolean(sub.done),
                onchange: () => {
                  sub.done = scb.checked;
                  saveTasks();
                },
              });
              subWrap.append(el('label', { class: 'ws-subtask-row' + (sub.done ? ' done' : '') }, scb, el('span', { text: sub.text })));
            }
            card.append(subWrap);
          }

          // Review diff panel when submitted for approval
          if (t.status === 'in_review' && t.reviewRequest) {
            const revBox = el(
              'div',
              { class: 'ws-review-box' },
              el('div', { class: 'ws-review-head', text: `Freigabe angefordert (${safeFormatDate(t.reviewRequest.submittedAt)})` }),
              renderDiffBox(t.reviewRequest.beforeText, t.reviewRequest.afterText),
              el(
                'div',
                { class: 'ws-pop-row' },
                btn('Freigeben', () => {
                  t.status = 'done';
                  t.done = true;
                  t.reviewRequest.decision = 'approved';
                  saveTasks();
                  hint('Änderung freigegeben und Aufgabe abgeschlossen.');
                }, { class: 'primary ws-btn-sm' }),
                btn('Nachbesserung anfordern', () => {
                  t.status = 'open';
                  t.done = false;
                  t.reviewRequest.decision = 'changes_requested';
                  saveTasks();
                  hint('Nachbesserung angefordert – Aufgabe wieder offen.');
                }, { class: 'quiet ws-btn-sm' })
              )
            );
            card.append(revBox);
          }

          // Action buttons
          const actions = el('div', { class: 'ws-task-actions' });
          if (t.quote || Number.isInteger(t.start)) {
            actions.append(
              btn('Textstelle', () => {
                if (Number.isInteger(t.start)) reveal(t.start, t.start + (t.quote?.length || 20));
                else if (t.quote) {
                  const idx = editor.value.indexOf(t.quote.slice(0, 30));
                  if (idx >= 0) reveal(idx, idx + t.quote.length);
                }
              }, { class: 'ws-btn-sm' })
            );
          }
          if (!t.done && t.status !== 'in_review') {
            actions.append(
              btn('Zur Freigabe vorlegen', () => {
                const beforeText = t.quote || editor.value.slice(0, 180);
                const sel = String(window.getSelection() || '').trim();
                const afterText = sel || (Number.isInteger(t.start) ? editor.value.slice(t.start, t.start + Math.max(120, beforeText.length + 40)) : beforeText);
                t.status = 'in_review';
                t.reviewRequest = {
                  beforeText,
                  afterText,
                  submittedBy: currentUserName,
                  submittedAt: new Date().toISOString(),
                };
                saveTasks();
                hint('Änderung zur Freigabe vorgelegt – im Tab „Zur Prüfung“ sichtbar.');
              }, { class: 'ws-btn-sm' })
            );
          }
          actions.append(
            btn('+ Unteraufgabe', () => {
              const subText = window.prompt('Unteraufgabe eingeben:');
              if (subText && subText.trim()) {
                t.subtasks.push({ id: Date.now(), text: subText.trim(), done: false });
                saveTasks();
              }
            }, { class: 'quiet ws-btn-sm' })
          );
          if (t.dueDate && !t.done) {
            actions.append(
              btn('Später erinnern', () => {
                const next = new Date();
                next.setHours(next.getHours() + 1);
                t.snoozeUntil = next.toISOString();
                saveTasks();
                hint('Erinnerung um 1 Stunde verschoben.');
              }, { class: 'quiet ws-btn-sm' }),
              btn('📅 Kalender', async () => {
                try {
                  const ev = await googleClient.addCalendarEvent({
                    summary: t.text,
                    description: t.quote ? `Textstelle: ${t.quote}` : 'Manuskript-Aufgabe',
                    dateYmd: t.dueDate,
                  });
                  if (ev) hint('Termin in Google Kalender eingetragen.');
                } catch (err) {
                  hint(err.message);
                }
              }, { class: 'quiet ws-btn-sm', title: 'Termin in Google Kalender exportieren' })
            );
          }
          actions.append(
            btn('Entfernen', () => {
              const idx = getTasks().findIndex((x) => x.id === t.id);
              if (idx >= 0) getTasks().splice(idx, 1);
              saveTasks();
            }, { class: 'quiet ws-btn-sm' })
          );
          card.append(actions);
          return card;
        })
      );
    }

    // Deduplicated Smart Reminders
    function checkReminders() {
      if (!settings.remindersEnabled) {
        reminderBanner.hidden = true;
        return;
      }
      const now = Date.now();
      const today = todayYmd();
      const dueSoon = getTasks()
        .map(normalizeTask)
        .filter((t) => {
          if (t.done || !t.dueDate) return false;
          if (t.snoozeUntil && new Date(t.snoozeUntil).getTime() > now) return false;
          return t.dueDate <= today;
        });
      if (!dueSoon.length) {
        reminderBanner.hidden = true;
        return;
      }
      const first = dueSoon[0];
      const dedupKey = `${first.id}:${first.dueDate}:${first.snoozeUntil || ''}`;
      seenReminderKeys.add(dedupKey);
      reminderBanner.hidden = false;
      reminderBanner.replaceChildren(
        el('div', {}, el('strong', { text: `Erinnerung (${dueSoon.length}): ` }), el('span', { text: first.text })),
        el(
          'div',
          { class: 'ws-pop-row' },
          btn('Öffnen', () => {
            activeView = first.dueDate < today ? 'overdue' : 'today';
            paintPlanner();
            if (Number.isInteger(first.start)) reveal(first.start, first.start + 40);
          }, { class: 'ws-btn-sm' }),
          btn('+1 Std.', () => {
            first.snoozeUntil = new Date(Date.now() + 3600 * 1000).toISOString();
            saveTasks();
            checkReminders();
          }, { class: 'quiet ws-btn-sm' }),
          btn('Morgen 09:00', () => {
            const m = new Date();
            m.setDate(m.getDate() + 1);
            m.setHours(9, 0, 0, 0);
            first.snoozeUntil = m.toISOString();
            saveTasks();
            checkReminders();
          }, { class: 'quiet ws-btn-sm' })
        )
      );
    }

    const composer = el(
      'div',
      { class: 'ws-task-composer' },
      el('div', { class: 'ws-pop-row' }, quickInput, btn('+', submitQuick, { class: 'primary ws-btn-sm', title: 'Aufgabe anlegen' })),
      el(
        'div',
        { class: 'ws-task-composer-meta' },
        assigneeInput,
        dueInput,
        prioSel,
        el('label', { class: 'ws-check-inline' }, milestoneCb, el('span', { text: 'Einreichung' }))
      )
    );

    const plannerWrap = el('div', { class: 'ws-task-planner', id: 'ws-task-planner' }, reminderBanner, composer, tabsRow, milestoneHeader, taskList);

    // Keep existing Todoist bar intact at the bottom of tasks panel, hide only the old single-line legacy input
    const todoistBar = panel.querySelector('.todoist-bar');
    panel.replaceChildren(plannerWrap, ...(todoistBar ? [todoistBar] : []));

    paintPlanner();
    checkReminders();
    setInterval(checkReminders, 60 * 1000);
    document.addEventListener('manuscript-review-loaded', () => {
      paintPlanner();
      checkReminders();
    });
  }

  // =========================================================================
  // 8. Plagiarism & Similarity Checker Modal (Open-Science + Turnitin Core API)
  // =========================================================================
  async function openPlagiarismModal() {
    document.getElementById('ws-plagiarism-dialog')?.remove();
    const dlg = el('dialog', { id: 'ws-plagiarism-dialog', class: 'ws-modal ws-preflight-modal ws-plag-modal' });
    const body = el('div', { class: 'ws-plag-body' });

    dlg.append(
      el('div', { class: 'ws-modal-head' },
        el('strong', { text: 'Plagiats- & Ähnlichkeitsprüfung (Open-Science & Turnitin)' }),
        btn('Schließen', () => dlg.close(), { class: 'quiet ws-btn-sm' })
      ),
      body
    );
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();

    let activeMode = 'open'; // 'open' | 'turnitin'
    let turnitinConnected = false;
    let openReport = null;
    let openError = '';
    let openRunning = false;
    let checkOpenScience = true;
    let checkSelfOverlap = true;
    let referenceText = '';

    let turnitinJob = null;
    let turnitinStatus = null;
    let turnitinError = '';
    let turnitinRunning = false;
    let turnitinAddToIndex = false;

    const safeHref = (u) => (typeof u === 'string' && /^https?:\/\//i.test(u.trim()) ? u.trim() : '');
    const jumpToSpan = (start, end, excerpt = '') => {
      dlg.close();
      if (Number.isInteger(start) && Number.isInteger(end) && end > start && end <= editor.value.length) {
        reveal(start, end);
        return;
      }
      if (excerpt) {
        const idx = editor.value.indexOf(excerpt.slice(0, 36));
        if (idx >= 0) {
          reveal(idx, idx + Math.min(excerpt.length, 80));
          return;
        }
      }
      reveal(0, 24);
    };

    const runOpenCheck = async () => {
      openRunning = true;
      openError = '';
      render();
      try {
        const res = await post('/project/plagiarism/check', {
          text: editor.value,
          referenceText,
          checkOpenScience,
          checkSelfOverlap,
        }, 'plagiarism-open-check');
        openReport = res.report || null;
        if (typeof openReport?.turnitinConnected === 'boolean') {
          turnitinConnected = openReport.turnitinConnected;
        }
      } catch (err) {
        openError = err?.message || 'Ähnlichkeitsprüfung fehlgeschlagen.';
      } finally {
        openRunning = false;
        render();
      }
    };

    const submitTurnitin = async () => {
      turnitinRunning = true;
      turnitinError = '';
      render();
      try {
        const titleEl = document.getElementById('project-title');
        const res = await post('/project/plagiarism/turnitin/submit', {
          text: editor.value,
          title: titleEl?.textContent?.trim() || 'Manuscript',
          addToIndex: turnitinAddToIndex,
        }, 'plagiarism-turnitin-submit');
        turnitinJob = res;
        turnitinStatus = { status: res.status || 'PROCESSING', ready: false };
      } catch (err) {
        turnitinError = err?.message || 'Turnitin-Einreichung fehlgeschlagen.';
      } finally {
        turnitinRunning = false;
        render();
      }
    };

    const pollTurnitin = async () => {
      if (!turnitinJob?.submissionId) return;
      turnitinRunning = true;
      turnitinError = '';
      render();
      try {
        const lang = (document.documentElement.lang || 'de').startsWith('en') ? 'en-US' : 'de-DE';
        const res = await get(`/project/plagiarism/turnitin/status/${encodeURIComponent(turnitinJob.submissionId)}?locale=${encodeURIComponent(lang)}`);
        turnitinStatus = res;
      } catch (err) {
        turnitinError = err?.message || 'Statusabfrage fehlgeschlagen.';
      } finally {
        turnitinRunning = false;
        render();
      }
    };

    const render = () => {
      const modeTabs = el('div', { class: 'ws-pf-tabs', role: 'tablist' },
        btn('Open-Science & Selbstplagiat (kostenlos)', () => { activeMode = 'open'; render(); }, {
          role: 'tab',
          class: activeMode === 'open' ? 'is-active' : '',
        }),
        btn(`Turnitin / iThenticate ${turnitinConnected ? '(Verbunden)' : '(Uni-/Verlagslizenz)'}`, () => { activeMode = 'turnitin'; render(); }, {
          role: 'tab',
          class: activeMode === 'turnitin' ? 'is-active' : '',
        })
      );

      const panel = el('div', { class: 'ws-pf-panel' });

      if (activeMode === 'open') {
        const openCb = el('input', { type: 'checkbox', checked: checkOpenScience });
        openCb.addEventListener('change', () => { checkOpenScience = openCb.checked; });
        const selfCb = el('input', { type: 'checkbox', checked: checkSelfOverlap });
        selfCb.addEventListener('change', () => { checkSelfOverlap = selfCb.checked; });

        const refArea = el('textarea', {
          rows: '3',
          class: 'ws-pf-textarea',
          placeholder: 'Optional: Früheren eigenen Entwurf, Abstract oder Vergleichstext hier einfügen (Selbstplagiat-Abgleich) …',
        });
        refArea.value = referenceText;
        refArea.addEventListener('input', () => { referenceText = refArea.value; });

        const startBtn = btn(
          openRunning ? 'Prüfe gegen OpenAlex, Crossref, Europe PMC, arXiv & Vorarbeiten …' : (openReport ? 'Erneut prüfen' : 'Ähnlichkeitsprüfung starten'),
          runOpenCheck,
          { class: 'primary', disabled: openRunning }
        );

        const refDetails = el('details', { class: 'ws-plag-ref-fold' },
          el('summary', { text: 'Optional: Eigenen früheren Entwurf / Vergleichstext einfügen' }),
          refArea
        );
        if (referenceText.trim()) refDetails.open = true;

        panel.append(
          el('div', { class: 'ws-pf-toolbar' },
            startBtn,
            el('label', { class: 'ws-check-inline' }, openCb, el('span', { text: 'Offene Datenbanken (OpenAlex, Crossref, Europe PMC, arXiv)' })),
            el('label', { class: 'ws-check-inline' }, selfCb, el('span', { text: 'Abgleich gegen andere eigene Projekte & Vorarbeiten' }))
          ),
          el('div', { class: 'muted', text: 'Hinweis: Wiederholungen innerhalb desselben Manuskripts (z. B. Abstract vs. Fazit) werden nicht als Plagiat gewertet.' }),
          refDetails
        );

        if (openError) {
          panel.append(
            el('div', { class: 'ws-pf-item sev-error' },
              el('div', {},
                el('strong', { text: 'Prüfung konnte nicht durchgeführt werden' }),
                el('div', { class: 'muted', text: openError })
              )
            )
          );
        }

        if (openReport) {
          const scoreCls = openReport.overallSimilarityPercent >= 25
            ? 'ws-state-err'
            : openReport.overallSimilarityPercent >= 12
              ? 'ws-state-warn'
              : 'ws-state-ok';

          panel.append(
            el('div', { class: 'ws-pf-summary ws-plag-summary' },
              el('div', { class: `ws-pf-score ws-num ${scoreCls}`, text: `${openReport.overallSimilarityPercent} %` }),
              el('div', { class: 'ws-pf-metrics' },
                el('span', { class: 'ws-num', text: `${openReport.totalSentences} Sätze (${openReport.totalWords.toLocaleString('de-DE')} Wörter)` }),
                el('span', { class: 'ws-sep', text: '·' }),
                el('span', { class: 'ws-num', text: `Literatur-Überschneidung: ${openReport.externalSimilarityPercent} %` }),
                el('span', { class: 'ws-sep', text: '·' }),
                el('span', { class: 'ws-num', text: `Andere Vorarbeiten: ${openReport.selfSimilarityPercent} %` }),
                el('span', { class: 'ws-sep', text: '·' }),
                el('span', {
                  class: openReport.uncitedMatchesCount ? 'ws-state-err ws-num' : 'ws-state-ok ws-num',
                  text: `${openReport.uncitedMatchesCount} unzitierte Treffer`,
                })
              )
            ),
            el('div', { class: 'ws-plag-dbs' },
              ...(openReport.databases || []).map((db) =>
                el('span', {
                  class: 'ws-plag-db-tag',
                  text: `${db.label}: ${db.status === 'skipped' ? 'aus' : `${db.hits} Treffer`}`,
                })
              )
            )
          );

          if (!openReport.matches?.length) {
            panel.append(
              el('div', { class: 'ws-pf-ai-banner' },
                el('strong', { text: 'Keine kritischen Textüberschneidungen gefunden.' }),
                el('p', {
                  class: 'muted',
                  text: 'Hinweis: Die freie Open-Science-Prüfung durchsucht frei zugängliche Abstracts/Metadaten (OpenAlex, Crossref, Europe PMC, arXiv) sowie andere eigene Projekte/Vorarbeiten. Für Verlags-Volltextarchive hinter Paywalls kann zusätzlich Turnitin / iThenticate verbunden werden.',
                })
              )
            );
          } else {
            for (const m of openReport.matches) {
              const url = safeHref(m.sourceUrl);
              const citeTag = m.sourceType === 'literature'
                ? (m.hasCitation ? 'Bereits zitiert' : m.isQuoted ? 'Als Zitat markiert' : 'Zitat prüfen / fehlt')
                : (m.sourceType === 'internal_repeat' ? 'Wiederholung im Dokument' : 'Abgleich mit Vorarbeit');

              const headTitle = url
                ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', class: 'ws-plag-link', text: m.sourceTitle })
                : el('strong', { text: m.sourceTitle });

              const metaBits = [
                m.database,
                m.sourceAuthors,
                m.sourceYear ? String(m.sourceYear) : '',
                m.doi ? `DOI: ${m.doi}` : '',
                `${m.similarityPercent} % Ähnlichkeit`,
                `${m.contiguousWords} Wörter am Stück`,
                citeTag,
              ].filter(Boolean).join(' · ');

              const actions = el('div', { class: 'ws-plag-actions' },
                btn('Zur Stelle', () => jumpToSpan(m.start, m.end, m.manuscriptExcerpt), { class: 'ws-btn-sm' }),
                typeof window.manuscriptRewriteRange === 'function'
                  ? btn('Satz umformulieren', () => {
                      dlg.close();
                      const rawSlice = editor.value.slice(m.start, m.end);
                      window.manuscriptRewriteRange({
                        start: m.start,
                        end: m.end,
                        text: rawSlice || m.manuscriptExcerpt,
                      });
                    }, { class: 'primary ws-btn-sm' })
                  : null
              );

              panel.append(
                el('article', { class: `ws-plag-card sev-${m.severity === 'high' ? 'error' : 'warning'}` },
                  el('div', { class: 'ws-plag-card-head' },
                    el('div', {}, headTitle, el('div', { class: 'ws-plag-meta ws-num', text: metaBits })),
                    actions
                  ),
                  el('div', { class: 'ws-plag-compare' },
                    el('div', { class: 'ws-plag-col' },
                      el('span', { class: 'ws-plag-col-lbl', text: 'Dein Manuskript' }),
                      el('p', { text: m.manuscriptExcerpt })
                    ),
                    el('div', { class: 'ws-plag-col' },
                      el('span', { class: 'ws-plag-col-lbl', text: m.sourceType === 'internal_repeat' ? 'Frühere Stelle im Manuskript' : 'Vergleichsquelle' }),
                      el('p', { text: m.sourceExcerpt })
                    )
                  )
                )
              );
            }
          }
        } else if (!openRunning) {
          panel.append(
            el('p', {
              class: 'muted',
              text: 'Prüft dein Manuskript kostenlos per n-Gramm-Fingerprinting gegen offene Wissenschaftsdatenbanken (OpenAlex, Crossref, Europe PMC, arXiv), interne Textwiederholungen sowie andere lokale Projekte oder eingefügte Vorarbeiten.',
            })
          );
        }
      } else {
        // Turnitin / iThenticate Core API Tab
        if (!turnitinConnected) {
          panel.append(
            el('div', { class: 'ws-pf-ai-banner' },
              el('strong', { text: 'Turnitin / iThenticate Core API verbinden (BYOK)' }),
              el('p', {
                class: 'muted',
                text: 'Turnitin und iThenticate bieten kein öffentliches Open-Source-Protokoll. Wenn deine Universität, Forschungseinrichtung oder dein Verlag einen Turnitin Core API (iThenticate v2) Zugang besitzt, kannst du Tenant-URL und API-Schlüssel sicher unter „Verbindungen → Apps & Dienste“ hinterlegen.',
              }),
              el('div', { class: 'ws-pf-toolbar' },
                typeof window.manuscriptOpenConnections === 'function'
                  ? btn('Turnitin in „Verbindungen“ einrichten', () => { dlg.close(); window.manuscriptOpenConnections('apps'); }, { class: 'primary' })
                  : null,
                btn('Stattdessen kostenlose Open-Science-Prüfung nutzen', () => { activeMode = 'open'; render(); }, { class: 'quiet' })
              )
            )
          );
        } else {
          const idxCb = el('input', { type: 'checkbox', checked: turnitinAddToIndex });
          idxCb.addEventListener('change', () => { turnitinAddToIndex = idxCb.checked; });

          const submitBtn = btn(
            turnitinRunning ? 'Übertrage an Turnitin / iThenticate …' : 'Manuskript an Turnitin / iThenticate senden',
            submitTurnitin,
            { class: 'primary', disabled: turnitinRunning }
          );
          const pollBtn = turnitinJob?.submissionId
            ? btn('Bericht-Status aktualisieren', pollTurnitin, { disabled: turnitinRunning })
            : null;
          const manageBtn = typeof window.manuscriptOpenConnections === 'function'
            ? btn('Turnitin-Einstellungen', () => { dlg.close(); window.manuscriptOpenConnections('apps'); }, { class: 'quiet' })
            : null;

          panel.append(
            el('div', { class: 'ws-pf-toolbar' }, submitBtn, pollBtn, manageBtn),
            el('label', { class: 'ws-check-inline' }, idxCb, el('span', { text: 'In Institutions-Repository indexieren (für Vorab-Entwürfe standardmäßig deaktiviert)' }))
          );

          if (turnitinError) {
            panel.append(
              el('div', { class: 'ws-pf-item sev-error' },
                el('div', {}, el('strong', { text: 'Turnitin-API Fehler' }), el('div', { class: 'muted', text: turnitinError }))
              )
            );
          }

          if (turnitinStatus) {
            const viewerHref = safeHref(turnitinStatus.viewerUrl);
            panel.append(
              el('div', { class: 'ws-pf-ai-banner ws-num' },
                el('strong', {
                  text: turnitinStatus.ready
                    ? `Turnitin Similarity Score: ${turnitinStatus.overallMatchPercentage} %`
                    : `Turnitin-Prüfung läuft (Status: ${turnitinStatus.status || 'PROCESSING'})`,
                }),
                turnitinStatus.ready
                  ? el('div', {
                      class: 'muted',
                      text: `Internet: ${turnitinStatus.internetMatchPercentage} % · Publikationen: ${turnitinStatus.publicationMatchPercentage} % · Einreichungen: ${turnitinStatus.submittedWorksMatchPercentage} %`,
                    })
                  : el('p', { class: 'muted', text: `Submission-ID: ${turnitinJob?.submissionId || ''} – Klicke in wenigen Sekunden auf „Bericht-Status aktualisieren“.` }),
                viewerHref
                  ? el('a', { href: viewerHref, target: '_blank', rel: 'noopener noreferrer', class: 'ws-plag-link', text: 'Offiziellen Turnitin Similarity Report öffnen ↗' })
                  : null
              ),
              ...(turnitinStatus.topMatches || []).map((tm) =>
                el('div', { class: 'ws-pf-item sev-warning' },
                  el('div', {}, el('strong', { text: tm.name }), el('div', { class: 'muted', text: `${tm.type || 'Quelle'} · ${tm.matchedWordCount} Wörter` })),
                  el('span', { class: 'ws-num', text: `${tm.percentage} %` })
                )
              )
            );
          }
        }
      }

      body.replaceChildren(modeTabs, panel);
    };

    try {
      const cfg = await get('/project/plagiarism/turnitin/config');
      turnitinConnected = Boolean(cfg?.connected);
    } catch {
      turnitinConnected = false;
    }
    render();
  }

  // Mount everything once shell DOM is ready
  mountTopBarSyncButton();
  mountDictationRibbonButton();
  mountSlimLeftSidebar();
  mountWordMiniToolbarAndSlashMenu();
  mountExtendedTaskPlanner();

  // Refresh billing counter whenever an AI call completes
  document.addEventListener('manuscript-ai-usage', () => refreshBilling());

  return {
    openStylesDesigner,
    openPricingModal,
    openSnapshotsModal,
    openPreFlightModal,
    openPlagiarismModal,
    openAppearanceModal,
    openDarstellungModal,
    openHelpGuideModal,
    applyWorkspaceAppearance,
    openGitHubTemplatesSyncModal,
    toggleSyncPopover,
    toggleDictation,
    createTaskFromContext,
    refreshBilling,
    googleClient,
  };
}
