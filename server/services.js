import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, projectKey, projectMetaDir } from './projects.js';
import { validateServiceUrl } from './security.js';

const PEOPLE_FILE = path.join(ROOT, 'manuscript_people.json');

const KEY_MAP = {
  gemini: 'GEMINI_API_KEY',
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  claude: 'ANTHROPIC_API_KEY',
  xai: 'XAI_API_KEY',
  grok: 'XAI_API_KEY',
  groq: 'GROQ_API_KEY',
  perplexity: 'PERPLEXITY_API_KEY',
  cursor: 'CURSOR_API_KEY',
  scopus: 'SCOPUS_API_KEY',
  slack: 'SLACK_WEBHOOK_URL',
  webhook: 'TEAM_WEBHOOK_URL',
  github: 'GITHUB_TOKEN',
  zotero_key: 'ZOTERO_API_KEY',
  zotero_user: 'ZOTERO_USER_ID',
  ollama_host: 'OLLAMA_HOST',
  ollama_model: 'MANUSCRIPT_OLLAMA_MODEL',
  llm_base_url: 'LLM_BASE_URL',
  llm_api_key: 'LLM_API_KEY',
  llm_model: 'LLM_MODEL',
  libretranslate_url: 'LIBRETRANSLATE_URL',
  libretranslate_key: 'LIBRETRANSLATE_API_KEY',
  languagetool_url: 'MANUSCRIPT_LANGUAGETOOL',
};

const URL_PROVIDERS = {
  slack: { slackOnly: true, allowLoopback: false },
  webhook: { httpsOnly: true, allowLoopback: false },
  ollama_host: { allowLoopback: true },
  llm_base_url: { allowLoopback: true },
  libretranslate_url: { allowLoopback: true },
  languagetool_url: { allowLoopback: true },
};

// Server-side in-memory store for runtime-configured keys (never written in plaintext to repo files)
const runtimeKeys = new Map();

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
  const key = String(name || '').toLowerCase();
  const envName = KEY_MAP[key] || String(name || '');
  if (runtimeKeys.has(envName)) return runtimeKeys.get(envName);
  if (process.env[envName]) return process.env[envName];
  return '';
}

