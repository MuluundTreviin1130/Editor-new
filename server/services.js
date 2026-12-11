import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, projectKey, projectMetaDir } from './projects.js';
import { allowsInsecureLocalAccess, assertSafeOutboundUrl, serviceUrlOptions, validateServiceUrl } from './security.js';

const PEOPLE_FILE = path.join(ROOT, 'manuscript_people.json');

const KEY_MAP = {
  gemini: 'GEMINI_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  openrouter_model: 'MANUSCRIPT_OPENROUTER_MODEL',
  openai: 'OPENAI_API_KEY',
  openai_model: 'MANUSCRIPT_OPENAI_MODEL',
  openai_reasoning_effort: 'MANUSCRIPT_OPENAI_REASONING_EFFORT',
  openai_verbosity: 'MANUSCRIPT_OPENAI_VERBOSITY',
  openai_max_tokens: 'MANUSCRIPT_OPENAI_MAX_TOKENS',
  openai_temperature: 'MANUSCRIPT_OPENAI_TEMPERATURE',
  anthropic: 'ANTHROPIC_API_KEY',
  claude: 'ANTHROPIC_API_KEY',
  xai: 'XAI_API_KEY',
  grok: 'XAI_API_KEY',
  groq: 'GROQ_API_KEY',
  perplexity: 'PERPLEXITY_API_KEY',
  mistral: 'MISTRAL_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  qwen: 'QWEN_API_KEY',
  cohere: 'COHERE_API_KEY',
  copilot: 'GITHUB_COPILOT_TOKEN',
  cursor: 'CURSOR_API_KEY',
  scopus: 'SCOPUS_API_KEY',
  elsevier_insttoken: 'ELSEVIER_INSTTOKEN',
  openalex: 'OPENALEX_API_KEY',
  springer: 'SPRINGER_API_KEY',
  ieee: 'IEEE_API_KEY',
  slack: 'SLACK_WEBHOOK_URL',
  webhook: 'TEAM_WEBHOOK_URL',
  todoist: 'TODOIST_API_TOKEN',
  notion: 'NOTION_API_KEY',
  notion_client_id: 'NOTION_CLIENT_ID',
  notion_client_secret: 'NOTION_CLIENT_SECRET',
  orcid: 'ORCID_ACCESS_TOKEN',
  orcid_id: 'ORCID_ID',
  orcid_client_id: 'ORCID_CLIENT_ID',
  orcid_client_secret: 'ORCID_CLIENT_SECRET',
  github: 'GITHUB_TOKEN',
  github_client_id: 'GITHUB_CLIENT_ID',
  github_client_secret: 'GITHUB_CLIENT_SECRET',
  todoist_client_id: 'TODOIST_CLIENT_ID',
  todoist_client_secret: 'TODOIST_CLIENT_SECRET',
  slack_client_id: 'SLACK_CLIENT_ID',
  slack_client_secret: 'SLACK_CLIENT_SECRET',
  dropbox: 'DROPBOX_ACCESS_TOKEN',
  dropbox_refresh_token: 'DROPBOX_REFRESH_TOKEN',
  dropbox_expires_at: 'DROPBOX_EXPIRES_AT',
  dropbox_client_id: 'DROPBOX_CLIENT_ID',
  dropbox_client_secret: 'DROPBOX_CLIENT_SECRET',
  onedrive: 'ONEDRIVE_ACCESS_TOKEN',
  onedrive_refresh_token: 'ONEDRIVE_REFRESH_TOKEN',
  onedrive_expires_at: 'ONEDRIVE_EXPIRES_AT',
  onedrive_client_id: 'ONEDRIVE_CLIENT_ID',
  onedrive_client_secret: 'ONEDRIVE_CLIENT_SECRET',
  nextcloud_url: 'NEXTCLOUD_WEBDAV_URL',
  nextcloud_user: 'NEXTCLOUD_USERNAME',
  nextcloud_password: 'NEXTCLOUD_APP_PASSWORD',
  zotero_key: 'ZOTERO_API_KEY',
  zotero_user: 'ZOTERO_USER_ID',
  mendeley_token: 'MENDELEY_ACCESS_TOKEN',
  mendeley_client_id: 'MENDELEY_CLIENT_ID',
  mendeley_client_secret: 'MENDELEY_CLIENT_SECRET',
  ollama_host: 'OLLAMA_HOST',
  ollama_model: 'MANUSCRIPT_OLLAMA_MODEL',
  llm_base_url: 'LLM_BASE_URL',
  llm_api_key: 'LLM_API_KEY',
  llm_model: 'LLM_MODEL',
  libretranslate_url: 'LIBRETRANSLATE_URL',
  libretranslate_key: 'LIBRETRANSLATE_API_KEY',
  languagetool_url: 'MANUSCRIPT_LANGUAGETOOL',
  turnitin_url: 'TURNITIN_TENANT_URL',
  turnitin_key: 'TURNITIN_API_KEY',
  turnitin_integration_name: 'TURNITIN_INTEGRATION_NAME',
  idealens_lora_url: 'IDEALENS_LORA_URL',
  idealens_lora_key: 'IDEALENS_LORA_KEY',
  zenodo_token: 'ZENODO_ACCESS_TOKEN',
  zenodo_sandbox: 'ZENODO_SANDBOX',
  zenodo_client_id: 'ZENODO_CLIENT_ID',
  zenodo_client_secret: 'ZENODO_CLIENT_SECRET',
  // Open-Source Self-Hosted Research Stack
  docling_url: 'DOCLING_URL',
  docling_token: 'DOCLING_API_KEY',
  grobid_url: 'GROBID_URL',
  crawl4ai_url: 'CRAWL4AI_URL',
  crawl4ai_token: 'CRAWL4AI_API_TOKEN',
  searxng_url: 'SEARXNG_URL',
  perplexica_url: 'PERPLEXICA_URL',
  qdrant_url: 'QDRANT_URL',
  qdrant_key: 'QDRANT_API_KEY',
  // Optional Free / Cloud Research APIs
  semanticscholar_key: 'SEMANTIC_SCHOLAR_API_KEY',
  core_key: 'CORE_API_KEY',
  unpaywall_email: 'UNPAYWALL_EMAIL',
  firecrawl_key: 'FIRECRAWL_API_KEY',
  exa_key: 'EXA_API_KEY',
  parallel_key: 'PARALLEL_API_KEY',
  tavily_key: 'TAVILY_API_KEY',
};

const SECRET_ALIASES = {
  ollama_model: ['MANUSCRIPT_OLLAMA_MODEL', 'OLLAMA_MODEL'],
  ollama_host: ['OLLAMA_HOST', 'OLLAMA_URL'],
};

const URL_PROVIDERS = {
  slack: { slackOnly: true, allowLoopback: false },
  webhook: { httpsOnly: true, allowLoopback: false },
  ollama_host: { allowLoopback: true },
  llm_base_url: { allowLoopback: true },
  idealens_lora_url: { allowLoopback: true },
  libretranslate_url: { allowLoopback: true },
  languagetool_url: { allowLoopback: true },
  nextcloud_url: { httpsOnly: true, allowLoopback: true },
  turnitin_url: { httpsOnly: true, allowLoopback: false, turnitinOnly: true },
  docling_url: { allowLoopback: true },
  grobid_url: { allowLoopback: true },
  crawl4ai_url: { allowLoopback: true },
  searxng_url: { allowLoopback: true },
  perplexica_url: { allowLoopback: true },
  qdrant_url: { allowLoopback: true },
};

function resolveUrlProviderOpts(key) {
  const base = URL_PROVIDERS[key] || {};
  // Stored endpoints must not target private networks unless local insecure mode is on.
  return serviceUrlOptions(base);
}

export function loadDotEnv(envPath = path.join(ROOT, '.env'), { override = false } = {}) {
  const loaded = {};
  if (!envPath || !fs.existsSync(envPath)) return loaded;
  let raw = '';
  try {
    raw = fs.readFileSync(envPath, 'utf8');
  } catch {
    return loaded;
  }
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const cleaned = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eq = cleaned.indexOf('=');
    if (eq <= 0) continue;
    const key = cleaned.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = cleaned.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\"/g, '"');
      }
    } else {
      const hashIdx = value.search(/\s+#/);
      if (hashIdx >= 0) value = value.slice(0, hashIdx).trim();
    }
    loaded[key] = value;
    if (override || process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
  return loaded;
}

loadDotEnv();

// Server-side encrypted persistence for runtime-configured keys (AES-256-GCM, 0600, outside projects)
const runtimeKeys = new Map();
let lastStoreFile = '';
let lastStoreMtimeMs = -1;

export function getSecretsStoreFile() {
  const override = String(process.env.MANUSCRIPT_SECRETS_FILE || '').trim();
  return override ? path.resolve(override) : path.join(ROOT, '.manuscript-secrets.enc');
}

function getOrCreateLocalSecretKey() {
  const keyPath = path.join(ROOT, '.manuscript-secret-key');
  try {
    if (fs.existsSync(keyPath)) {
      const existing = String(fs.readFileSync(keyPath, 'utf8') || '').trim();
      if (existing.length >= 24) return existing;
    }
  } catch {
    // fall through and recreate
  }
  const key = crypto.randomBytes(32).toString('base64url');
  try {
    fs.writeFileSync(keyPath, `${key}\n`, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // If the key file cannot be written, still use the ephemeral key for this process.
  }
  return key;
}

function getSecretStoreSeeds() {
  const seeds = [];
  const add = (s) => {
    const clean = String(s || '').trim();
    if (clean && !seeds.includes(clean)) seeds.push(clean);
  };
  // Primary: explicit env, then a random 0600 key file (not path-derived).
  if (process.env.MANUSCRIPT_SECRET_KEY) {
    add(process.env.MANUSCRIPT_SECRET_KEY);
  }
  add(getOrCreateLocalSecretKey());
  // Legacy fallback seeds so previously encrypted vaults decrypt cleanly on upgrade
  add(`manuskript-editor-vault-v2:${path.resolve(ROOT)}`);
  if (process.env.GEMINI_API_KEY) {
    add(process.env.GEMINI_API_KEY);
  }
  add(`${os.hostname()}:${os.userInfo?.().username || 'user'}:${ROOT}`);
  return seeds;
}

function deriveSecretStoreKey(salt, seed = getSecretStoreSeeds()[0]) {
  return crypto.scryptSync(String(seed), salt, 32);
}

function decryptSecretPayload(raw) {
  if (!raw?.salt || !raw?.iv || !raw?.tag || !raw?.data) return null;
  const salt = Buffer.from(raw.salt, 'base64');
  const iv = Buffer.from(raw.iv, 'base64');
  const tag = Buffer.from(raw.tag, 'base64');
  const data = Buffer.from(raw.data, 'base64');
  const seeds = getSecretStoreSeeds();
  for (let i = 0; i < seeds.length; i++) {
    try {
      const key = deriveSecretStoreKey(salt, seeds[i]);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
      const obj = JSON.parse(plain);
      if (obj && typeof obj === 'object') {
        return { obj, usedLegacySeed: i > 0 };
      }
    } catch {
      // try next fallback seed
    }
  }
  return null;
}

function readDiskSecretsObject(filePath = getSecretsStoreFile()) {
  try {
    if (!fs.existsSync(filePath)) return { obj: null, mtimeMs: -1, usedLegacySeed: false };
    const stat = fs.statSync(filePath);
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const decoded = decryptSecretPayload(raw);
    return {
      obj: decoded?.obj || null,
      mtimeMs: Number(stat.mtimeMs || 0),
      usedLegacySeed: Boolean(decoded?.usedLegacySeed),
    };
  } catch {
    return { obj: null, mtimeMs: -1, usedLegacySeed: false };
  }
}

function loadEncryptedSecrets({ replace = false } = {}) {
  const filePath = getSecretsStoreFile();
  const { obj, mtimeMs, usedLegacySeed } = readDiskSecretsObject(filePath);
  lastStoreFile = filePath;
  lastStoreMtimeMs = mtimeMs;
  if (replace) runtimeKeys.clear();
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string' && v.trim()) runtimeKeys.set(k, v.trim());
    }
    // Transparently re-encrypt legacy vaults using the stable primary seed
    if (usedLegacySeed) {
      persistEncryptedSecrets();
    }
  }
}

function syncSecretsFromDiskIfChanged() {
  const filePath = getSecretsStoreFile();
  if (filePath !== lastStoreFile) {
    loadEncryptedSecrets({ replace: true });
    return;
  }
  try {
    if (!fs.existsSync(filePath)) {
      if (lastStoreMtimeMs >= 0) {
        runtimeKeys.clear();
        lastStoreMtimeMs = -1;
      }
      return;
    }
    const stat = fs.statSync(filePath);
    const mtimeMs = Number(stat.mtimeMs || 0);
    if (mtimeMs !== lastStoreMtimeMs) {
      loadEncryptedSecrets({ replace: true });
    }
  } catch {
    // ignore transient fs errors
  }
}

function persistEncryptedSecrets(deletedEnvNames = []) {
  try {
    const filePath = getSecretsStoreFile();
    const deletedSet = new Set(deletedEnvNames);
    const merged = {};
    // Merge with latest on-disk secrets so concurrent saves never wipe unrelated keys
    const { obj: onDisk } = readDiskSecretsObject(filePath);
    if (onDisk && typeof onDisk === 'object') {
      for (const [k, v] of Object.entries(onDisk)) {
        if (!deletedSet.has(k) && typeof v === 'string' && v.trim()) {
          merged[k] = v.trim();
        }
      }
    }
    for (const [k, v] of runtimeKeys.entries()) {
      if (!deletedSet.has(k) && typeof v === 'string' && v.trim()) {
        merged[k] = v.trim();
      }
    }
    for (const k of deletedSet) {
      delete merged[k];
    }
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const key = deriveSecretStoreKey(salt);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(JSON.stringify(merged), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const payload = JSON.stringify({
      v: 2,
      alg: 'aes-256-gcm',
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      data: enc.toString('base64'),
    });
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpFile = `${filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpFile, payload, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpFile, filePath);
    try {
      fs.chmodSync(filePath, 0o600);
    } catch {
      // ignore chmod on unsupported fs
    }
    try {
      lastStoreFile = filePath;
      lastStoreMtimeMs = Number(fs.statSync(filePath).mtimeMs || 0);
    } catch {
      // ignore stat failure
    }
  } catch {
    // ignore read-only fs errors
  }
}

loadEncryptedSecrets({ replace: true });

export function reloadEncryptedSecretsForTest() {
  loadEncryptedSecrets({ replace: true });
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

export function getSecret(name) {
  syncSecretsFromDiskIfChanged();
  const key = String(name || '').toLowerCase();
  const candidates = SECRET_ALIASES[key] || [KEY_MAP[key] || String(name || '')];
  for (const envName of candidates) {
    if (runtimeKeys.has(envName)) {
      const val = String(runtimeKeys.get(envName) || '').trim();
      if (val) return val;
    }
  }
  for (const envName of candidates) {
    const val = String(process.env[envName] || '').trim();
    if (val) return val;
  }
  return '';
}

export function saveSecret(provider, value) {
  syncSecretsFromDiskIfChanged();
  const key = String(provider || '').toLowerCase();
  const envName = KEY_MAP[key];
  if (!envName) throw new Error('Unbekannter Anbieter.');
  let clean = String(value || '').trim();
  if (
    (clean.startsWith('"') && clean.endsWith('"') && clean.length >= 2) ||
    (clean.startsWith("'") && clean.endsWith("'") && clean.length >= 2)
  ) {
    clean = clean.slice(1, -1).trim();
  }
  if (!URL_PROVIDERS[key] && /^bearer\s+/i.test(clean)) {
    clean = clean.replace(/^bearer\s+/i, '').trim();
  }
  if (key === 'openai' && clean) {
    if (/^key_[A-Za-z0-9_-]+$/i.test(clean)) {
      throw new Error(
        'Das ist eine OpenAI Tracking-ID („key_...“), nicht der API-Schlüssel. Der echte OpenAI Secret Key beginnt mit „sk-...“ bzw. „sk-proj-...“ und wird bei OpenAI unter „Create new secret key“ einmalig angezeigt.'
      );
    }
    if (/^sk-\.\.\./i.test(clean) || clean.includes('...')) {
      throw new Error(
        'Das ist nur die gekürzte Vorschau („sk-...XXXX“). Bitte den vollständigen OpenAI Secret Key einfügen oder bei OpenAI einen neuen erstellen.'
      );
    }
  }
  if (clean && URL_PROVIDERS[key]) {
    clean = validateServiceUrl(clean, resolveUrlProviderOpts(key));
  }
  const deleted = [];
  if (clean) {
    runtimeKeys.set(envName, clean);
  } else {
    runtimeKeys.delete(envName);
    deleted.push(envName);
  }
  persistEncryptedSecrets(deleted);
  return { ok: true, provider: key, configured: Boolean(clean) };
}

export function listPeople(query = '') {
  const q = String(query || '').trim().toLowerCase();
  const rows = readJson(PEOPLE_FILE, []);
  const list = Array.isArray(rows) ? rows : [];
  if (!q) return list;
  return list.filter((p) =>
    `${p.name || ''} ${p.email || ''} ${p.org || ''} ${p.city || ''}`.toLowerCase().includes(q)
  );
}

export function savePeople(incoming = []) {
  const existing = listPeople('');
  const byName = new Map(existing.map((p) => [String(p.name || '').toLowerCase(), p]));
  for (const person of Array.isArray(incoming) ? incoming : []) {
    const name = String(person?.name || '').trim();
    if (!name) continue;
    byName.set(name.toLowerCase(), {
      name,
      email: String(person.email || '').trim(),
      orcid: String(person.orcid || '').trim(),
      org: String(person.org || '').trim(),
      dept: String(person.dept || '').trim(),
      city: String(person.city || '').trim(),
      country: String(person.country || '').trim(),
    });
  }
  const merged = [...byName.values()];
  try {
    fs.writeFileSync(PEOPLE_FILE, JSON.stringify(merged, null, 2), 'utf8');
  } catch {
    // ignore read-only error
  }
  return merged;
}

// ---------------- File-backed Team Invitations ----------------

function teamFile(sourcePath) {
  return path.join(projectMetaDir(sourcePath), 'team.json');
}

export function listTeam(sourcePath) {
  const rows = readJson(teamFile(sourcePath), []);
  return Array.isArray(rows) ? rows : [];
}

export function addTeamInvite(sourcePath, { email = '', note = '', role = 'write' }) {
  const allowedRoles = new Set(['read', 'comment', 'write', 'full']);
  const safeRole = allowedRoles.has(role) ? role : 'write';
  const cleanEmail = String(email || '').trim().slice(0, 120);
  const people = listTeam(sourcePath);
  const token = crypto.randomBytes(12).toString('hex');
  const entry = {
    email: cleanEmail || 'Einladungslink',
    name: '',
    role: safeRole,
    note: String(note || '').trim().slice(0, 800),
    token,
    createdAt: new Date().toISOString(),
  };
  people.push(entry);
  writeJson(teamFile(sourcePath), people);
  return {
    ok: true,
    people,
    members: people,
    key: projectKey(sourcePath),
    token,
  };
}

export function setTeamMemberName(sourcePath, { token, name }) {
  const cleanName = String(name || '').trim().slice(0, 80);
  const people = listTeam(sourcePath);
  const member = people.find((p) => p.token === token);
  if (member && cleanName) {
    member.name = cleanName;
    writeJson(teamFile(sourcePath), people);
  }
  return { ok: true, name: cleanName, people };
}

// ---------------- Academic Lookups (OpenAlex, ROR, ORCID, Crossref, Scopus, OpenThesaurus/Datamuse) ----------------

async function fetchJson(url, options = {}, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'ManuskriptEditor/1.0',
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function searchJournals(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  try {
    const data = await fetchJson(
      `https://api.openalex.org/sources?search=${encodeURIComponent(q)}&per-page=8`
    );
    return (data.results || []).map((s) => ({
      title: s.display_name || '',
      publisher: s.host_organization_name || '',
      issn: (s.issn || [])[0] || '',
    }));
  } catch {
    return [];
  }
}

