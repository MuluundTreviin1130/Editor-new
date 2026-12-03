import fs from 'node:fs';
import path from 'node:path';
import { getSecret, saveSecret } from './services.js';
import { ensureFreshCloudToken } from './oauth.js';
import { findBibPath, projectDir, readSourceText, ROOT } from './projects.js';

// ---------------- Real-time Server-Sent Events (SSE) for Review / Team Sync ----------------

const sseClientsByProject = new Map();

export function subscribeReviewStream(req, res, key) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, project: key })}\n\n`);

  if (!sseClientsByProject.has(key)) sseClientsByProject.set(key, new Set());
  const set = sseClientsByProject.get(key);
  set.add(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    set.delete(res);
    if (!set.size) sseClientsByProject.delete(key);
  });
}

export function broadcastReviewEvent(key, reviewData) {
  const clients = sseClientsByProject.get(key);
  if (!clients?.size) return;
  const payload = `event: review\ndata: ${JSON.stringify(reviewData)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

// ---------------- GitHub REST API v3 (Portable, no `gh` CLI required) ----------------

const branchCache = new Map();
const GLOBAL_GITHUB_META = path.join(ROOT, '.manuscript-github.json');

function readGlobalGithubMeta() {
  try {
    return JSON.parse(fs.readFileSync(GLOBAL_GITHUB_META, 'utf8')) || {};
  } catch {
    return {};
  }
}

function writeGlobalGithubMeta(patch = {}) {
  try {
    const prev = readGlobalGithubMeta();
    const next = {
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(GLOBAL_GITHUB_META, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // ignore read-only fs errors
  }
}

function clearGlobalGithubMeta() {
  try {
    if (fs.existsSync(GLOBAL_GITHUB_META)) fs.unlinkSync(GLOBAL_GITHUB_META);
  } catch {
    // ignore
  }
}

function githubMetaPath(sourcePath) {
  return path.join(projectDir(sourcePath), '.manuscript', 'github.json');
}

function readGithubMeta(sourcePath) {
  if (!sourcePath) return {};
  try {
    return JSON.parse(fs.readFileSync(githubMetaPath(sourcePath), 'utf8')) || {};
  } catch {
    return {};
  }
}

function writeGithubMeta(sourcePath, meta) {
  if (!sourcePath) return;
  const file = githubMetaPath(sourcePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(meta, null, 2), 'utf8');
}

function configuredRepo(sourcePath) {
  const meta = readGithubMeta(sourcePath);
  const globalMeta = readGlobalGithubMeta();
  const raw = String(meta.repository || globalMeta.repository || process.env.GITHUB_REPO || '').trim();
  if (!raw || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw)) return '';
  return raw;
}

async function githubFetch(apiPath, { method = 'GET', body, token, timeoutMs = 10000 } = {}) {
  const pat = token || getSecret('github');
  if (!pat) throw new Error('Kein GitHub-Token (GITHUB_TOKEN oder PAT) verbunden.');
  const url = apiPath.startsWith('https://') ? apiPath : `https://api.github.com${apiPath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${pat}`,
        'User-Agent': 'ManuskriptEditor/1.0',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || `GitHub API Fehler (HTTP ${res.status}).`);
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function recordGitHubOAuthConnected(token) {
  const clean = String(token || '').trim();
  if (!clean) return;
  try {
    const user = await githubFetch('/user', { token: clean, timeoutMs: 7000 });
    if (user?.login) {
      writeGlobalGithubMeta({ account: user.login });
    }
  } catch {
    // Token is already saved; global account name will hydrate on next successful call
  }
}

export async function getGitHubStatus(sourcePath) {
  const pat = getSecret('github');
  const projectMeta = readGithubMeta(sourcePath);
  const globalMeta = readGlobalGithubMeta();
  const repository = configuredRepo(sourcePath);
  const cachedAccount = String(projectMeta.account || globalMeta.account || '').trim();
  if (!pat) {
    return {
      logged_in: false,
      connected: false,
      account: '',
      login: '',
      user: '',
      repository,
      message: 'GitHub ist noch nicht über Token verbunden.',
    };
  }
  try {
    const user = await githubFetch('/user', { token: pat, timeoutMs: 8000 });
    const login = user.login || cachedAccount || '';
    if (login) {
      writeGlobalGithubMeta({ account: login, ...(repository ? { repository } : {}) });
    }
    return {
      logged_in: true,
      connected: true,
      account: login,
      login,
      user: login,
      repository,
      message: repository ? `Verbunden als ${login} (${repository})` : `Verbunden als ${login}`,
    };
  } catch (error) {
    // Only HTTP 401 means the stored token was actually revoked or invalid.
    // Transient network errors, timeouts, 5xx, or rate limits MUST NOT drop the persisted connection!
    if (error?.status === 401) {
      return {
        logged_in: false,
        connected: false,
        account: '',
        login: '',
        user: '',
        repository,
        message: 'GitHub-Token ungültig oder abgelaufen (HTTP 401). Bitte neu verbinden.',
      };
    }
    const fallbackAccount = cachedAccount || 'GitHub-Konto';
    return {
      logged_in: true,
      connected: true,
      degraded: true,
      account: fallbackAccount,
      login: fallbackAccount,
      user: fallbackAccount,
      repository,
      message: repository
        ? `Verbunden als ${fallbackAccount} (${repository}) — GitHub API kurzzeitig langsam`
        : `Verbunden als ${fallbackAccount} — GitHub API kurzzeitig langsam`,
    };
  }
}

export async function connectGitHubPat(sourcePath, { token, repository }) {
  const cleanToken = String(token || '').trim();
  const cleanRepo = String(repository || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '');
  if (!cleanToken) throw new Error('Bitte einen GitHub Personal Access Token (PAT) eingeben.');
  const user = await githubFetch('/user', { token: cleanToken });
  if (cleanRepo) {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanRepo)) {
      throw new Error('Repository bitte im Format owner/repo angeben.');
    }
    await githubFetch(`/repos/${cleanRepo}`, { token: cleanToken });
    writeGithubMeta(sourcePath, { repository: cleanRepo, account: user.login });
  }
  saveSecret('github', cleanToken);
  writeGlobalGithubMeta({
    account: user.login || '',
    repository: cleanRepo || configuredRepo(sourcePath),
  });
  branchCache.clear();
  return {
    ok: true,
    logged_in: true,
    account: user.login,
    repository: cleanRepo || configuredRepo(sourcePath),
  };
}

