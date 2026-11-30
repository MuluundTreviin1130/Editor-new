import fs from 'node:fs';
import path from 'node:path';
import { getSecret, saveSecret } from './services.js';
import { findBibPath, projectDir, readSourceText } from './projects.js';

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
  const raw = String(meta.repository || process.env.GITHUB_REPO || '').trim();
  if (!raw || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw)) return '';
  return raw;
}

async function githubFetch(apiPath, { method = 'GET', body, token } = {}) {
  const pat = token || getSecret('github');
  if (!pat) throw new Error('Kein GitHub-Token (GITHUB_TOKEN oder PAT) verbunden.');
  const url = apiPath.startsWith('https://') ? apiPath : `https://api.github.com${apiPath}`;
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
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `GitHub API Fehler (HTTP ${res.status}).`);
  }
  return data;
}

export async function getGitHubStatus(sourcePath) {
  const pat = getSecret('github');
  const repository = configuredRepo(sourcePath);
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
    const user = await githubFetch('/user', { token: pat });
    return {
      logged_in: true,
      connected: true,
      account: user.login || '',
      login: user.login || '',
      user: user.login || '',
      repository,
      message: repository ? `Verbunden als ${user.login} (${repository})` : `Verbunden als ${user.login}`,
    };
  } catch (error) {
    return {
      logged_in: false,
      connected: false,
      account: '',
      login: '',
      user: '',
      repository,
      message: error.message,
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