export async function searchInstitutions(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  try {
    const data = await fetchJson(
      `https://api.ror.org/v2/organizations?query=${encodeURIComponent(q)}`
    );
    return (data.items || []).slice(0, 8).map((item) => {
      const nameObj = (item.names || []).find((n) => n.types?.includes('ror_display')) || item.names?.[0];
      const loc = item.locations?.[0]?.geonames_details || {};
      return {
        name: nameObj?.value || '',
        city: loc.name || '',
        country: loc.country_name || '',
        website: (item.links || []).find(link => link.type === 'website' && /^https:\/\//.test(link.value))?.value || '',
        dept: '',
      };
    });
  } catch {
    return [];
  }
}

export async function searchOrcid(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  try {
    const data = await fetchJson(
      `https://pub.orcid.org/v3.0/expanded-search/?q=${encodeURIComponent(q)}&rows=8`
    );
    return (data['expanded-result'] || []).map((row) => ({
      name: [row['given-names'], row['family-names']].filter(Boolean).join(' '),
      orcid: row['orcid-id'] || '',
      email: (row.email || [])[0] || '',
      places: row['institution-name'] || [],
    }));
  } catch {
    return [];
  }
}

function extractContextWord(str, fromEnd = false) {
  const words = String(str || '').match(/[A-Za-zÄÖÜäöüß'-]+/g) || [];
  if (!words.length) return '';
  return (fromEnd ? words[words.length - 1] : words[0]).toLowerCase();
}

function matchCasing(sourceWord, candidate) {
  if (!sourceWord || !candidate) return candidate;
  if (sourceWord === sourceWord.toUpperCase() && sourceWord.length > 1) return candidate.toUpperCase();
  if (/^[A-ZÄÖÜ]/.test(sourceWord)) return candidate.charAt(0).toUpperCase() + candidate.slice(1);
  return candidate;
}

// Inflect & validate synonyms against immediate sentence context so case/tense/article errors are prevented.
export function adaptSynonymToGrammar(candidate, sourceWord, lang = 'en', context = {}) {
  let cand = String(candidate || '').trim();
  const src = String(sourceWord || '').trim();
  if (!cand || !src) return '';
  const prevWord = extractContextWord(context.before, true);
  const lowSrc = src.toLowerCase();
  const lowCand = cand.toLowerCase();

  if (lang === 'de') {
    const srcCap = /^[A-ZÄÖÜ]/.test(src);
    const candCap = /^[A-ZÄÖÜ]/.test(cand);
    const atSentenceStart = !context.before || /[.!?:]\s*$/.test(String(context.before).trim());

    // Prevent mixing nouns with non-nouns mid-sentence
    if (!atSentenceStart && srcCap !== candCap) return '';

    // German adjective / participle declension matching (-en, -er, -es, -em, -e)
    if (!srcCap) {
      const adjEnd = /(em|en|er|es|e)$/.exec(lowSrc);
      const nextWordRaw = String(context.after || '').trim().match(/^[A-Za-zÄÖÜäöüß-]+/)?.[0] || '';
      const beforeNoun = /^[A-ZÄÖÜ]/.test(nextWordRaw);
      const afterDetOrPrep = /^(?:ein|eine|einen|einem|einer|eines|der|die|das|den|dem|des|diesen|diesem|dieser|dieses|keinen|keinem|keiner|vielen|mehreren|allen|seinen|ihren|unseren|mit|von|bei|aus|nach|zu|für|über|unter|durch|ohne|sehr|besonders|extrem|stark|deutlich)$/.test(prevWord);
      const verbPast = !beforeNoun && !afterDetOrPrep ? /te(n|st|t)?$/.exec(lowSrc) : null;
      const isAttributiveAdj = Boolean(adjEnd && (adjEnd[1] !== 'en' || beforeNoun || afterDetOrPrep));
      if (isAttributiveAdj && !verbPast) {
        const suffix = adjEnd[1];
        if (!lowCand.endsWith(suffix)) {
          // Only inflect uninflected base adjective lemmas (not verbs ending in -en)
          if (!/(?:en|ern|eln)$/.test(lowCand) && lowCand.length >= 3) {
            cand = lowCand.endsWith('e') ? cand + suffix.slice(1) : cand + suffix;
          } else if (suffix === 'e' || suffix === 'er' || suffix === 'es' || suffix === 'em') {
            // Candidate ends in -en while source is -e/-er/-es/-em (mismatch, likely infinitive or wrong case)
            return '';
          }
        }
      } else if (/t$/.test(lowSrc) && /(?:en)$/.test(lowCand) && lowCand.length >= 5) {
        // 3rd person singular / past participle heuristic: e.g. "zeigt" -> "belegen" -> "belegt"
        const stem = cand.slice(0, -2);
        cand = /[dt]$/.test(stem) ? `${stem}et` : `${stem}t`;
      } else if (verbPast && /en$/.test(lowCand) && lowCand.length >= 5) {
        const stem = cand.slice(0, -2);
        cand = `${stem}${verbPast[0]}`;
      }
    } else {
      // German noun case / plural agreement checks (avoid obvious Kasus/Genus clashes)
      const isGenSg = /^(?:des|eines|dieses|jenes|welches|meines|seines|ihres|unseres)$/.test(prevWord);
      const isDatPl = /^(?:den|diesen|allen|vielen|einigen|mehreren|beiden)$/.test(prevWord) && /n$/.test(lowSrc);
      const isFemArt = /^(?:die|eine|einer|dieser|jener|welcher|ihrer|seiner)$/.test(prevWord) && !isGenSg;
      const isMascArt = /^(?:der|ein|einen|diesen)$/.test(prevWord);
      const isNeutArt = /^(?:das|einem|dem|des)$/.test(prevWord);
      const candClearlyFem = /(?:ung|heit|keit|schaft|tion|sion|tät|ik|enz|anz|ie|e)$/.test(lowCand);
      const srcClearlyFem = /(?:ung|heit|keit|schaft|tion|sion|tät|ik|enz|anz)$/.test(lowSrc);
      const candClearlyMascNeut = /(?:ismus|ling|ner|ment|tum|stieg|gang|fall|bau|wert|grad|teil|punkt|raum|druck)$/.test(lowCand);
      if (isNeutArt && !srcClearlyFem && candClearlyFem && prevWord === 'das') return '';
      if (isMascArt && prevWord === 'einen' && /(?:ung|heit|keit|schaft|tion|sion|tät|ik|enz|anz)$/.test(lowCand)) return '';
      if (isFemArt && srcClearlyFem && candClearlyMascNeut) return '';
      if (isGenSg && /(?:s|es)$/.test(lowSrc) && !/(?:s|es|x|z|ß)$/.test(lowCand) && !candClearlyFem) {
        cand = /[dt]$/.test(lowCand) ? `${cand}es` : `${cand}s`;
      } else if (isDatPl && !/n$/.test(lowCand) && /e$/.test(lowCand)) {
        cand = `${cand}n`;
      }
    }
    return matchCasing(src, cand);
  }

  // English grammatical inflection & article agreement
  if (prevWord === 'a' && /^[aeiou]/i.test(lowCand) && !/^(?:uni|use|eu|one)/i.test(lowCand)) {
    return '';
  }
  if (prevWord === 'an' && !/^[aeiouh]/i.test(lowCand)) {
    return '';
  }

  if (/ing$/i.test(lowSrc) && !/ing$/i.test(lowCand) && lowCand.length >= 3) {
    if (/ie$/i.test(lowCand)) cand = `${cand.slice(0, -2)}ying`;
    else if (/e$/i.test(lowCand) && !/ee$/i.test(lowCand)) cand = `${cand.slice(0, -1)}ing`;
    else cand = `${cand}ing`;
  } else if (/ed$/i.test(lowSrc) && !/ed$/i.test(lowCand) && !/(?:ly|ion|ment|ness|ity|al|ic|ous|ive)$/i.test(lowCand) && lowCand.length >= 3) {
    if (/e$/i.test(lowCand)) cand = `${cand}d`;
    else if (/[^aeiou]y$/i.test(lowCand)) cand = `${cand.slice(0, -1)}ied`;
    else cand = `${cand}ed`;
  } else if (/(?:es|s)$/i.test(lowSrc) && !/(?:ss|us|is|ous|ics)$/i.test(lowSrc) && !/s$/i.test(lowCand) && !/(?:ly|al|ic|ive|ous|ed|ing)$/i.test(lowCand) && lowCand.length >= 3) {
    if (/(?:s|x|z|ch|sh)$/i.test(lowCand)) cand = `${cand}es`;
    else if (/[^aeiou]y$/i.test(lowCand)) cand = `${cand.slice(0, -1)}ies`;
    else cand = `${cand}s`;
  } else if (/ly$/i.test(lowSrc) && !/ly$/i.test(lowCand)) {
    return '';
  }

  return matchCasing(src, cand);
}

export async function searchSynonymsRemote(word, lang = 'en', context = {}) {
  const q = String(word || '').trim();
  if (!q) return [];
  const lowerQ = q.toLowerCase();
  try {
    if (lang === 'de') {
      const fetchOt = async (term) =>
        fetchJson(`https://www.openthesaurus.de/synonyme/search?q=${encodeURIComponent(term)}&format=application/json`).catch(() => ({ synsets: [] }));
      let data = await fetchOt(q);
      if (!data?.synsets?.length && q.length >= 5) {
        const lemmaGuesses = [];
        const mAdj = /^([A-Za-zÄÖÜäöüß-]{3,}?)(em|en|er|es|e)$/.exec(q);
        if (mAdj) lemmaGuesses.push(mAdj[1]);
        if (/te(n|st|t)?$/.test(q)) lemmaGuesses.push(q.replace(/te(n|st|t)?$/, 'en'));
        else if (/et$/.test(q)) lemmaGuesses.push(q.replace(/et$/, 'en'));
        else if (/t$/.test(q)) lemmaGuesses.push(q.replace(/t$/, 'en'));
        if (/^[A-ZÄÖÜ]/.test(q) && /(?:en|es|n|s)$/.test(q)) {
          lemmaGuesses.push(q.replace(/(?:en|es|n|s)$/, ''));
        }
        for (const guess of [...new Set(lemmaGuesses)].filter((g) => g.length >= 3 && g !== q)) {
          const alt = await fetchOt(guess);
          if (alt?.synsets?.length) {
            data = alt;
            break;
          }
        }
      }
      const seen = new Set([lowerQ]);
      const words = [];
      for (const set of data.synsets || []) {
        for (const term of set.terms || []) {
          const raw = String(term.term || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
          if (!raw || raw.includes(' ')) continue;
          const adapted = adaptSynonymToGrammar(raw, q, 'de', context);
          if (!adapted) continue;
          const low = adapted.toLowerCase();
          if (seen.has(low)) continue;
          seen.add(low);
          words.push({
            word: adapted,
            meaning: 'OpenThesaurus (grammatikalisch angepasst)',
            source: 'openthesaurus',
          });
        }
      }
      return words.slice(0, 12);
    }

    const lc = extractContextWord(context.before, true);
    const rc = extractContextWord(context.after, false);
    const params = new URLSearchParams({ ml: q, md: 'p', max: '16' });
    if (lc) params.set('lc', lc);
    if (rc) params.set('rc', rc);

    const [ctxList, strictList] = await Promise.all([
      fetchJson(`https://api.datamuse.com/words?${params.toString()}`).catch(() => []),
      fetchJson(`https://api.datamuse.com/words?rel_syn=${encodeURIComponent(q)}&md=p&max=14`).catch(() => []),
    ]);

    const strictSet = new Set(
      (Array.isArray(strictList) ? strictList : []).map((d) => String(d.word || '').toLowerCase())
    );
    const merged = [];
    const seen = new Set([lowerQ]);
    const isGerund = /ing$/i.test(q);
    const isPast = /ed$/i.test(q);
    const isAdverb = /ly$/i.test(q);

    const pushEntry = (d, boost = 0) => {
      const w = String(d?.word || '').trim();
      if (!w || w.includes(' ')) return;
      const adapted = adaptSynonymToGrammar(w, q, 'en', context);
      if (!adapted || seen.has(adapted.toLowerCase())) return;
      seen.add(adapted.toLowerCase());
      const tags = Array.isArray(d.tags) ? d.tags : [];
      let score = Number(d.score || 0) + boost;
      if (strictSet.has(w.toLowerCase())) score += 80000;
      if (isGerund && /ing$/i.test(w)) score += 25000;
      if (isPast && /ed$/i.test(w)) score += 25000;
      if (isAdverb && /ly$/i.test(w)) score += 25000;
      merged.push({
        word: adapted,
        meaning: strictSet.has(w.toLowerCase()) ? 'Kontext-Synonym' : tags.filter((t) => !t.startsWith('syn')).join(', ') || 'Kontext-Thesaurus',
        score,
        source: 'datamuse',
      });
    };

    for (const d of Array.isArray(ctxList) ? ctxList : []) pushEntry(d, 40000);
    for (const d of Array.isArray(strictList) ? strictList : []) pushEntry(d, 20000);

    merged.sort((a, b) => b.score - a.score);
    return merged.slice(0, 10).map(({ word: w, meaning, source }) => ({ word: w, meaning, source }));
  } catch {
    return [];
  }
}

export function buildLiteratureLinks(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const enc = encodeURIComponent(q);
  return [
    { id: 'scholar', label: 'Google Scholar', url: `https://scholar.google.com/scholar?q=${enc}` },
    { id: 'ieee_web', label: 'IEEE Xplore', url: `https://ieeexplore.ieee.org/search/searchresult.jsp?newsearch=true&queryText=${enc}` },
    { id: 'sciencedirect_web', label: 'ScienceDirect', url: `https://www.sciencedirect.com/search?qs=${enc}` },
    { id: 'springer_web', label: 'SpringerLink', url: `https://link.springer.com/search?query=${enc}` },
    { id: 'wiley_web', label: 'Wiley Online Library', url: `https://onlinelibrary.wiley.com/action/doSearch?AllField=${enc}` },
    { id: 'doab_web', label: 'DOAB eBooks', url: `https://directory.doabooks.org/discover?query=${enc}` },
    { id: 'books', label: 'Google Books', url: `https://www.google.com/search?tbm=bks&q=${enc}` },
    { id: 'openalex_web', label: 'OpenAlex Web', url: `https://openalex.org/works?search=${enc}` },
  ];
}

const TYPE_LABELS = {
  article: 'Zeitschriftenartikel',
  conference: 'Konferenzbeitrag',
  preprint: 'Preprint',
  book: 'Buch',
  chapter: 'Buchkapitel',
  thesis: 'Dissertation / Thesis',
  other: 'Sonstige Quelle',
};

function normalizeDocType(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (!s) return 'article';
  if (/preprint|posted-content|arxiv|working|undef/.test(s)) return 'preprint';
  if (/proceeding|conference|comm|symposium|paper-conference/.test(s)) return 'conference';
  if (/book-chapter|chapter|book-section|couv/.test(s)) return 'chapter';
  if (/book|monograph|edited-book|ouv/.test(s)) return 'book';
  if (/thesis|dissertation|hdr/.test(s)) return 'thesis';
  if (/article|journal|review|research/.test(s)) return 'article';
  return 'other';
}

function stripTags(str) {
  return String(str || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseArxivAtom(xml) {
  const entries = [];
  const cleanXml = (str) =>
    String(str || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
  for (const m of String(xml || '').matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
    const block = m[1];
    const title = cleanXml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1]);
    if (!title) continue;
    const authors = [...block.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi)]
      .map((a) => cleanXml(a[1]))
      .filter(Boolean);
    const published = /<published>(\d{4})/i.exec(block)?.[1] || '';
    const idUrl = cleanXml(/<id>([\s\S]*?)<\/id>/i.exec(block)?.[1]);
    const rawDoi = cleanXml(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/i.exec(block)?.[1]);
    const arxivId = idUrl.match(/\/abs\/([^\s]+?)(?:v\d+)?$/i)?.[1] || '';
    const doi = rawDoi || (arxivId ? `10.48550/arXiv.${arxivId}` : '');
    const cat = /<arxiv:primary_category[^>]*term="([^"]+)"/i.exec(block)?.[1] || '';
    const summary = cleanXml(/<summary[^>]*>([\s\S]*?)<\/summary>/i.exec(block)?.[1]).slice(0, 420);
    const pdfHref =
      /<link[^>]*title="pdf"[^>]*href="([^"]+)"/i.exec(block)?.[1] ||
      /<link[^>]*href="([^"]+)"[^>]*title="pdf"/i.exec(block)?.[1] ||
      (idUrl ? idUrl.replace('/abs/', '/pdf/').replace(/^http:/, 'https:') + '.pdf' : '');
    const safeUrl = (idUrl || (doi ? `https://doi.org/${doi}` : '')).replace(/^http:\/\/arxiv\.org/, 'https://arxiv.org');
    const safePdf = pdfHref ? pdfHref.replace(/^http:\/\/arxiv\.org/, 'https://arxiv.org') : '';
    const journal = cat ? `arXiv (${cat})` : 'arXiv';
    entries.push({
      title,
      authors: authors.slice(0, 6).join(', '),
      year: published,
      source: journal,
      journal,
      venue: journal,
      publisher: 'arXiv (Cornell University)',
      type: 'preprint',
      typeLabel: TYPE_LABELS.preprint,
      cited_by_count: 0,
      openAccess: true,
      pdfUrl: safePdf,
      doi,
      url: safeUrl,
      abstract: summary,
      database: 'arxiv',
      databaseLabel: 'arXiv',
    });
  }
  return entries;
}

