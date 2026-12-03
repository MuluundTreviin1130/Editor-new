// Client-side Google Drive integration via Firebase Auth + Drive REST API v3.
// Keeps OAuth access token strictly in memory (never localStorage/sessionStorage).
// Gracefully reports unavailable outside Google-configured deployments.

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
];

const DRIVE_TOKEN_KEY = 'manuskript.gdrive.token.v1';
let initPromise = null;
let authApi = null;
let authInstance = null;
let googleProvider = null;
let currentUser = null;
let cachedAccessToken = null;
let isSigningIn = false;
const listeners = new Set();

function loadSessionDriveToken() {
  try {
    const raw = sessionStorage.getItem(DRIVE_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.token && Number(parsed.expiresAt || 0) > Date.now() + 30_000) {
      return String(parsed.token);
    }
    sessionStorage.removeItem(DRIVE_TOKEN_KEY);
  } catch {}
  return null;
}

function saveSessionDriveToken(token, ttlMs = 55 * 60 * 1000) {
  cachedAccessToken = token || null;
  try {
    if (token) {
      sessionStorage.setItem(DRIVE_TOKEN_KEY, JSON.stringify({ token, expiresAt: Date.now() + ttlMs }));
    } else {
      sessionStorage.removeItem(DRIVE_TOKEN_KEY);
    }
  } catch {}
}

cachedAccessToken = loadSessionDriveToken();

function notify() {
  const snapshot = getDriveAuthState();
  for (const fn of listeners) {
    try { fn(snapshot); } catch {}
  }
}

export function getDriveAuthState() {
  return {
    configured: Boolean(authInstance),
    signedIn: Boolean(currentUser && cachedAccessToken),
    needsToken: Boolean(currentUser && !cachedAccessToken),
    user: currentUser ? {
      name: currentUser.displayName || '',
      email: currentUser.email || '',
    } : null,
  };
}

export function subscribeDriveAuth(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function initGoogleDrive() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const res = await fetch('/svc/google-drive-config');
    const info = await res.json().catch(() => ({}));
    if (!res.ok || !info.configured || !info.config?.apiKey) {
      return { configured: false, reason: info.reason || 'Google Drive OAuth ist in dieser Umgebung nicht konfiguriert.' };
    }
    const [appMod, authMod] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.3.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.3.1/firebase-auth.js'),
    ]);
    authApi = authMod;
    const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(info.config);
    authInstance = authMod.getAuth(app);
    googleProvider = new authMod.GoogleAuthProvider();
    for (const scope of DRIVE_SCOPES) {
      googleProvider.addScope(scope);
    }
    authMod.onAuthStateChanged(authInstance, (user) => {
      currentUser = user || null;
      if (!user) {
        saveSessionDriveToken(null);
      } else if (!cachedAccessToken && !isSigningIn) {
        cachedAccessToken = loadSessionDriveToken();
      }
      notify();
    });
    return { configured: true };
  })().catch((err) => {
    initPromise = null;
    return { configured: false, reason: err.message || 'Firebase Auth konnte nicht geladen werden.' };
  });
  return initPromise;
}

