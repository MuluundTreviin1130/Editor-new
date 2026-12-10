import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { ROOT } from './projects.js';

const GITHUB_REPO = 'MuluundTreviin1130/Editor-new';
const RELEASE_PAGE_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
const RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

let releaseCache = { fetchedAt: 0, tag: '', assets: [] };

async function fetchLatestGitHubRelease() {
  const now = Date.now();
  if (releaseCache.fetchedAt && now - releaseCache.fetchedAt < 10 * 60 * 1000) {
    return releaseCache;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(RELEASE_API_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': '4writing-download-catalog',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      releaseCache = { fetchedAt: now, tag: '', assets: [] };
      return releaseCache;
    }
    const data = await res.json().catch(() => ({}));
    const assets = (Array.isArray(data.assets) ? data.assets : []).map((a) => ({
      name: String(a?.name || ''),
      url: String(a?.browser_download_url || ''),
      size: Number(a?.size || 0),
    }));
    releaseCache = {
      fetchedAt: now,
      tag: String(data?.tag_name || '').trim(),
      assets,
    };
    return releaseCache;
  } catch {
    releaseCache = { fetchedAt: now, tag: '', assets: [] };
    return releaseCache;
  } finally {
    clearTimeout(timer);
  }
}

function findReleaseAsset(assets, pattern) {
  return (assets || []).find((a) => pattern.test(a.name) && a.url) || null;
}

export async function getDownloadsCatalog() {
  const pkg = (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    } catch {
      return { version: '1.0.0' };
    }
  })();

  const release = await fetchLatestGitHubRelease();
  const macAsset = findReleaseAsset(release.assets, /\.(dmg|pkg)$/i);
  const winAsset = findReleaseAsset(release.assets, /\.(exe|msi)$/i);
  const linuxAsset = findReleaseAsset(release.assets, /\.(AppImage|deb|rpm)$/i);
  const androidAsset = findReleaseAsset(release.assets, /\.apk$/i);

  return {
    ok: true,
    version: release.tag || `v${pkg.version || '1.0.0'}`,
    releaseUrl: RELEASE_PAGE_URL,
    desktop: [
      {
        id: 'macos',
        name: 'macOS',
        arch: 'Apple Silicon (M1–M4) & Intel',
        packageLabel: macAsset ? 'Offizieller Installer (.dmg)' : 'Desktop-Paket (.zip · 1-Klick-Start)',
        downloadUrl: macAsset ? macAsset.url : '/api/downloads/package/macos',
        starterZipUrl: '/api/downloads/package/macos',
        directInstaller: Boolean(macAsset),
        filename: macAsset ? macAsset.name : '4writing-desktop-macos.zip',
        requirements: macAsset
          ? 'macOS 12 oder neuer — öffnen und in „Programme“ ziehen.'
          : 'ZIP entpacken und „Start-4writing.command“ doppelklicken (Node.js 20+ erforderlich).',
      },
      {
        id: 'windows',
        name: 'Windows',
        arch: 'Windows 10 / 11 (64-Bit)',
        packageLabel: winAsset ? 'Offizieller Installer (.exe)' : 'Desktop-Paket (.zip · 1-Klick-Start)',
        downloadUrl: winAsset ? winAsset.url : '/api/downloads/package/windows',
        starterZipUrl: '/api/downloads/package/windows',
        directInstaller: Boolean(winAsset),
        filename: winAsset ? winAsset.name : '4writing-desktop-windows.zip',
        requirements: winAsset
          ? 'Windows 10/11 — Installer ausführen.'
          : 'ZIP entpacken und „Start-4writing.bat“ doppelklicken (Node.js 20+ erforderlich).',
      },
      {
        id: 'linux',
        name: 'Linux',
        arch: 'Ubuntu, Debian, Fedora, Arch (x64 / ARM64)',
        packageLabel: linuxAsset ? 'Offizielles Paket (.AppImage / .deb)' : 'Desktop-Paket (.zip · Startskript)',
        downloadUrl: linuxAsset ? linuxAsset.url : '/api/downloads/package/linux',
        starterZipUrl: '/api/downloads/package/linux',
        directInstaller: Boolean(linuxAsset),
        filename: linuxAsset ? linuxAsset.name : '4writing-desktop-linux.zip',
        requirements: linuxAsset
          ? 'AppImage ausführbar machen oder .deb installieren.'
          : 'ZIP entpacken und „./start-4writing.sh“ ausführen (Node.js 20+ erforderlich).',
      },
    ],
    mobile: [
      {
        id: 'ios',
        name: 'iOS (iPhone & iPad)',
        mode: 'pwa',
        packageLabel: 'Web-App installieren (PWA)',
        actionUrl: '/editor?from=download&platform=ios',
        steps: [
          'Öffne den Editor in Safari auf iPhone oder iPad.',
          'Tippe unten auf das Teilen-Symbol und wähle „Zum Home-Bildschirm“.',
          '4writing startet im Vollbildmodus mit Touch-Leiste und Offline-Speicher.',
        ],
      },
      {
        id: 'android',
        name: 'Android',
        mode: androidAsset ? 'apk' : 'pwa+kit',
        packageLabel: androidAsset ? 'Android APK herunterladen' : 'PWA installieren oder Android-Paket (.zip)',
        downloadUrl: androidAsset ? androidAsset.url : '/api/downloads/package/android',
        actionUrl: '/editor?from=download&platform=android',
        filename: androidAsset ? androidAsset.name : '4writing-android-kit.zip',
        steps: androidAsset
          ? ['APK herunterladen und auf deinem Android-Gerät installieren.']
          : [
              'Schnellster Weg: Editor in Chrome öffnen → „App installieren“ (sofort offline-fähig).',
              'Alternativ das Android-Capacitor-Paket (.zip) herunterladen, um eine eigene signierte APK zu bauen.',
            ],
      },
    ],
  };
}