async function fetchJsonDetailed(url, options = {}, timeoutMs = 11000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'ManuskriptEditor/1.0 (mailto:research@manuskript-editor.org)',
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, timeoutMs = 11000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/atom+xml, application/xml, text/xml',
        'User-Agent': 'ManuskriptEditor/1.0 (mailto:research@manuskript-editor.org)',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export const PUBLISHER_FILTERS = {
  ieee: {
    label: 'IEEE Xplore',
    openAlexHost: 'P4310319808',
    crossrefPrefix: '10.1109',
    crossrefMember: '263',
    matchRe: /\bieee\b|institute of electrical and electronics/i,
  },
  sciencedirect: {
    label: 'ScienceDirect / Elsevier',
    openAlexHost: 'P4310320990',
    crossrefPrefix: '10.1016',
    crossrefMember: '78',
    matchRe: /elsevier|sciencedirect|cell press/i,
  },
  springer: {
    label: 'Springer Nature',
    openAlexHost: 'P4310319965',
    crossrefPrefix: '10.1007',
    crossrefMember: '297',
    matchRe: /springer|nature|biomed central|palgrave|lncs/i,
  },
  wiley: {
    label: 'Wiley',
    openAlexHost: 'P4310320595',
    crossrefPrefix: '10.1002',
    crossrefMember: '311',
    matchRe: /\bwiley\b|blackwell/i,
  },
  acm: {
    label: 'ACM Digital Library',
    openAlexHost: 'P4310319798',
    crossrefPrefix: '10.1145',
    crossrefMember: '320',
    matchRe: /\bacm\b|association for computing machinery/i,
  },
  mdpi: {
    label: 'MDPI',
    openAlexHost: 'P4310310987',
    crossrefPrefix: '10.3390',
    crossrefMember: '1968',
    matchRe: /\bmdpi\b/i,
  },
  taylor: {
    label: 'Taylor & Francis',
    openAlexHost: 'P4310320547',
    crossrefPrefix: '10.1080',
    crossrefMember: '301',
    matchRe: /taylor\s*&\s*francis|routledge|informa/i,
  },
  ebooks: {
    label: 'eBooks & Monographien',
    openAlexType: 'book|book-chapter',
    crossrefTypes: ['book', 'monograph', 'edited-book', 'book-chapter'],
    matchRe: /book|monograph|ebook/i,
  },
};

export function classifyJournalQuartile({ meanCitedness2yr = 0, hIndex = 0 } = {}) {
  const c2 = Number(meanCitedness2yr) || 0;
  const h = Number(hIndex) || 0;
  if (c2 <= 0 && h <= 0) return { quartile: '', metric: '' };
  let quartile = 'Q4';
  if (c2 >= 4.0 || (c2 >= 3.0 && h >= 95) || h >= 140) quartile = 'Q1';
  else if (c2 >= 2.0 || (c2 >= 1.5 && h >= 55) || h >= 75) quartile = 'Q2';
  else if (c2 >= 0.8 || h >= 28) quartile = 'Q3';
  const metric = `2J-Zit./Art.: ${c2.toFixed(2)} · h-Index: ${Math.round(h)}`;
  return { quartile, metric };
}

export function compileAdvancedLiteratureQuery(rawQuery = '', options = {}) {
  const mode = ['simple', 'advanced', 'command', 'citation'].includes(options.advancedMode)
    ? options.advancedMode
    : 'simple';
  const mustTerms = [];
  const shouldTerms = [];
  const notTerms = [];
  const fieldConstraints = [];
  let effectiveQuery = String(rawQuery || '').trim();
  let citationDoi = mode === 'simple' ? (effectiveQuery.match(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/\S+)$/i)?.[1] || '').toLowerCase() : '';
  let citationYear = 0;

  if (mode === 'advanced' && Array.isArray(options.clauses)) {
    const queryParts = [];
    for (let i = 0; i < options.clauses.length; i++) {
      const c = options.clauses[i] || {};
      const term = String(c.term || '').trim();
      if (!term) continue;
      const op = i === 0 ? 'AND' : String(c.op || 'AND').toUpperCase();
      const field = String(c.field || 'all').toLowerCase();
      if (op === 'NOT') {
        notTerms.push(term.toLowerCase());
      } else {
        queryParts.push(term);
        if (op === 'OR') shouldTerms.push(term.toLowerCase());
        else mustTerms.push(term.toLowerCase());
        if (field !== 'all') fieldConstraints.push({ field, term: term.toLowerCase() });
      }
    }
    if (queryParts.length) effectiveQuery = queryParts.join(' ');
  } else if (mode === 'command' && options.commandQuery) {
    const cmd = String(options.commandQuery || '').trim();
    const cleanTerms = [];
    // Parse field:"phrase" or "Field Name":term or plain tokens with AND/OR/NOT/NEAR/ONEAR
    const fieldRe = /(?:"([^"]+)"|([A-Za-z_ ]+))\s*:\s*(?:"([^"]+)"|([^\s()]+))/g;
    let m;
    let stripped = cmd;
    while ((m = fieldRe.exec(cmd)) !== null) {
      const rawField = String(m[1] || m[2] || '').toLowerCase();
      const val = String(m[3] || m[4] || '').trim();
      if (!val) continue;
      cleanTerms.push(val);
      if (/title|document title/.test(rawField)) fieldConstraints.push({ field: 'title', term: val.toLowerCase() });
      else if (/author/.test(rawField)) fieldConstraints.push({ field: 'author', term: val.toLowerCase() });
      else if (/pub|journal|venue/.test(rawField)) fieldConstraints.push({ field: 'venue', term: val.toLowerCase() });
      else if (/doi/.test(rawField)) citationDoi = val.replace(/^https?:\/\/doi\.org\//i, '').trim();
      else if (/abstract|index|keyword/.test(rawField)) fieldConstraints.push({ field: 'abstract', term: val.toLowerCase() });
      stripped = stripped.replace(m[0], ' ');
    }
    const notRe = /\bNOT\s+(?:"([^"]+)"|([^\s()]+))/g;
    while ((m = notRe.exec(cmd)) !== null) {
      const nt = String(m[1] || m[2] || '').trim().toLowerCase();
      if (nt) notTerms.push(nt);
    }
    const leftovers = stripped
      .replace(/\b(?:AND|OR|NOT|NEAR\/\d+|ONEAR\/\d+|NEAR|ONEAR)\b/g, ' ')
      .replace(/[()"]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (leftovers) cleanTerms.push(leftovers);
    effectiveQuery = cleanTerms.join(' ').trim() || cmd.replace(/\b(?:AND|OR|NOT|NEAR|ONEAR)\b/g, ' ').replace(/\s+/g, ' ').trim();
  } else if (mode === 'citation' && options.citation && typeof options.citation === 'object') {
    const cit = options.citation;
    citationDoi = String(cit.doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim();
    citationYear = Number(cit.year) || 0;
    const parts = [cit.docTitle, cit.author, cit.pubTitle, cit.volume, cit.issue, cit.year, cit.articleNumber]
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    if (cit.docTitle) fieldConstraints.push({ field: 'title', term: String(cit.docTitle).trim().toLowerCase() });
    if (cit.author) fieldConstraints.push({ field: 'author', term: String(cit.author).trim().toLowerCase() });
    if (cit.pubTitle) fieldConstraints.push({ field: 'venue', term: String(cit.pubTitle).trim().toLowerCase() });
    effectiveQuery = citationDoi || parts.join(' ').trim() || effectiveQuery;
  }

  return {
    mode,
    effectiveQuery,
    citationDoi,
    citationYear,
    mustTerms,
    shouldTerms,
    notTerms,
    fieldConstraints,
  };
}

function mapOpenAlexRelatedWork(w, relationType = '') {
  const doi = (w.doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim();
  const journal = w.primary_location?.source?.display_name || '';
  const pdfUrl = w.best_oa_location?.pdf_url || (w.open_access?.oa_url?.endsWith('.pdf') ? w.open_access.oa_url : '') || '';
  return {
    title: w.display_name || w.title || 'Ohne Titel',
    year: w.publication_year ? String(w.publication_year) : '',
    journal,
    doi,
    url: doi ? `https://doi.org/${doi}` : w.primary_location?.landing_page_url || w.id || '',
    pdfUrl,
    cited_by_count: Number(w.cited_by_count || 0),
    workId: String(w.id || '').split('/').pop(),
    references: (w.referenced_works || []).map((u) => String(u).split('/').pop()).filter((v) => /^W\d+$/.test(v)),
    keywords: (w.keywords || []).map((k) => k.display_name).filter(Boolean),
    database: 'openalex',
    authors: (w.authorships || []).map((a) => a.author?.display_name).filter(Boolean).slice(0, 6).join(', '),
    relationType,
  };
}

export async function relatedPublications(doi, options = {}) {
  const clean = String(doi || '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim();
  const titleQuery = String(options.title || '').trim();
  if (!clean && titleQuery.length < 4) throw Error('Eine DOI oder ein Titel ist erforderlich.');
  const hasDoi = /^10\.\d{4,9}\/\S+$/i.test(clean);
  const key = getSecret('openalex');
  const base = 'https://api.openalex.org/works';

  function oaQuery(p, params = {}) {
    const url = new URL(base + p);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    url.searchParams.set('mailto', 'research@4writing.app');
    if (key) url.searchParams.set('api_key', key);
    return fetchJsonDetailed(url.toString(), {}, 10000);
  }

  let openAlexWork = null;
  let openAlexError = '';
  try {
    if (hasDoi) {
      openAlexWork = await oaQuery('/' + encodeURIComponent('https://doi.org/' + clean));
    } else if (titleQuery) {
      const found = await oaQuery('', { search: titleQuery, 'per-page': 1 });
      openAlexWork = found?.results?.[0] || null;
    }
  } catch (err) {
    openAlexError = err?.status === 429 ? 'OpenAlex-Limit erreicht – Crossref-Ausweichdaten aktiv.' : (err?.message || 'OpenAlex nicht erreichbar.');
  }

  if (openAlexWork && /^W\d+$/.test(String(openAlexWork.id || '').split('/').pop())) {
    const id = String(openAlexWork.id).split('/').pop();
    const refIds = (openAlexWork.referenced_works || []).map((u) => String(u).split('/').pop()).filter((v) => /^W\d+$/.test(v)).slice(0, 20);
    const relIds = (openAlexWork.related_works || []).map((u) => String(u).split('/').pop()).filter((v) => /^W\d+$/.test(v)).slice(0, 20);
    const [relRes, citedRes, refRes] = await Promise.allSettled([
      relIds.length ? oaQuery('', { filter: 'openalex:' + relIds.join('|'), 'per-page': 20, sort: 'cited_by_count:desc' }) : Promise.resolve({ results: [] }),
      oaQuery('', { filter: 'cites:' + id, 'per-page': 20, sort: 'cited_by_count:desc' }),
      refIds.length ? oaQuery('', { filter: 'openalex:' + refIds.join('|'), 'per-page': 20, sort: 'cited_by_count:desc' }) : Promise.resolve({ results: [] }),
    ]);
    const oaGroups = [
      {
        key: 'related',
        relationship: 'Thematisch verwandt',
        source: 'openalex',
        error: relRes.status === 'rejected' ? 'Verwandte Arbeiten bei OpenAlex derzeit nicht verfügbar.' : '',
        works: relRes.status === 'fulfilled' ? (relRes.value.results || []).map((w) => mapOpenAlexRelatedWork(w, 'related')) : [],
      },
      {
        key: 'cited_by',
        relationship: 'Wird zitiert von',
        source: 'openalex',
        error: citedRes.status === 'rejected' ? 'Zitierende Arbeiten bei OpenAlex derzeit nicht verfügbar.' : '',
        works: citedRes.status === 'fulfilled' ? (citedRes.value.results || []).map((w) => mapOpenAlexRelatedWork(w, 'cited_by')) : [],
      },
      {
        key: 'references',
        relationship: 'Zitiert',
        source: 'openalex',
        error: refRes.status === 'rejected' ? 'Referenzen bei OpenAlex derzeit nicht verfügbar.' : '',
        works: refRes.status === 'fulfilled' ? (refRes.value.results || []).map((w) => mapOpenAlexRelatedWork(w, 'references')) : [],
      },
    ];
    if (oaGroups.some((g) => g.works.length > 0)) {
      return oaGroups;
    }
    openAlexError = 'OpenAlex-Detailabfrage limitiert – Crossref-Ausweichdaten aktiv.';
  }

  // Crossref fallback when OpenAlex is rate-limited or unavailable
  const crHeaders = { headers: { 'User-Agent': '4writing-Research/2.0 (mailto:research@4writing.app)' } };
  let crWork = null;
  if (hasDoi) {
    crWork = await fetchJsonDetailed(`https://api.crossref.org/works/${encodeURIComponent(clean)}?mailto=research@4writing.app`, crHeaders, 9000)
      .then((d) => d?.message || null)
      .catch(() => null);
  }
  const seedTitle = titleQuery || stripTags(Array.isArray(crWork?.title) ? crWork.title[0] : crWork?.title || '');
  const rawRefs = Array.isArray(crWork?.reference) ? crWork.reference : [];
  const refWorks = rawRefs
    .filter((r) => r && (r['article-title'] || r['volume-title'] || r.unstructured || r.DOI))
    .slice(0, 20)
    .map((r) => {
      const rDoi = String(r.DOI || '').trim();
      const rTitle = stripTags(r['article-title'] || r['volume-title'] || r.unstructured || rDoi).slice(0, 220);
      return {
        title: rTitle,
        authors: String(r.author || '').trim(),
        year: String(r.year || '').trim(),
        journal: String(r['journal-title'] || '').trim(),
        doi: rDoi,
        url: rDoi ? `https://doi.org/${rDoi}` : '',
        pdfUrl: '',
        cited_by_count: 0,
        database: 'crossref',
        relationType: 'references',
      };
    });

  let relatedWorks = [];
  if (seedTitle.length >= 4) {
    const crRel = await fetchJsonDetailed(
      `https://api.crossref.org/works?query=${encodeURIComponent(seedTitle)}&rows=18&select=DOI,title,author,published,issued,container-title,is-referenced-by-count,URL&mailto=research@4writing.app`,
      crHeaders,
      9000
    ).catch(() => null);
    relatedWorks = (crRel?.message?.items || [])
      .filter((w) => !hasDoi || String(w.DOI || '').toLowerCase() !== clean.toLowerCase())
      .slice(0, 15)
      .map((w) => {
        const wDoi = String(w.DOI || '').trim();
        const authors = (w.author || []).map((a) => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean).slice(0, 6).join(', ');
        const yr = w.published?.['date-parts']?.[0]?.[0] || w.issued?.['date-parts']?.[0]?.[0] || '';
        return {
          title: stripTags(Array.isArray(w.title) ? w.title[0] : w.title) || 'Ohne Titel',
          authors,
          year: yr ? String(yr) : '',
          journal: Array.isArray(w['container-title']) ? w['container-title'][0] || '' : '',
          doi: wDoi,
          url: wDoi ? `https://doi.org/${wDoi}` : w.URL || '',
          pdfUrl: '',
          cited_by_count: Number(w['is-referenced-by-count'] || 0),
          database: 'crossref',
          relationType: 'related',
        };
      });
  }

  return [
    {
      key: 'related',
      relationship: 'Thematisch verwandt',
      source: 'crossref',
      error: relatedWorks.length ? '' : (openAlexError || 'Keine thematisch verwandten Arbeiten gefunden.'),
      works: relatedWorks,
    },
    {
      key: 'cited_by',
      relationship: 'Wird zitiert von',
      source: 'crossref',
      error: openAlexError || 'Vorwärtszitationen erfordern OpenAlex (derzeit limitiert oder ohne Treffer).',
      works: [],
    },
    {
      key: 'references',
      relationship: 'Zitiert',
      source: 'crossref',
      error: refWorks.length ? '' : 'Keine strukturierten Referenzen bei Crossref hinterlegt.',
      works: refWorks,
    },
  ];
}

function extractConceptSet(source = {}) {
  const stop = new Set([
    ...LITERATURE_STOPWORDS,
    'paper', 'article', 'results', 'method', 'methods', 'review', 'model', 'models', 'system', 'systems', 'effect', 'effects',
    'using', 'based', 'towards', 'between', 'within', 'their', 'these', 'those', 'which', 'where', 'while', 'about', 'after',
    'arbeit', 'quelle', 'studie', 'ergebnis', 'ergebnisse', 'methode', 'methoden', 'untersuchung', 'analyse', 'modell',
  ]);
  const raw = [
    source.title,
    source.abstract,
    Array.isArray(source.keywords) ? source.keywords.join(' ') : source.keywords,
    source.tags,
    source.notes,
    ...(Array.isArray(source.annotations) ? source.annotations.map((a) => `${a.quote || ''} ${a.note || ''}`) : []),
  ]
    .filter(Boolean)
    .join(' ');
  const tokens = normalizeSearchText(raw)
    .split(' ')
    .filter((t) => t.length >= 4 && !stop.has(t) && !/^\d+$/.test(t));
  const counts = new Map();
  for (const t of tokens) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([term]) => term);
}

export function explainSourceRelation(sourceA = {}, sourceB = {}) {
  const titleA = String(sourceA.title || '').trim();
  const titleB = String(sourceB.title || '').trim();
  if (!titleA || !titleB) throw Error('Für den Vergleich werden zwei Quellen mit Titel benötigt.');

  const yearA = Number(sourceA.year) || 0;
  const yearB = Number(sourceB.year) || 0;
  const doiA = String(sourceA.doi || '').toLowerCase().trim();
  const doiB = String(sourceB.doi || '').toLowerCase().trim();
  const idA = String(sourceA.workId || '').trim();
  const idB = String(sourceB.workId || '').trim();
  const refsA = new Set((sourceA.references || []).map((r) => String(r).toLowerCase()));
  const refsB = new Set((sourceB.references || []).map((r) => String(r).toLowerCase()));

  const aCitesB = Boolean((idB && refsA.has(idB.toLowerCase())) || (doiB && refsA.has(doiB)) || sourceB.relationType === 'references');
  const bCitesA = Boolean((idA && refsB.has(idA.toLowerCase())) || (doiA && refsB.has(doiA)) || sourceB.relationType === 'cited_by');
  const sharedReferencesCount = [...refsA].filter((r) => refsB.has(r)).length;

  const conceptsA = extractConceptSet(sourceA);
  const conceptsB = extractConceptSet(sourceB);
  const setA = new Set(conceptsA);
  const setB = new Set(conceptsB);
  const sharedConcepts = conceptsA.filter((c) => setB.has(c)).slice(0, 8);
  const uniqueToA = conceptsA.filter((c) => !setB.has(c)).slice(0, 6);
  const uniqueToB = conceptsB.filter((c) => !setA.has(c)).slice(0, 6);

  const authA = new Set(String(sourceA.authors || '').split(/,|;| and /i).map((s) => normalizeSearchText(s)).filter((s) => s.length > 3));
  const authB = new Set(String(sourceB.authors || '').split(/,|;| and /i).map((s) => normalizeSearchText(s)).filter((s) => s.length > 3));
  const sharedAuthors = [...authA].filter((a) => authB.has(a));

  let citationDirection = 'thematic';
  let relationLabel = 'Thematisch verwandt';
  if (aCitesB && bCitesA) {
    citationDirection = 'mutual';
    relationLabel = 'Wechselseitige Zitation';
  } else if (aCitesB) {
    citationDirection = 'a_cites_b';
    relationLabel = 'Quelle A zitiert Quelle B (Grundlage / Vorarbeit)';
  } else if (bCitesA) {
    citationDirection = 'b_cites_a';
    relationLabel = 'Quelle B zitiert Quelle A (Weiterführung / Rezeption)';
  } else if (sharedReferencesCount >= 2) {
    citationDirection = 'bibliographic_coupling';
    relationLabel = `Gemeinsame Literaturbasis (${sharedReferencesCount} geteilte Referenzen)`;
  }

  let chronologicalNote = 'Zeitliche Einordnung nicht vollständig bekannt.';
  if (yearA && yearB) {
    const diff = Math.abs(yearB - yearA);
    if (diff === 0) chronologicalNote = `Beide Arbeiten erschienen im selben Jahr (${yearA}) und behandeln das Thema parallel.`;
    else if (yearA < yearB) chronologicalNote = `„${titleA.slice(0, 55)}“ (${yearA}) erschien ${diff} Jahr${diff === 1 ? '' : 'e'} vor „${titleB.slice(0, 55)}“ (${yearB}).`;
    else chronologicalNote = `„${titleB.slice(0, 55)}“ (${yearB}) erschien ${diff} Jahr${diff === 1 ? '' : 'e'} vor „${titleA.slice(0, 55)}“ (${yearA}).`;
  }

  const sameVenue = Boolean(sourceA.journal && sourceB.journal && normalizeSearchText(sourceA.journal) === normalizeSearchText(sourceB.journal));
  const summaryParts = [];
  if (citationDirection === 'a_cites_b') summaryParts.push(`Die Ausgangsquelle (${yearA || 'o. J.'}) stützt sich direkt auf „${titleB}“ (${yearB || 'o. J.'}).`);
  else if (citationDirection === 'b_cites_a') summaryParts.push(`„${titleB}“ (${yearB || 'o. J.'}) greift die Ausgangsquelle (${yearA || 'o. J.'}) direkt auf und führt deren Linie weiter.`);
  else if (sharedReferencesCount >= 2) summaryParts.push(`Beide Arbeiten teilen ${sharedReferencesCount} gemeinsame Referenzen (bibliografische Kopplung).`);
  else summaryParts.push('Zwischen beiden Arbeiten besteht eine inhaltliche Nähe ohne direkt nachgewiesene Zitationskante in den vorliegenden Metadaten.');

  if (sharedConcepts.length) {
    summaryParts.push(`Gemeinsame Kernbegriffe: ${sharedConcepts.slice(0, 5).join(', ')}.`);
  }
  if (uniqueToA.length && uniqueToB.length) {
    summaryParts.push(`Während Quelle A stärker auf ${uniqueToA.slice(0, 3).join(', ')} fokussiert, setzt Quelle B Schwerpunkte bei ${uniqueToB.slice(0, 3).join(', ')}.`);
  }
  if (sharedAuthors.length) summaryParts.push(`Gemeinsame Autorinnen/Autoren erkannt (${sharedAuthors.length}).`);
  if (sameVenue) summaryParts.push(`Beide Arbeiten erschienen in derselben Zeitschrift (${sourceA.journal}).`);

  const shortRef = (s, fallback) => {
    const first = String(s.authors || '').split(/,|;| and /i)[0].trim().split(/\s+/).pop() || fallback;
    return `${first}${s.year ? ' (' + s.year + ')' : ''}`;
  };
  const refA = shortRef(sourceA, 'Quelle A');
  const refB = shortRef(sourceB, 'Quelle B');
  const sharedHint = sharedConcepts.length ? ` im Bereich ${sharedConcepts.slice(0, 2).join(' und ')}` : '';
  const writingSuggestion =
    citationDirection === 'b_cites_a'
      ? `Aufbauend auf ${refA} erweitert ${refB} die Analyse${sharedHint}${uniqueToB.length ? ` um Aspekte wie ${uniqueToB.slice(0, 2).join(' und ')}` : ''}.`
      : citationDirection === 'a_cites_b'
        ? `${refA} knüpft unmittelbar an ${refB} an und überträgt den Ansatz${sharedHint}${uniqueToA.length ? ` auf ${uniqueToA.slice(0, 2).join(' und ')}` : ''}.`
        : `Sowohl ${refA} als auch ${refB} untersuchen${sharedHint || ' verwandte Fragestellungen'}, wobei ${refB}${uniqueToB.length ? ` zusätzlich ${uniqueToB.slice(0, 2).join(' und ')}` : ' eine ergänzende Perspektive'} einbringt.`;

  const pickEvidence = (s) => (Array.isArray(s.annotations) ? s.annotations.slice(0, 2).map((m) => ({ page: m.page || 0, quote: String(m.quote || '').slice(0, 260), note: String(m.note || '').slice(0, 180) })) : []);

  return {
    ok: true,
    citationDirection,
    relationLabel,
    summary: summaryParts.join(' '),
    chronologicalNote,
    sharedConcepts,
    uniqueToA,
    uniqueToB,
    sharedAuthors,
    sameVenue,
    sharedReferencesCount,
    evidenceA: pickEvidence(sourceA),
    evidenceB: pickEvidence(sourceB),
    writingSuggestion,
  };
}

export function buildGroundedWritingAnswer({ question = '', passage = '', sources = [] } = {}) {
  const queryText = String(question || passage || '').trim();
  if (queryText.length < 3) throw Error('Bitte eine Fragestellung oder Textstelle angeben.');
  const list = Array.isArray(sources) ? sources : [];
  const expanded = expandAcademicQuery(queryText);
  const targetTerms = [...new Set([...expanded.contentTerms, ...expanded.synonymTerms.slice(0, 10)])];
  const candidates = [];

  const scoreSnippet = (text, bonus = 0) => {
    const norm = normalizeSearchText(text);
    if (!norm) return { score: 0, matchedTerms: [] };
    const words = new Set(norm.split(' ').filter(Boolean));
    const matchedTerms = [];
    for (const term of targetTerms) {
      if (words.has(term) || (term.length >= 5 && [...words].some((w) => w.startsWith(term.slice(0, Math.min(term.length - 1, 7)))))) {
        matchedTerms.push(term);
      }
    }
    if (!matchedTerms.length) return { score: 0, matchedTerms: [] };
    let score = matchedTerms.length * 100 + bonus;
    for (let i = 0; i < expanded.contentTerms.length - 1; i++) {
      const bg = `${expanded.contentTerms[i]} ${expanded.contentTerms[i + 1]}`;
      if (bg.length >= 7 && norm.includes(bg)) score += 140;
    }
    return { score, matchedTerms };
  };

  const makeCiteKey = (src) => {
    if (src.bibkey) return src.bibkey;
    const first = String(src.authors || '').split(/,|;| and /i)[0].trim().split(/\s+/).pop() || 'quelle';
    const cleanFirst = first.normalize('NFKD').replace(/[^\p{L}]/gu, '').toLowerCase() || 'quelle';
    return `${cleanFirst}${src.year || ''}`;
  };

  for (const src of list) {
    if (!src || !src.title) continue;
    const bibkey = makeCiteKey(src);
    const hasBibkey = Boolean(src.bibkey);
    const annotations = Array.isArray(src.annotations) ? src.annotations : [];

    for (const mark of annotations) {
      const text = `${mark.quote || ''} ${mark.note || ''} ${mark.tags || ''} ${src.title}`;
      const { score, matchedTerms } = scoreSnippet(text, 220);
      if (score > 0) {
        const page = Number(mark.page) || 0;
        candidates.push({
          sourceId: src.id || src.doi || src.title,
          title: src.title,
          authors: src.authors || '',
          year: src.year || '',
          journal: src.journal || '',
          doi: src.doi || '',
          bibkey,
          hasBibkey,
          page,
          quote: String(mark.quote || '').trim().slice(0, 420),
          note: String(mark.note || '').trim().slice(0, 220),
          evidenceType: 'markierung',
          evidenceLabel: page ? `PDF-Markierung · S. ${page}` : 'PDF-Markierung',
          score,
          matchedTerms,
          citeCommand: page ? `\\cite[S. ${page}]{${bibkey}}` : `\\cite{${bibkey}}`,
        });
      }
    }

    if (src.notes && String(src.notes).trim().length >= 12) {
      const { score, matchedTerms } = scoreSnippet(`${src.notes} ${src.tags || ''} ${src.title}`, 110);
      if (score > 0) {
        const pageMatch = String(src.notes).match(/\b(?:S\.|p\.|pp\.|Seite)\s*(\d+)/i);
        const page = pageMatch ? Number(pageMatch[1]) : 0;
        candidates.push({
          sourceId: src.id || src.doi || src.title,
          title: src.title,
          authors: src.authors || '',
          year: src.year || '',
          journal: src.journal || '',
          doi: src.doi || '',
          bibkey,
          hasBibkey,
          page,
          quote: String(src.notes).trim().slice(0, 420),
          note: '',
          evidenceType: 'notiz',
          evidenceLabel: page ? `Lesenotiz · S. ${page}` : 'Lesenotiz',
          score,
          matchedTerms,
          citeCommand: page ? `\\cite[S. ${page}]{${bibkey}}` : `\\cite{${bibkey}}`,
        });
      }
    }

    if (src.abstract && String(src.abstract).trim().length >= 20) {
      const { score, matchedTerms } = scoreSnippet(`${src.abstract} ${src.title} ${src.tags || ''}`, 40);
      if (score > 0) {
        candidates.push({
          sourceId: src.id || src.doi || src.title,
          title: src.title,
          authors: src.authors || '',
          year: src.year || '',
          journal: src.journal || '',
          doi: src.doi || '',
          bibkey,
          hasBibkey,
          page: 0,
          quote: String(src.abstract).trim().slice(0, 420),
          note: '',
          evidenceType: 'abstract',
          evidenceLabel: 'Abstract / Metadaten',
          score,
          matchedTerms,
          citeCommand: `\\cite{${bibkey}}`,
        });
      }
    } else {
      // Title-only fallback if source has no annotations/notes/abstract
      const { score, matchedTerms } = scoreSnippet(`${src.title} ${src.tags || ''}`, 10);
      if (score > 0 && !annotations.length && !src.notes) {
        candidates.push({
          sourceId: src.id || src.doi || src.title,
          title: src.title,
          authors: src.authors || '',
          year: src.year || '',
          journal: src.journal || '',
          doi: src.doi || '',
          bibkey,
          hasBibkey,
          page: 0,
          quote: src.title,
          note: 'Noch keine PDF-Markierung oder Notiz hinterlegt.',
          evidenceType: 'titel',
          evidenceLabel: 'Titel / Schlagwörter',
          score,
          matchedTerms,
          citeCommand: `\\cite{${bibkey}}`,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score || (b.page > 0 ? 1 : 0) - (a.page > 0 ? 1 : 0));
  const evidence = candidates.slice(0, 8);
  const matchedSources = new Set(evidence.map((e) => e.sourceId)).size;
  const withPageEvidence = evidence.filter((e) => e.page > 0).length;

  let synthesis = '';
  let draftSentence = '';
  if (!evidence.length) {
    synthesis = list.length
      ? 'In den gespeicherten Quellen der Leseliste wurde keine direkt passende Passage oder Notiz zu dieser Frage gefunden. Ergänze passende PDF-Markierungen oder suche nach ähnlichen Arbeiten.'
      : 'Die Leseliste enthält noch keine gespeicherten Quellen. Speichere zuerst relevante Arbeiten aus der Literatursuche oder über „Ähnliche Arbeiten“.';
  } else {
    const top = evidence.slice(0, 3);
    const shortAuthor = (e) => {
      const first = String(e.authors || '').split(/,|;| and /i)[0].trim().split(/\s+/).pop() || e.title.slice(0, 24);
      return `${first}${e.year ? ' ' + e.year : ''}${e.page ? ', S. ' + e.page : ''}`;
    };
    synthesis = top
      .map((e) => {
        const snippet = e.quote.length > 160 ? e.quote.slice(0, 157).trimEnd() + '…' : e.quote;
        return `[${shortAuthor(e)}] „${snippet}“`;
      })
      .join(' ');

    const primary = top[0];
    const citePart = top.slice(0, 2).map((e) => e.citeCommand).join(' ');
    const leadSnippet = primary.quote.split(/(?<=[.!?])\s+/)[0].replace(/\s+/g, ' ').trim();
    const cleanedLead = leadSnippet.length > 180 ? leadSnippet.slice(0, 177).trimEnd() + '…' : leadSnippet;
    draftSentence =
      primary.evidenceType === 'markierung' || primary.evidenceType === 'notiz'
        ? `Die bisherige Literatur stützt diesen Punkt: „${cleanedLead}“ ${citePart}.`
        : `Zu dieser Fragestellung liefern vorliegende Arbeiten erste Anhaltspunkte ${citePart}.`;
  }

  return {
    ok: true,
    question: queryText,
    evidence,
    synthesis,
    draftSentence,
    coverage: {
      totalSources: list.length,
      matchedSources,
      withPageEvidence,
      statusLabel: evidence.length
        ? `${evidence.length} Fundstelle${evidence.length === 1 ? '' : 'n'} aus ${matchedSources} Quelle${matchedSources === 1 ? '' : 'n'}${withPageEvidence ? ` (${withPageEvidence} mit Seitenangabe)` : ''}`
        : 'Keine direkte Fundstelle in der Leseliste',
    },
  };
}

function serviceStatus(error) {
  return ({401:'login',403:'forbidden',429:'rate_limited'})[error?.status] || 'error';
}

const LITERATURE_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'toward', 'towards', 'using', 'based', 'study', 'analysis', 'approach',
  'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einer', 'eines', 'und', 'oder', 'für', 'mit', 'von', 'zur', 'zum', 'über', 'bei', 'aus', 'auf', 'durch',
]);

const ACADEMIC_SYNONYM_GROUPS = [
  { canonical: 'self-efficacy', terms: ['perceived self-efficacy', 'perceived capability', 'efficacy expectations', 'selbstwirksamkeit', 'self-efficacy', 'self efficacy'] },
  { canonical: 'behavioral change', terms: ['verhaltensänderung', 'verhaltensaenderung', 'behavioural change', 'behavior change', 'behaviour change', 'behavioral change'] },
  { canonical: 'false discovery rate', terms: ['falsch-entdeckungsrate', 'falsch entdeckungsrate', 'benjamini hochberg', 'fdr control', 'false discovery rate'] },
  { canonical: 'multiple testing', terms: ['multiple hypothesis testing', 'multiple comparisons', 'p-value adjustment', 'multiples testen', 'multiple testing'] },
  { canonical: 'information theory', terms: ['informationstheorie', 'shannon entropy', 'information theory'] },
  { canonical: 'channel capacity', terms: ['kanalkapazität', 'kanalkapazitaet', 'channel capacity'] },
  { canonical: 'attention mechanism', terms: ['aufmerksamkeitsmechanismus', 'self-attention', 'self attention', 'attention mechanism'] },
  { canonical: 'transformer', terms: ['transformer architecture', 'neural sequence transduction', 'transformer'] },
  { canonical: 'energy community', terms: ['renewable energy community', 'peer-to-peer energy trading', 'energiegemeinschaften', 'energiegenossenschaft', 'energiegemeinschaft', 'local energy market', 'energy communities', 'energy community'] },
  { canonical: 'systematic review', terms: ['systematische übersichtsarbeit', 'systematische uebersichtsarbeit', 'literaturreview', 'meta-analysis', 'meta analysis', 'systematic review'] },
  { canonical: 'randomized controlled trial', terms: ['randomisierte kontrollierte studie', 'randomised controlled trial', 'clinical trial', 'randomized controlled trial'] },
  { canonical: 'climate change', terms: ['greenhouse gas mitigation', 'dekarbonisierung', 'decarbonization', 'global warming', 'klimawandel', 'climate change'] },
  { canonical: 'crispr cas9', terms: ['crispr-cas9', 'crispr cas9', 'crispr'] },
  { canonical: 'genome editing', terms: ['genomeditierung', 'gene editing', 'genome editing'] },
  { canonical: 'machine learning', terms: ['maschinelles lernen', 'neuronales netz', 'neural network', 'tiefes lernen', 'deep learning', 'machine learning'] },
];

const PUBLISHER_FACET_CACHE = new Map();

export function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\bbehaviour/g, 'behavior')
    .replace(/\boptimis/g, 'optimiz')
    .replace(/\bmodelling\b/g, 'modeling')
    .replace(/\banalys(e|ed|ing)\b/g, 'analyz$1')
    .replace(/\brandomis/g, 'randomiz')
    .replace(/\bdecarbonis/g, 'decarboniz')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function expandAcademicQuery(rawQuery = '') {
  const original = String(rawQuery || '').trim();
  const normalized = normalizeSearchText(original);
  const contentTerms = normalized
    .split(' ')
    .filter((t) => t.length > 1 && !LITERATURE_STOPWORDS.has(t));
  const matchedGroups = [];
  const synonyms = new Set();
  let rewritten = normalized;
  let didReplace = false;

  for (const group of ACADEMIC_SYNONYM_GROUPS) {
    const normCanon = normalizeSearchText(group.canonical);
    let groupHit = false;
    // Check all terms in the group (longest first) so compound/German/paraphrased variants are ALL translated
    const sortedTerms = [...group.terms].sort((a, b) => b.length - a.length);
    for (const term of sortedTerms) {
      const nt = normalizeSearchText(term);
      if (!nt) continue;
      if (rewritten === nt || rewritten.includes(nt)) {
        groupHit = true;
        if (nt !== normCanon) {
          rewritten = rewritten.split(nt).join(normCanon);
          didReplace = true;
        }
      }
    }
    if (groupHit) {
      matchedGroups.push(group.canonical);
      for (const t of group.terms) {
        const nt = normalizeSearchText(t);
        if (nt) synonyms.add(nt);
      }
    }
  }

  // Deduplicate repeated tokens in rewritten query (e.g., "self efficacy self efficacy behavioral change")
  const seenTok = new Set();
  const dedupedTokens = rewritten
    .split(/\s+/)
    .filter((t) => {
      if (!t || t.length < 2) return false;
      if (seenTok.has(t)) return false;
      seenTok.add(t);
      return true;
    });
  const expandedQuery = didReplace ? dedupedTokens.join(' ').trim() : '';
  const synonymTerms = [...new Set([...synonyms].flatMap((s) => s.split(' ')).filter((t) => t.length > 2 && !LITERATURE_STOPWORDS.has(t)))];

  return {
    original,
    normalized,
    contentTerms,
    matchedGroups,
    synonymTerms,
    expandedQuery: expandedQuery && expandedQuery !== normalized ? expandedQuery : '',
  };
}

export function scoreLiteratureHit(hit, queryInfo, { citationDoi = '' } = {}) {
  const doi = String(hit.doi || '').toLowerCase().trim();
  if (citationDoi && doi && doi === citationDoi.toLowerCase()) return 50000;

  const title = normalizeSearchText(hit.title);
  const abstract = normalizeSearchText(hit.abstract);
  const keywords = normalizeSearchText((hit.keywords || []).join(' '));
  const titleWords = new Set(title.split(' ').filter(Boolean));
  const search = queryInfo.normalized;
  const contentTerms = queryInfo.contentTerms || [];
  const synonymTerms = (queryInfo.synonymTerms || []).filter((t) => !contentTerms.includes(t));

  let score = 0;
  if (title && search && title === search) score += 10000;
  else if (title && search && search.length >= 16 && (title.startsWith(search) || search.startsWith(title))) score += 3200;

  // Content term matches in title (exact or prefix stem match for words >= 5 chars)
  const wordMatches = (wordSet, term) => {
    if (wordSet.has(term)) return true;
    if (term.length >= 5) {
      const stem = term.slice(0, Math.min(term.length - 1, 7));
      for (const w of wordSet) {
        if (w.startsWith(stem)) return true;
      }
    }
    return false;
  };

  let titleHits = 0;
  for (const term of contentTerms) {
    if (wordMatches(titleWords, term)) titleHits++;
  }
  if (contentTerms.length > 0) {
    score += titleHits * 140;
    score += Math.round((titleHits / contentTerms.length) * 650);
  }

  // Synonym term matches in title
  let synTitleHits = 0;
  for (const term of synonymTerms) {
    if (wordMatches(titleWords, term)) synTitleHits++;
  }
  score += Math.min(synTitleHits, 4) * 95;

  // Bigram phrase boost in title (for original and expanded query)
  const checkBigrams = (tokens, weight) => {
    for (let i = 0; i < tokens.length - 1; i++) {
      const bg = `${tokens[i]} ${tokens[i + 1]}`;
      if (bg.length >= 7 && title.includes(bg)) score += weight;
    }
  };
  checkBigrams(contentTerms, 180);
  if (queryInfo.expandedQuery) {
    checkBigrams(queryInfo.expandedQuery.split(' ').filter((t) => t.length > 1), 130);
  }

  // Abstract & keyword relevance
  const bodyWords = new Set(`${abstract} ${keywords}`.split(' ').filter(Boolean));
  let bodyHits = 0;
  for (const term of [...contentTerms, ...synonymTerms.slice(0, 6)]) {
    if (wordMatches(bodyWords, term)) bodyHits++;
  }
  score += Math.min(bodyHits, 8) * 35;

  // Authoritative citation signal — only applied if the paper actually matches the query topically
  const topicalSignal = titleHits + synTitleHits + (bodyHits >= 2 ? 1 : 0);
  if (topicalSignal > 0) {
    const cites = Number(hit.cited_by_count || 0);
    if (cites > 0) score += Math.round(Math.log10(1 + cites) * 115);
    if (Array.isArray(hit.databases) && hit.databases.length > 1) {
      score += (hit.databases.length - 1) * 65;
    }
  }

  // Gentle upstream-rank tie-breaker
  if (Number.isFinite(hit._sourceRank)) {
    score += Math.max(0, 45 - hit._sourceRank);
  }

  return score;
}

export async function searchLiterature(query, options = {}) {
  const compiled = compileAdvancedLiteratureQuery(query, options);
  const q = String(compiled.effectiveQuery || '').trim();
  const queryExpansion = compiled.citationDoi ? { original: q, normalized: normalizeSearchText(q), contentTerms: [], matchedGroups: [], synonymTerms: [], expandedQuery: '' } : expandAcademicQuery(q);
  const page = Math.max(1, Math.min(50, Number(options.page) || 1));
  const requestedPerPage = Math.max(25, Math.min(100, Number(options.perPage) || 100));
  const yearFrom = Number(options.yearFrom) || compiled.citationYear || 0;
  const yearTo = Number(options.yearTo) || compiled.citationYear || 0;
  const sort = ['relevance', 'newest', 'oldest', 'citations'].includes(options.sort) ? options.sort : 'relevance';
  const publisherFilter = PUBLISHER_FILTERS[String(options.publisherFilter || '').toLowerCase()]
    ? String(options.publisherFilter).toLowerCase()
    : 'all';
  const quartileFilter = ['Q1', 'Q2', 'Q3', 'Q4'].includes(String(options.quartileFilter || '').toUpperCase())
    ? String(options.quartileFilter).toUpperCase()
    : 'all';
  const docTypeFilter = String(options.docTypeFilter || 'all').toLowerCase();

  const scopusKey = getSecret('scopus');
  const elsevierInstToken = getSecret('elsevier_insttoken');
  const openAlexKey = getSecret('openalex');
  const springerKey = getSecret('springer');
  const ieeeKey = getSecret('ieee');
  const scopusState = scopusKey ? 'ok' : 'missing';
  const links = buildLiteratureLinks(q);

  const dbMeta = {
    openalex: { id: 'openalex', label: 'OpenAlex', count: 0, total: 0, free: true, configured: true, hasKey: Boolean(openAlexKey), status: 'ok', note: '' },
    crossref: { id: 'crossref', label: 'Crossref', count: 0, total: 0, free: true, configured: true, status: 'ok', note: '' },
    semanticscholar: { id: 'semanticscholar', label: 'Semantic Scholar', count: 0, total: 0, free: true, configured: true, status: 'ok', note: '' },
    dblp: { id: 'dblp', label: 'DBLP', count: 0, total: 0, free: true, configured: true, status: 'ok', note: '' },
    europepmc: { id: 'europepmc', label: 'Europe PMC', count: 0, total: 0, free: true, configured: true, status: 'ok', note: '' },
    doaj: { id: 'doaj', label: 'DOAJ', count: 0, total: 0, free: true, configured: true, status: 'ok', note: '' },
    arxiv: { id: 'arxiv', label: 'arXiv', count: 0, total: 0, free: true, configured: true, status: 'ok', note: '' },
    hal: { id: 'hal', label: 'HAL Open Archive', count: 0, total: 0, free: true, configured: true, status: 'ok', note: '' },
    doab: { id: 'doab', label: 'DOAB eBooks', count: 0, total: 0, free: true, configured: true, status: 'ok', note: '' },
    openlibrary: { id: 'openlibrary', label: 'Open Library', count: 0, total: 0, free: true, configured: true, status: 'ok', note: '' },
    scopus: { id: 'scopus', label: 'Scopus', count: 0, total: 0, free: false, configured: Boolean(scopusKey), status: scopusKey ? 'ok' : 'missing_key', note: '' },
    sciencedirect: { id: 'sciencedirect', label: 'ScienceDirect', count: 0, total: 0, free: false, configured: Boolean(scopusKey), status: scopusKey ? 'ok' : 'missing_key', note: '' },
    springer: { id: 'springer', label: 'Springer Nature', count: 0, total: 0, free: false, configured: Boolean(springerKey), status: springerKey ? 'ok' : 'missing_key', note: '' },
    ieee: { id: 'ieee', label: 'IEEE Xplore', count: 0, total: 0, free: false, configured: Boolean(ieeeKey), status: ieeeKey ? 'ok' : 'missing_key', note: '' },
  };

  if (q.length < 2) {
    return {
      hits: [],
      links,
      scopus: scopusState,
      elsevierInstTokenConfigured: Boolean(elsevierInstToken),
      openalexKeyConfigured: Boolean(openAlexKey),
      springerKeyConfigured: Boolean(springerKey),
      ieeeKeyConfigured: Boolean(ieeeKey),
      databases: Object.values(dbMeta),
      totalAvailable: 0,
      page,
      hasMore: false,
      publisherFilter,
      quartileFilter,
      advancedMode: compiled.mode,
      facets: { publishers: [], journals: [], types: [], quartiles: [] },
      note: '',
    };
  }

  const buckets = {
    openalex: [],
    crossref: [],
    semanticscholar: [],
    dblp: [],
    europepmc: [],
    doaj: [],
    arxiv: [],
    hal: [],
    doab: [],
    openlibrary: [],
    scopus: [],
    sciencedirect: [],
    springer: [],
    ieee: [],
  };

  const pubSpec = publisherFilter !== 'all' ? PUBLISHER_FILTERS[publisherFilter] : null;
  const crossrefRows = Math.min(60, Math.max(requestedPerPage, pubSpec ? 50 : 45));
  const crossrefOffset = (page - 1) * crossrefRows;
  const crossrefFilters = [];
  if (yearFrom >= 1800) crossrefFilters.push(`from-pub-date:${yearFrom}`);
  if (yearTo >= 1800) crossrefFilters.push(`until-pub-date:${yearTo}`);
  if (pubSpec?.crossrefPrefix) crossrefFilters.push(`prefix:${pubSpec.crossrefPrefix}`);
  if (pubSpec?.crossrefTypes?.length) {
    for (const t of pubSpec.crossrefTypes) crossrefFilters.push(`type:${t}`);
  }
  if (docTypeFilter === 'article' && !pubSpec?.crossrefTypes) {
    crossrefFilters.push('type:journal-article');
  }
  const crossrefSort =
    sort === 'newest'
      ? '&sort=published&order=desc'
      : sort === 'oldest'
        ? '&sort=published&order=asc'
        : sort === 'citations'
          ? '&sort=is-referenced-by-count&order=desc'
          : '';
  const crossrefSelect = 'DOI,title,author,published,published-print,published-online,issued,container-title,publisher,type,is-referenced-by-count,link,license,URL,abstract';
  const crossrefUrl = compiled.citationDoi
    ? `https://api.crossref.org/works/${encodeURIComponent(compiled.citationDoi)}?mailto=research@4writing.app`
    : `https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=${crossrefRows}&offset=${crossrefOffset}&select=${crossrefSelect}&mailto=research@4writing.app` +
      (crossrefFilters.length ? `&filter=${encodeURIComponent(crossrefFilters.join(','))}` : '') +
      crossrefSort;

  const openAlexPerPage = Math.min(100, Math.max(requestedPerPage, pubSpec ? 100 : 80));
  const openAlexFilters = [];
  if (yearFrom >= 1800 && yearTo >= 1800) openAlexFilters.push(`publication_year:${yearFrom}-${yearTo}`);
  else if (yearFrom >= 1800) openAlexFilters.push(`from_publication_date:${yearFrom}-01-01`);
  else if (yearTo >= 1800) openAlexFilters.push(`to_publication_date:${yearTo}-12-31`);
  if (pubSpec?.openAlexHost) {
    openAlexFilters.push(`primary_location.source.host_organization:${pubSpec.openAlexHost}`);
  }
  if (pubSpec?.openAlexType) {
    openAlexFilters.push(`type:${pubSpec.openAlexType}`);
  } else if (docTypeFilter === 'article') {
    openAlexFilters.push('type:article');
  }
  if (compiled.citationDoi) {
    openAlexFilters.push(`doi:https://doi.org/${compiled.citationDoi}`);
  }
  const openAlexSort =
    sort === 'newest'
      ? '&sort=publication_year:desc'
      : sort === 'oldest'
        ? '&sort=publication_year:asc'
        : sort === 'citations'
          ? '&sort=cited_by_count:desc'
          : '';
  const openAlexUrl =
    `https://api.openalex.org/works?${compiled.citationDoi ? '' : `search=${encodeURIComponent(q)}&`}per-page=${openAlexPerPage}&page=${page}&mailto=research@manuskript-editor.org` +
    (openAlexKey ? `&api_key=${encodeURIComponent(openAlexKey)}` : '') +
    (openAlexFilters.length ? `&filter=${encodeURIComponent(openAlexFilters.join(','))}` : '') +
    openAlexSort;

  const epmcQueryParts = [q];
  if (yearFrom >= 1800 || yearTo >= 1800) {
    epmcQueryParts.push(`PUB_YEAR:[${yearFrom || 1800} TO ${yearTo || new Date().getFullYear() + 1}]`);
  }
  const epmcSort =
    sort === 'newest' ? 'P_PDATE_D desc' : sort === 'citations' ? 'CITED desc' : '';
  const epmcUrl =
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(epmcQueryParts.join(' AND '))}` +
    `&format=json&pageSize=75&page=${page}&resultType=core` +
    (epmcSort ? `&sort=${encodeURIComponent(epmcSort)}` : '');

  const doajUrl = `https://doaj.org/api/search/articles/${encodeURIComponent(q)}?pageSize=60&page=${page}`;
  const arxivStart = (page - 1) * 60;
  const arxivSort = sort === 'newest' ? '&sortBy=submittedDate&sortOrder=descending' : '';
  const arxivDoiId = compiled.citationDoi.match(/^10\.48550\/arxiv\.([a-z0-9.-]+)$/i)?.[1] || '';
  const arxivUrl = arxivDoiId
    ? `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivDoiId)}`
    : `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(q)}&start=${arxivStart}&max_results=60${arxivSort}`;

  const halStart = (page - 1) * 40;
  const halSort =
    sort === 'newest' ? '&sort=producedDateY_i%20desc' : sort === 'oldest' ? '&sort=producedDateY_i%20asc' : '';
  const halFq =
    yearFrom >= 1800 || yearTo >= 1800
      ? `&fq=producedDateY_i:[${yearFrom || 1800}%20TO%20${yearTo || new Date().getFullYear() + 1}]`
      : '';
  const halUrl =
    `https://api.archives-ouvertes.fr/search/?q=${encodeURIComponent(q)}&wt=json&rows=40&start=${halStart}${halFq}${halSort}` +
    `&fl=title_s,authFullName_s,producedDateY_i,journalTitle_s,doiId_s,uri_s,fileMain_s,docType_s,publisher_s,abstract_s`;

  const openLibUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=30&page=${page}`;
  const skipGenericFree = Boolean(pubSpec && publisherFilter !== 'ebooks');
  const openAlexSourceIds = new Set();
  const publisherCounts = {};

  // Single lightweight Crossref publisher-name facet query (rows=0) so buttons like "IEEE Xplore",
  // "Elsevier / ScienceDirect", "Springer Nature", "Wiley", "MDPI", etc. show true upstream corpus totals
  // (e.g. 350,000+ IEEE papers) without triggering Crossref 429 burst rate limits!
  const pubFacetKey = `${q.toLowerCase()}|${yearFrom}|${yearTo}`;
  const cachedPubFacet = PUBLISHER_FACET_CACHE.get(pubFacetKey);
  if (cachedPubFacet && Date.now() - cachedPubFacet.ts < 5 * 60 * 1000) {
    Object.assign(publisherCounts, cachedPubFacet.counts);
  }
  const pubCountTasks = !compiled.citationDoi && options.skipPublisherFacets !== true && !(cachedPubFacet && Date.now() - cachedPubFacet.ts < 5 * 60 * 1000)
    ? [
        (() => {
          const flt = [];
          if (yearFrom >= 1800) flt.push(`from-pub-date:${yearFrom}`);
          if (yearTo >= 1800) flt.push(`until-pub-date:${yearTo}`);
          const countUrl =
            `https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=0&facet=publisher-name:50` +
            (flt.length ? `&filter=${encodeURIComponent(flt.join(','))}` : '') +
            `&mailto=research@4writing.app`;
          return fetchJsonDetailed(countUrl, { headers: { 'User-Agent': '4writing-Research/2.0 (mailto:research@4writing.app)' } }, 9000)
            .then((d) => {
              const vals = d?.message?.facets?.['publisher-name']?.values || {};
              const matchers = [
                ['elsevier', /\belsevier\b/i],
                ['ieee', /\bieee\b|institute of electrical and electronics engineers/i],
                ['springer', /\bspringer\b/i],
                ['nature', /\bnature\b|macmillan/i],
                ['wiley', /\bwiley\b/i],
                ['mdpi', /\bmdpi\b/i],
                ['taylorfrancis', /\btaylor\b|informa uk|routledge|crc press/i],
                ['acm', /\bacm\b|association for computing machinery/i],
                ['acs', /\bamerican chemical society\b|\bacs\b/i],
              ];
              for (const [pubName, cnt] of Object.entries(vals)) {
                const n = Number(cnt || 0);
                if (!n) continue;
                for (const [pubId, re] of matchers) {
                  if (re.test(pubName)) {
                    publisherCounts[pubId] = (publisherCounts[pubId] || 0) + n;
                  }
                }
              }
              PUBLISHER_FACET_CACHE.set(pubFacetKey, { ts: Date.now(), counts: { ...publisherCounts } });
            })
            .catch(() => {});
        })(),
      ]
    : [];

  const tasks = [
    ...pubCountTasks,
    // 1. OpenAlex (full metadata + OA PDF + direct publisher host_organization filter)
    fetchJsonDetailed(openAlexUrl)
      .then((data) => {
        dbMeta.openalex.total = Number(data?.meta?.count || 0);
        for (const w of data.results || []) {
          const authors = (w.authorships || []).map((a) => a.author?.display_name).filter(Boolean);
          const doi = (w.doi || '').replace(/^https?:\/\/doi\.org\//i, '');
          const journal = w.primary_location?.source?.display_name || '';
          const sourceId = String(w.primary_location?.source?.id || '').replace(/^https?:\/\/openalex\.org\//i, '');
          if (sourceId) openAlexSourceIds.add(sourceId);
          const publisher = w.primary_location?.source?.host_organization_name || (pubSpec ? pubSpec.label : '');
          const docType = normalizeDocType(w.type);
          const pdfUrl = w.best_oa_location?.pdf_url || (w.open_access?.oa_url?.endsWith('.pdf') ? w.open_access.oa_url : '') || '';
          buckets.openalex.push({
            title: w.title || 'Ohne Titel',
            authors: authors.slice(0, 6).join(', '),
            authorNames: authors,
            countries: [...new Set((w.authorships || []).flatMap(a => a.countries || []))],
            keywords: (w.keywords || []).map(k => k.display_name).filter(Boolean),
            workId: String(w.id || '').split('/').pop(),
            references: (w.referenced_works || []).map(id => id.split('/').pop()),
            year: w.publication_year ? String(w.publication_year) : '',
            source: journal || publisher || 'OpenAlex',
            journal: journal || '',
            sourceId,
            venue: journal || publisher || 'OpenAlex',
            publisher: publisher || '',
            type: docType,
            typeLabel: TYPE_LABELS[docType],
            cited_by_count: Number(w.cited_by_count || 0),
            openAccess: Boolean(w.open_access?.is_oa || pdfUrl),
            pdfUrl,
            doi,
            url: w.doi || w.primary_location?.landing_page_url || w.id || '',
            abstract: '',
            quartile: '',
            quartileMetric: '',
            database: 'openalex',
            databaseLabel: 'OpenAlex',
          });
        }
      })
      .catch((err) => {
        if (err?.status === 429) {
          dbMeta.openalex.status = 'rate_limited';
          dbMeta.openalex.note = 'OpenAlex Tageslimit ohne eigenen API-Key erreicht (optional kostenlosen OpenAlex-Key eintragen).';
        } else {
          dbMeta.openalex.status = serviceStatus(err);
        }
      }),
    // 1b. Synonym / bilingual canonical expansion query on OpenAlex when domain synonyms or German terms were detected
    ...(!compiled.citationDoi && queryExpansion.expandedQuery
      ? [
          fetchJsonDetailed(
            `https://api.openalex.org/works?search=${encodeURIComponent(queryExpansion.expandedQuery)}&per-page=40&page=${page}&mailto=research@manuskript-editor.org` +
              (openAlexKey ? `&api_key=${encodeURIComponent(openAlexKey)}` : '') +
              (openAlexFilters.length ? `&filter=${encodeURIComponent(openAlexFilters.join(','))}` : '') +
              openAlexSort,
            {},
            9500
          )
            .then((data) => {
              for (const w of data.results || []) {
                const authors = (w.authorships || []).map((a) => a.author?.display_name).filter(Boolean);
                const doi = (w.doi || '').replace(/^https?:\/\/doi\.org\//i, '');
                const journal = w.primary_location?.source?.display_name || '';
                const sourceId = String(w.primary_location?.source?.id || '').replace(/^https?:\/\/openalex\.org\//i, '');
                if (sourceId) openAlexSourceIds.add(sourceId);
                const publisher = w.primary_location?.source?.host_organization_name || (pubSpec ? pubSpec.label : '');
                const docType = normalizeDocType(w.type);
                const pdfUrl = w.best_oa_location?.pdf_url || (w.open_access?.oa_url?.endsWith('.pdf') ? w.open_access.oa_url : '') || '';
                buckets.openalex.push({
                  title: w.title || 'Ohne Titel',
                  authors: authors.slice(0, 6).join(', '),
                  authorNames: authors,
                  countries: [...new Set((w.authorships || []).flatMap((a) => a.countries || []))],
                  keywords: (w.keywords || []).map((k) => k.display_name).filter(Boolean),
                  workId: String(w.id || '').split('/').pop(),
                  references: (w.referenced_works || []).map((id) => id.split('/').pop()),
                  year: w.publication_year ? String(w.publication_year) : '',
                  source: journal || publisher || 'OpenAlex',
                  journal: journal || '',
                  sourceId,
                  venue: journal || publisher || 'OpenAlex',
                  publisher: publisher || '',
                  type: docType,
                  typeLabel: TYPE_LABELS[docType],
                  cited_by_count: Number(w.cited_by_count || 0),
                  openAccess: Boolean(w.open_access?.is_oa || pdfUrl),
                  pdfUrl,
                  doi,
                  url: w.doi || w.primary_location?.landing_page_url || w.id || '',
                  abstract: '',
                  quartile: '',
                  quartileMetric: '',
                  database: 'openalex',
                  databaseLabel: 'OpenAlex',
                });
              }
            })
            .catch(() => {}),
          fetchJsonDetailed(
            `https://api.crossref.org/works?query=${encodeURIComponent(queryExpansion.expandedQuery)}&rows=30&select=${crossrefSelect}&mailto=research@4writing.app` +
              (crossrefFilters.length ? `&filter=${encodeURIComponent(crossrefFilters.join(','))}` : '') +
              crossrefSort,
            { headers: { 'User-Agent': '4writing-Research/2.0 (mailto:research@4writing.app)' } },
            9500
          )
            .then((data) => {
              for (const w of data?.message?.items || []) {
                const doi = (w.DOI || '').trim();
                const authors = (w.author || []).map((a) => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean);
                const year =
                  w.published?.['date-parts']?.[0]?.[0] ||
                  w['published-print']?.['date-parts']?.[0]?.[0] ||
                  w['published-online']?.['date-parts']?.[0]?.[0] ||
                  w.issued?.['date-parts']?.[0]?.[0] ||
                  '';
                const journal = Array.isArray(w['container-title']) ? w['container-title'][0] || '' : '';
                const publisher = String(w.publisher || '').trim() || (pubSpec ? pubSpec.label : '');
                const docType = normalizeDocType(w.type);
                const pdfLink = (w.link || []).find((l) => /pdf/i.test(l['content-type'] || '') || /\.pdf(\?|$)/i.test(l.URL || ''))?.URL || '';
                const isOaLicense = (w.license || []).some((l) => /creativecommons\.org/i.test(l.URL || ''));
                buckets.crossref.push({
                  title: stripTags(Array.isArray(w.title) ? w.title[0] : w.title) || 'Ohne Titel',
                  authors: authors.slice(0, 6).join(', '),
                  year: year ? String(year) : '',
                  source: journal || publisher || 'Crossref',
                  journal,
                  venue: journal || publisher || 'Crossref',
                  publisher,
                  type: docType,
                  typeLabel: TYPE_LABELS[docType],
                  cited_by_count: Number(w['is-referenced-by-count'] || 0),
                  openAccess: Boolean(isOaLicense || pdfLink),
                  pdfUrl: pdfLink,
                  doi,
                  url: doi ? `https://doi.org/${doi}` : w.URL || '',
                  abstract: stripTags(w.abstract || '').slice(0, 420),
                  quartile: '',
                  quartileMetric: '',
                  database: 'crossref',
                  databaseLabel: 'Crossref',
                });
              }
            })
            .catch(() => {}),
        ]
      : []),

    // 2. Crossref (millions of publisher records: direct DOI prefix filter for IEEE/Elsevier/Springer/Wiley + direct DOI lookup)
    fetchJsonDetailed(crossrefUrl, { headers: { 'User-Agent': '4writing-Research/2.0 (mailto:research@4writing.app)' } }, 11000)
      .then((data) => {
        const items = compiled.citationDoi
          ? (data?.message ? [data.message] : [])
          : (data?.message?.items || []);
        dbMeta.crossref.total = compiled.citationDoi ? items.length : Number(data?.message?.['total-results'] || 0);
        for (const w of items) {
          const doi = (w.DOI || '').trim();
          const authors = (w.author || []).map((a) => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean);
          const year =
            w.published?.['date-parts']?.[0]?.[0] ||
            w['published-print']?.['date-parts']?.[0]?.[0] ||
            w['published-online']?.['date-parts']?.[0]?.[0] ||
            w.issued?.['date-parts']?.[0]?.[0] ||
            '';
          const journal = Array.isArray(w['container-title']) ? w['container-title'][0] || '' : '';
          const publisher = String(w.publisher || '').trim() || (pubSpec ? pubSpec.label : '');
          const docType = normalizeDocType(w.type);
          const pdfLink = (w.link || []).find((l) => /pdf/i.test(l['content-type'] || '') || /\.pdf(\?|$)/i.test(l.URL || ''))?.URL || '';
          const isOaLicense = (w.license || []).some((l) => /creativecommons\.org/i.test(l.URL || ''));
          buckets.crossref.push({
            title: stripTags(Array.isArray(w.title) ? w.title[0] : w.title) || 'Ohne Titel',
            authors: authors.slice(0, 6).join(', '),
            year: year ? String(year) : '',
            source: journal || publisher || 'Crossref',
            journal,
            venue: journal || publisher || 'Crossref',
            publisher,
            type: docType,
            typeLabel: TYPE_LABELS[docType],
            cited_by_count: Number(w['is-referenced-by-count'] || 0),
            openAccess: Boolean(isOaLicense || pdfLink),
            pdfUrl: pdfLink,
            doi,
            url: doi ? `https://doi.org/${doi}` : w.URL || '',
            abstract: stripTags(w.abstract || '').slice(0, 420),
            quartile: '',
            quartileMetric: '',
            database: 'crossref',
            databaseLabel: 'Crossref',
          });
        }
      })
      .catch(err => { dbMeta.crossref.status = serviceStatus(err); }),
  ];

  if (!skipGenericFree && publisherFilter !== 'ebooks') {
    tasks.push(
      // 3. Europe PMC
      fetchJsonDetailed(epmcUrl)
        .then((data) => {
          dbMeta.europepmc.total = Number(data?.hitCount || 0);
          for (const r of data.resultList?.result || []) {
            const doi = (r.doi || '').trim();
            const journal = r.journalInfo?.journal?.title || r.journalTitle || r.bookOrReportDetails?.publisher || '';
            const publisher = r.journalInfo?.journal?.publisher || r.bookOrReportDetails?.publisher || (r.source === 'PPR' ? 'Europe PMC Preprint' : '');
            const isOa = r.isOpenAccess === 'Y' || r.inEPMC === 'Y';
            const urls = r.fullTextUrlList?.fullTextUrl || [];
            const pdfObj = urls.find((u) => u.documentStyle === 'pdf' && u.url);
            const pmcPdf = r.pmcid && isOa ? `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${encodeURIComponent(r.pmcid)}&blobtype=pdf` : '';
            const pdfUrl = pdfObj?.url || pmcPdf;
            const landingUrl =
              (doi ? `https://doi.org/${doi}` : '') ||
              (r.pmcid ? `https://europepmc.org/article/PMC/${r.pmcid}` : '') ||
              (r.pmid ? `https://europepmc.org/article/MED/${r.pmid}` : '') ||
              urls[0]?.url ||
              '';
            const docType = normalizeDocType(r.pubTypeList?.pubType?.[0] || r.pubType || (r.source === 'PPR' ? 'preprint' : 'article'));
            buckets.europepmc.push({
              title: stripTags(r.title) || 'Ohne Titel',
              authors: String(r.authorString || '').replace(/\.$/, ''),
              year: r.pubYear ? String(r.pubYear) : '',
              source: journal || 'Europe PMC',
              journal,
              venue: journal || 'Europe PMC',
              publisher,
              type: docType,
              typeLabel: TYPE_LABELS[docType],
              cited_by_count: Number(r.citedByCount || 0),
              openAccess: Boolean(isOa || pdfUrl),
              pdfUrl,
              doi,
              url: landingUrl,
              abstract: stripTags(r.abstractText || '').slice(0, 420),
              database: 'europepmc',
              databaseLabel: 'Europe PMC',
            });
          }
        })
        .catch(err => { dbMeta.europepmc.status = serviceStatus(err); }),
      // 4. DOAJ
      fetchJsonDetailed(doajUrl)
        .then((data) => {
          dbMeta.doaj.total = Number(data?.total || 0);
          for (const item of data.results || []) {
            const b = item.bibjson || {};
            if (!b.title) continue;
            const authors = (b.author || []).map((a) => a.name).filter(Boolean);
            const doi = (b.identifier || []).find((i) => i.type === 'doi')?.id || '';
            const journal = b.journal?.title || '';
            const publisher = b.journal?.publisher || '';
            const linksList = b.link || [];
            const pdfLink = linksList.find((l) => /pdf/i.test(l.content_type || '') || /\.pdf(\?|$)/i.test(l.url || ''))?.url || '';
            const fullLink = linksList.find((l) => l.type === 'fulltext')?.url || linksList[0]?.url || '';
            const yr = String(b.year || '');
            if (yearFrom && yr && Number(yr) < yearFrom) continue;
            if (yearTo && yr && Number(yr) > yearTo) continue;
            buckets.doaj.push({
              title: stripTags(b.title),
              authors: authors.slice(0, 6).join(', '),
              year: yr,
              source: journal || publisher || 'DOAJ',
              journal,
              venue: journal || publisher || 'DOAJ',
              publisher,
              type: 'article',
              typeLabel: TYPE_LABELS.article,
              cited_by_count: 0,
              openAccess: true,
              pdfUrl: pdfLink,
              doi,
              url: (doi ? `https://doi.org/${doi}` : '') || fullLink || `https://doaj.org/article/${item.id}`,
              abstract: stripTags(b.abstract || '').slice(0, 420),
              database: 'doaj',
              databaseLabel: 'DOAJ',
            });
          }
        })
        .catch(err => { dbMeta.doaj.status = serviceStatus(err); }),
      // 5. arXiv
      fetchText(arxivUrl)
        .then((xml) => {
          const totalMatch = /<opensearch:totalResults[^>]*>(\d+)<\/opensearch:totalResults>/i.exec(xml);
          dbMeta.arxiv.total = totalMatch ? Number(totalMatch[1]) : 0;
          for (const item of parseArxivAtom(xml)) {
            const yr = Number(item.year) || 0;
            if (yearFrom && yr && yr < yearFrom) continue;
            if (yearTo && yr && yr > yearTo) continue;
            buckets.arxiv.push(item);
          }
        })
        .catch(err => { dbMeta.arxiv.status = serviceStatus(err); }),
      // 6. HAL Open Archive
      fetchJsonDetailed(halUrl)
        .then((data) => {
          dbMeta.hal.total = Number(data?.response?.numFound || 0);
          for (const doc of data.response?.docs || []) {
            const title = Array.isArray(doc.title_s) ? doc.title_s[0] : doc.title_s;
            if (!title) continue;
            const authors = Array.isArray(doc.authFullName_s) ? doc.authFullName_s : [];
            const journal = doc.journalTitle_s || '';
            const publisher = Array.isArray(doc.publisher_s) ? doc.publisher_s[0] || '' : doc.publisher_s || '';
            const doi = doc.doiId_s || '';
            const pdfUrl = doc.fileMain_s || '';
            const docType = normalizeDocType(doc.docType_s);
            buckets.hal.push({
              title: stripTags(title),
              authors: authors.slice(0, 6).join(', '),
              year: doc.producedDateY_i ? String(doc.producedDateY_i) : '',
              source: journal || publisher || 'HAL Open Archive',
              journal,
              venue: journal || publisher || 'HAL Open Archive',
              publisher: publisher || (journal ? '' : 'HAL (CCSD)'),
              type: docType,
              typeLabel: TYPE_LABELS[docType],
              cited_by_count: 0,
              openAccess: Boolean(pdfUrl),
              pdfUrl,
              doi,
              url: doc.uri_s || (doi ? `https://doi.org/${doi}` : ''),
              abstract: stripTags(Array.isArray(doc.abstract_s) ? doc.abstract_s[0] : doc.abstract_s || '').slice(0, 420),
              database: 'hal',
              databaseLabel: 'HAL',
            });
          }
        })
        .catch(err => { dbMeta.hal.status = serviceStatus(err); }),
      // 8. Semantic Scholar
      fetchJsonDetailed(
        `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(q)}&offset=${(page - 1) * 30}&limit=30&fields=title,authors,year,venue,publicationVenue,citationCount,isOpenAccess,openAccessPdf,externalIds,url,abstract,publicationTypes` +
          (yearFrom >= 1800 || yearTo >= 1800 ? `&year=${yearFrom || 1800}-${yearTo || new Date().getFullYear() + 1}` : ''),
        {},
        9500
      )
        .then((data) => {
          dbMeta.semanticscholar.total = Number(data?.total || 0);
          for (const p of data?.data || []) {
            if (!p?.title) continue;
            const doi = String(p.externalIds?.DOI || '').trim();
            const venue = p.publicationVenue?.name || p.venue || '';
            const authors = (p.authors || []).map((a) => a?.name).filter(Boolean);
            const pubType = Array.isArray(p.publicationTypes) ? p.publicationTypes[0] || '' : '';
            const docType = normalizeDocType(pubType || p.publicationVenue?.type || 'article');
            const pdfUrl = p.openAccessPdf?.url || '';
            buckets.semanticscholar.push({
              title: stripTags(p.title),
              authors: authors.slice(0, 6).join(', '),
              year: p.year ? String(p.year) : '',
              source: venue || 'Semantic Scholar',
              journal: venue,
              venue: venue || 'Semantic Scholar',
              publisher: /ieee/i.test(venue)
                ? 'IEEE'
                : /springer|lncs|lecture notes/i.test(venue)
                  ? 'Springer Nature'
                  : /elsevier|sciencedirect/i.test(venue)
                    ? 'Elsevier'
                    : /acm/i.test(venue)
                      ? 'ACM'
                      : '',
              type: docType,
              typeLabel: TYPE_LABELS[docType],
              cited_by_count: Number(p.citationCount || 0),
              openAccess: Boolean(p.isOpenAccess || pdfUrl),
              pdfUrl,
              doi,
              url: doi ? `https://doi.org/${doi}` : p.url || '',
              abstract: stripTags(p.abstract || '').slice(0, 420),
              database: 'semanticscholar',
              databaseLabel: 'Semantic Scholar',
            });
          }
        })
        .catch((err) => {
          if (err?.status === 429) dbMeta.semanticscholar.status = 'rate_limited';
          else dbMeta.semanticscholar.status = serviceStatus(err);
        }),
      // 9. DBLP
      fetchJsonDetailed(
        `https://dblp.org/search/publ/api?q=${encodeURIComponent(q)}&format=json&h=35&f=${(page - 1) * 35}`,
        {},
        9500
      )
        .then((data) => {
          const hitsObj = data?.result?.hits;
          dbMeta.dblp.total = Number(hitsObj?.['@total'] || 0);
          const list = Array.isArray(hitsObj?.hit) ? hitsObj.hit : hitsObj?.hit ? [hitsObj.hit] : [];
          for (const h of list) {
            const info = h?.info || {};
            if (!info.title) continue;
            const yr = String(info.year || '');
            if (yearFrom && yr && Number(yr) < yearFrom) continue;
            if (yearTo && yr && Number(yr) > yearTo) continue;
            const rawAuth = info.authors?.author;
            const authArr = Array.isArray(rawAuth) ? rawAuth : rawAuth ? [rawAuth] : [];
            const authors = authArr.map((a) => (typeof a === 'string' ? a : a?.text || '')).filter(Boolean);
            const doi = String(info.doi || '').trim();
            const venue = Array.isArray(info.venue) ? info.venue.join(' · ') : String(info.venue || '');
            const publisher =
              String(info.publisher || '').trim() ||
              (/ieee/i.test(venue) ? 'IEEE' : /springer|lncs/i.test(venue) ? 'Springer Nature' : /elsevier/i.test(venue) ? 'Elsevier' : /acm/i.test(venue) ? 'ACM' : '');
            const docType = normalizeDocType(info.type);
            buckets.dblp.push({
              title: stripTags(info.title).replace(/\.$/, ''),
              authors: authors.slice(0, 6).join(', '),
              year: yr,
              source: venue || publisher || 'DBLP',
              journal: venue,
              venue: venue || publisher || 'DBLP',
              publisher,
              type: docType,
              typeLabel: TYPE_LABELS[docType],
              cited_by_count: 0,
              openAccess: info.access === 'open',
              pdfUrl: '',
              doi,
              url: doi ? `https://doi.org/${doi}` : info.ee || info.url || '',
              abstract: '',
              database: 'dblp',
              databaseLabel: 'DBLP',
            });
          }
        })
        .catch(err => { dbMeta.dblp.status = serviceStatus(err); })
    );
  }

  // eBooks & Books sources (always included for 'all' and 'ebooks')
  if (!skipGenericFree) {
    tasks.push(
      fetchJsonDetailed(openLibUrl)
        .then((data) => {
          dbMeta.openlibrary.total = Number(data?.numFound || 0);
          for (const doc of data.docs || []) {
            if (!doc.title) continue;
            const yr = doc.first_publish_year ? String(doc.first_publish_year) : '';
            if (yearFrom && yr && Number(yr) < yearFrom) continue;
            if (yearTo && yr && Number(yr) > yearTo) continue;
            const publisher = Array.isArray(doc.publisher) ? doc.publisher[0] || '' : '';
            const isbn = Array.isArray(doc.isbn) ? doc.isbn[0] || '' : '';
            buckets.openlibrary.push({
              title: doc.title + (doc.subtitle ? `: ${doc.subtitle}` : ''),
              authors: Array.isArray(doc.author_name) ? doc.author_name.slice(0, 5).join(', ') : '',
              year: yr,
              source: isbn ? `${publisher || 'Buch'} (ISBN ${isbn})` : publisher || 'Open Library',
              journal: '',
              venue: publisher || 'Open Library',
              publisher: publisher || 'Open Library',
              type: 'book',
              typeLabel: TYPE_LABELS.book,
              cited_by_count: 0,
              openAccess: Boolean(doc.ebook_access === 'public'),
              pdfUrl: '',
              doi: '',
              url: doc.key ? `https://openlibrary.org${doc.key}` : '',
              abstract: '',
              database: 'openlibrary',
              databaseLabel: 'Open Library',
            });
          }
        })
        .catch(err => { dbMeta.openlibrary.status = serviceStatus(err); }),
      fetchJsonDetailed(
        `https://directory.doabooks.org/rest/search?query=${encodeURIComponent(q)}&expand=metadata&limit=25&offset=${(page - 1) * 25}`,
        {},
        9500
      )
        .then((data) => {
          const list = Array.isArray(data) ? data : [];
          dbMeta.doab.total = list.length >= 25 ? page * 25 + 25 : (page - 1) * 25 + list.length;
          for (const item of list) {
            const meta = Array.isArray(item?.metadata) ? item.metadata : [];
            const first = (key) => meta.find((m) => m.key === key)?.value || '';
            const all = (key) => meta.filter((m) => m.key === key).map((m) => m.value).filter(Boolean);
            const title = stripTags(first('dc.title') || item?.name || '');
            if (!title) continue;
            const yr = String(first('dc.date.issued') || '').slice(0, 4);
            if (yearFrom && yr && Number(yr) < yearFrom) continue;
            if (yearTo && yr && Number(yr) > yearTo) continue;
            const authors = all('dc.contributor.author').concat(all('dc.contributor.editor'));
            const publisher = first('publisher.name') || first('dc.publisher') || 'DOAB eBooks';
            const doiRaw = first('oapen.identifier.doi') || all('dc.identifier.uri').find((u) => /doi\.org\//i.test(u)) || '';
            const doi = String(doiRaw).replace(/^https?:\/\/doi\.org\//i, '').trim();
            const uri = all('dc.identifier.uri').find((u) => /^https?:\/\//i.test(u)) || (item?.handle ? `https://directory.doabooks.org/handle/${item.handle}` : '');
            const pdfUrl = all('dc.identifier.uri').find((u) => /\.pdf(\?|$)/i.test(u)) || '';
            buckets.doab.push({
              title,
              authors: authors.slice(0, 6).join(', '),
              year: yr,
              source: `${publisher} (eBook)`,
              journal: '',
              venue: publisher,
              publisher,
              type: 'book',
              typeLabel: 'eBook / Monografie',
              cited_by_count: 0,
              openAccess: true,
              pdfUrl,
              doi,
              url: doi ? `https://doi.org/${doi}` : uri,
              abstract: stripTags(first('dc.description.abstract') || '').slice(0, 420),
              database: 'doab',
              databaseLabel: 'DOAB eBooks',
            });
          }
        })
        .catch(err => { dbMeta.doab.status = serviceStatus(err); })
    );
  }



  const elsevierHeaders = {
    'X-ELS-APIKey': scopusKey,
    ...(elsevierInstToken ? { 'X-ELS-Insttoken': elsevierInstToken } : {}),
  };

  if (scopusKey) {
    const scopusStart = (page - 1) * 25;
    tasks.push(
      fetchJsonDetailed(
        `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(`TITLE-ABS-KEY(${q})`)}&count=25&start=${scopusStart}`,
        { headers: elsevierHeaders }
      )
        .then((data) => {
          dbMeta.scopus.total = Number(data['search-results']?.['opensearch:totalResults'] || 0);
          for (const e of data['search-results']?.entry || []) {
            if (e.error) continue;
            const doi = (e['prism:doi'] || '').trim();
            const journal = e['prism:publicationName'] || '';
            buckets.scopus.push({
              title: e['dc:title'] || 'Ohne Titel',
              authors: e['dc:creator'] || '',
              year: String(e['prism:coverDate'] || '').slice(0, 4),
              source: journal || 'Scopus',
              journal,
              venue: journal || 'Scopus',
              publisher: e['prism:publisher'] || 'Elsevier / Scopus',
              type: normalizeDocType(e.subtypeDescription || e['prism:aggregationType']),
              typeLabel: TYPE_LABELS[normalizeDocType(e.subtypeDescription || e['prism:aggregationType'])],
              cited_by_count: Number(e['citedby-count'] || 0),
              openAccess: Boolean(e.openaccessFlag),
              pdfUrl: '',
              doi,
              url: doi ? `https://doi.org/${doi}` : e.link?.find((l) => l['@ref'] === 'scopus')?.['@href'] || '',
              abstract: '',
              database: 'scopus',
              databaseLabel: 'Scopus',
            });
          }
        })
        .catch(err => { dbMeta.scopus.status = serviceStatus(err); }),

      fetchJsonDetailed(
        `https://api.elsevier.com/content/search/sciencedirect?query=${encodeURIComponent(q)}&count=25&start=${scopusStart}`,
        { headers: elsevierHeaders }
      )
        .then((data) => {
          dbMeta.sciencedirect.total = Number(data['search-results']?.['opensearch:totalResults'] || 0);
          for (const e of data['search-results']?.entry || []) {
            if (e.error) continue;
            const doi = (e['prism:doi'] || '').trim();
            const journal = e['prism:publicationName'] || '';
            const sdUrl = e.link?.find((l) => l['@ref'] === 'scidir')?.['@href'] || (doi ? `https://doi.org/${doi}` : '');
            const docType = normalizeDocType(e['prism:aggregationType'] || 'article');
            buckets.sciencedirect.push({
              title: stripTags(e['dc:title'] || 'Ohne Titel'),
              authors: e['dc:creator'] || '',
              year: String(e['prism:coverDate'] || '').slice(0, 4),
              source: journal || 'ScienceDirect',
              journal,
              venue: journal || 'ScienceDirect',
              publisher: 'Elsevier (ScienceDirect)',
              type: docType,
              typeLabel: TYPE_LABELS[docType],
              cited_by_count: 0,
              openAccess: Boolean(e.openaccess),
              pdfUrl: '',
              doi,
              url: sdUrl,
              abstract: stripTags(e['prism:teaser'] || '').slice(0, 420),
              database: 'sciencedirect',
              databaseLabel: 'ScienceDirect',
            });
          }
        })
        .catch(err => { dbMeta.sciencedirect.status = serviceStatus(err); })
    );
  }

  if (springerKey) {
    const start = (page - 1) * 25 + 1;
    tasks.push(
      fetchJsonDetailed(
        `https://api.springernature.com/meta/v2/json?q=${encodeURIComponent(q)}&p=25&s=${start}&api_key=${encodeURIComponent(springerKey)}`
      )
        .then((data) => {
          dbMeta.springer.total = Number(data?.result?.[0]?.total || 0);
          for (const r of data?.records || []) {
            if (!r?.title) continue;
            const doi = String(r.doi || '').trim();
            const authors = (r.creators || []).map((c) => c.creator).filter(Boolean);
            const journal = r.publicationName || '';
            const docType = normalizeDocType(r.contentType || r.publicationType);
            const pdfUrl = (r.url || []).find((u) => u.format === 'pdf')?.value || '';
            const htmlUrl = (r.url || []).find((u) => u.format === 'html')?.value || (doi ? `https://doi.org/${doi}` : '');
            buckets.springer.push({
              title: stripTags(r.title),
              authors: authors.slice(0, 6).join(', '),
              year: String(r.publicationDate || '').slice(0, 4),
              source: journal || 'Springer Nature',
              journal,
              venue: journal || 'Springer Nature',
              publisher: r.publisher || 'Springer Nature',
              type: docType,
              typeLabel: TYPE_LABELS[docType],
              cited_by_count: 0,
              openAccess: String(r.openaccess || '').toLowerCase() === 'true',
              pdfUrl,
              doi,
              url: htmlUrl,
              abstract: stripTags(r.abstract || '').slice(0, 420),
              database: 'springer',
              databaseLabel: 'Springer Nature',
            });
          }
        })
        .catch(err => { dbMeta.springer.status = serviceStatus(err); })
    );
  }

  if (ieeeKey) {
    const start = (page - 1) * 25 + 1;
    tasks.push(
      fetchJsonDetailed(
        `https://ieeexploreapi.ieee.org/api/v1/search/articles?querytext=${encodeURIComponent(q)}&max_records=25&start_record=${start}&apikey=${encodeURIComponent(ieeeKey)}`
      )
        .then((data) => {
          dbMeta.ieee.total = Number(data?.total_records || 0);
          for (const a of data?.articles || []) {
            if (!a?.title) continue;
            const doi = String(a.doi || '').trim();
            const authors = (a.authors?.authors || []).map((x) => x.full_name).filter(Boolean);
            const journal = a.publication_title || '';
            const docType = normalizeDocType(a.content_type);
            buckets.ieee.push({
              title: stripTags(a.title),
              authors: authors.slice(0, 6).join(', '),
              year: a.publication_year ? String(a.publication_year) : '',
              source: journal || 'IEEE Xplore',
              journal,
              venue: journal || 'IEEE Xplore',
              publisher: a.publisher || 'IEEE',
              type: docType,
              typeLabel: TYPE_LABELS[docType],
              cited_by_count: Number(a.citing_paper_count || 0),
              openAccess: String(a.access_type || '').toUpperCase() === 'OPEN_ACCESS',
              pdfUrl: a.pdf_url || '',
              doi,
              url: a.html_url || (doi ? `https://doi.org/${doi}` : ''),
              abstract: stripTags(a.abstract || '').slice(0, 420),
              database: 'ieee',
              databaseLabel: 'IEEE Xplore',
            });
          }
        })
        .catch(err => { dbMeta.ieee.status = serviceStatus(err); })
    );
  }

  await Promise.all(tasks);

  // Enrich OpenAlex sources with transparent Journal Quartile estimates (Q1-Q4 from 2yr_mean_citedness & h_index)
  const sourceMetricsById = new Map();
  const sourceMetricsByName = new Map();
  if (openAlexSourceIds.size > 0) {
    const idsBatch = [...openAlexSourceIds].slice(0, 45).join('|');
    const srcUrl =
      `https://api.openalex.org/sources?filter=openalex:${encodeURIComponent(idsBatch)}&per-page=50&select=id,display_name,summary_stats&mailto=research@manuskript-editor.org` +
      (openAlexKey ? `&api_key=${encodeURIComponent(openAlexKey)}` : '');
    const srcData = await fetchJsonDetailed(srcUrl, {}, 6500).catch(() => null);
    for (const s of srcData?.results || []) {
      const sid = String(s.id || '').replace(/^https?:\/\/openalex\.org\//i, '');
      const stats = s.summary_stats || {};
      const qInfo = classifyJournalQuartile({
        meanCitedness2yr: stats['2yr_mean_citedness'],
        hIndex: stats.h_index,
      });
      if (sid && qInfo.quartile) sourceMetricsById.set(sid, qInfo);
      if (s.display_name && qInfo.quartile) {
        sourceMetricsByName.set(String(s.display_name).toLowerCase(), qInfo);
      }
    }
  }

  // Interleave databases round-robin and merge duplicate metadata (e.g., preserve OA PDF URL + publisher + citations + quartile!)
  const order = [
    'openalex',
    'crossref',
    'semanticscholar',
    'dblp',
    'europepmc',
    'doaj',
    'arxiv',
    'hal',
    'doab',
    'openlibrary',
    ...(scopusKey ? ['scopus', 'sciencedirect'] : []),
    ...(springerKey ? ['springer'] : []),
    ...(ieeeKey ? ['ieee'] : []),
  ];
  const byDedup = new Map();
  let hits = [];
  let rawCount = 0;
  const maxLen = Math.max(...order.map((db) => buckets[db].length), 0);
  const firstAuthorSurname = (authorsStr) => {
    const first = String(authorsStr || '').split(/,|;| and /i)[0].trim();
    const parts = first.split(/\s+/).filter(Boolean);
    return (parts[parts.length - 1] || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}]+/gu, '');
  };

  for (let i = 0; i < maxLen; i++) {
    for (const db of order) {
      const item = buckets[db][i];
      if (!item) continue;
      rawCount++;
      if (item.type === 'article' && !item.quartile) {
        const qInfo =
          (item.sourceId && sourceMetricsById.get(item.sourceId)) ||
          (item.journal && sourceMetricsByName.get(String(item.journal).toLowerCase())) ||
          null;
        if (qInfo) {
          item.quartile = qInfo.quartile;
          item.quartileMetric = qInfo.metric;
        }
      }
      const doiKey = item.doi && 'doi:' + item.doi.toLowerCase();
      const normTitle = normalizeSearchText(item.title);
      const titleKey = 'title:' + normTitle + '|' + (item.year || '');
      const surname = firstAuthorSurname(item.authors);
      const authorTitleKey = normTitle.length >= 20 && surname ? `ta:${normTitle}|${surname}` : '';
      const titleMatch = byDedup.get(titleKey) || (authorTitleKey && byDedup.get(authorTitleKey));
      const existing = (doiKey && byDedup.get(doiKey)) ||
        (titleMatch && !(titleMatch.doi && item.doi && titleMatch.doi.toLowerCase() !== item.doi.toLowerCase()) && titleMatch);
      if (existing) {
        if (!existing.databases.includes(db)) existing.databases.push(db);
        if (!existing.doi && item.doi) { existing.doi = item.doi; byDedup.set(doiKey, existing); }
        if (!existing.pdfUrl && item.pdfUrl) existing.pdfUrl = item.pdfUrl;
        if (!existing.openAccess && item.openAccess) existing.openAccess = true;
        if (!existing.publisher && item.publisher) existing.publisher = item.publisher;
        if (!existing.journal && item.journal) existing.journal = item.journal;
        if (!existing.abstract && item.abstract) existing.abstract = item.abstract;
        if (!existing.workId && item.workId) existing.workId = item.workId;
        if (!existing.keywords?.length && item.keywords?.length) existing.keywords = item.keywords;
        if (!existing.quartile && item.quartile) {
          existing.quartile = item.quartile;
          existing.quartileMetric = item.quartileMetric || '';
        }
        if (item.cited_by_count > existing.cited_by_count) existing.cited_by_count = item.cited_by_count;
        if (i < (existing._sourceRank ?? 999)) existing._sourceRank = i;
        if (db !== existing.database && !existing.alsoIn.includes(item.databaseLabel)) existing.alsoIn.push(item.databaseLabel);
        continue;
      }
      const enriched = { ...item, databases: [db], alsoIn: [], _sourceRank: i };
      byDedup.set(titleKey, enriched);
      if (authorTitleKey) byDedup.set(authorTitleKey, enriched);
      if (doiKey) byDedup.set(doiKey, enriched);
      hits.push(enriched);
    }
  }
  const dedupStats = {
    rawCount,
    uniqueCount: hits.length,
    mergedCount: Math.max(0, rawCount - hits.length),
  };

  // Apply Boolean NOT / field constraints / quartile filter post-filtering
  if (compiled.notTerms.length || compiled.fieldConstraints.length || quartileFilter !== 'all') {
    hits = hits.filter((h) => {
      const hayAll = `${h.title} ${h.authors} ${h.journal} ${h.publisher} ${h.abstract}`.toLowerCase();
      for (const nt of compiled.notTerms) {
        if (nt && hayAll.includes(nt)) return false;
      }
      for (const fc of compiled.fieldConstraints) {
        if (!fc.term) continue;
        if (fc.field === 'title' && !String(h.title || '').toLowerCase().includes(fc.term)) return false;
        if (fc.field === 'author' && !String(h.authors || '').toLowerCase().includes(fc.term)) return false;
        if (fc.field === 'venue' && !`${h.journal} ${h.venue} ${h.publisher}`.toLowerCase().includes(fc.term)) return false;
      }
      if (quartileFilter !== 'all') {
        if (h.type !== 'article' || h.quartile !== quartileFilter) return false;
      }
      return true;
    });
  }

  if (compiled.citationDoi) hits = hits.filter(h => h.doi?.toLowerCase() === compiled.citationDoi.toLowerCase());
  if (sort === 'relevance') {
    hits.sort((a, b) => scoreLiteratureHit(b, queryExpansion, { citationDoi: compiled.citationDoi }) - scoreLiteratureHit(a, queryExpansion, { citationDoi: compiled.citationDoi }));
  }
  for (const h of hits) delete h._sourceRank;
  for (const db of order) {
    dbMeta[db].count = hits.filter(h => h.databases.includes(db)).length;
  }
  for (const db of ['europepmc','doaj','arxiv','hal','semanticscholar','dblp']) {
    if (skipGenericFree || publisherFilter === 'ebooks') dbMeta[db].status = 'skipped';
  }
  if (skipGenericFree) for (const db of ['openlibrary','doab']) dbMeta[db].status = 'skipped';
  for (const info of Object.values(dbMeta)) info.queried = !['skipped','missing_key'].includes(info.status);

  const pubCounts = new Map();
  const journalCounts = new Map();
  const typeCounts = new Map();
  const quartileCounts = new Map();
  for (const h of hits) {
    if (h.publisher) pubCounts.set(h.publisher, (pubCounts.get(h.publisher) || 0) + 1);
    if (h.journal) journalCounts.set(h.journal, (journalCounts.get(h.journal) || 0) + 1);
    if (h.type) typeCounts.set(h.type, (typeCounts.get(h.type) || 0) + 1);
    if (h.quartile) quartileCounts.set(h.quartile, (quartileCounts.get(h.quartile) || 0) + 1);
  }
  const topFacet = (map, limit = 60) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([value, count]) => ({ value, count }));

  const databases = Object.values(dbMeta);
  const totalAvailable = pubSpec && publisherCounts[publisherFilter]
    ? Math.max(publisherCounts[publisherFilter], databases.reduce((sum, d) => sum + (d.total || 0), 0))
    : databases.reduce((sum, d) => sum + (d.total || 0), 0);
  const activeLabels = databases.filter((d) => d.count > 0).map((d) => `${d.label} (${d.count})`);
  const hasMore =
    (pubSpec && totalAvailable > page * requestedPerPage) ||
    databases.some((d) => d.count >= 20 && (d.total === 0 || d.total > page * 40));

  return {
    hits,
    links,
    scopus: scopusState,
    elsevierInstTokenConfigured: Boolean(elsevierInstToken),
    openalexKeyConfigured: Boolean(openAlexKey),
    springerKeyConfigured: Boolean(springerKey),
    ieeeKeyConfigured: Boolean(ieeeKey),
    databases,
    publisherCounts,
    totalAvailable,
    page,
    hasMore,
    publisherFilter,
    quartileFilter,
    advancedMode: compiled.mode,
    dedupStats,
    queryExpansion: {
      expandedQuery: queryExpansion.expandedQuery,
      matchedGroups: queryExpansion.matchedGroups,
    },
    facets: {
      publishers: topFacet(pubCounts, 80),
      journals: topFacet(journalCounts, 80),
      types: topFacet(typeCounts, 12).map((t) => ({ ...t, label: TYPE_LABELS[t.value] || t.value })),
      quartiles: ['Q1', 'Q2', 'Q3', 'Q4']
        .map((qKey) => ({ value: qKey, count: quartileCounts.get(qKey) || 0 }))
        .filter((x) => x.count > 0),
    },
    note: activeLabels.length
      ? `${hits.length} Treffer geladen${pubSpec ? ` (${pubSpec.label})` : ''} aus ${activeLabels.join(', ')}`
      : '',
  };
}

// Resolve a legal Open Access PDF URL via Unpaywall, OpenAlex, arXiv & Europe PMC for any DOI or title
export async function resolveOpenAccessPdf({ doi = '', url = '', title = '' } = {}) {
  const cleanDoi = String(doi || '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim();
  const cleanTitle = String(title || '').trim();
  const directUrl = String(url || '').trim();
  if (directUrl && (/\.pdf(\?|$)/i.test(directUrl) || /arxiv\.org\/pdf\//i.test(directUrl))) {
    return { ok: true, pdfUrl: directUrl, source: 'direct' };
  }
  const arxivMatch = /arxiv\.org\/abs\/([0-9]{4}\.[0-9]{4,5}(?:v\d+)?)/i.exec(directUrl)
    || /^10\.48550\/arXiv\.([0-9]{4}\.[0-9]{4,5}(?:v\d+)?)$/i.exec(cleanDoi);
  if (arxivMatch) {
    return { ok: true, pdfUrl: `https://arxiv.org/pdf/${arxivMatch[1]}.pdf`, source: 'arxiv' };
  }
  if (!cleanDoi && cleanTitle.length < 6) {
    return { ok: false, pdfUrl: '', message: 'Kein direktes Open-Access-PDF und weder DOI noch ausreichender Titel vorhanden.' };
  }
  // 1. Unpaywall (official open-access PDF locator by DOI)
  if (cleanDoi) {
    try {
      const data = await fetchJsonDetailed(
        `https://api.unpaywall.org/v2/${encodeURIComponent(cleanDoi)}?email=research@manuskript-editor.org`,
        {},
        7000
      );
      const best = data?.best_oa_location;
      const allLocs = Array.isArray(data?.oa_locations) ? data.oa_locations : [];
      const pdfUrl =
        best?.url_for_pdf ||
        allLocs.find((l) => l.url_for_pdf)?.url_for_pdf ||
        '';
      if (pdfUrl) {
        return {
          ok: true,
          pdfUrl,
          landingUrl: best?.url_for_landing_page || `https://doi.org/${cleanDoi}`,
          source: 'unpaywall',
        };
      }
    } catch {
      // fall through
    }
  }
  // 2. OpenAlex (by DOI or title)
  try {
    const oaEndpoint = cleanDoi
      ? `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(cleanDoi)}`
      : `https://api.openalex.org/works?search=${encodeURIComponent(cleanTitle)}&per-page=3&mailto=research@4writing.app`;
    const oaData = await fetchJsonDetailed(oaEndpoint, {}, 7000);
    const work = cleanDoi ? oaData : oaData?.results?.[0];
    const pdfUrl =
      work?.best_oa_location?.pdf_url ||
      work?.primary_location?.pdf_url ||
      work?.open_access?.oa_url ||
      '';
    if (pdfUrl && (/\.pdf(\?|$)/i.test(pdfUrl) || /arxiv\.org|pmc|europepmc|hal\.|zenodo\.org/i.test(pdfUrl))) {
      return {
        ok: true,
        pdfUrl,
        landingUrl: work?.primary_location?.landing_page_url || (cleanDoi ? `https://doi.org/${cleanDoi}` : ''),
        source: 'openalex',
      };
    }
  } catch {
    // fall through
  }
  // 3. Europe PMC fallback (by DOI or title)
  try {
    const q = cleanDoi ? `DOI:"${cleanDoi}"` : `TITLE:"${cleanTitle.replace(/"/g, '')}"`;
    const epmc = await fetchJsonDetailed(
      `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(q)}&format=json&resultType=core&pageSize=2`,
      {},
      6000
    );
    const hit = epmc?.resultList?.result?.[0];
    const pdfObj = (hit?.fullTextUrlList?.fullTextUrl || []).find((u) => u.documentStyle === 'pdf' && u.url);
    if (pdfObj?.url) {
      return { ok: true, pdfUrl: pdfObj.url, source: 'europepmc' };
    }
    if (hit?.pmcid && hit?.isOpenAccess === 'Y') {
      return {
        ok: true,
        pdfUrl: `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${encodeURIComponent(hit.pmcid)}&blobtype=pdf`,
        source: 'europepmc',
      };
    }
  } catch {
    // ignore
  }
  return {
    ok: false,
    pdfUrl: '',
    landingUrl: cleanDoi ? `https://doi.org/${cleanDoi}` : directUrl,
    message: 'Kein frei verfügbares Open-Access-PDF gefunden (möglicherweise Verlags-Paywall).',
  };
}

// SSRF-safe remote PDF proxy fetcher for inline in-app PDF preview
export async function fetchSafeRemotePdf(rawUrl) {
  const outboundOpts = { httpsOnly: true, allowLoopback: false };
  let currentUrl = await assertSafeOutboundUrl(String(rawUrl || '').trim(), outboundOpts);
  const headers = {
    Accept: 'application/pdf,*/*;q=0.8',
    'User-Agent': 'ManuskriptEditor/1.0 (mailto:research@manuskript-editor.org)',
  };
  const maxHops = 5;
  let res;
  for (let hop = 0; hop < maxHops; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16000);
    try {
      res = await fetch(currentUrl, {
        redirect: 'manual',
        headers,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) throw new Error(`PDF konnte nicht geladen werden (HTTP ${res.status}).`);
      const next = new URL(location, currentUrl).toString();
      currentUrl = await assertSafeOutboundUrl(next, outboundOpts);
      continue;
    }
    break;
  }
  if (!res || !res.ok) {
    throw new Error(`PDF konnte nicht geladen werden (HTTP ${res?.status || 0}).`);
  }
  const contentLength = Number(res.headers.get('content-length') || 0);
  if (contentLength > 28 * 1024 * 1024) {
    throw new Error('Das PDF ist größer als 28 MB. Bitte direkt im neuen Tab öffnen.');
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 28 * 1024 * 1024) {
    throw new Error('Das PDF ist größer als 28 MB. Bitte direkt im neuen Tab öffnen.');
  }
  const ct = String(res.headers.get('content-type') || '').toLowerCase();
  const isPdfMagic = buf.subarray(0, 5).toString('utf8') === '%PDF-';
  if (!isPdfMagic && !ct.includes('pdf')) {
    throw new Error('Die Quelle liefert kein direktes PDF (vermutlich Verlagsseite oder Paywall).');
  }
  return { buffer: buf, finalUrl: currentUrl };
}

function cloudFile(key) {
  return path.join(projectMetaDir(key), 'cloud.json');
}

export function getCloudInfo(key) {
  const target = readJson(cloudFile(key), null);
  return {
    home: os.homedir(),
    folders: [],
    target,
  };
}

export function setCloudTarget(key, target) {
  const file = cloudFile(key);
  if (!target?.folder) {
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch {
      // ignore
    }
    return { target: null };
  }
  const saved = { folder: String(target.folder), auto: Boolean(target.auto) };
  writeJson(file, saved);
  return { target: saved };
}

export async function sendSlackNotification(text) {
  const webhook = getSecret('slack');
  if (!webhook) return { ok: false, skipped: true };
  const safeUrl = validateServiceUrl(webhook, { slackOnly: true });
  const res = await fetch(safeUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: String(text || '') }),
  });
  return { ok: res.ok };
}

export async function sendWebhookNotification(text, meta = {}) {
  const hook = getSecret('webhook');
  if (!hook) return { ok: false, skipped: true };
  const safeUrl = validateServiceUrl(hook, { httpsOnly: true, allowLoopback: false });
  const msg = String(text || '').trim();
  // Format payload compatible with Discord (`content`), Slack/Mattermost (`text`), and MS Teams MessageCard (`text`/`title`).
  const payload = {
    text: msg,
    content: msg,
    title: meta.title || 'Manuskript-Kommentar',
    author: meta.author || '',
  };
  const res = await fetch(safeUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { ok: res.ok };
}

// ---------------- Todoist REST API v2 ----------------

const TODOIST_API_BASE = 'https://api.todoist.com/rest/v2';

function requireTodoistToken() {
  const token = getSecret('todoist');
  if (!token) {
    throw new Error('Todoist ist nicht verbunden. Bitte zuerst deinen Todoist API-Token eintragen.');
  }
  return token;
}

async function todoistRequest(endpointPath, { method = 'GET', body } = {}) {
  const token = requireTodoistToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${TODOIST_API_BASE}${endpointPath}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
    if (res.status === 204) return { ok: true };
    const raw = await res.text().catch(() => '');
    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error('Todoist-Token ungültig oder abgelaufen. Bitte API-Token prüfen.');
      }
      throw new Error(data?.message || raw.slice(0, 140) || `Todoist-Anfrage fehlgeschlagen (HTTP ${res.status}).`);
    }
    return data ?? { ok: true };
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error('Todoist hat nicht rechtzeitig geantwortet.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function listTodoistProjects() {
  const rows = await todoistRequest('/projects');
  return (Array.isArray(rows) ? rows : []).map((p) => ({
    id: String(p.id),
    name: String(p.name || 'Projekt'),
    isInbox: Boolean(p.is_inbox_project),
  }));
}

export async function listTodoistTasks(projectId = '') {
  const cleanId = String(projectId || '').trim();
  const query = cleanId && /^[A-Za-z0-9_-]{1,64}$/.test(cleanId) ? `?project_id=${encodeURIComponent(cleanId)}` : '';
  const rows = await todoistRequest(`/tasks${query}`);
  return (Array.isArray(rows) ? rows : []).slice(0, 40).map((t) => ({
    id: String(t.id),
    content: String(t.content || ''),
    description: String(t.description || ''),
    projectId: String(t.project_id || ''),
    due: t.due?.string || t.due?.date || '',
    url: String(t.url || ''),
  }));
}

export async function createTodoistTask({ content, description = '', projectId = '', dueString = '' }) {
  const cleanContent = String(content || '').trim().slice(0, 400);
  if (!cleanContent) throw new Error('Aufgabentext fehlt.');
  const payload = {
    content: cleanContent,
    ...(description ? { description: String(description).trim().slice(0, 1200) } : {}),
    ...(projectId && /^[A-Za-z0-9_-]{1,64}$/.test(String(projectId)) ? { project_id: String(projectId) } : {}),
    ...(dueString ? { due_string: String(dueString).trim().slice(0, 80) } : {}),
  };
  const created = await todoistRequest('/tasks', { method: 'POST', body: payload });
  return {
    ok: true,
    task: {
      id: String(created.id || ''),
      content: String(created.content || cleanContent),
      url: String(created.url || ''),
      projectId: String(created.project_id || projectId || ''),
    },
  };
}

export async function closeTodoistTask(taskId) {
  const cleanId = String(taskId || '').trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(cleanId)) {
    throw new Error('Ungültige Todoist-Aufgaben-ID.');
  }
  await todoistRequest(`/tasks/${encodeURIComponent(cleanId)}/close`, { method: 'POST' });
  return { ok: true, id: cleanId };
}

// ---------------------------------------------------------------------------
// General Multi-Engine Web Research (Google via Gemini Grounding, DuckDuckGo, Wikipedia + engine links)
// ---------------------------------------------------------------------------

function stripHtmlTags(raw) {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function safePublicUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local')) return '';
    return u.toString();
  } catch {
    return '';
  }
}