export async function signInGoogleDrive() {
  const ready = await initGoogleDrive();
  if (!ready.configured) throw new Error(ready.reason);
  isSigningIn = true;
  try {
    const result = await authApi.signInWithPopup(authInstance, googleProvider);
    const credential = authApi.GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Kein Google Drive Access-Token erhalten.');
    }
    currentUser = result.user;
    saveSessionDriveToken(credential.accessToken);
    notify();
    return getDriveAuthState();
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleDrive() {
  if (authInstance && authApi) {
    await authInstance.signOut();
  }
  currentUser = null;
  saveSessionDriveToken(null);
  notify();
}

export function createGoogleSignInButton(onclick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'gsi-material-button';
  btn.onclick = onclick;
  btn.innerHTML = `
    <div class="gsi-material-button-state"></div>
    <div class="gsi-material-button-content-wrapper">
      <div class="gsi-material-button-icon">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style="display:block;width:18px;height:18px">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
          <path fill="none" d="M0 0h48v48H0z"></path>
        </svg>
      </div>
      <span class="gsi-material-button-contents">Sign in with Google</span>
    </div>`;
  return btn;
}

async function driveFetch(url, options = {}) {
  if (!cachedAccessToken) {
    throw new Error('Bitte zuerst mit Google anmelden.');
  }
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${cachedAccessToken}`,
      ...(options.headers || {}),
    },
  });
  if (res.status === 401) {
    saveSessionDriveToken(null);
    notify();
    throw new Error('Google-Sitzung abgelaufen. Bitte erneut mit Google anmelden.');
  }
  return res;
}

export async function listDriveFiles(searchTerm = '') {
  const cleanSearch = String(searchTerm || '').trim().replace(/'/g, "\\'");
  const baseFilter = "trashed = false and mimeType != 'application/vnd.google-apps.folder'";
  const q = cleanSearch
    ? `${baseFilter} and name contains '${cleanSearch}'`
    : `${baseFilter}`;
  const params = new URLSearchParams({
    q,
    pageSize: '30',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
  });
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?${params}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `Google Drive Fehler (HTTP ${res.status}).`);
  const files = Array.isArray(data.files) ? data.files : [];
  // Prioritize manuscript-friendly formats at the top
  const isManuscript = (f) =>
    /\.(?:tex|bib|docx|zip|txt)$/i.test(f.name || '') ||
    f.mimeType === 'application/vnd.google-apps.document';
  return files.sort((a, b) => Number(isManuscript(b)) - Number(isManuscript(a)));
}

export async function downloadDriveFile(file) {
  const isGoogleDoc = file.mimeType === 'application/vnd.google-apps.document';
  const url = isGoogleDoc
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=${encodeURIComponent('application/vnd.openxmlformats-officedocument.wordprocessingml.document')}`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;
  const res = await driveFetch(url);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Download aus Google Drive fehlgeschlagen (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const name = isGoogleDoc && !/\.docx$/i.test(file.name) ? `${file.name}.docx` : file.name;
  return { name, blob, isGoogleDoc };
}

async function ensureDriveFolder(folderName = 'Manuskript Editor') {
  const escaped = folderName.replace(/'/g, "\\'");
  const q = `name = '${escaped}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const listRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ q, fields: 'files(id,name)' })}`
  );
  const listData = await listRes.json().catch(() => ({}));
  if (listRes.ok && listData.files?.length) {
    return listData.files[0].id;
  }
  const createRes = await driveFetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: folderName, mimeType: 'application/vnd.google-apps.folder' }),
  });
  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok) throw new Error(created.error?.message || 'Ordner in Google Drive konnte nicht angelegt werden.');
  return created.id;
}

export async function findExistingDriveFile(filename, folderId) {
  const escaped = String(filename || '').replace(/'/g, "\\'");
  const q = `name = '${escaped}' and '${folderId}' in parents and trashed = false`;
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ q, fields: 'files(id,name,modifiedTime)' })}`
  );
  const data = await res.json().catch(() => ({}));
  return res.ok && data.files?.length ? data.files[0] : null;
}

export async function planDriveSync(files) {
  const folderId = await ensureDriveFolder('Manuskript Editor');
  const plan = [];
  for (const f of files) {
    const existing = await findExistingDriveFile(f.name, folderId);
    plan.push({ ...f, folderId, existing });
  }
  return { folderId, items: plan };
}

export async function executeDriveSync(plannedItems) {
  const uploaded = [];
  for (const item of plannedItems) {
    if (item.existing?.id) {
      const res = await driveFetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(item.existing.id)}?uploadType=media&fields=id,name,webViewLink`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': item.mimeType || 'application/octet-stream' },
          body: item.content,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message || `Aktualisierung von ${item.name} fehlgeschlagen.`);
      uploaded.push({ ...data, action: 'updated' });
    } else {
      const metadata = { name: item.name, parents: [item.folderId] };
      const boundary = 'manuskript_drive_' + Math.random().toString(36).slice(2);
      const headerPart =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: ${item.mimeType || 'application/octet-stream'}\r\n\r\n`;
      const footerPart = `\r\n--${boundary}--`;
      const bodyBlob = new Blob([headerPart, item.content, footerPart], {
        type: `multipart/related; boundary=${boundary}`,
      });
      const res = await driveFetch(
        `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink`,
        { method: 'POST', body: bodyBlob }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message || `Upload von ${item.name} fehlgeschlagen.`);
      uploaded.push({ ...data, action: 'created' });
    }
  }
  return uploaded;
}
