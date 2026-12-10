import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getSecret, saveSecret } from './services.js';
import { ensureFreshCloudToken } from './oauth.js';
import { validateServiceUrl } from './security.js';
import { findBibPath, projectDir, readSourceText, ROOT, uploadProjectBundle } from './projects.js';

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
  for (const name of fs.readdirSync(baseDir)) {
    if (!name.toLowerCase().endsWith('.pdf')) continue;
    const full = path.join(baseDir, name);
    let stat;
    try { stat = fs.statSync(full); } catch { continue; }
    if (!stat.isFile() || stat.size > 25 * 1024 * 1024) continue;
    files.push({
      repoPath: name,
      localPath: full,
      binary: true,
      content: fs.readFileSync(full).toString('base64'),
    });
  }
  return files;
}

export function githubFilePayload(data, blob) {
  const size = Number(data?.size) || 0;
  if (size > 25 * 1024 * 1024) {
    return { incomplete: false, tooLarge: true, base64: '', content: '' };
  }
  let base64 = String(data?.content || '').replace(/\s+/g, '');
  if ((!base64 || data?.encoding === 'none') && blob) {
    base64 = String(blob.content || '').replace(/\s+/g, '');
  }
  if (!base64 && size > 0) return { incomplete: true, tooLarge: false, base64: '', content: '' };
  return {
    incomplete: false,
    tooLarge: false,
    base64,
    content: base64 ? Buffer.from(base64, 'base64').toString('utf8') : '',
  };
}

async function getRemoteFileContent(repository, filePath, branch) {
  try {
    const data = await githubFetch(
      `/repos/${repository}/contents/${filePath.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(branch)}`
    );
    let blob = null;
    const size = Number(data.size) || 0;
    const inline = String(data.content || '').replace(/\s+/g, '');
    if ((!inline || data.encoding === 'none') && data.sha && size > 0 && size <= 25 * 1024 * 1024) {
      blob = await githubFetch(`/repos/${repository}/git/blobs/${encodeURIComponent(data.sha)}`);
    }
    const payload = githubFilePayload(data, blob);
    return { exists: true, sha: data.sha || null, error: false, ...payload };
  } catch (error) {
    if (error.status === 404) return { exists: false, error: false, incomplete: false, tooLarge: false, sha: null, content: '', base64: '' };
    return { exists: false, error: true, incomplete: true, tooLarge: false, sha: null, content: '', base64: '' };
  }
}

export function githubPreviewDecision(remote, local) {
  if (remote?.tooLarge) return 'skipped';
  if (remote?.incomplete || remote?.error) return 'changed';
  const same = Boolean(remote?.exists) && (local?.binary ? remote.base64 === local.content : remote.content === local.content);
  return same ? 'same' : 'changed';
}

export function manuscriptRemoteText(sourcePath, files) {
  const wanted = path.resolve(sourcePath);
  const hit = (files || []).find((file) => !file.binary && file.remoteContent != null && path.resolve(file.localPath) === wanted);
  return hit ? hit.remoteContent : null;
}

export async function previewGitHubBranch(sourcePath, branch) {
  const repository = configuredRepo(sourcePath);
  if (!repository) throw new Error('Kein GitHub-Repository konfiguriert.');
  const targetBranch = String(branch || '').trim();
  if (!targetBranch) throw new Error('Kein Zielbranch gewählt.');

  const candidates = localFilesForRepo(sourcePath);
  const changedFiles = [];
  const skipped = [];
  for (const f of candidates) {
    const remote = await getRemoteFileContent(repository, f.repoPath, targetBranch);
    const decision = githubPreviewDecision(remote, f);
    if (decision === 'skipped') skipped.push(f.repoPath);
    else if (decision === 'changed') changedFiles.push(f.repoPath);
  }
  const tooLargeNote = skipped.length
    ? `Diese Dateien sind größer als 25 MB und werden nicht hochgeladen: ${skipped.join(', ')}.`
    : '';
  return {
    branch: targetBranch,
    repository,
    directory: path.basename(path.dirname(sourcePath)),
    revision: String(Date.now()),
    files: changedFiles,
    skipped,
    ahead: 0,
    warning: changedFiles.length ? tooLargeNote : '',
    note: changedFiles.length ? '' : (tooLargeNote || 'Alle verfolgten Dateien entsprechen bereits diesem Branch.'),
  };
}

