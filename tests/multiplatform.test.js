import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  WORKSPACE_PRESETS,
  getWorkspacePreset,
  buildPresetStarterTex,
  shouldPromptProjectPurpose,
} from '../manuscript_workspace_presets.mjs';
import {
  isQuickSignInAllowed,
  issueSessionCookie,
  isAuthenticatedRequest,
} from '../server/security.js';
import {
  detectSyncConflict,
  SYNC_PROVIDERS,
  sha256Text,
} from '../server/sync_engine.js';
import {
  getOfflineCapabilitiesStatus,
  installOfflinePackageLocal,
  lookupLocalOfflineThesaurusDe,
} from '../server/offline_packages.js';
import { getTinyTexBinDirs } from '../server/native_latex.js';

const ROOT = process.cwd();

test('workspace presets cover all 9 academic work types and build valid starter LaTeX', () => {
  const ids = WORKSPACE_PRESETS.map((p) => p.id);
  for (const required of ['thesis', 'paper', 'review', 'lecture_notes', 'book', 'grant', 'report', 'expose', 'custom']) {
    assert.ok(ids.includes(required), `Missing preset: ${required}`);
  }
  const bookTex = buildPresetStarterTex({ title: 'Grundlagen der Physik', presetId: 'book', language: 'de' });
  assert.match(bookTex, /\\documentclass\[11pt,a4paper\]\{book\}/);
  assert.match(bookTex, /\\chapter\{/);

  const grantTex = buildPresetStarterTex({ title: 'Horizon Energy', presetId: 'grant', language: 'en' });
  assert.match(grantTex, /\\section\{Objectives and Work Packages\}/);
  assert.equal(getWorkspacePreset('Lehrveranstaltungsskript').id, 'lecture_notes');
});

test('project purpose onboarding prompts strictly on new project or first empty start, never on reload/existing project', () => {
  assert.equal(
    shouldPromptProjectPurpose({ isNewProjectFlow: true, hasActiveProject: true, hasSeenOnboarding: true }),
    true
  );
  assert.equal(
    shouldPromptProjectPurpose({ isNewProjectFlow: false, hasActiveProject: false, hasStoredProfile: false, hasSeenOnboarding: false }),
    true
  );
  assert.equal(
    shouldPromptProjectPurpose({ isNewProjectFlow: false, hasActiveProject: true, hasSeenOnboarding: false }),
    false
  );
  assert.equal(
    shouldPromptProjectPurpose({ isNewProjectFlow: false, hasActiveProject: false, hasSeenOnboarding: true }),
    false
  );
  assert.equal(
    shouldPromptProjectPurpose({ isNewProjectFlow: false, isExistingDocDeepLink: true }),
    false
  );
});

test('starting-page/ stays strictly separated from editor logic and exposes Desktop & Editor entry points', () => {
  const html = fs.readFileSync(path.join(ROOT, 'starting-page', 'index.html'), 'utf8');
  const header = fs.readFileSync(path.join(ROOT, 'starting-page', 'src', 'components', 'four', 'Header.tsx'), 'utf8');
  const downloadDlg = fs.readFileSync(path.join(ROOT, 'starting-page', 'src', 'components', 'four', 'DownloadDialog.tsx'), 'utf8');
  const links = fs.readFileSync(path.join(ROOT, 'starting-page', 'src', 'lib', 'editorLinks.ts'), 'utf8');
  assert.match(html, /Startseite\s*·\s*Landing\s*·\s*kein Editor/);
  assert.match(header, /Download/);
  assert.match(downloadDlg, /Desktop-App/);
  assert.match(downloadDlg, /Mobile-App/);
  assert.match(header, /Editor öffnen/);
  assert.match(links, /\/editor\?from=start/);
  assert.doesNotMatch(header, /from\s+['"]\.\.?\/server\//);
  assert.doesNotMatch(html, /manuscript_shell\.mjs/);
});

test('security: quick pre-launch session cannot bypass a configured MANUSCRIPT_ACCESS_PASSCODE', () => {
  const prevPass = process.env.MANUSCRIPT_ACCESS_PASSCODE;
  const prevInsecure = process.env.MANUSCRIPT_ALLOW_INSECURE;
  try {
    delete process.env.MANUSCRIPT_ALLOW_INSECURE;
    delete process.env.MANUSCRIPT_ACCESS_PASSCODE;
    assert.equal(isQuickSignInAllowed(), true);

    let setCookie = '';
    const fakeRes = { setHeader: (_k, v) => { setCookie = String(v); } };
    const quickToken = issueSessionCookie(fakeRes, null, { mode: 'quick', displayName: 'Test' });
    const cookiePair = setCookie.split(';')[0];
    assert.equal(isAuthenticatedRequest({ headers: { cookie: cookiePair } }), true);
    assert.equal(isAuthenticatedRequest({ headers: { authorization: `Bearer ${quickToken}` } }), true);
    assert.equal(isAuthenticatedRequest({ headers: { 'x-requested-with': '4writing-editor' } }), true);
    assert.equal(isAuthenticatedRequest({ headers: {} }), false);

    // Once passcode is configured, BOTH the quick-mode cookie AND quick Bearer token MUST be rejected!
    process.env.MANUSCRIPT_ACCESS_PASSCODE = 'strict-prod-secret-99';
    assert.equal(isQuickSignInAllowed(), false);
    assert.equal(isAuthenticatedRequest({ headers: { cookie: cookiePair } }), false);
    assert.equal(isAuthenticatedRequest({ headers: { authorization: `Bearer ${quickToken}` } }), false);
    assert.equal(isAuthenticatedRequest({ headers: { 'x-requested-with': '4writing-editor' } }), false);

    // A passcode-mode signed token MUST be accepted when passcode is configured
    const passToken = issueSessionCookie(fakeRes, null, { mode: 'passcode' });
    assert.equal(isAuthenticatedRequest({ headers: { authorization: `Bearer ${passToken}` } }), true);
  } finally {
    if (prevPass === undefined) delete process.env.MANUSCRIPT_ACCESS_PASSCODE;
    else process.env.MANUSCRIPT_ACCESS_PASSCODE = prevPass;
    if (prevInsecure === undefined) delete process.env.MANUSCRIPT_ALLOW_INSECURE;
    else process.env.MANUSCRIPT_ALLOW_INSECURE = prevInsecure;
  }
});

test('sync engine 3-way conflict detection never silently overwrites concurrent edits', () => {
  const base = sha256Text('v1');
  const local = sha256Text('v2-local');
  const remote = sha256Text('v2-remote');

  assert.equal(detectSyncConflict({ baseHash: base, localHash: base, remoteHash: base }).status, 'in-sync');
  assert.equal(detectSyncConflict({ baseHash: base, localHash: local, remoteHash: base }).action, 'push');
  assert.equal(detectSyncConflict({ baseHash: base, localHash: base, remoteHash: remote }).action, 'pull');
  const conflict = detectSyncConflict({ baseHash: base, localHash: local, remoteHash: remote });
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.action, 'resolve');
  assert.ok(SYNC_PROVIDERS.some((p) => p.id === 'google-drive' && p.tier === 'free'));
  assert.ok(SYNC_PROVIDERS.some((p) => p.id === 'pro-cloud' && p.tier === 'pro'));
});

test('offline package manager and TinyTeX path discovery work without network', async () => {
  const dirs = getTinyTexBinDirs();
  assert.ok(Array.isArray(dirs) && dirs.length >= 1);
  const status = await getOfflineCapabilitiesStatus();
  assert.equal(status.ok, true);
  assert.equal(status.hasPublisherTemplates, true);
  assert.ok(status.packages.some((p) => p.id === 'openthesaurus-de'));
  const installed = installOfflinePackageLocal('openthesaurus-de');
  assert.equal(installed.ok, true);
  assert.equal(installed.installed, true);
  const syns = lookupLocalOfflineThesaurusDe('untersuchen');
  assert.ok(syns.includes('analysieren'));
});

test('PWA manifest, service worker, and icon assets meet installability standards', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.id, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.short_name.length <= 12);
  assert.ok(manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  for (const file of ['pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'apple-touch-icon.png', 'sw.js']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'public', file)), `Missing public/${file}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'electron', 'main.cjs')));
  assert.ok(fs.existsSync(path.join(ROOT, 'electron-builder.yml')));
  assert.ok(fs.existsSync(path.join(ROOT, 'capacitor.config.json')));
});