function addDirectoryRecursive(zip, absDir, zipPrefix, { excludeNames = new Set() } = {}) {
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    if (excludeNames.has(entry.name)) continue;
    if (entry.name.startsWith('.') && entry.name !== '.env.example') continue;
    const full = path.join(absDir, entry.name);
    const target = zipPrefix ? `${zipPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      addDirectoryRecursive(zip, full, target, { excludeNames });
    } else if (entry.isFile()) {
      try {
        const stat = fs.statSync(full);
        if (stat.size <= 12 * 1024 * 1024) {
          zip.file(target, fs.readFileSync(full));
        }
      } catch {
        // skip unreadable file
      }
    }
  }
}

function buildDesktopReadme(platform) {
  const launcher =
    platform === 'macos'
      ? 'Start-4writing.command (Doppelklick; bei macOS-Hinweis Rechtsklick → Öffnen)'
      : platform === 'windows'
      ? 'Start-4writing.bat (Doppelklick)'
      : './start-4writing.sh (im Terminal ausführbar starten)';
  return [
    '============================================================',
    '  4writing — Wissenschaftlicher Manuskript-Editor (Desktop)',
    '============================================================',
    '',
    'Schnellstart (3 Schritte):',
    '1. Voraussetzung: Node.js 20 oder neuer (https://nodejs.org)',
    `2. Starten: ${launcher}`,
    '   Beim ersten Start installiert das Skript automatisch die benötigten',
    '   Pakete (inkl. Electron Desktop-Fenster) und öffnet 4writing lokal.',
    '3. Alle Projekte, Vorlagen & Einstellungen bleiben 100 % lokal auf',
    '   deinem Rechner. Für lokales PDF-Kompilieren kannst du optional',
    '   TinyTeX direkt aus der App installieren.',
    '',
    'Alternativ per Terminal:',
    '  npm install',
    '  npm run desktop:dev     (startet die Electron Desktop-App)',
    '  npm start               (startet nur den lokalen Browser-Server auf Port 3000)',
    '',
    'Weitere Releases & Updates:',
    `  ${RELEASE_PAGE_URL}`,
    '',
  ].join('\n');
}

function buildMacLauncher() {
  return `#!/bin/bash
set -e
cd "$(dirname "$0")"
echo "=== 4writing Desktop wird vorbereitet ==="
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ wurde nicht gefunden. Bitte installiere Node.js von https://nodejs.org"
  read -p "Taste druecken zum Beenden ..."
  exit 1
fi
if [ ! -d "node_modules" ]; then
  echo "Installiere Abhaengigkeiten (einmalig) ..."
  npm install --no-audit --no-fund
fi
echo "Starte 4writing Desktop-App ..."
if npx --yes electron electron/main.cjs; then
  exit 0
else
  echo "Electron konnte nicht gestartet werden – starte lokalen Editor im Browser (http://127.0.0.1:3000/editor) ..."
  (sleep 2 && open "http://127.0.0.1:3000/editor") &
  MANUSCRIPT_ALLOW_INSECURE=1 HOST=127.0.0.1 APP_PORT=3000 node server.js
fi
`;
}

function buildWindowsLauncher() {
  return `@echo off
setlocal
cd /d "%~dp0"
echo === 4writing Desktop wird vorbereitet ===
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20+ wurde nicht gefunden. Bitte installiere Node.js von https://nodejs.org
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo Installiere Abhaengigkeiten ^(einmalig^) ...
  call npm install --no-audit --no-fund
)
echo Starte 4writing Desktop-App ...
call npx --yes electron electron/main.cjs
if errorlevel 1 (
  echo Electron konnte nicht gestartet werden - starte lokalen Editor im Browser ...
  start "" "http://127.0.0.1:3000/editor"
  set MANUSCRIPT_ALLOW_INSECURE=1
  set HOST=127.0.0.1
  set APP_PORT=3000
  node server.js
)
pause
`;
}

function buildLinuxLauncher() {
  return `#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "=== 4writing Desktop wird vorbereitet ==="
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ wurde nicht gefunden. Bitte installiere Node.js von https://nodejs.org"
  exit 1