export async function pushGitHubBranch(sourcePath, { branch, message }) {
  const repository = configuredRepo(sourcePath);
  if (!repository) throw new Error('Kein GitHub-Repository konfiguriert.');
  let targetBranch = String(branch || '').trim();
  if (!targetBranch) {
    const info = await githubFetch(`/repos/${repository}`);
    targetBranch = info.default_branch || 'main';
  }
  const commitMsg = String(message || 'Update manuscript').trim().slice(0, 140) || 'Update manuscript';

  const candidates = localFilesForRepo(sourcePath);
  let lastCommitSha = '';
  const skipped = [];
  for (const f of candidates) {
    const remote = await getRemoteFileContent(repository, f.repoPath, targetBranch);
    const decision = githubPreviewDecision(remote, f);
    if (decision === 'skipped') {
      skipped.push(f.repoPath);
      continue;
    }
    if (remote.incomplete || remote.error) {
      throw new Error(`„${f.repoPath}“ konnte nicht vollständig von GitHub gelesen werden.`);
    }
    if (decision === 'same') continue;
    const res = await githubFetch(
      `/repos/${repository}/contents/${f.repoPath.split('/').map(encodeURIComponent).join('/')}`,
      {
        method: 'PUT',
        body: {
          message: commitMsg,
          content: f.binary ? f.content : Buffer.from(f.content, 'utf8').toString('base64'),
          branch: targetBranch,
          ...(remote.sha ? { sha: remote.sha } : {}),
        },
      }
    );
    lastCommitSha = res.commit?.sha || lastCommitSha;
  }
  if (lastCommitSha) {
    writeGithubMeta(sourcePath, { ...readGithubMeta(sourcePath), headSha: lastCommitSha, branch: targetBranch });
  }

  return {
    ok: true,
    repository,
    branch: targetBranch,
    commit: lastCommitSha ? lastCommitSha.slice(0, 7) : 'aktuell',
    skipped,
  };
}

const githubHeadCache = new Map();

export async function githubHead(sourcePath) {
  const repository = configuredRepo(sourcePath);
  if (!repository || !getSecret('github')) {
    return { ok: true, connected: false, repository: repository || '', branch: '', sha: '' };
  }
  const cached = githubHeadCache.get(repository);
  if (cached && Date.now() - cached.at < 15000) return cached.value;
  const info = await githubFetch(`/repos/${repository}`);
  const branch = info.default_branch || 'main';
  const commit = await githubFetch(`/repos/${repository}/commits/${encodeURIComponent(branch)}`);
  const value = { ok: true, connected: true, repository, branch, sha: commit.sha || '' };
  githubHeadCache.set(repository, { at: Date.now(), value });
  return value;
}