export function buildWebEngineLinks(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const enc = encodeURIComponent(q);
  return [
    { id: 'google', label: 'Google', url: `https://www.google.com/search?q=${enc}` },
    { id: 'duckduckgo', label: 'DuckDuckGo', url: `https://duckduckgo.com/?q=${enc}` },
    { id: 'bing', label: 'Bing', url: `https://www.bing.com/search?q=${enc}` },
    { id: 'brave', label: 'Brave Search', url: `https://search.brave.com/search?q=${enc}` },
    { id: 'ecosia', label: 'Ecosia', url: `https://www.ecosia.org/search?q=${enc}` },
    { id: 'startpage', label: 'Startpage', url: `https://www.startpage.com/sp/search?query=${enc}` },
    { id: 'wikipedia', label: 'Wikipedia', url: `https://de.wikipedia.org/w/index.php?search=${enc}` },
  ];
}

async function searchDuckDuckGoLive(query) {
  const out = [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });
    if (!res.ok) return out;
    const html = await res.text();
    const blockRe = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]{0,900}?(?:<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/div>)?/gi;
    let m;
    while ((m = blockRe.exec(html)) && out.length < 12) {
      let href = m[1].replace(/&amp;/g, '&');
      const uddg = /[?&]uddg=([^&]+)/.exec(href);
      if (uddg) {
        try {
          href = decodeURIComponent(uddg[1]);
        } catch {}
      }
      const url = safePublicUrl(href);
      const title = stripHtmlTags(m[2]);
      const snippet = stripHtmlTags(m[3] || m[4] || '');
      if (!url || !title) continue;
      let domain = '';
      try {
        domain = new URL(url).hostname.replace(/^www\./, '');
      } catch {}
      out.push({
        title,
        url,
        domain,
        snippet: snippet || domain,
        engine: 'duckduckgo',
        engineLabel: 'DuckDuckGo',
      });
    }
  } catch {
    // best-effort fallback below
  } finally {
    clearTimeout(timer);
  }

  if (!out.length) {
    try {
      const ia = await fetchJson(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`
      );
      if (ia?.AbstractText && ia?.AbstractURL) {
        const url = safePublicUrl(ia.AbstractURL);
        if (url) {
          out.push({
            title: String(ia.Heading || query),
            url,
            domain: new URL(url).hostname.replace(/^www\./, ''),
            snippet: String(ia.AbstractText).slice(0, 280),
            engine: 'duckduckgo',
            engineLabel: 'DuckDuckGo',
          });
        }
      }
      for (const topic of ia?.RelatedTopics || []) {
        if (out.length >= 8) break;
        const firstUrl = safePublicUrl(topic?.FirstURL);
        const text = String(topic?.Text || '').trim();
        if (!firstUrl || !text) continue;
        out.push({
          title: text.split(' - ')[0].slice(0, 120),
          url: firstUrl,
          domain: new URL(firstUrl).hostname.replace(/^www\./, ''),
          snippet: text.slice(0, 240),
          engine: 'duckduckgo',
          engineLabel: 'DuckDuckGo',
        });
      }
    } catch {}
  }
  return out;
}

async function searchWikipediaLive(query, language = 'de') {
  const langs = language === 'en' ? ['en', 'de'] : ['de', 'en'];
  const out = [];
  for (const code of langs) {
    try {
      const data = await fetchJson(
        `https://${code}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=6&utf8=1&format=json`
      );
      for (const item of data?.query?.search || []) {
        const title = String(item.title || '').trim();
        if (!title) continue;
        const url = `https://${code}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
        out.push({
          title: `${title} (${code.toUpperCase()})`,
          url,
          domain: `${code}.wikipedia.org`,
          snippet: stripHtmlTags(item.snippet || ''),
          engine: 'wikipedia',
          engineLabel: 'Wikipedia',
        });
      }
    } catch {}
  }
  return out.slice(0, 10);
}

export async function searchWebMultiEngine({ query = '', engines = ['google', 'duckduckgo', 'wikipedia'], language = 'de', googleSearchFn = null } = {}) {
  const q = String(query || '').trim().slice(0, 300);
  if (q.length < 2) {
    return { query: q, summary: '', results: [], engineStatus: {}, links: [] };
  }
  const chosen = new Set(
    (Array.isArray(engines) && engines.length ? engines : ['google', 'duckduckgo', 'wikipedia'])
      .map((e) => String(e || '').toLowerCase())
  );

  const tasks = [];
  const engineStatus = {};
  let summary = '';

  if (chosen.has('google') && typeof googleSearchFn === 'function') {
    tasks.push(
      googleSearchFn({ query: q, language })
        .then((res) => {
          engineStatus.google = {
            ok: Boolean(res?.available),
            count: (res?.results || []).length,
            note: res?.note || '',
          };
          if (res?.summary) summary = res.summary;
          return res?.results || [];
        })
        .catch(() => {
          engineStatus.google = { ok: false, count: 0, note: 'Google-Suche nicht erreichbar.' };
          return [];
        })
    );
  }
  if (chosen.has('duckduckgo')) {
    tasks.push(
      searchDuckDuckGoLive(q)
        .then((rows) => {
          engineStatus.duckduckgo = { ok: true, count: rows.length, note: '' };
          return rows;
        })
        .catch(() => {
          engineStatus.duckduckgo = { ok: false, count: 0, note: 'DuckDuckGo nicht erreichbar.' };
          return [];
        })
    );
  }
  if (chosen.has('wikipedia')) {
    tasks.push(
      searchWikipediaLive(q, language)
        .then((rows) => {
          engineStatus.wikipedia = { ok: true, count: rows.length, note: '' };
          return rows;
        })
        .catch(() => {
          engineStatus.wikipedia = { ok: false, count: 0, note: 'Wikipedia nicht erreichbar.' };
          return [];
        })
    );
  }

  const buckets = await Promise.all(tasks);
  const seen = new Set();
  const results = [];
  for (const list of buckets) {
    for (const item of list) {
      const cleanUrl = safePublicUrl(item?.url);
      if (!cleanUrl || seen.has(cleanUrl)) continue;
      seen.add(cleanUrl);
      results.push({ ...item, url: cleanUrl });
    }
  }

  // Keyless instant synthesis when no paid Google API key is configured
  if (!summary && results.length) {
    const topSnippets = results
      .filter((r) => String(r.snippet || '').trim().length > 25)
      .slice(0, 3)
      .map((r) => `${r.title || r.domain}: ${String(r.snippet).trim()}`);
    if (topSnippets.length) {
      summary = topSnippets.join(' — ');
    }
  }

  return {
    query: q,
    summary,
    results: results.slice(0, 28),
    engineStatus,
    googleAiModeUrl: `https://www.google.com/search?udm=50&q=${encodeURIComponent(q)}`,
    links: [
      { label: 'Google KI-Modus', url: `https://www.google.com/search?udm=50&q=${encodeURIComponent(q)}` },
      ...buildWebEngineLinks(q),
    ],
  };
}

// ---------------- High-Volume Cursor-Paginated Literature Harvest (100 to 10,000+ Papers) ----------------

const harvestJobs = new Map();
const MAX_HARVEST_LIMIT = 10000;

function sweepHarvestJobs() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, job] of harvestJobs.entries()) {
    if ((job.updatedAt || job.startedAt) < cutoff && job.status !== 'running') {
      harvestJobs.delete(id);
    }
  }
}