export function disconnectGitHub(sourcePath) {
  saveSecret('github', '');
  clearGlobalGithubMeta();
  branchCache.clear();
  if (sourcePath && fs.existsSync(githubMetaPath(sourcePath))) {
    try {
      fs.unlinkSync(githubMetaPath(sourcePath));
    } catch {
      // ignore
    }
  }
  return { ok: true, logged_in: false };
}

export async function listGitHubBranches(sourcePath, force = false) {
  const repository = configuredRepo(sourcePath);
  if (!repository) {
    throw new Error('Kein GitHub-Repository (owner/repo) festgelegt. Bitte unter „GitHub verbinden“ eintragen.');
  }
  if (!force && branchCache.has(repository)) {
    return branchCache.get(repository);
  }
  const repoInfo = await githubFetch(`/repos/${repository}`);
  const branchesData = await githubFetch(`/repos/${repository}/branches?per_page=50`);
  const result = {
    repository,
    from: 'GitHub REST API',
    default: repoInfo.default_branch || 'main',
    branches: (Array.isArray(branchesData) ? branchesData : []).map((b) => b.name).filter(Boolean),
  };
  branchCache.set(repository, result);
  return result;
}

function localFilesForRepo(sourcePath) {
  const baseDir = path.dirname(sourcePath);
  const files = [
    {
      repoPath: path.basename(sourcePath),
      localPath: sourcePath,
      content: readSourceText(sourcePath),
    },
  ];
  const bibPath = findBibPath(sourcePath);
  if (bibPath && fs.existsSync(bibPath) && path.resolve(bibPath).startsWith(path.resolve(baseDir))) {
    files.push({
      repoPath: path.relative(baseDir, bibPath).replace(/\\/g, '/'),
      localPath: bibPath,
      content: fs.readFileSync(bibPath, 'utf8'),
    });
  }
  return files;
}

async function getRemoteFileContent(repository, filePath, branch) {
  try {
    const data = await githubFetch(
      `/repos/${repository}/contents/${filePath.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(branch)}`
    );
    const decoded = data.content ? Buffer.from(data.content, 'base64').toString('utf8') : '';
    return { exists: true, sha: data.sha, content: decoded };
  } catch {
    return { exists: false, sha: null, content: '' };
  }
}