fi
if [ ! -d "node_modules" ]; then
  echo "Installiere Abhaengigkeiten (einmalig) ..."
  npm install --no-audit --no-fund
fi
echo "Starte 4writing Desktop-App ..."
if npx --yes electron electron/main.cjs; then
  exit 0
else
  echo "Starte lokalen Editor unter http://127.0.0.1:3000/editor ..."
  (sleep 2 && xdg-open "http://127.0.0.1:3000/editor" 2>/dev/null || true) &
  MANUSCRIPT_ALLOW_INSECURE=1 HOST=127.0.0.1 APP_PORT=3000 node server.js
fi
`;
}

export async function buildDownloadPackageZip(platform) {
  const id = String(platform || '').toLowerCase().trim();
  if (!['macos', 'windows', 'linux', 'android'].includes(id)) {
    throw new Error('Unbekannte Plattform. Unterstützt werden: macos, windows, linux, android.');
  }

  const zip = new JSZip();
  const rootFolder = id === 'android' ? '4writing-android-kit' : `4writing-desktop-${id}`;
  const folder = zip.folder(rootFolder);

  if (id === 'android') {
    const filesToInclude = [
      'package.json',
      'capacitor.config.json',
      'manifest.webmanifest',
      'sw.js',
      'scripts/prepare-mobile-web.mjs',
    ];
    for (const rel of filesToInclude) {
      const full = path.join(ROOT, rel);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        folder.file(rel, fs.readFileSync(full));
      }
    }
    folder.file(
      'ANDROID-LIESMICH.txt',
      [
        '4writing — Android & Mobile Paket',
        '=================================',
        '',
        'Option 1 (Sofort ohne Build — empfohlen):',
        '  Öffne 4writing in Chrome auf deinem Android-Smartphone oder Tablet',
        '  und wähle im Menü „App installieren“ (PWA, offline-fähig, Vollbild).',
        '',
        'Option 2 (Eigene Android-APK via Capacitor bauen):',
        '  1. Node.js 20+ & Android Studio installieren',
        '  2. Im Projektordner ausführen:',
        '       npm install',
        '       npm run mobile:sync',
        '       npx cap open android',
        '  3. In Android Studio: Build → Build Bundle(s) / APK(s) → Build APK(s).',
        '',
      ].join('\n')
    );
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    return { filename: '4writing-android-kit.zip', buffer };
  }

  // Desktop starter package (macos | windows | linux)
  const rootEntries = fs.readdirSync(ROOT, { withFileTypes: true });
  const allowedRootFile = (name) =>
    name === 'server.js' ||
    name === 'package.json' ||
    name === '.env.example' ||
    name === 'latex_split.html' ||
    name === 'manifest.webmanifest' ||
    name === 'sw.js' ||
    name === 'electron-builder.yml' ||
    name === 'container-welcome.tex' ||
    /^manuscript_.*\.(mjs|css|json)$/i.test(name);

  for (const entry of rootEntries) {
    if (entry.isFile() && allowedRootFile(entry.name)) {
      if (/secret|keys\.json/i.test(entry.name)) continue;
      folder.file(entry.name, fs.readFileSync(path.join(ROOT, entry.name)));
    }
  }

  const dirsToBundle = ['server', 'electron', 'icons', 'manuscript_harper', 'templates'];
  for (const dirName of dirsToBundle) {
    addDirectoryRecursive(folder, path.join(ROOT, dirName), dirName, {
      excludeNames: new Set(['node_modules', '.git', 'dist', '.cache']),
    });
  }

  folder.file('LIESMICH.txt', buildDesktopReadme(id));
  if (id === 'macos') {
    folder.file('Start-4writing.command', buildMacLauncher(), { unixPermissions: '755' });
  } else if (id === 'windows') {
    folder.file('Start-4writing.bat', buildWindowsLauncher());
  } else if (id === 'linux') {
    folder.file('start-4writing.sh', buildLinuxLauncher(), { unixPermissions: '755' });
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    platform: id === 'windows' ? 'DOS' : 'UNIX',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  return { filename: `4writing-desktop-${id}.zip`, buffer };
}
