'use strict';

const path = require('node:path');
const net = require('node:net');
const os = require('node:os');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');

const APP_ROOT = path.resolve(__dirname, '..');
let serverProc = null;
let serverPort = 0;
let mainWindow = null;

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 3000;
      srv.close(() => resolve(port));
    });
  });
}

function getTinyTexSearchDirs() {
  const home = os.homedir();
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return [path.join(appData, 'TinyTeX', 'bin', 'windows'), path.join(appData, 'TinyTeX', 'bin', 'win32')];
  }
  if (process.platform === 'darwin') {
    return [
      path.join(home, 'Library', 'TinyTeX', 'bin', 'universal-darwin'),
      path.join(home, '.TinyTeX', 'bin', 'universal-darwin'),
    ];
  }
  return [
    path.join(home, '.TinyTeX', 'bin', 'x86_64-linux'),
    path.join(home, '.TinyTeX', 'bin', 'aarch64-linux'),
  ];
}

function findInstalledTinyTex() {
  const suffix = process.platform === 'win32' ? '.exe' : '';
  for (const dir of getTinyTexSearchDirs()) {
    const candidate = path.join(dir, `pdflatex${suffix}`);
    if (fs.existsSync(candidate)) {
      return { installed: true, binDir: dir, pdflatex: candidate };
    }
  }
  return { installed: false, binDir: '', pdflatex: '' };
}

async function waitForHealth(port, timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Lokaler 4writing-Server konnte nicht rechtzeitig gestartet werden.');
}

async function startEmbeddedServer() {
  serverPort = await findFreePort();
  const userDataDir = app.getPath('userData');
  const projectsDir = path.join(userDataDir, 'manuscript_projects');
  fs.mkdirSync(projectsDir, { recursive: true });

  const tiny = findInstalledTinyTex();
  const env = {
    ...process.env,
    HOST: '127.0.0.1',
    APP_PORT: String(serverPort),
    STANDALONE: '1',
    FOURWRITING_DESKTOP: '1',
    // Strictly loopback-bound desktop instance (127.0.0.1 only)
    MANUSCRIPT_ALLOW_INSECURE: '1',
    MANUSCRIPT_PROJECTS_DIR: projectsDir,
    LATEX_PUBLISHER_PACKAGES_DIR: path.join(APP_ROOT, 'latex-publisher-packages'),
  };
  if (tiny.installed) {
    env.MANUSCRIPT_TINYTEX_DIR = tiny.binDir;
  }

  const nodeBin = process.execPath;
  serverProc = spawn(nodeBin, [path.join(APP_ROOT, 'server.js')], {
    cwd: APP_ROOT,
    env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  serverProc.on('exit', () => {
    serverProc = null;
  });

  await waitForHealth(serverPort);
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    title: '4writing — Wissenschaftlicher Manuskript-Editor',
    backgroundColor: '#f7f3ea',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(`http://127.0.0.1:${serverPort}/editor?desktop=1`);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:') {
        shell.openExternal(parsed.toString());
      }
    } catch {}
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpc() {
  ipcMain.handle('desktop:runtime-info', () => ({
    isElectron: true,
    platform: process.platform,
    arch: process.arch,
    appVersion: app.getVersion(),
    port: serverPort,
    tinyTex: findInstalledTinyTex(),
  }));

  ipcMain.handle('desktop:pick-cloud-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Lokalen Cloud-Ordner für 4writing wählen (iCloud, OneDrive, Dropbox …)',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths.length) return { canceled: true, path: '' };
    return { canceled: false, path: result.filePaths[0] };
  });

  ipcMain.handle('desktop:check-tinytex', () => findInstalledTinyTex());

  ipcMain.handle('desktop:install-tinytex', async () => {
    const existing = findInstalledTinyTex();
    if (existing.installed) {
      return { ok: true, alreadyInstalled: true, message: `TinyTeX ist bereits installiert (${existing.binDir}).` };
    }
    const installerUrl =
      process.platform === 'win32'
        ? 'https://yihui.org/tinytex/install-bin-windows.bat'
        : 'https://yihui.org/tinytex/install-bin-unix.sh';
    await shell.openExternal(installerUrl);
    return {
      ok: true,
      alreadyInstalled: false,
      installerUrl,
      message: 'Offizieller TinyTeX-Installer geöffnet. Nach Abschluss erkennt 4writing pdflatex/xelatex/lualatex automatisch offline.',
    };
  });

  ipcMain.handle('desktop:open-external', async (_ev, rawUrl) => {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'https:') {
      throw new Error('Nur https://-Adressen dürfen extern geöffnet werden.');
    }
    await shell.openExternal(parsed.toString());
    return { ok: true };
  });
}

app.whenReady().then(async () => {
  registerIpc();
  await startEmbeddedServer();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (serverProc) {
    try {
      serverProc.kill();
    } catch {}
    serverProc = null;
  }
});