function reconstructOpenAlexAbstract(inverted) {
  if (!inverted || typeof inverted !== 'object') return '';
  const words = [];
  for (const [word, positions] of Object.entries(inverted)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0 && pos < 3000) words[pos] = word;
    }
  }
  return words.filter(Boolean).join(' ').trim();
}

function mapOpenAlexHarvestWork(w) {
  const doi = String(w?.doi || '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim();
  const authorships = Array.isArray(w?.authorships) ? w.authorships : [];
  const authorList = authorships.slice(0, 25).map((a) => ({
    name: String(a?.author?.display_name || '').trim(),
    orcid: String(a?.author?.orcid || '').trim(),
    affiliation: String(a?.institutions?.[0]?.display_name || '').trim(),
    country: String(a?.countries?.[0] || a?.institutions?.[0]?.country_code || '').trim().toUpperCase(),
  })).filter((a) => a.name);
  const countries = [...new Set(authorList.map((a) => a.country).filter(Boolean))];
  const institutions = [...new Set(authorList.map((a) => a.affiliation).filter(Boolean))];
  const keywords = [...new Set([
    ...(Array.isArray(w?.keywords) ? w.keywords.map((k) => k?.display_name || k?.keyword) : []),
    ...(Array.isArray(w?.topics) ? w.topics.map((t) => t?.display_name) : []),
    ...(Array.isArray(w?.concepts) ? w.concepts.slice(0, 6).map((c) => c?.display_name) : []),
  ].filter(Boolean))].slice(0, 20);
  const topics = [...new Set((Array.isArray(w?.topics) ? w.topics.map((t) => t?.display_name) : []).filter(Boolean))].slice(0, 10);
  const src = w?.primary_location?.source || {};
  const pdfUrl = w?.best_oa_location?.pdf_url || w?.open_access?.oa_url || w?.primary_location?.pdf_url || '';
  const typeRaw = String(w?.type || 'article').toLowerCase();
  const type = typeRaw.includes('book-chapter') ? 'chapter' : typeRaw.includes('book') ? 'book' : typeRaw.includes('proceeding') ? 'conference' : typeRaw.includes('preprint') ? 'preprint' : 'article';
  return {
    title: String(w?.display_name || w?.title || 'Ohne Titel').trim(),
    authors: authorList.map((a) => a.name).join(', '),
    authorList,
    year: Number(w?.publication_year) || null,
    journal: String(src?.display_name || '').trim(),
    publisher: String(src?.host_organization_name || '').trim(),
    doi,
    url: doi ? `https://doi.org/${doi}` : String(w?.primary_location?.landing_page_url || w?.id || ''),
    pdfUrl: String(pdfUrl || '').trim(),
    openAccess: Boolean(w?.open_access?.is_oa || pdfUrl),
    retracted: Boolean(w?.is_retracted),
    retractionNote: w?.is_retracted ? 'Laut OpenAlex als zurückgezogen (Retracted) markiert.' : '',
    cited_by_count: Number(w?.cited_by_count || 0),
    type,
    typeLabel: type === 'conference' ? 'Konferenzbeitrag' : type === 'book' ? 'Buch' : type === 'chapter' ? 'Buchkapitel' : type === 'preprint' ? 'Preprint' : 'Zeitschriftenartikel',
    abstract: reconstructOpenAlexAbstract(w?.abstract_inverted_index).slice(0, 6000),
    keywords,
    topics,
    countries,
    institutions,
    openalexId: String(w?.id || ''),
    referenced_works: Array.isArray(w?.referenced_works) ? w.referenced_works.slice(0, 35) : [],
    database: 'openalex',
    databaseLabel: 'OpenAlex (Cursor-Batch)',
    databases: ['openalex'],
  };
}

export function startLiteratureHarvest({ query = '', targetCount = 1000, yearFrom = '', yearTo = '', sort = 'relevance', oaOnly = false } = {}) {
  sweepHarvestJobs();
  const cleanQuery = String(query || '').trim();
  if (cleanQuery.length < 2) throw new Error('Suchbegriff für die Massenrecherche fehlt.');
  const limit = Math.max(100, Math.min(MAX_HARVEST_LIMIT, Number(targetCount) || 1000));
  const id = `harv_${crypto.randomBytes(6).toString('hex')}`;
  const job = {
    id,
    query: cleanQuery,
    targetCount: limit,
    status: 'running',
    fetched: 0,
    totalAvailable: 0,
    pagesLoaded: 0,
    cancelled: false,
    error: '',
    hits: [],
    startedAt: Date.now(),
    updatedAt: Date.now(),
  };
  harvestJobs.set(id, job);

  // Run cursor pagination asynchronously in background so UI can poll progress smoothly
  (async () => {
    const apiKey = getSecret('openalex');
    const seen = new Set();
    let cursor = '*';
    const filters = [];
    if (Number(yearFrom) >= 1800) filters.push(`from_publication_date:${Number(yearFrom)}-01-01`);
    if (Number(yearTo) >= 1800) filters.push(`to_publication_date:${Number(yearTo)}-12-31`);
    if (oaOnly) filters.push('open_access.is_oa:true');
    const sortMap = {
      newest: 'publication_year:desc',
      oldest: 'publication_year:asc',
      citations: 'cited_by_count:desc',
    };

    try {
      while (!job.cancelled && job.hits.length < limit && cursor) {
        const remaining = limit - job.hits.length;
        const perPage = Math.min(200, Math.max(50, remaining));
        const params = new URLSearchParams({
          search: cleanQuery,
          'per-page': String(perPage),
          cursor,
          select: 'id,doi,display_name,publication_year,cited_by_count,is_retracted,type,abstract_inverted_index,open_access,best_oa_location,primary_location,authorships,keywords,topics,concepts,referenced_works',
        });
        if (filters.length) params.set('filter', filters.join(','));
        if (sortMap[sort]) params.set('sort', sortMap[sort]);
        if (apiKey) params.set('api_key', apiKey);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 16000);
        const res = await fetch(`https://api.openalex.org/works?${params.toString()}`, {
          headers: {
            Accept: 'application/json',
            'User-Agent': '4writing-editor/1.0 (mailto:support@4writing.app)',
          },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) {
          throw new Error(`OpenAlex Cursor-API HTTP ${res.status}`);
        }
        const data = await res.json().catch(() => ({}));
        if (data?.meta?.count) job.totalAvailable = Number(data.meta.count);
        const rows = Array.isArray(data.results) ? data.results : [];
        if (!rows.length) break;

        for (const w of rows) {
          if (job.hits.length >= limit) break;
          const mapped = mapOpenAlexHarvestWork(w);
          const dedupKey = mapped.doi ? `doi:${mapped.doi.toLowerCase()}` : `t:${mapped.title.toLowerCase().slice(0, 72)}:${mapped.year || ''}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);
          job.hits.push(mapped);
        }
        job.fetched = job.hits.length;
        job.pagesLoaded += 1;
        job.updatedAt = Date.now();
        cursor = data?.meta?.next_cursor || '';
        if (!cursor || rows.length < perPage) break;
        // Polite small pause to respect OpenAlex rate limits
        await new Promise((r) => setTimeout(r, 120));
      }
      job.status = job.cancelled ? 'cancelled' : 'done';
      job.updatedAt = Date.now();
    } catch (err) {
      job.status = job.hits.length ? 'done' : 'error';
      job.error = String(err?.message || 'Massenrecherche unterbrochen.');
      job.updatedAt = Date.now();
    }
  })();

  return { ok: true, jobId: id, targetCount: limit, status: 'running' };
}

export function getLiteratureHarvestJob(jobId, { includeHits = false } = {}) {
  const job = harvestJobs.get(String(jobId || ''));
  if (!job) throw new Error('Massenrecherche-Job nicht gefunden oder abgelaufen.');
  return {
    ok: true,
    jobId: job.id,
    query: job.query,
    status: job.status,
    fetched: job.fetched,
    targetCount: job.targetCount,
    totalAvailable: job.totalAvailable,
    pagesLoaded: job.pagesLoaded,
    error: job.error,
    hits: includeHits ? job.hits : undefined,
  };
}

export function cancelLiteratureHarvestJob(jobId) {
  const job = harvestJobs.get(String(jobId || ''));
  if (!job) return { ok: true, status: 'not_found' };
  job.cancelled = true;
  job.updatedAt = Date.now();
  return { ok: true, jobId: job.id, status: 'cancelling', fetched: job.fetched };
}

// ---------------- Semantic Scholar (TL;DR & Recommendations) + OpenCitations ----------------

export async function fetchSemanticScholarEnrichment(doiOrId = '') {
  const clean = String(doiOrId || '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  if (!clean) return { ok: false, tldr: '', recommendations: [] };
  const s2Key = getSecret('semanticscholar_key');
  const headers = {
    Accept: 'application/json',
    'User-Agent': '4writing-editor/1.0',
    ...(s2Key ? { 'x-api-key': s2Key } : {}),
  };
  try {
    const paperId = clean.startsWith('10.') ? `DOI:${clean}` : clean;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(
      `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(paperId)}?fields=paperId,title,tldr,citationCount,influentialCitationCount,openAccessPdf,citations.title,citations.year,citations.intents`,
      { headers, signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return { ok: false, tldr: '', recommendations: [] };
    const data = await res.json().catch(() => ({}));
    let recommendations = [];
    if (data?.paperId) {
      const recRes = await fetch(
        `https://api.semanticscholar.org/recommendations/v1/papers/forpaper/${encodeURIComponent(data.paperId)}?limit=8&fields=title,year,authors,citationCount,externalIds,openAccessPdf,venue`,
        { headers }
      ).catch(() => null);
      if (recRes?.ok) {
        const recJson = await recRes.json().catch(() => ({}));
        recommendations = (Array.isArray(recJson.recommendedPapers) ? recJson.recommendedPapers : []).map((p) => ({
          title: p.title || '',
          year: p.year || null,
          authors: (p.authors || []).map((a) => a.name).filter(Boolean).join(', '),
          journal: p.venue || '',
          cited_by_count: Number(p.citationCount || 0),
          doi: p.externalIds?.DOI || '',
          pdfUrl: p.openAccessPdf?.url || '',
        }));
      }
    }
    return {
      ok: true,
      tldr: String(data?.tldr?.text || '').trim(),
      influentialCitationCount: Number(data?.influentialCitationCount || 0),
      openAccessPdf: String(data?.openAccessPdf?.url || ''),
      citationIntents: (Array.isArray(data?.citations) ? data.citations : []).slice(0, 10).map((c) => ({
        title: c.title || '',
        year: c.year || null,
        intents: Array.isArray(c.intents) ? c.intents : [],
      })),
      recommendations,
    };
  } catch {
    return { ok: false, tldr: '', recommendations: [] };
  }
}

export async function fetchOpenCitations(doi = '') {
  const clean = String(doi || '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  if (!clean || !clean.startsWith('10.')) return { ok: false, citingCount: 0, referenceCount: 0 };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const [citRes, refRes] = await Promise.all([
      fetch(`https://opencitations.net/index/api/v2/citation-count/doi:${encodeURIComponent(clean)}`, { signal: controller.signal }).catch(() => null),
      fetch(`https://opencitations.net/index/api/v2/reference-count/doi:${encodeURIComponent(clean)}`, { signal: controller.signal }).catch(() => null),
    ]);
    clearTimeout(timer);
    const citData = citRes?.ok ? await citRes.json().catch(() => []) : [];
    const refData = refRes?.ok ? await refRes.json().catch(() => []) : [];
    return {
      ok: Boolean(citRes?.ok || refRes?.ok),
      citingCount: Number(citData?.[0]?.count || 0),
      referenceCount: Number(refData?.[0]?.count || 0),
    };
  } catch {
    return { ok: false, citingCount: 0, referenceCount: 0 };
  }
}