export async function pullGitHubBranch(sourcePath) {
  const meta = readGithubMeta(sourcePath);
  if (!meta.repository) {
    return {
      ok: true,
      connected: Boolean(getSecret('github')),
      changed: false,
      skipped: true,
      message: 'Dieses Manuskript ist noch keinem eigenen GitHub-Repository zugeordnet.',
    };
  }
  const head = await githubHead(sourcePath);
  if (!head.connected) {
    return { ok: true, connected: false, changed: false, message: 'GitHub ist noch nicht verbunden oder es ist kein Repository gewählt.' };
  }
  if (head.sha && meta.headSha === head.sha) {
    return { ok: true, connected: true, changed: false, ...head };
  }
  const writes = [];
  const fetched = [];
  const baselines = [];
  const rememberBaseline = (localPath) => {
    if (baselines.some((item) => item.localPath === localPath)) return;
    baselines.push({ localPath, fingerprint: fileFingerprint(localPath) });
  };
  const consider = (localPath, remote, localComparable, binary) => {
    if (remote.error || remote.incomplete) {
      const err = new Error('GitHub-Dateien konnten nicht vollständig gelesen werden. Der lokale Stand bleibt.');
      err.incomplete = true;
      throw err;
    }
    if (!remote.exists || remote.tooLarge) return;
    const next = binary ? remote.base64 : remote.content;
    if (next === localComparable) return;
    writes.push(binary
      ? { localPath, buffer: Buffer.from(remote.base64, 'base64') }
      : { localPath, text: remote.content });
  };
  const localFiles = localFilesForRepo(sourcePath);
  for (const f of localFiles) rememberBaseline(f.localPath);
  for (const f of localFiles) {
    const remote = await getRemoteFileContent(head.repository, f.repoPath, head.branch);
    consider(f.localPath, remote, f.content, Boolean(f.binary));
    fetched.push({
      localPath: f.localPath,
      binary: Boolean(f.binary),
      remoteContent: (!f.binary && remote.exists && !remote.incomplete && !remote.error && !remote.tooLarge) ? remote.content : null,
    });
  }
  const tex = manuscriptRemoteText(sourcePath, fetched) ?? readSourceText(sourcePath);
  const baseDir = path.dirname(sourcePath);
  for (const match of tex.matchAll(/\\includepdf(?:\[[^\]]*\])?\{([^{}]+)\}/g)) {
    const pdfName = path.basename(String(match[1] || '').trim());
    if (!pdfName || pdfName.includes('..') || !pdfName.toLowerCase().endsWith('.pdf')) continue;
    const dest = path.join(baseDir, pdfName);
    rememberBaseline(dest);
    const remote = await getRemoteFileContent(head.repository, pdfName, head.branch);
    const local = fs.existsSync(dest) ? fs.readFileSync(dest).toString('base64') : '';
    consider(dest, remote, local, true);
  }
  githubHeadCache.delete(head.repository);
  if (!writes.length) {
    writeGithubMeta(sourcePath, { ...readGithubMeta(sourcePath), headSha: head.sha, branch: head.branch });
    return { ok: true, connected: true, changed: false, staged: false, token: '', ...head };
  }
  const writePaths = new Set(writes.map((item) => item.localPath));
  sweepPendingPulls();
  const token = crypto.randomBytes(16).toString('hex');
  pendingPulls.set(token, {
    sourcePath: path.resolve(sourcePath),
    writes,
    baselines: baselines.filter((item) => writePaths.has(item.localPath)),
    sha: head.sha,
    branch: head.branch,
    repository: head.repository,
    at: Date.now(),
  });
  return { ok: true, connected: true, changed: true, staged: true, token, ...head };
}

const pendingPulls = new Map();

function sweepPendingPulls() {
  const cutoff = Date.now() - 2 * 60 * 1000;
  for (const [token, entry] of pendingPulls) {
    if (entry.at < cutoff) pendingPulls.delete(token);
  }
}

export function fileFingerprint(localPath) {
  try {
    if (!fs.existsSync(localPath)) return '';
    const stat = fs.statSync(localPath);
    if (!stat.isFile()) return '';
    return `${stat.size}:${stat.mtimeMs}`;
  } catch {
    return '';
  }
}

export function stagePendingGitHubPull(sourcePath, writes, extras = {}) {
  sweepPendingPulls();
  const token = crypto.randomBytes(16).toString('hex');
  pendingPulls.set(token, {
    sourcePath: path.resolve(sourcePath),
    writes,
    baselines: extras.baselines || writes.map((item) => ({
      localPath: item.localPath,
      fingerprint: fileFingerprint(item.localPath),
    })),
    sha: extras.sha || 'sha-remote',
    branch: extras.branch || 'main',
    repository: extras.repository || 'owner/repo',
    at: Date.now(),
  });
  return token;
}