export function saveSecret(provider, value) {
  const key = String(provider || '').toLowerCase();
  const envName = KEY_MAP[key];
  if (!envName) throw new Error('Unbekannter Anbieter.');
  let clean = String(value || '').trim();
  if (clean && URL_PROVIDERS[key]) {
    clean = validateServiceUrl(clean, URL_PROVIDERS[key]);
  }
  if (clean) runtimeKeys.set(envName, clean);
  else runtimeKeys.delete(envName);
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

export async function searchSynonymsRemote(word, lang = 'en') {
  const q = String(word || '').trim();
  if (!q) return [];
  try {
    if (lang === 'de') {
      const data = await fetchJson(
        `https://www.openthesaurus.de/synonyme/search?q=${encodeURIComponent(q)}&format=application/json`
      );
      const words = [];
      for (const set of data.synsets || []) {
        for (const term of set.terms || []) {
          if (term.term && term.term.toLowerCase() !== q.toLowerCase()) {
            words.push({ word: term.term, meaning: 'OpenThesaurus' });
          }
        }
      }
      return words.slice(0, 12);
    }
    const data = await fetchJson(`https://api.datamuse.com/words?ml=${encodeURIComponent(q)}&max=12`);
    return (Array.isArray(data) ? data : []).map((d) => ({
      word: d.word,
      meaning: (d.tags || []).join(', '),
    }));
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
    { id: 'patents', label: 'Google Patents', url: `https://patents.google.com/?q=${enc}` },
    { id: 'books', label: 'Google Books', url: `https://www.google.com/search?tbm=bks&q=${enc}` },
  ];
}

export async function searchLiterature(query) {
  const q = String(query || '').trim();
  const scopusKey = getSecret('scopus');
  const scopusState = scopusKey ? 'ok' : 'missing';
  const links = buildLiteratureLinks(q);
  if (q.length < 2) {
    return { hits: [], links, scopus: scopusState, note: '' };
  }

  const hits = [];
  const seenDoi = new Set();

  const tasks = [
    fetchJson(`https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=8`).then((data) => {
      for (const w of data.results || []) {
        const authors = (w.authorships || []).map((a) => a.author?.display_name).filter(Boolean);
        const doi = (w.doi || '').replace(/^https?:\/\/doi\.org\//i, '');
        if (doi) seenDoi.add(doi.toLowerCase());
        const venue = w.primary_location?.source?.display_name || 'OpenAlex';
        hits.push({
          title: w.title || 'Ohne Titel',
          authors: authors.slice(0, 5).join(', '),
          year: w.publication_year || '',
          source: venue,
          venue,
          doi,
          url: w.doi || w.id || '',
          cited_by_count: w.cited_by_count || 0,
        });
      }
    }).catch(() => {}),
    fetchJson(`https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=6`).then((data) => {
      for (const w of data.message?.items || []) {
        const doi = (w.DOI || '').trim();
        if (doi && seenDoi.has(doi.toLowerCase())) continue;
        if (doi) seenDoi.add(doi.toLowerCase());
        const authors = (w.author || []).map((a) => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean);
        const year = w.published?.['date-parts']?.[0]?.[0] || '';
        const venue = Array.isArray(w['container-title']) ? w['container-title'][0] || 'Crossref' : 'Crossref';
        hits.push({
          title: Array.isArray(w.title) ? w.title[0] : w.title || 'Ohne Titel',
          authors: authors.slice(0, 5).join(', '),
          year,
          source: venue,
          venue,
          doi,
          url: doi ? `https://doi.org/${doi}` : w.URL || '',
        });
      }
    }).catch(() => {}),
    fetchJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=5`).then((data) => {
      for (const item of data.items || []) {
        const info = item.volumeInfo || {};
        if (!info.title) continue;
        const isbn = (info.industryIdentifiers || []).find((i) => i.type === 'ISBN_13' || i.type === 'ISBN_10')?.identifier || '';
        const publisher = info.publisher || 'Google Books';
        hits.push({
          type: 'book',
          title: info.title + (info.subtitle ? `: ${info.subtitle}` : ''),
          authors: Array.isArray(info.authors) ? info.authors.slice(0, 5).join(', ') : '',
          year: String(info.publishedDate || '').slice(0, 4),
          source: isbn ? `${publisher} (ISBN ${isbn})` : publisher,
          venue: publisher,
          doi: '',
          url: info.infoLink || info.canonicalVolumeLink || '',
        });
      }
    }).catch(() => {}),
  ];

  if (scopusKey) {
    tasks.push(
      fetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(`TITLE-ABS-KEY(${q})`)}&count=6`,
        { headers: { 'X-ELS-APIKey': scopusKey } }
      )
        .then((data) => {
          for (const e of data['search-results']?.entry || []) {
            const doi = (e['prism:doi'] || '').trim();
            if (doi && seenDoi.has(doi.toLowerCase())) continue;
            if (doi) seenDoi.add(doi.toLowerCase());
            hits.push({
              title: e['dc:title'] || 'Ohne Titel',
              authors: e['dc:creator'] || '',
              year: String(e['prism:coverDate'] || '').slice(0, 4),
              source: e['prism:publicationName'] || 'Scopus',
              venue: e['prism:publicationName'] || 'Scopus',
              doi,
              url: doi ? `https://doi.org/${doi}` : '',
            });
          }
        })
        .catch(() => {})
    );
  }

  await Promise.all(tasks);
  return {
    hits: hits.slice(0, 20),
    links,
    scopus: scopusState,
    note: hits.length
      ? 'Ergebnisse aus OpenAlex, Crossref & Google Books' + (scopusKey ? ' & Scopus' : '')
      : '',
  };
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