export async function previewGitHubBranch(sourcePath, branch) {
  const repository = configuredRepo(sourcePath);
  if (!repository) throw new Error('Kein GitHub-Repository konfiguriert.');
  const targetBranch = String(branch || '').trim();
  if (!targetBranch) throw new Error('Kein Zielbranch gewählt.');

  const candidates = localFilesForRepo(sourcePath);
  const changedFiles = [];
  for (const f of candidates) {
    const remote = await getRemoteFileContent(repository, f.repoPath, targetBranch);
    if (!remote.exists || remote.content !== f.content) {
      changedFiles.push(f.repoPath);
    }
  }
  return {
    branch: targetBranch,
    repository,
    directory: path.basename(path.dirname(sourcePath)),
    revision: String(Date.now()),
    files: changedFiles,
    ahead: 0,
    note: changedFiles.length ? '' : 'Alle verfolgten Dateien entsprechen bereits diesem Branch.',
  };
}

export async function pushGitHubBranch(sourcePath, { branch, message }) {
  const repository = configuredRepo(sourcePath);
  if (!repository) throw new Error('Kein GitHub-Repository konfiguriert.');
  const targetBranch = String(branch || '').trim();
  if (!targetBranch) throw new Error('Kein Zielbranch angegeben.');
  const commitMsg = String(message || 'Update manuscript').trim().slice(0, 140) || 'Update manuscript';

  const candidates = localFilesForRepo(sourcePath);
  let lastCommitSha = '';
  for (const f of candidates) {
    const remote = await getRemoteFileContent(repository, f.repoPath, targetBranch);
    if (remote.exists && remote.content === f.content) continue;
    const res = await githubFetch(
      `/repos/${repository}/contents/${f.repoPath.split('/').map(encodeURIComponent).join('/')}`,
      {
        method: 'PUT',
        body: {
          message: commitMsg,
          content: Buffer.from(f.content, 'utf8').toString('base64'),
          branch: targetBranch,
          ...(remote.sha ? { sha: remote.sha } : {}),
        },
      }
    );
    lastCommitSha = res.commit?.sha?.slice(0, 7) || lastCommitSha;
  }

  return {
    ok: true,
    repository,
    branch: targetBranch,
    commit: lastCommitSha || 'aktuell',
  };
}

export async function listGitHubImages(sourcePath) {
  const repository = configuredRepo(sourcePath);
  if (!repository || !getSecret('github')) {
    return { images: [], message: 'GitHub ist nicht verbunden.' };
  }
  try {
    const repoInfo = await githubFetch(`/repos/${repository}`);
    const tree = await githubFetch(
      `/repos/${repository}/git/trees/${encodeURIComponent(repoInfo.default_branch || 'main')}?recursive=1`
    );
    const images = (tree.tree || [])
      .filter((n) => n.type === 'blob' && /\.(png|jpe?g|pdf)$/i.test(n.path))
      .slice(0, 40)
      .map((n) => ({
        name: path.basename(n.path),
        path: n.path,
        caption: '',
      }));
    return { images };
  } catch (error) {
    return { images: [], message: error.message };
  }
}

export async function fetchGitHubImage(sourcePath, imgPath) {
  const repository = configuredRepo(sourcePath);
  const cleanPath = String(imgPath || '').replace(/^\/+/, '');
  if (!repository || !cleanPath || cleanPath.includes('..')) return null;
  try {
    const data = await githubFetch(
      `/repos/${repository}/contents/${cleanPath.split('/').map(encodeURIComponent).join('/')}`
    );
    if (!data.content) return null;
    const ext = path.extname(cleanPath).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : 'application/pdf';
    return { mime, buffer: Buffer.from(data.content, 'base64') };
  } catch {
    return null;
  }
}

export async function listGitHubRepos() {
  const pat = getSecret('github');
  if (!pat) throw new Error('GitHub ist noch nicht verbunden. Bitte unter „Verbindungen → Apps & Dienste“ anmelden.');
  const rows = await githubFetch('/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member');
  return {
    ok: true,
    repos: (Array.isArray(rows) ? rows : []).map((r) => ({
      full_name: r.full_name,
      name: r.name,
      private: Boolean(r.private),
      default_branch: r.default_branch || 'main',
      updated_at: r.updated_at || '',
      description: r.description || '',
    })),
  };
}

