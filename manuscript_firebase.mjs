// Firebase Authentication (Google + Email/Password), Authoritative Cloud Manuscript Revisions (headRev + 3-Way Conflict Merge),
// and Microsoft Teams-Style Real-Time Team Chat powered by Cloud Firestore.

import { t } from './i18n.mjs';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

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

function sanitizeId(raw, fallback = 'proj') {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || fallback;
}

async function sha256Hex(str) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str || '')));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
  } catch {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fnv${(h >>> 0).toString(16).padStart(8, '0')}`;
  }
}

function initialsOf(name = 'U') {
  const parts = String(name || 'U').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name || 'U').slice(0, 2).toUpperCase();
}

export function initFirebaseTeamSync({
  editor,
  get,
  post,
  hint,
  setSource,
  reveal,
  side,
  reviewDataRef,
  queueReview,
}) {
  let sdkPromise = null;
  let fb = null; // { app, auth, db, authMod, fsMod, config }
  let currentUser = null;
  let activeProjectId = 'default-manuscript';
  let workspaceState = {
    connected: false,
    role: 'owner',
    headRev: 0,
    headRevId: '',
    headHash: '',
    localBaseRev: 0,
    localBaseRevId: '',
    frozenSubmissionRevId: '',
    frozenSubmissionText: '',
    members: [],
    messages: [],
  };
  let unsubscribers = [];
  const stateListeners = new Set();

  function notifyState() {
    for (const fn of stateListeners) {
      try {
        fn({ user: currentUser, workspace: workspaceState });
      } catch {
        // ignore
      }
    }
    updateTopRevisionChip();
    document.dispatchEvent(new CustomEvent('manuscript-cloud-state', { detail: { user: currentUser, workspace: workspaceState } }));
  }

  function handleFirestoreError(error, operationType, path) {
    const errInfo = {
      error: error instanceof Error ? error.message : String(error),
      authInfo: {
        userId: fb?.auth?.currentUser?.uid || null,
        email: fb?.auth?.currentUser?.email || null,
        emailVerified: fb?.auth?.currentUser?.emailVerified ?? null,
        isAnonymous: fb?.auth?.currentUser?.isAnonymous ?? null,
        tenantId: fb?.auth?.currentUser?.tenantId || null,
        providerInfo:
          fb?.auth?.currentUser?.providerData?.map((p) => ({
            providerId: p.providerId,
            email: p.email,
          })) || [],
      },
      operationType,
      path,
    };
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    throw new Error(JSON.stringify(errInfo));
  }

  async function ensureFirebase() {
    if (sdkPromise) return sdkPromise;
    sdkPromise = (async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('Offline-Modus: Firebase-Team-Sync benötigt eine Internetverbindung. Lokales Arbeiten bleibt voll verfügbar.');
      }
      const cfg = await get('/api/firebase/config');
      if (!cfg?.ok || !cfg.configured || !cfg.firebaseConfig) {
        throw new Error('Firebase ist noch nicht konfiguriert.');
      }
      let appMod;
      let authMod;
      let fsMod;
      try {
        [appMod, authMod, fsMod] = await Promise.all([
          import('https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js'),
          import('https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js'),
          import('https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js'),
        ]);
      } catch {
        throw new Error('Firebase-SDK konnte offline nicht geladen werden. Lokaler Offline-Modus bleibt aktiv.');
      }
      const apps = appMod.getApps();
      const app = apps.length ? apps[0] : appMod.initializeApp(cfg.firebaseConfig);
      const auth = authMod.getAuth(app);
      const dbId = cfg.firebaseConfig.firestoreDatabaseId || '(default)';
      // CRITICAL: Pass exact firestoreDatabaseId so Firestore connects to the provisioned database
      const db = fsMod.getFirestore(app, dbId);
      fb = { app, auth, db, authMod, fsMod, config: cfg.firebaseConfig };

      // Startup connection validation
      try {
        await fsMod.getDocFromServer(fsMod.doc(db, 'test', 'connection'));
      } catch (err) {
        if (err instanceof Error && err.message.includes('the client is offline')) {
          console.error('Please check your Firebase configuration.');
        }
      }

      authMod.onAuthStateChanged(auth, async (user) => {
        currentUser = user || null;
        if (currentUser) {
          await resolveActiveProjectId();
          await ensureUserProfileAndWorkspace();
        } else {
          detachListeners();
          workspaceState.connected = false;
          notifyState();
        }
      });

      return fb;
    })();
    return sdkPromise;
  }

  async function resolveActiveProjectId() {
    try {
      const st = await get('/status');
      const rawKey = st?.project || st?.source || document.getElementById('filename')?.textContent || 'manuscript';
      activeProjectId = sanitizeId(rawKey, 'default-manuscript');
    } catch {
      activeProjectId = sanitizeId(document.getElementById('filename')?.textContent || 'default-manuscript');
    }
    return activeProjectId;
  }

  function detachListeners() {
    for (const unsub of unsubscribers) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
    unsubscribers = [];
  }

  async function ensureUserProfileAndWorkspace() {
    if (!fb || !currentUser) return;
    const { db, fsMod } = fb;
    const uid = currentUser.uid;
    const email = currentUser.email || `${uid}@users.local`;
    const displayName = currentUser.displayName || email.split('@')[0] || 'Autor';

    // Only write when email is verified (enforced by Firestore security rules)
    if (!currentUser.emailVerified) {
      workspaceState.connected = false;
      notifyState();
      return;
    }

    // 1. Upsert private user profile
    const userPath = `users/${uid}`;
    try {
      const userRef = fsMod.doc(db, 'users', uid);
      const snap = await fsMod.getDoc(userRef);
      if (!snap.exists()) {
        await fsMod.setDoc(userRef, {
          uid,
          displayName: displayName.slice(0, 120),
          email: email.slice(0, 254),
          preferredLang: localStorage.getItem('manuskript_ui_lang_v1') || 'de',
          planId: 'free',
          createdAt: fsMod.serverTimestamp(),
          updatedAt: fsMod.serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    }

    // 2. Check own membership in current workspace; if absent, bootstrap workspace + owner member + Rev 1 atomically
    const projId = await resolveActiveProjectId();
    const memberRef = fsMod.doc(db, 'workspaces', projId, 'members', uid);
    let isMember = false;
    try {
      const memSnap = await fsMod.getDoc(memberRef);
      if (memSnap.exists()) {
        isMember = true;
        workspaceState.role = memSnap.data().role || 'editor';
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `workspaces/${projId}/members/${uid}`);
    }

    if (!isMember) {
      try {
        const content = String(editor?.value || '');
        const hash = await sha256Hex(content);
        const revId = `rev-1-${hash.slice(0, 8)}`;
        const title = (document.getElementById('filename')?.textContent || 'Manuskript').trim().slice(0, 200) || 'Manuskript';
        const batch = fsMod.writeBatch(db);
        const now = fsMod.serverTimestamp();
        batch.set(fsMod.doc(db, 'workspaces', projId), {
          projectId: projId,
          ownerId: uid,
          title,
          headRev: 1,
          headRevId: revId,
          headHash: hash,
          headUpdatedBy: uid,
          createdAt: now,
          updatedAt: now,
        });
        batch.set(memberRef, {
          uid,
          projectId: projId,
          role: 'owner',
          displayName: displayName.slice(0, 120),
          email: email.slice(0, 254),
          joinedAt: now,
        });
        batch.set(fsMod.doc(db, 'workspaces', projId, 'revisions', revId), {
          revId,
          projectId: projId,
          revNumber: 1,
          content: content.slice(0, 590000),
          chunkCount: 0,
          contentHash: hash,
          authorUid: uid,
          authorName: displayName.slice(0, 120),
          summary: 'Initialer Cloud-Stand',
          isFrozenSubmission: false,
          createdAt: now,
        });
        await batch.commit();
        workspaceState.role = 'owner';
        workspaceState.headRev = 1;
        workspaceState.headRevId = revId;
        workspaceState.localBaseRev = 1;
        workspaceState.localBaseRevId = revId;
        workspaceState.headHash = hash;
      } catch (err) {
        // If workspace already exists owned by someone else, stay local without crashing
        console.warn('Workspace bootstrap skipped:', err?.message || err);
        workspaceState.connected = false;
        notifyState();
        return;
      }
    }

    attachWorkspaceListeners(projId);
  }

  function attachWorkspaceListeners(projId) {
    detachListeners();
    if (!fb || !currentUser) return;
    const { db, fsMod } = fb;
    workspaceState.connected = true;

    // Listener 1: Authoritative workspace head revision metadata
    const wsPath = `workspaces/${projId}`;
    const unsubWs = fsMod.onSnapshot(
      fsMod.doc(db, 'workspaces', projId),
      async (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        const prevHead = workspaceState.headRev;
        workspaceState.headRev = Number(d.headRev || 1);
        workspaceState.headRevId = String(d.headRevId || '');
        workspaceState.headHash = String(d.headHash || '');
        workspaceState.frozenSubmissionRevId = String(d.frozenSubmissionRevId || '');
        if (!workspaceState.localBaseRev) {
          workspaceState.localBaseRev = workspaceState.headRev;
          workspaceState.localBaseRevId = workspaceState.headRevId;
        } else if (prevHead && workspaceState.headRev > workspaceState.localBaseRev && d.headUpdatedBy !== currentUser.uid) {
          // Another team member updated the cloud revision on another device
          hint(`Team-Update: Neue gemeinsame Revision Rev. ${workspaceState.headRev} verfügbar.`);
        }
        notifyState();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, wsPath);
        } catch {
          // logged
        }
      }
    );

    // Listener 2: Members roster
    const memPath = `workspaces/${projId}/members`;
    const unsubMem = fsMod.onSnapshot(
      fsMod.query(fsMod.collection(db, 'workspaces', projId, 'members'), fsMod.where('projectId', '==', projId)),
      (qs) => {
        workspaceState.members = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
        const me = workspaceState.members.find((m) => m.uid === currentUser.uid);
        if (me?.role) workspaceState.role = me.role;
        notifyState();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, memPath);
        } catch {
          // logged
        }
      }
    );

    // Listener 3: Live Teams-style Chat Messages
    const msgPath = `workspaces/${projId}/messages`;
    const unsubMsg = fsMod.onSnapshot(
      fsMod.query(
        fsMod.collection(db, 'workspaces', projId, 'messages'),
        fsMod.where('projectId', '==', projId),
        fsMod.orderBy('createdAt', 'asc'),
        fsMod.limit(150)
      ),
      (qs) => {
        workspaceState.messages = qs.docs.map((d) => {
          const data = d.data();
          const ts = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
          return { id: d.id, ...data, createdAtIso: ts };
        });
        notifyState();
        renderTeamsChat();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, msgPath);
        } catch {
          // logged
        }
      }
    );

    unsubscribers.push(unsubWs, unsubMem, unsubMsg);
    notifyState();
  }

  async function fetchCloudRevisionText(revId) {
    if (!fb || !currentUser || !revId) return '';
    const { db, fsMod } = fb;
    const revPath = `workspaces/${activeProjectId}/revisions/${revId}`;
    try {
      const snap = await fsMod.getDoc(fsMod.doc(db, 'workspaces', activeProjectId, 'revisions', revId));
      if (!snap.exists()) return '';
      const data = snap.data();
      let text = String(data.content || '');
      if (Number(data.chunkCount || 0) > 0) {
        const chunksSnap = await fsMod.getDocs(
          fsMod.query(
            fsMod.collection(db, 'workspaces', activeProjectId, 'revisions', revId, 'chunks'),
            fsMod.orderBy('index', 'asc')
          )
        );
        text = chunksSnap.docs.map((c) => String(c.data().text || '')).join('');
      }
      return text;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, revPath);
      return '';
    }
  }

  async function commitCloudRevision(newText, { summary = 'Manuskript gespeichert', freeze = false, forceOverBase = false } = {}) {
    if (!fb || !currentUser || !currentUser.emailVerified || !workspaceState.connected) {
      return { ok: false, localOnly: true };
    }
    const { db, fsMod } = fb;
    const projId = activeProjectId;
    const uid = currentUser.uid;
    const displayName = (currentUser.displayName || currentUser.email || 'Autor').slice(0, 120);
    const content = String(newText ?? editor?.value ?? '');
    const hash = await sha256Hex(content);

    // Check current head revision before committing
    const wsRef = fsMod.doc(db, 'workspaces', projId);
    const wsSnap = await fsMod.getDoc(wsRef);
    if (!wsSnap.exists()) return { ok: false, localOnly: true };
    const wsData = wsSnap.data();
    const remoteHead = Number(wsData.headRev || 1);
    const remoteHash = String(wsData.headHash || '');

    // No-op if content hash matches head and we're not freezing
    if (remoteHash === hash && !freeze) {
      workspaceState.localBaseRev = remoteHead;
      workspaceState.localBaseRevId = wsData.headRevId;
      notifyState();
      return { ok: true, revNumber: remoteHead, revId: wsData.headRevId, unchanged: true };
    }

    // Detect concurrent edit conflict on another device!
    if (!forceOverBase && workspaceState.localBaseRev && remoteHead > workspaceState.localBaseRev && wsData.headUpdatedBy !== uid) {
      const remoteText = await fetchCloudRevisionText(wsData.headRevId);
      openConflictMergeDialog({
        localText: content,
        remoteText,
        localBaseRev: workspaceState.localBaseRev,
        remoteRev: remoteHead,
        remoteRevId: wsData.headRevId,
      });
      return { ok: false, conflict: true, remoteRev: remoteHead };
    }

    const nextRev = remoteHead + 1;
    const nextRevId = `rev-${nextRev}-${hash.slice(0, 8)}`;
    const CHUNK_LIMIT = 450000;
    const needsChunks = content.length > CHUNK_LIMIT;
    const chunks = [];
    if (needsChunks) {
      for (let i = 0; i < content.length; i += CHUNK_LIMIT) {
        chunks.push(content.slice(i, i + CHUNK_LIMIT));
      }
    }

    try {
      const batch = fsMod.writeBatch(db);
      const now = fsMod.serverTimestamp();
      const revRef = fsMod.doc(db, 'workspaces', projId, 'revisions', nextRevId);
      batch.set(revRef, {
        revId: nextRevId,
        projectId: projId,
        revNumber: nextRev,
        parentRevId: String(wsData.headRevId || ''),
        content: needsChunks ? '' : content,
        chunkCount: chunks.length,
        contentHash: hash,
        authorUid: uid,
        authorName: displayName,
        summary: String(summary || 'Update').slice(0, 240),
        isFrozenSubmission: Boolean(freeze),
        createdAt: now,
      });
      chunks.forEach((chunkText, idx) => {
        batch.set(fsMod.doc(db, 'workspaces', projId, 'revisions', nextRevId, 'chunks', `c-${idx}`), {
          index: idx,
          text: chunkText,
          authorUid: uid,
          createdAt: now,
        });
      });
      batch.update(wsRef, {
        headRev: nextRev,
        headRevId: nextRevId,
        headHash: hash,
        headUpdatedBy: uid,
        updatedAt: now,
      });
      await batch.commit();

      if (freeze) {
        await fsMod.updateDoc(wsRef, {
          frozenSubmissionRevId: nextRevId,
          updatedAt: fsMod.serverTimestamp(),
        });
      }

      workspaceState.headRev = nextRev;
      workspaceState.headRevId = nextRevId;
      workspaceState.localBaseRev = nextRev;
      workspaceState.localBaseRevId = nextRevId;
      workspaceState.headHash = hash;
      if (freeze) workspaceState.frozenSubmissionRevId = nextRevId;
      notifyState();
      return { ok: true, revNumber: nextRev, revId: nextRevId };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `workspaces/${projId}/revisions/${nextRevId}`);
      return { ok: false, error: err?.message || String(err) };
    }
  }

  function openConflictMergeDialog({ localText, remoteText, localBaseRev, remoteRev, remoteRevId }) {
    document.getElementById('cloud-conflict-dialog')?.remove();
    const mergedArea = el('textarea', {
      rows: 14,
      class: 'conflict-merge-textarea',
      'aria-label': 'Zusammengeführtes Manuskript',
    });
    mergedArea.value = localText;

    const dlg = el(
      'dialog',
      { id: 'cloud-conflict-dialog', class: 'ws-modal conflict-modal' },
      el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: `${t('sync_conflict', 'Konflikt lösen')} (Basis Rev. ${localBaseRev} vs. Team Rev. ${remoteRev})` }),
          el('p', { class: 'muted', text: 'Ein Teammitglied hat auf einem anderen Gerät zwischenzeitlich eine neue Cloud-Revision gespeichert. Wähle, welche Fassung als nächste gemeinsame Revision gilt.' })
        ),
        el('button', { type: 'button', class: 'quiet', text: t('btn_close', 'Schließen') })
      ),
      el('div', { class: 'conflict-columns' },
        el('div', { class: 'conflict-col' },
          el('strong', { text: `Dein lokaler Stand (auf Basis Rev. ${localBaseRev})` }),
          el('pre', { class: 'conflict-pre', text: localText.slice(0, 6000) })
        ),
        el('div', { class: 'conflict-col' },
          el('strong', { text: `Aktueller Team-Stand (Rev. ${remoteRev})` }),
          el('pre', { class: 'conflict-pre', text: remoteText.slice(0, 6000) })
        )
      ),
      el('label', { class: 'conflict-edit-label' },
        el('strong', { text: `Ziel-Fassung für neue gemeinsame Revision (Rev. ${remoteRev + 1})` }),
        mergedArea
      ),
      el('div', { class: 'actions' },
        el('button', { type: 'button', class: 'quiet', id: 'conflict-take-remote', text: `Team-Stand (Rev. ${remoteRev}) übernehmen` }),
        el('button', { type: 'button', class: 'quiet', id: 'conflict-load-remote', text: 'Team-Text in Editorfeld laden' }),
        el('button', { type: 'button', class: 'primary', id: 'conflict-save-merged', text: `Als gemeinsame Rev. ${remoteRev + 1} speichern` })
      )
    );

    dlg.querySelector('.ws-modal-head button').addEventListener('click', () => dlg.close());
    dlg.querySelector('#conflict-take-remote').addEventListener('click', async () => {
      await setSource?.(remoteText, 0);
      workspaceState.localBaseRev = remoteRev;
      workspaceState.localBaseRevId = remoteRevId;
      notifyState();
      dlg.close();
      hint(`Team-Stand Rev. ${remoteRev} übernommen.`);
    });
    dlg.querySelector('#conflict-load-remote').addEventListener('click', () => {
      mergedArea.value = remoteText;
    });
    dlg.querySelector('#conflict-save-merged').addEventListener('click', async () => {
      const finalText = mergedArea.value;
      await setSource?.(finalText, 0);
      const res = await commitCloudRevision(finalText, {
        summary: `Konflikt zusammengeführt (Basis Rev. ${localBaseRev} + Rev. ${remoteRev})`,
        forceOverBase: true,
      });
      dlg.close();
      if (res?.ok) hint(`Gemeinsame Revision Rev. ${res.revNumber} gespeichert.`);
    });

    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  // ---------------- Account Modal (Google Login + Email & Password + 3-Step Console Walkthrough) ----------------

  async function openAccountDialog() {
    document.getElementById('firebase-account-dialog')?.remove();
    const dlg = el('dialog', { id: 'firebase-account-dialog', class: 'ws-modal account-modal' });
    let authTab = 'login'; // 'login' | 'register' | 'reset'
    let statusMsg = '';
    let showEmailEnableGuide = false;

    const render = () => {
      dlg.innerHTML = '';
      const head = el('div', { class: 'ws-modal-head' },
        el('div', {},
          el('h2', { text: t('auth_title', 'Team-Konto & Cloud-Sync') }),
          el('p', { class: 'muted', text: 'Synchronisiert Manuskript-Revisionen, Teamchat, Kommentare, Aufgaben und Peer-Review-Runden über alle Geräte.' })
        ),
        el('button', { type: 'button', class: 'quiet', text: t('btn_close', 'Schließen') })
      );
      head.querySelector('button').addEventListener('click', () => dlg.close());
      dlg.append(head);

      if (currentUser) {
        const verified = Boolean(currentUser.emailVerified);
        const card = el('div', { class: 'account-signed-card' },
          el('div', { class: 'account-avatar', text: initialsOf(currentUser.displayName || currentUser.email) }),
          el('div', { class: 'account-info' },
            el('strong', { text: currentUser.displayName || currentUser.email }),
            el('div', { class: 'muted', text: `${currentUser.email || ''} · Rolle: ${workspaceState.role}` }),
            el('div', { class: 'muted tabular-nums', text: workspaceState.connected ? `Cloud-Sync aktiv · Gemeinsame Revision: Rev. ${workspaceState.headRev} (${workspaceState.headRevId})` : (verified ? 'Verbinde mit Cloud-Projekt …' : 'E-Mail noch nicht bestätigt — bitte Bestätigungslink klicken.') })
          )
        );
        dlg.append(card);

        if (!verified) {
          const resendBtn = el('button', { type: 'button', class: 'primary', text: 'Bestätigungs-E-Mail erneut senden' });
          resendBtn.addEventListener('click', async () => {
            try {
              await fb.authMod.sendEmailVerification(currentUser);
              hint('Bestätigungs-E-Mail wurde gesendet.');
            } catch (e) {
              hint(e.message);
            }
          });
          dlg.append(el('div', { class: 'account-callout' },
            el('p', { text: 'Für die Cloud-Synchronisation muss deine E-Mail-Adresse einmalig bestätigt sein. Bis dahin arbeitet der Editor lokal weiter.' }),
            resendBtn
          ));
        }

        // Sync Now + Freeze Baseline buttons
        const syncRow = el('div', { class: 'account-actions-row' });
        const commitBtn = el('button', { type: 'button', class: 'primary', text: 'Aktuellen Stand als Cloud-Revision sichern' });
        commitBtn.addEventListener('click', async () => {
          commitBtn.disabled = true;
          try {
            const res = await commitCloudRevision(editor?.value || '', { summary: 'Manueller Cloud-Sync' });
            if (res?.ok) hint(`Cloud-Revision Rev. ${res.revNumber} synchronisiert.`);
            render();
          } catch (e) {
            hint(e.message);
          } finally {
            commitBtn.disabled = false;
          }
        });

        const signOutBtn = el('button', { type: 'button', class: 'quiet', text: t('auth_logout', 'Abmelden') });
        signOutBtn.addEventListener('click', async () => {
          await fb?.authMod.signOut(fb.auth);
          currentUser = null;
          detachListeners();
          workspaceState.connected = false;
          notifyState();
          render();
          hint('Abgemeldet. Editor arbeitet im lokalen Modus.');
        });
        syncRow.append(commitBtn, signOutBtn);
        dlg.append(syncRow);

        // Team Roster preview
        if (workspaceState.members.length) {
          const roster = el('div', { class: 'account-roster' },
            el('h3', { text: `Projektmitglieder (${workspaceState.members.length})` }),
            ...workspaceState.members.map((m) =>
              el('div', { class: 'account-member-row' },
                el('span', { class: 'account-member-name', text: m.displayName || m.email }),
                el('span', { class: 'muted', text: `${m.email} · ${m.role}` })
              )
            )
          );
          dlg.append(roster);
        }
        return;
      }

      // Signed-out view: Google + Email/Password (Login / Register / Reset)
      const googleBtn = el('button', { type: 'button', class: 'primary account-google-btn', text: t('auth_google', 'Mit Google anmelden') });
      googleBtn.addEventListener('click', async () => {
        googleBtn.disabled = true;
        statusMsg = 'Öffne Google-Anmeldung …';
        render();
        try {
          const sdk = await ensureFirebase();
          const provider = new sdk.authMod.GoogleAuthProvider();
          await sdk.authMod.signInWithPopup(sdk.auth, provider);
          statusMsg = '';
          render();
          hint('Mit Google angemeldet — Cloud-Team-Sync aktiv.');
        } catch (err) {
          statusMsg = err?.message || 'Google-Anmeldung fehlgeschlagen.';
          render();
        }
      });

      const tabBar = el('div', { class: 'account-auth-tabs' },
        ...[['login', t('auth_email_login', 'Mit E-Mail anmelden')], ['register', t('auth_email_register', 'Registrieren')], ['reset', 'Passwort vergessen']].map(([id, label]) => {
          const b = el('button', { type: 'button', class: authTab === id ? 'is-active' : '', text: label });
          b.addEventListener('click', () => {
            authTab = id;
            statusMsg = '';
            render();
          });
          return b;
        })
      );

      const nameInput = el('input', { type: 'text', placeholder: 'Dein Name (z. B. Dr. Anna Weber)', autocomplete: 'name' });
      const emailInput = el('input', { type: 'email', placeholder: 'name@universitaet.de', autocomplete: 'email', required: true });
      const passInput = el('input', { type: 'password', placeholder: 'Passwort (mind. 6 Zeichen)', autocomplete: authTab === 'register' ? 'new-password' : 'current-password', required: true });

      const form = el('form', { class: 'account-email-form' },
        authTab === 'register' ? el('label', {}, 'Anzeigename', nameInput) : null,
        el('label', {}, 'E-Mail-Adresse', emailInput),
        authTab !== 'reset' ? el('label', {}, 'Passwort', passInput) : null,
        el('button', {
          type: 'submit',
          class: 'primary',
          text: authTab === 'register' ? 'Konto mit E-Mail erstellen' : authTab === 'reset' ? 'Reset-Link senden' : 'Anmelden',
        })
      );

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = emailInput.value.trim();
        const password = passInput.value;
        if (!email) return;
        try {
          const sdk = await ensureFirebase();
          if (authTab === 'reset') {
            await sdk.authMod.sendPasswordResetEmail(sdk.auth, email);
            statusMsg = `Passwort-Reset-E-Mail an ${email} gesendet.`;
            showEmailEnableGuide = false;
            render();
            return;
          }
          if (authTab === 'register') {
            const cred = await sdk.authMod.createUserWithEmailAndPassword(sdk.auth, email, password);
            if (nameInput.value.trim()) {
              await sdk.authMod.updateProfile(cred.user, { displayName: nameInput.value.trim() });
            }
            await sdk.authMod.sendEmailVerification(cred.user).catch(() => {});
            statusMsg = 'Konto erstellt! Bitte bestätige kurz deine E-Mail-Adresse über den Link im Postfach.';
            showEmailEnableGuide = false;
            render();
            return;
          }
          await sdk.authMod.signInWithEmailAndPassword(sdk.auth, email, password);
          statusMsg = '';
          showEmailEnableGuide = false;
          render();
          hint('Erfolgreich per E-Mail angemeldet.');
        } catch (err) {
          const code = String(err?.code || '');
          if (code.includes('operation-not-allowed') || String(err?.message || '').includes('operation-not-allowed')) {
            showEmailEnableGuide = true;
            statusMsg = 'E-Mail-&-Passwort-Anmeldung muss in deiner Firebase Console einmalig aktiviert werden.';
          } else {
            statusMsg = err?.message || 'Anmeldung fehlgeschlagen.';
          }
          render();
        }
      });

      dlg.append(
        googleBtn,
        el('div', { class: 'account-divider' }, el('span', { text: 'oder ohne Google-Konto' })),
        tabBar,
        form
      );

      if (statusMsg) {
        dlg.append(el('p', { class: 'account-status-msg', text: statusMsg }));
      }

      if (showEmailEnableGuide) {
        const proj = fb?.config?.projectId || 'gen-lang-client-0808951641';
        dlg.append(
          el('div', { class: 'account-console-guide' },
            el('strong', { text: 'E-Mail & Passwort in 3 Schritten aktivieren:' }),
            el('ol', {},
              el('li', { text: `Firebase Console öffnen: console.firebase.google.com/project/${proj}/authentication/providers` }),
              el('li', { text: 'Auf „Add new provider“ → „Email/Password“ klicken.' }),
              el('li', { text: 'Schalter „Enable“ aktivieren und auf „Save“ klicken — danach sofort hier anmelden.' })
            )
          )
        );
      }
    };

    render();
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  // ---------------- Top-Bar Revision & Account Status Indicator ----------------

  let revChipEl = null;
  function updateTopRevisionChip() {
    if (!revChipEl) return;
    if (currentUser && workspaceState.connected) {
      revChipEl.textContent = `☁ ${t('sync_cloud_live', 'Sync aktiv')} · r${workspaceState.headRev}`;
      revChipEl.dataset.state = 'cloud';
      revChipEl.title = `Angemeldet als ${currentUser.email || currentUser.displayName} · Gemeinsame Revision Rev. ${workspaceState.headRev}`;
    } else if (currentUser && !currentUser.emailVerified) {
      revChipEl.textContent = 'E-Mail bestätigen';
      revChipEl.dataset.state = 'warn';
    } else {
      revChipEl.textContent = t('btn_account', 'Konto');
      revChipEl.dataset.state = 'local';
      revChipEl.title = 'Mit E-Mail/Passwort oder Google anmelden für Cloud-Team-Sync';
    }
  }

  function mountTopControls() {
    const statusBar = document.getElementById('status-bar');
    if (!statusBar || document.getElementById('top-cloud-account-btn')) return;
    revChipEl = el('button', {
      type: 'button',
      id: 'top-cloud-account-btn',
      class: 'top-cloud-btn',
      text: t('btn_account', 'Konto'),
    });
    revChipEl.addEventListener('click', () => openAccountDialog());
    const pushBtn = document.getElementById('quick-push-btn') || document.getElementById('status-autosave-label');
    if (pushBtn) pushBtn.before(revChipEl);
    else statusBar.append(revChipEl);
    updateTopRevisionChip();
  }

  // ---------------- Microsoft Teams-Style Live Team Chat inside Existing `Team` Tab ----------------

  let activeChannel = 'general';
  let replyToId = '';
  let attachedPassage = null;
  let chatListEl = null;
  let chatAttachChipEl = null;
  let chatReplyChipEl = null;

  function getLocalFallbackMessages() {
    const raw = Array.isArray(reviewDataRef?.current?.talk) ? reviewDataRef.current.talk : [];
    return raw.map((item, idx) => ({
      id: item.id || `local-msg-${idx}`,
      channel: item.channel || 'general',
      parentId: item.parentId || '',
      authorUid: item.authorUid || (item.author === localStorage.getItem('reviewer') ? 'me' : `local-${idx}`),
      authorName: item.author || item.authorName || 'Team',
      authorRole: item.authorRole || 'editor',
      body: item.text || item.body || '',
      anchorRevId: item.anchorRevId || '',
      anchorSection: item.anchorSection || '',
      anchorQuote: item.anchorQuote || '',
      createdAtIso: item.at || item.time || item.createdAtIso || new Date().toISOString(),
    }));
  }

  function currentManuscriptAnchor() {
    const src = String(editor?.value || '');
    const pos = Number(editor?.selectionStart || 0);
    const end = Number(editor?.selectionEnd || pos);
    const selected = end > pos ? src.slice(pos, end).trim().slice(0, 260) : src.slice(Math.max(0, pos - 40), pos + 120).replace(/\s+/g, ' ').trim().slice(0, 220);
    // Find nearest preceding section heading
    const before = src.slice(0, pos);
    const headings = [...before.matchAll(/\\(?:sub)*section\*?\{([^{}]+)\}/g)];
    const lastHeading = headings.length ? headings[headings.length - 1][1].trim() : 'Manuskript';
    return {
      anchorRevId: workspaceState.headRevId || `local-r${workspaceState.headRev || 1}`,
      anchorSection: lastHeading.slice(0, 140),
      anchorQuote: selected,
    };
  }

  function jumpToAnchor(anchorQuote) {
    if (!anchorQuote || !editor) return;
    const src = String(editor.value || '');
    const idx = src.indexOf(anchorQuote.slice(0, 48));
    if (idx >= 0) {
      reveal?.(idx, idx + Math.min(anchorQuote.length, 60));
      hint('Zur verknüpften Textstelle gesprungen.');
    } else {
      hint('Textstelle wurde zwischenzeitlich bearbeitet.');
    }
  }

  function renderTeamsChat() {
    if (!chatListEl) return;
    const usingCloud = Boolean(currentUser && workspaceState.connected);
    const allMsgs = usingCloud ? workspaceState.messages : getLocalFallbackMessages();
    const filtered = allMsgs.filter((m) => (m.channel || 'general') === activeChannel);
    const myUid = currentUser?.uid || 'me';
    const myName = currentUser?.displayName || localStorage.getItem('reviewer') || 'Ich';

    chatListEl.innerHTML = '';
    if (!filtered.length) {
      chatListEl.append(
        el('div', { class: 'teams-empty' },
          el('strong', { text: usingCloud ? 'Echtzeit-Teamchat bereit' : 'Lokaler Teamchat bereit' }),
          el('p', { class: 'muted', text: 'Schreibe eine Nachricht, erwähne Kolleg:innen mit @Name oder hänge direkt eine Manuskriptstelle zum Abspringen an.' })
        )
      );
      return;
    }

    const byId = new Map(filtered.map((m) => [m.id, m]));
    for (const msg of filtered) {
      const isMine = msg.authorUid === myUid || (!usingCloud && msg.authorName === myName);
      const timeStr = msg.createdAtIso
        ? new Date(msg.createdAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : '';
      const parentMsg = msg.parentId ? byId.get(msg.parentId) : null;

      const bubble = el('article', { class: `teams-msg ${isMine ? 'is-mine' : 'is-other'}` },
        !isMine ? el('div', { class: 'teams-avatar', text: initialsOf(msg.authorName) }) : null,
        el('div', { class: 'teams-bubble' },
          el('div', { class: 'teams-meta' },
            el('strong', { text: msg.authorName }),
            el('span', { class: 'muted tabular-nums', text: `${msg.authorRole || 'editor'} · ${timeStr}` })
          ),
          parentMsg
            ? el('div', { class: 'teams-reply-ref', text: `↳ Antwort auf ${parentMsg.authorName}: ${String(parentMsg.body || '').slice(0, 80)}` })
            : null,
          el('div', { class: 'teams-body', text: msg.body }),
          msg.anchorQuote || msg.anchorSection
            ? (() => {
                const linkBtn = el('button', {
                  type: 'button',
                  class: 'teams-anchor-btn',
                  text: `§ ${msg.anchorSection || 'Textstelle'}${msg.anchorRevId ? ` · ${msg.anchorRevId.split('-').slice(0, 2).join(' ')}` : ''}`,
                  title: msg.anchorQuote || 'Zur Textstelle springen',
                });
                linkBtn.addEventListener('click', () => jumpToAnchor(msg.anchorQuote));
                return linkBtn;
              })()
            : null,
          el('div', { class: 'teams-msg-actions' },
            (() => {
              const rBtn = el('button', { type: 'button', class: 'quiet', text: 'Antworten' });
              rBtn.addEventListener('click', () => {
                replyToId = msg.id;
                if (chatReplyChipEl) {
                  chatReplyChipEl.hidden = false;
                  chatReplyChipEl.textContent = `Antwort an ${msg.authorName} (×)`;
                }
              });
              return rBtn;
            })()
          )
        )
      );
      chatListEl.append(bubble);
    }
    chatListEl.scrollTop = chatListEl.scrollHeight;
    if (side?.badges?.talk) {
      side.badges.talk.textContent = allMsgs.length ? String(allMsgs.length) : '';
    }
  }

  async function sendTeamMessage(rawBody) {
    const body = String(rawBody || '').trim();
    if (!body) return;
    const mentions = [...body.matchAll(/@([A-Za-zÄÖÜäöüß0-9_.-]{2,32})/g)].map((m) => m[1]).slice(0, 10);
    const anchor = attachedPassage || {};

    if (currentUser && currentUser.emailVerified && workspaceState.connected && fb) {
      const { db, fsMod } = fb;
      const msgId = `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const msgPath = `workspaces/${activeProjectId}/messages/${msgId}`;
      try {
        await fsMod.setDoc(fsMod.doc(db, 'workspaces', activeProjectId, 'messages', msgId), {
          projectId: activeProjectId,
          channel: activeChannel,
          ...(replyToId ? { parentId: replyToId } : {}),
          authorUid: currentUser.uid,
          authorName: (currentUser.displayName || currentUser.email || 'Autor').slice(0, 120),
          authorRole: workspaceState.role || 'editor',
          body: body.slice(0, 4000),
          ...(mentions.length ? { mentions } : {}),
          ...(anchor.anchorRevId ? { anchorRevId: anchor.anchorRevId } : {}),
          ...(anchor.anchorSection ? { anchorSection: anchor.anchorSection } : {}),
          ...(anchor.anchorQuote ? { anchorQuote: anchor.anchorQuote } : {}),
          createdAt: fsMod.serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, msgPath);
      }
    } else {
      // Seamless local fallback stored in /svc/review talk array
      if (!reviewDataRef.current) reviewDataRef.current = { notes: [], tasks: [], talk: [], changes: [] };
      if (!Array.isArray(reviewDataRef.current.talk)) reviewDataRef.current.talk = [];
      reviewDataRef.current.talk.push({
        id: `local-${Date.now().toString(36)}`,
        channel: activeChannel,
        parentId: replyToId || '',
        author: localStorage.getItem('reviewer') || 'Ich',
        authorRole: 'owner',
        text: body,
        anchorRevId: anchor.anchorRevId || '',
        anchorSection: anchor.anchorSection || '',
        anchorQuote: anchor.anchorQuote || '',
        at: new Date().toISOString(),
      });
      queueReview?.();
      renderTeamsChat();
    }

    replyToId = '';
    attachedPassage = null;
    if (chatReplyChipEl) chatReplyChipEl.hidden = true;
    if (chatAttachChipEl) chatAttachChipEl.hidden = true;
  }

  function mountTeamsChatInTalkPanel() {
    const panel = side?.bodies?.talk;
    if (!panel || panel.dataset.teamsUpgraded === '1') return;
    panel.dataset.teamsUpgraded = '1';
    panel.innerHTML = '';
    panel.classList.add('teams-chat-panel');

    const headerBar = el('div', { class: 'teams-chat-head' });
    const channelRow = el('div', { class: 'teams-channels', role: 'tablist' });
    const channels = [
      ['general', 'chat_channel_general', 'Projekt-Chat'],
      ['review', 'chat_channel_review', 'Review-Runde'],
      ['tasks', 'chat_channel_tasks', 'Aufgaben'],
    ];
    const chButtons = {};
    for (const [id, i18nKey, fallback] of channels) {
      const btn = el('button', {
        type: 'button',
        role: 'tab',
        'data-i18n': i18nKey,
        'aria-selected': String(id === activeChannel),
        text: t(i18nKey, fallback),
      });
      btn.addEventListener('click', () => {
        activeChannel = id;
        for (const [cid, b] of Object.entries(chButtons)) b.setAttribute('aria-selected', String(cid === id));
        renderTeamsChat();
      });
      chButtons[id] = btn;
      channelRow.append(btn);
    }

    const syncBanner = el('div', { class: 'teams-sync-bar' });
    const syncText = el('span', { class: 'muted tabular-nums', text: 'Lokal · Für Live-Team-Sync anmelden' });
    const loginMiniBtn = el('button', { type: 'button', class: 'quiet', text: t('btn_account', 'Konto') });
    loginMiniBtn.addEventListener('click', () => openAccountDialog());
    syncBanner.append(syncText, loginMiniBtn);

    stateListeners.add(({ user, workspace }) => {
      if (user && workspace.connected) {
        syncText.textContent = `Live-Sync · ${workspace.members.length || 1} Mitglieder · Rev. ${workspace.headRev}`;
      } else {
        syncText.textContent = 'Lokaler Modus · Für Echtzeit-Teamchat anmelden';
      }
    });

    headerBar.append(channelRow, syncBanner);

    chatListEl = el('div', { class: 'teams-chat-feed' });

    chatReplyChipEl = el('button', { type: 'button', class: 'teams-draft-chip', hidden: true });
    chatReplyChipEl.addEventListener('click', () => {
      replyToId = '';
      chatReplyChipEl.hidden = true;
    });

    chatAttachChipEl = el('button', { type: 'button', class: 'teams-draft-chip', hidden: true });
    chatAttachChipEl.addEventListener('click', () => {
      attachedPassage = null;
      chatAttachChipEl.hidden = true;
    });

    const input = el('textarea', {
      class: 'teams-chat-input',
      rows: 2,
      'data-i18n': 'chat_placeholder',
      placeholder: t('chat_placeholder', 'Nachricht an das Team (@Name) …'),
    });
    const attachBtn = el('button', {
      type: 'button',
      class: 'quiet',
      'data-i18n': 'chat_attach_passage',
      text: t('chat_attach_passage', 'Textstelle anhängen'),
      title: 'Aktuelle Cursor-/Markierungsstelle als klickbaren Sprunglink anhängen',
    });
    attachBtn.addEventListener('click', () => {
      attachedPassage = currentManuscriptAnchor();
      chatAttachChipEl.hidden = false;
      chatAttachChipEl.textContent = `§ ${attachedPassage.anchorSection} angehängt (×)`;
    });

    const sendBtn = el('button', {
      type: 'button',
      class: 'primary',
      'data-i18n': 'chat_send',
      text: t('chat_send', 'Senden'),
    });

    const doSend = async () => {
      const val = input.value.trim();
      if (!val) return;
      input.value = '';
      try {
        await sendTeamMessage(val);
      } catch (err) {
        hint('Nachricht konnte nicht gesendet werden: ' + (err?.message || err));
      }
    };
    sendBtn.addEventListener('click', doSend);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        doSend();
      }
    });

    const composer = el('div', { class: 'teams-chat-composer' },
      el('div', { class: 'teams-chip-row' }, chatReplyChipEl, chatAttachChipEl),
      input,
      el('div', { class: 'teams-composer-actions' }, attachBtn, sendBtn)
    );

    panel.append(headerBar, chatListEl, composer);
    renderTeamsChat();
  }

  // Boot gracefully without blocking editor startup
  mountTopControls();
  mountTeamsChatInTalkPanel();
  ensureFirebase().catch(() => {
    // Firebase offline or unconfigured -> stay cleanly in local mode
  });

  // Refresh local chat whenever review data reloads
  document.addEventListener('shell-side', (e) => {
    if (e.detail === 'talk') renderTeamsChat();
  });

  async function readingMarks(operation,sourceKey,mark) {
    if(!fb || !currentUser || !workspaceState.connected || !activeProjectId)throw Error('Bitte zuerst im Teamprojekt anmelden.');
    const {db,fsMod}=fb;
    const collection=fsMod.collection(db,'workspaces',activeProjectId,'readingMarks');
    if(operation==='list'){
      const data=await fsMod.getDocs(fsMod.query(collection,fsMod.where('sourceKey','==',sourceKey)));
      return data.docs.map(d=>d.data()).sort((a,b)=>a.page-b.page);
    }
    const ref=fsMod.doc(collection,mark.id);
    if(operation==='remove')return fsMod.deleteDoc(ref);
    return fsMod.setDoc(ref,{sourceKey,authorUid:currentUser.uid,page:mark.page,quote:mark.quote,note:mark.note||'',tags:mark.tags||''});
  }
  return {
    openAccountDialog, readingMarks,
    commitCloudRevision,
    fetchCloudRevisionText,
    getState: () => ({ user: currentUser, workspace: workspaceState }),
    refreshChat: renderTeamsChat,
  };
}