export function confirmGitHubPull(sourcePath, token) {
  sweepPendingPulls();
  const pending = pendingPulls.get(String(token || ''));
  if (!pending || pending.sourcePath !== path.resolve(sourcePath)) {
    throw new Error('Der GitHub-Stand ist abgelaufen. Bitte erneut laden.');
  }
  const skipped = [];
  let applied = 0;
  for (const item of pending.writes) {
    const base = (pending.baselines || []).find((row) => row.localPath === item.localPath);
    if (base && fileFingerprint(item.localPath) !== base.fingerprint) {
      skipped.push(path.basename(item.localPath));
      continue;
    }
    fs.mkdirSync(path.dirname(item.localPath), { recursive: true });
    if (item.buffer) fs.writeFileSync(item.localPath, item.buffer);
    else fs.writeFileSync(item.localPath, item.text, 'utf8');
    applied += 1;
  }
  writeGithubMeta(sourcePath, { ...readGithubMeta(sourcePath), headSha: pending.sha, branch: pending.branch });
  pendingPulls.delete(String(token));
  githubHeadCache.delete(pending.repository);
  const deferred = applied === 0 && skipped.length > 0;
  return {
    ok: true,
    connected: true,
    changed: applied > 0,
    deferred,
    skipped: skipped.length,
    skippedFiles: skipped,
    sha: pending.sha,
    branch: pending.branch,
    repository: pending.repository,
    message: deferred
      ? 'Lokal wurde inzwischen gespeichert. Der GitHub-Stand bleibt liegen, bis der Editor ruhig ist.'
      : skipped.length
        ? `Lokal geändert, nicht überschrieben: ${skipped.join(', ')}.`
        : undefined,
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

const CLOUD_DOC_EXTS = new Set(['.tex', '.docx', '.bib', '.zip', '.pdf', '.md', '.txt']);

export function assertSafeCloudPath(input) {
  const raw = String(input || '').replace(/\\/g, '/').trim();
  if (raw.includes('\0') || raw.includes('..')) throw new Error('Ungültiger Cloud-Pfad.');
  const parts = raw.split('/').filter(Boolean).map((part) => {
    let decoded = part;
    try { decoded = decodeURIComponent(part); } catch { decoded = part; }
    if (!decoded || decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
      throw new Error('Ungültiger Cloud-Pfad.');
    }
    return decoded;
  });
  return parts.join('/');
}

export function dropboxApiArg(value) {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

function decodeUrlPath(value) {
  try { return decodeURIComponent(String(value || '')); } catch { return String(value || ''); }
}

export function safeCloudFileName(name, fallback) {
  const base = path.basename(String(name || fallback || 'datei'));
  const cleaned = base.replace(/\s+/g, '_').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').replace(/^[._]+/, '');
  return cleaned || fallback || 'datei';
}

export function parseWebDavListing(xml) {
  const chunks = String(xml || '').split(/<(?:[a-z0-9]+:)?response[\s>]/i).slice(1);
  return chunks.map((chunk) => {
    const href = (chunk.match(/<(?:[a-z0-9]+:)?href>([^<]+)<\/(?:[a-z0-9]+:)?href>/i) || [])[1] || '';
    const folder = /<(?:[a-z0-9]+:)?collection\s*\/>/i.test(chunk);
    const modified = (chunk.match(/<(?:[a-z0-9]+:)?getlastmodified>([^<]+)/i) || [])[1] || '';
    const size = Number((chunk.match(/<(?:[a-z0-9]+:)?getcontentlength>([^<]+)/i) || [])[1] || 0);
    let name = '';
    try {
      name = decodeURIComponent(href.replace(/\/+$/, '').split('/').pop() || '');
    } catch {
      name = href.split('/').filter(Boolean).pop() || '';
    }
    return { href, name, folder, size, modified };
  }).filter((row) => row.href);
}

function cloudDocKind(name, folder) {
  if (folder) return 'ordner';
  const ext = path.extname(String(name || '')).toLowerCase();
  return CLOUD_DOC_EXTS.has(ext) ? ext.slice(1) : '';
}

function nextcloudCreds() {
  const baseUrl = String(getSecret('nextcloud_url') || '').replace(/\/+$/, '');
  const user = getSecret('nextcloud_user');
  const pass = getSecret('nextcloud_password');
  if (!baseUrl || !user || !pass) {
    throw new Error('Nextcloud ist noch nicht verbunden. Unter Verbindungen die WebDAV-URL, den Namen und ein App-Passwort speichern.');
  }
  const safe = validateServiceUrl(baseUrl, { httpsOnly: true, allowLoopback: true });
  const auth = Buffer.from(`${user}:${pass}`).toString('base64');
  return { baseUrl: String(safe).replace(/\/+$/, ''), auth };
}

async function withProviderToken(provider, run) {
  let token = await ensureFreshCloudToken(provider);
  if (!token) {
    const label = provider === 'onedrive' ? 'OneDrive' : 'Dropbox';
    throw new Error(`${label} ist noch nicht verbunden.`);
  }
  let res = await run(token);
  const refreshKey = provider === 'onedrive' ? 'onedrive_refresh_token' : 'dropbox_refresh_token';
  if (res.status === 401 && getSecret(refreshKey)) {
    token = await ensureFreshCloudToken(provider, { forceRefresh: true });
    if (!token) throw new Error(`${provider} Token konnte nicht erneuert werden.`);
    res = await run(token);
  }
  return res;
}

export async function listCloudFiles(provider, folder = '') {
  const id = String(provider || '').toLowerCase().trim();
  const rel = assertSafeCloudPath(folder);

  if (id === 'nextcloud') {
    const { baseUrl, auth } = nextcloudCreds();
    const url = rel ? `${baseUrl}/${rel.split('/').map(encodeURIComponent).join('/')}` : baseUrl;
    const res = await fetch(url, {
      method: 'PROPFIND',
      headers: {
        Authorization: `Basic ${auth}`,
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8',
      },
      body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/><d:getcontentlength/><d:getlastmodified/><d:resourcetype/></d:prop></d:propfind>',
    });
    if (res.status !== 207 && !res.ok) {
      throw new Error(`Nextcloud-Ordner nicht lesbar (HTTP ${res.status}).`);
    }
    const xml = await res.text();
    const basePath = decodeUrlPath(new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).pathname).replace(/\/+$/, '');
    const entries = parseWebDavListing(xml).map((row) => {
      let hrefPath = row.href;
      try { hrefPath = new URL(row.href, baseUrl).pathname; } catch { hrefPath = row.href; }
      const decoded = decodeUrlPath(hrefPath);
      const under = decoded.replace(/\/+$/, '');
      if (!under.startsWith(basePath)) return null;
      const child = under.slice(basePath.length).replace(/^\/+/, '');
      if (child === rel) return null;
      return {
        id: child,
        name: row.name || path.basename(child),
        path: child,
        folder: row.folder,
        size: row.size,
        modified: row.modified,
        kind: cloudDocKind(row.name, row.folder),
      };
    }).filter((row) => row && (row.folder || row.kind));
    return { ok: true, provider: id, folder: rel, entries };
  }

  if (id === 'dropbox') {
    const remote = rel ? `/${rel}` : '';
    const entries = [];
    let cursor = '';
    let truncated = false;
    for (let page = 0; page < 40 && entries.length < 200; page += 1) {
      const res = await withProviderToken('dropbox', (token) => fetch(
        cursor ? 'https://api.dropboxapi.com/2/files/list_folder/continue' : 'https://api.dropboxapi.com/2/files/list_folder',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(cursor ? { cursor } : { path: remote, recursive: false, limit: 200 }),
        },
      ));
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Dropbox-Ordner nicht lesbar (HTTP ${res.status}): ${errText.slice(0, 140)}`);
      }
      const data = await res.json();
      for (const row of data.entries || []) {
        const folder = row['.tag'] === 'folder';
        const kind = cloudDocKind(row.name, folder);
        if (!folder && !kind) continue;
        const display = String(row.path_display || row.name || '').replace(/^\/+/, '');
        entries.push({
          id: row.id || display,
          name: row.name,
          path: display,
          folder,
          size: Number(row.size) || 0,
          modified: row.server_modified || row.client_modified || '',
          kind,
        });
      }
      if (!data.has_more) { truncated = false; break; }
      cursor = data.cursor || '';
      truncated = true;
      if (!cursor) break;
    }
    return { ok: true, provider: id, folder: rel, entries, truncated };
  }

  if (id === 'onedrive') {
    const item = rel || 'root';
    let graphPath = item === 'root'
      ? 'https://graph.microsoft.com/v1.0/me/drive/root/children?$top=200'
      : `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(item)}/children?$top=200`;
    const entries = [];
    let truncated = false;
    for (let page = 0; page < 40 && entries.length < 200; page += 1) {
      const res = await withProviderToken('onedrive', (token) => fetch(graphPath, {
        headers: { Authorization: `Bearer ${token}` },
      }));
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`OneDrive-Ordner nicht lesbar (HTTP ${res.status}): ${errText.slice(0, 140)}`);
      }
      const data = await res.json();
      for (const row of data.value || []) {
        const folder = Boolean(row.folder);
        const kind = cloudDocKind(row.name, folder);
        if (!folder && !kind) continue;
        entries.push({
          id: row.id,
          name: row.name,
          path: row.id,
          folder,
          size: Number(row.size) || 0,
          modified: row.lastModifiedDateTime || '',
          kind,
        });
      }
      if (!data['@odata.nextLink']) { truncated = false; break; }
      graphPath = data['@odata.nextLink'];
      truncated = true;
    }
    return { ok: true, provider: id, folder: item === 'root' ? '' : item, entries, truncated };
  }

  throw new Error('Dateien holen geht für Nextcloud, Dropbox und OneDrive. Google Drive steht im Bereich darüber.');
}

async function downloadCloudBuffer(provider, { filePath = '', fileId = '' } = {}) {
  const id = String(provider || '').toLowerCase().trim();
  if (id === 'nextcloud') {
    const rel = assertSafeCloudPath(filePath);
    if (!rel) throw new Error('Keine Datei gewählt.');
    const { baseUrl, auth } = nextcloudCreds();
    const url = `${baseUrl}/${rel.split('/').map(encodeURIComponent).join('/')}`;
    const res = await fetch(url, { headers: { Authorization: `Basic ${auth}` } });
    if (!res.ok) throw new Error(`Nextcloud-Download fehlgeschlagen (HTTP ${res.status}).`);
    const buffer = Buffer.from(await res.arrayBuffer());
    return { name: path.basename(rel), buffer };
  }
  if (id === 'dropbox') {
    const rel = assertSafeCloudPath(filePath);
    if (!rel) throw new Error('Keine Datei gewählt.');
    const res = await withProviderToken('dropbox', (token) => fetch('https://content.dropboxapi.com/2/files/download', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Dropbox-API-Arg': dropboxApiArg({ path: `/${rel}` }),
      },
    }));
    if (!res.ok) throw new Error(`Dropbox-Download fehlgeschlagen (HTTP ${res.status}).`);
    const arg = res.headers.get('dropbox-api-result');
    let name = path.basename(rel);
    try { name = JSON.parse(arg || '{}').name || name; } catch {}
    return { name, buffer: Buffer.from(await res.arrayBuffer()) };
  }
  if (id === 'onedrive') {
    const itemId = String(fileId || filePath || '').trim();
    if (!/^[A-Za-z0-9!._~=-]{4,400}$/.test(itemId)) throw new Error('Ungültige OneDrive-Datei.');
    const res = await withProviderToken('onedrive', (token) => fetch(`https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(itemId)}/content`, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: 'follow',
    }));
    if (!res.ok) throw new Error(`OneDrive-Download fehlgeschlagen (HTTP ${res.status}).`);
    const buffer = Buffer.from(await res.arrayBuffer());
    const hint = decodeURIComponent(String(res.url || '').split('/').pop() || '') || 'dokument';
    return { name: hint.includes('.') ? hint : `${itemId}.bin`, buffer };
  }
  throw new Error(`Unbekannter Cloud-Anbieter: ${provider}`);
}

function filesForImport(name, buffer) {
  if (buffer.length > 25 * 1024 * 1024) throw new Error('Die Datei ist größer als 25 MB.');
  const ext = path.extname(name).toLowerCase();
  const base64 = buffer.toString('base64');
  if (ext === '.pdf') {
    let pdfName = safeCloudFileName(name, 'original.pdf');
    if (!pdfName.toLowerCase().endsWith('.pdf')) pdfName += '.pdf';
    const tex = [
      '\\documentclass[a4paper]{article}',
      '\\usepackage{pdfpages}',
      '\\begin{document}',
      `\\includepdf[pages=-]{${pdfName}}`,
      '\\end{document}',
      '',
    ].join('\n');
    return { title: path.basename(name, ext), files: [{ name: 'main.tex', text: tex }, { name: pdfName, base64 }] };
  }
  if (ext === '.bib') {
    let bibName = safeCloudFileName(name, 'references.bib');
    if (!bibName.toLowerCase().endsWith('.bib')) bibName += '.bib';
    const tex = [
      '\\documentclass[a4paper]{article}',
      '\\usepackage{biblatex}',
      `\\addbibresource{${bibName}}`,
      '\\begin{document}',
      '\\nocite{*}',
      '\\printbibliography',
      '\\end{document}',
      '',
    ].join('\n');
    return { title: path.basename(bibName, '.bib'), files: [{ name: 'main.tex', text: tex }, { name: bibName, base64 }] };
  }
  if (ext === '.md' || ext === '.txt') {
    const body = buffer.toString('utf8').replace(/\\/g, '\\textbackslash{}').replace(/([%&#_$])/g, '\\$1');
    const tex = ['\\documentclass[a4paper]{article}', '\\begin{document}', body, '\\end{document}', ''].join('\n');
    return { title: path.basename(name, ext), files: [{ name: 'main.tex', text: tex }] };
  }
  if (!CLOUD_DOC_EXTS.has(ext)) throw new Error(`„${name}“ kann nicht als Manuskript geöffnet werden.`);
  return { title: path.basename(name, ext), files: [{ name: path.basename(name), base64 }] };
}

export async function importCloudDocument(provider, { filePath = '', fileId = '', name = '', syncGithub = false, branch = '', message = '' } = {}) {
  const downloaded = await downloadCloudBuffer(provider, { filePath, fileId });
  const displayName = path.basename(name || downloaded.name);
  const bundle = filesForImport(displayName.includes('.') ? displayName : downloaded.name, downloaded.buffer);
  const uploaded = await uploadProjectBundle({ name: bundle.title, files: bundle.files });
  const result = {
    ok: true,
    provider,
    project: uploaded.project,
    name: uploaded.name,
    path: uploaded.path,
    github: { synced: false },
  };
  if (!syncGithub) {
    result.message = `„${uploaded.name}“ aus ${provider} geöffnet.`;
    return result;
  }
  const sourcePath = path.resolve(ROOT, uploaded.path);
  const repository = configuredRepo(sourcePath);
  if (!repository || !getSecret('github')) {
    result.message = `„${uploaded.name}“ geöffnet. GitHub ist noch nicht verbunden oder es ist kein Repository gewählt.`;
    return result;
  }
  const pushed = await pushGitHubBranch(sourcePath, {
    branch: String(branch || '').trim(),
    message: String(message || `Import aus ${provider}: ${uploaded.name}`).slice(0, 140),
  });
  result.github = { synced: true, ...pushed };
  result.message = `„${uploaded.name}“ geöffnet und nach GitHub (${pushed.repository}@${pushed.branch}) synchronisiert.`;
  return result;
}