export async function selectGitHubRepo(sourcePath, repository) {
  const cleanRepo = String(repository || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanRepo)) {
    throw new Error('Bitte ein gültiges Repository im Format besitzer/repo auswählen.');
  }
  const pat = getSecret('github');
  if (!pat) throw new Error('GitHub ist noch nicht verbunden.');
  const [user, repoInfo] = await Promise.all([
    githubFetch('/user', { token: pat }),
    githubFetch(`/repos/${cleanRepo}`, { token: pat }),
  ]);
  writeGithubMeta(sourcePath, { repository: cleanRepo, account: user.login || '' });
  branchCache.clear();
  return {
    ok: true,
    repository: cleanRepo,
    account: user.login || '',
    default_branch: repoInfo.default_branch || 'main',
  };
}

export async function listGitHubRepoTemplates(repository) {
  const cleanRepo = String(repository || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanRepo)) {
    throw new Error('Bitte zuerst ein GitHub-Repository wählen (z. B. nutzername/editor-new).');
  }
  const repoInfo = await githubFetch(`/repos/${cleanRepo}`);
  const branch = repoInfo.default_branch || 'main';
  const tree = await githubFetch(`/repos/${cleanRepo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  const entries = (tree.tree || [])
    .filter((n) => n.type === 'blob' && /\.(zip|cls|tex)$/i.test(n.path))
    .map((n) => ({
      path: n.path,
      name: path.basename(n.path),
      ext: path.extname(n.path).toLowerCase(),
      sha: n.sha,
      size: Number(n.size) || 0,
    }))
    .sort((a, b) => {
      if (a.ext === '.zip' && b.ext !== '.zip') return -1;
      if (b.ext === '.zip' && a.ext !== '.zip') return 1;
      return a.name.localeCompare(b.name);
    });
  return {
    ok: true,
    repository: cleanRepo,
    branch,
    files: entries,
  };
}

export async function fetchGitHubTemplateFile(repository, filePath, sha = '') {
  const cleanRepo = String(repository || '').trim();
  const cleanPath = String(filePath || '').replace(/^\/+/, '');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanRepo) || !cleanPath || cleanPath.includes('..')) {
    throw new Error('Ungültiger Repository- oder Dateipfad.');
  }
  let base64 = '';
  if (sha) {
    const blob = await githubFetch(`/repos/${cleanRepo}/git/blobs/${encodeURIComponent(sha)}`);
    base64 = String(blob.content || '').replace(/\s+/g, '');
  } else {
    const data = await githubFetch(`/repos/${cleanRepo}/contents/${cleanPath.split('/').map(encodeURIComponent).join('/')}`);
    if (data.content) {
      base64 = String(data.content).replace(/\s+/g, '');
    } else if (data.sha) {
      const blob = await githubFetch(`/repos/${cleanRepo}/git/blobs/${encodeURIComponent(data.sha)}`);
      base64 = String(blob.content || '').replace(/\s+/g, '');
    }
  }
  if (!base64) throw new Error(`Datei „${cleanPath}“ konnte nicht von GitHub geladen werden.`);
  return { filename: path.basename(cleanPath), base64 };
}

// ---------------- Direct Cloud Push (Dropbox, Microsoft OneDrive, Nextcloud WebDAV) ----------------

function manuscriptFilesForCloud(sourcePath, textOverride = null) {
  const baseDir = path.dirname(sourcePath);
  const slug = path.basename(baseDir).replace(/[^a-z0-9äöüß_-]+/gi, '-').replace(/^-|-$/g, '') || 'manuskript';
  const texContent = typeof textOverride === 'string' ? textOverride : readSourceText(sourcePath);
  const files = [
    { name: path.basename(sourcePath), buffer: Buffer.from(texContent, 'utf8'), mime: 'text/x-tex' },
  ];
  const bibPath = findBibPath(sourcePath);
  if (bibPath && fs.existsSync(bibPath)) {
    files.push({ name: path.basename(bibPath), buffer: fs.readFileSync(bibPath), mime: 'text/plain' });
  }
  const pdfPath = path.join(baseDir, `${path.basename(sourcePath, path.extname(sourcePath))}.pdf`);
  if (fs.existsSync(pdfPath)) {
    files.push({ name: path.basename(pdfPath), buffer: fs.readFileSync(pdfPath), mime: 'application/pdf' });
  }
  return { slug, files };
}

export async function pushToCloudProvider(sourcePath, provider, { text, folder = 'Manuskript-Editor' } = {}) {
  const id = String(provider || '').toLowerCase().trim();
  const cleanFolder = String(folder || 'Manuskript-Editor').replace(/^\/+|\/+$/g, '').replace(/\.\./g, '') || 'Manuskript-Editor';
  const { slug, files } = manuscriptFilesForCloud(sourcePath, text);
  const uploaded = [];

  if (id === 'dropbox') {
    let token = await ensureFreshCloudToken('dropbox');
    if (!token) throw new Error('Dropbox ist noch nicht verbunden. Bitte unter „Verbindungen → Cloud-Anbieter“ anmelden.');
    for (const f of files) {
      const remotePath = `/${cleanFolder}/${slug}/${f.name}`;
      const doUpload = (tok) =>
        fetch('https://content.dropboxapi.com/2/files/upload', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tok}`,
            'Content-Type': 'application/octet-stream',
            'Dropbox-API-Arg': JSON.stringify({ path: remotePath, mode: 'overwrite', autorename: false, mute: false }),
          },
          body: f.buffer,
        });
      let res = await doUpload(token);
      if (res.status === 401 && getSecret('dropbox_refresh_token')) {
        token = await ensureFreshCloudToken('dropbox', { forceRefresh: true });
        res = await doUpload(token);
      }
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Dropbox-Upload fehlgeschlagen (HTTP ${res.status}): ${errText.slice(0, 140)}`);
      }
      uploaded.push(remotePath);
    }
    return { ok: true, provider: 'dropbox', folder: `/${cleanFolder}/${slug}`, files: uploaded };
  }

  if (id === 'onedrive') {
    let token = await ensureFreshCloudToken('onedrive');
    if (!token) throw new Error('Microsoft OneDrive ist noch nicht verbunden. Bitte unter „Verbindungen → Cloud-Anbieter“ anmelden.');
    for (const f of files) {
      const remoteRel = `${cleanFolder}/${slug}/${f.name}`;
      const encoded = remoteRel.split('/').map(encodeURIComponent).join('/');
      const doUpload = (tok) =>
        fetch(`https://graph.microsoft.com/v1.0/me/drive/root:/${encoded}:/content`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${tok}`,
            'Content-Type': f.mime,
          },
          body: f.buffer,
        });
      let res = await doUpload(token);
      if (res.status === 401 && getSecret('onedrive_refresh_token')) {
        token = await ensureFreshCloudToken('onedrive', { forceRefresh: true });
        res = await doUpload(token);
      }
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`OneDrive-Upload fehlgeschlagen (HTTP ${res.status}): ${errText.slice(0, 140)}`);
      }
      uploaded.push(remoteRel);
    }
    return { ok: true, provider: 'onedrive', folder: `${cleanFolder}/${slug}`, files: uploaded };
  }

  if (id === 'nextcloud') {
    const baseUrl = getSecret('nextcloud_url').replace(/\/+$/, '');
    const user = getSecret('nextcloud_user');
    const pass = getSecret('nextcloud_password');
    if (!baseUrl || !user || !pass) {
      throw new Error('Nextcloud / WebDAV ist noch nicht verbunden. Bitte unter „Verbindungen → Cloud-Anbieter“ einrichten.');
    }
    const auth = Buffer.from(`${user}:${pass}`).toString('base64');
    // Best-effort folder creation (ignore 405 Method Not Allowed if already exists)
    await fetch(`${baseUrl}/${encodeURIComponent(cleanFolder)}`, {
      method: 'MKCOL',
      headers: { Authorization: `Basic ${auth}` },
    }).catch(() => {});
    await fetch(`${baseUrl}/${encodeURIComponent(cleanFolder)}/${encodeURIComponent(slug)}`, {
      method: 'MKCOL',
      headers: { Authorization: `Basic ${auth}` },
    }).catch(() => {});
    for (const f of files) {
      const url = `${baseUrl}/${encodeURIComponent(cleanFolder)}/${encodeURIComponent(slug)}/${encodeURIComponent(f.name)}`;
      const res = await fetch(url, {
        method: 'PUT',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': f.mime,
        },
        body: f.buffer,
      });
      if (!res.ok) {
        throw new Error(`Nextcloud-Upload für ${f.name} fehlgeschlagen (HTTP ${res.status}).`);
      }
      uploaded.push(`${cleanFolder}/${slug}/${f.name}`);
    }
    return { ok: true, provider: 'nextcloud', folder: `${cleanFolder}/${slug}`, files: uploaded };
  }

  throw new Error(`Unbekannter Cloud-Anbieter: ${provider}`);
}

