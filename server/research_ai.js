import { getSecret } from './services.js';
import { extractJson, getCapabilities, runModel } from './language.js';
import { assertSafeOutboundUrl, serviceUrlOptions } from './security.js';
import {
  extractPdfPagesLocal,
  getLibraryFullText,
  getLibraryItemById,
  getLibrarySnapshot,
  updateLibraryItem,
} from './library.js';

// ---------------- Connector Status & Live Health Tests ----------------

const CONNECTOR_CATALOG = [
  // Free academic APIs (active out of the box)
  { id: 'openalex', tier: 'free', name: 'OpenAlex', desc: 'Kostenlose Voll- & Cursor-Massenrecherche (bis 10.000+ Paper), Bibliometrie & Retraction-Check', urlKey: '', secretKey: 'openalex' },
  { id: 'semanticscholar', tier: 'free', name: 'Semantic Scholar', desc: 'TL;DR-Kurzfazits, Empfehlungen & Zitations-Intents (kostenlos, optional Key für höheres Limit)', urlKey: '', secretKey: 'semanticscholar_key' },
  { id: 'unpaywall', tier: 'free', name: 'Unpaywall / OA-PDF', desc: 'Legale Open-Access-PDF-Auflösung für Vorschau & lokalen ZIP-Export', urlKey: '', secretKey: 'unpaywall_email' },
  { id: 'opencitations', tier: 'free', name: 'OpenCitations', desc: 'Offene Zitations- und Referenznetzwerke für Ähnlichkeits- & Zitationsgrafiken', urlKey: '', secretKey: '' },
  { id: 'core', tier: 'free', name: 'CORE Open Access', desc: 'Volltext-PDF-Suche in Hochschulrepositorien (optional kostenloser API-Key)', urlKey: '', secretKey: 'core_key' },
  // 6 Open-Source Self-Hosted Connectors
  { id: 'docling', tier: 'opensource', name: 'Docling (IBM)', desc: 'Hochpräzise PDF-/DOCX-Zerlegung (mehrspaltige Paper, komplexe Tabellen als LaTeX/Markdown, Formeln)', urlKey: 'docling_url', secretKey: 'docling_token', defaultPort: 'http://localhost:5001' },
  { id: 'grobid', tier: 'opensource', name: 'GROBID', desc: 'Wissenschaftliche PDF-Struktur- & Referenz-Extraktion (1-Klick-Snowballing aller Quellen im PDF)', urlKey: 'grobid_url', secretKey: '', defaultPort: 'http://localhost:8070' },
  { id: 'crawl4ai', tier: 'opensource', name: 'Crawl4AI', desc: 'Open-Source-Web-Crawler für JS-schwere Verlagsseiten, Journal-Richtlinien & graue Literatur', urlKey: 'crawl4ai_url', secretKey: 'crawl4ai_token', defaultPort: 'http://localhost:11235' },
  { id: 'searxng', tier: 'opensource', name: 'SearXNG', desc: 'Kostenlose Meta-Suche für Graue Literatur (Behörden, EU-/IEA-Reports, Normen, Preprints)', urlKey: 'searxng_url', secretKey: '', defaultPort: 'http://localhost:8080' },
  { id: 'perplexica', tier: 'opensource', name: 'Perplexica', desc: 'Lokale Open-Source-Antwortmaschine (academicSearch & webSearch) mit Zitaten', urlKey: 'perplexica_url', secretKey: '', defaultPort: 'http://localhost:3001' },
  { id: 'qdrant', tier: 'opensource', name: 'Qdrant', desc: 'Lokale Vektor-Datenbank für semantische Suche & Jenni-RAG über tausende PDFs', urlKey: 'qdrant_url', secretKey: 'qdrant_key', defaultPort: 'http://localhost:6333' },
  // Optional Cloud APIs
  { id: 'firecrawl', tier: 'cloud', name: 'Firecrawl', desc: 'Cloud-Web-zu-Markdown für schwer lesbare Web-Quellen (Alternative zu Crawl4AI)', urlKey: '', secretKey: 'firecrawl_key' },
  { id: 'exa', tier: 'cloud', name: 'Exa', desc: 'Neuronale semantische Web- & Fachsuche (findSimilar & Volltext)', urlKey: '', secretKey: 'exa_key' },
  { id: 'parallel', tier: 'cloud', name: 'Parallel AI', desc: 'Deep-Research- & Verifikations-API (Alternative zu Perplexica)', urlKey: '', secretKey: 'parallel_key' },
  { id: 'tavily', tier: 'cloud', name: 'Tavily', desc: 'KI-optimierte Web-Suche für Graue Literatur (Alternative zu SearXNG)', urlKey: '', secretKey: 'tavily_key' },
];

export async function getResearchConnectorsStatus() {
  const caps = await getCapabilities().catch(() => ({ models: [] }));
  const connectedAiModels = (caps.models || []).filter((m) => m.ready);
  const items = CONNECTOR_CATALOG.map((c) => {
    const urlVal = c.urlKey ? String(getSecret(c.urlKey) || '').trim() : '';
    const keyVal = c.secretKey ? String(getSecret(c.secretKey) || '').trim() : '';
    const configured =
      c.tier === 'free'
        ? true
        : c.tier === 'opensource'
          ? Boolean(urlVal)
          : Boolean(keyVal);
    return {
      ...c,
      label: c.name,
      description: c.desc,
      defaultUrl: c.defaultPort || '',
      url: urlVal,
      configured,
      hasKey: Boolean(keyVal),
      endpointPreview: urlVal ? urlVal.replace(/^(https?:\/\/[^/]+).*$/, '$1') : '',
    };
  });
  return {
    ok: true,
    aiConnected: connectedAiModels.length > 0,
    activeAiLabel: connectedAiModels[0]?.label || '',
    connectors: items,
    free: items.filter((c) => c.tier === 'free'),
    openSource: items.filter((c) => c.tier === 'opensource'),
    cloud: items.filter((c) => c.tier === 'cloud' || (c.tier === 'free' && c.secretKey)),
  };
}

async function safeConnectorUrl(rawUrl) {
  return assertSafeOutboundUrl(rawUrl, serviceUrlOptions({ allowLoopback: true }));
}

export async function testResearchConnector(providerId) {
  const id = String(providerId || '').toLowerCase().trim();
  const started = Date.now();
  const finish = (ok, message) => ({ ok, provider: id, message, latencyMs: Date.now() - started });

  try {
    if (id === 'docling') {
      const raw = getSecret('docling_url');
      if (!raw) return finish(false, 'Docling-URL ist nicht hinterlegt (z. B. http://localhost:5001).');
      const base = await safeConnectorUrl(raw);
      const token = getSecret('docling_token');
      const res = await fetch(`${base}/health`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(5000),
      });
      return res.ok ? finish(true, `Docling erreichbar (${base}).`) : finish(false, `Docling antwortet mit HTTP ${res.status}.`);
    }
    if (id === 'grobid') {
      const raw = getSecret('grobid_url');
      if (!raw) return finish(false, 'GROBID-URL ist nicht hinterlegt (z. B. http://localhost:8070).');
      const base = await safeConnectorUrl(raw);
      const res = await fetch(`${base}/api/isalive`, { signal: AbortSignal.timeout(5000) });
      const txt = (await res.text().catch(() => '')).trim();
      return res.ok && /true/i.test(txt)
        ? finish(true, `GROBID aktiv (${base}).`)
        : finish(false, `GROBID nicht bereit (HTTP ${res.status}).`);
    }
    if (id === 'crawl4ai') {
      const raw = getSecret('crawl4ai_url');
      if (!raw) return finish(false, 'Crawl4AI-URL ist nicht hinterlegt (z. B. http://localhost:11235).');
      const base = await safeConnectorUrl(raw);
      const token = getSecret('crawl4ai_token');
      const res = await fetch(`${base}/health`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(5000),
      });
      return res.ok ? finish(true, `Crawl4AI erreichbar (${base}).`) : finish(false, `Crawl4AI antwortet mit HTTP ${res.status}.`);
    }
    if (id === 'searxng') {
      const raw = getSecret('searxng_url');
      if (!raw) return finish(false, 'SearXNG-URL ist nicht hinterlegt (z. B. http://localhost:8080).');
      const base = await safeConnectorUrl(raw);
      const res = await fetch(`${base}/search?q=test&format=json`, { signal: AbortSignal.timeout(6000) });
      return res.ok ? finish(true, `SearXNG JSON-API aktiv (${base}).`) : finish(false, `SearXNG HTTP ${res.status} (JSON-Format in settings.yml aktiviert?).`);
    }
    if (id === 'perplexica') {
      const raw = getSecret('perplexica_url');
      if (!raw) return finish(false, 'Perplexica-URL ist nicht hinterlegt (z. B. http://localhost:3001).');
      const base = await safeConnectorUrl(raw);
      const res = await fetch(`${base}/api/models`, { signal: AbortSignal.timeout(6000) });
      return res.ok ? finish(true, `Perplexica erreichbar (${base}).`) : finish(false, `Perplexica HTTP ${res.status}.`);
    }
    if (id === 'qdrant') {
      const raw = getSecret('qdrant_url');
      if (!raw) return finish(false, 'Qdrant-URL ist nicht hinterlegt (z. B. http://localhost:6333).');
      const base = await safeConnectorUrl(raw);
      const key = getSecret('qdrant_key');
      const res = await fetch(`${base}/collections`, {
        headers: key ? { 'api-key': key } : {},
        signal: AbortSignal.timeout(5000),
      });
      return res.ok ? finish(true, `Qdrant erreichbar (${base}).`) : finish(false, `Qdrant HTTP ${res.status}.`);
    }
    if (id === 'firecrawl') {
      const key = getSecret('firecrawl_key');
      if (!key) return finish(false, 'Firecrawl API-Key fehlt.');
      return finish(true, 'Firecrawl API-Key ist gespeichert und einsatzbereit.');
    }
    if (id === 'exa') {
      const key = getSecret('exa_key');
      if (!key) return finish(false, 'Exa API-Key fehlt.');
      const res = await fetch('https://api.exa.ai/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': key },
        body: JSON.stringify({ query: 'academic literature', numResults: 1 }),
        signal: AbortSignal.timeout(7000),
      });
      return res.ok ? finish(true, 'Exa API verbunden.') : finish(false, `Exa meldet HTTP ${res.status}.`);
    }
    if (id === 'tavily') {
      const key = getSecret('tavily_key');
      if (!key) return finish(false, 'Tavily API-Key fehlt.');
      return finish(true, 'Tavily API-Key ist gespeichert und einsatzbereit.');
    }
    if (id === 'parallel') {
      const key = getSecret('parallel_key');
      if (!key) return finish(false, 'Parallel AI API-Key fehlt.');
      return finish(true, 'Parallel AI API-Key ist gespeichert und einsatzbereit.');
    }
    if (id === 'semanticscholar') {
      const key = getSecret('semanticscholar_key');
      const res = await fetch('https://api.semanticscholar.org/graph/v1/paper/search?query=energy&limit=1&fields=title', {
        headers: key ? { 'x-api-key': key } : {},
        signal: AbortSignal.timeout(7000),
      });
      return res.ok ? finish(true, 'Semantic Scholar erreichbar.') : finish(false, `Semantic Scholar HTTP ${res.status}.`);
    }
    return finish(false, `Unbekannter Konnektor: ${id}`);
  } catch (err) {
    return finish(false, err?.message || 'Verbindung fehlgeschlagen.');
  }
}

// ---------------- Open-Source PDF Parsing (Docling -> GROBID -> Local PDF.js) ----------------

export async function extractPdfWithConnectors(buffer, filename = 'paper.pdf') {
  // 1. Try Docling if configured
  const doclingRaw = getSecret('docling_url');
  if (doclingRaw) {
    try {
      const base = await safeConnectorUrl(doclingRaw);
      const token = getSecret('docling_token');
      const form = new FormData();
      form.append('files', new Blob([buffer], { type: 'application/pdf' }), filename);
      const res = await fetch(`${base}/v1/convert/file`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const md = String(data?.document?.md_content || data?.md_content || data?.markdown || '').trim();
        if (md.length > 100) {
          const doiMatch = /\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/.exec(md);
          return { text: md.slice(0, 120000), pageCount: Number(data?.page_count || 0), doi: doiMatch ? doiMatch[1] : '', engine: 'docling' };
        }
      }
    } catch {
      // fallback cleanly
    }
  }

  // 2. Fallback to built-in local PDF.js legacy extractor
  const local = await extractPdfPagesLocal(buffer);
  return { ...local, engine: 'local-pdfjs' };
}

export async function extractReferencesFromPdfBuffer(buffer) {
  // Try GROBID first when configured
  const grobidRaw = getSecret('grobid_url');
  if (grobidRaw) {
    try {
      const base = await safeConnectorUrl(grobidRaw);
      const form = new FormData();
      form.append('input', new Blob([buffer], { type: 'application/pdf' }), 'paper.pdf');
      const res = await fetch(`${base}/api/processReferences`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        const xml = await res.text();
        const refs = [];
        for (const block of xml.matchAll(/<biblStruct[\s\S]*?<\/biblStruct>/gi)) {
          const b = block[0];
          const title = (b.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1]?.trim() || '';
          const year = Number((b.match(/<date[^>]*when="(\d{4})/i) || [])[1] || 0) || null;
          const doi = (b.match(/<idno[^>]*type="DOI"[^>]*>([^<]+)<\/idno>/i) || [])[1]?.trim() || '';
          const authors = [...b.matchAll(/<surname>([^<]+)<\/surname>/gi)].map((m) => m[1].trim()).slice(0, 6).join(', ');
          if (title || doi) refs.push({ title: title || `DOI ${doi}`, authors, year, doi, sourceDb: 'GROBID' });
        }
        if (refs.length) return { ok: true, engine: 'grobid', references: refs.slice(0, 80) };
      }
    } catch {
      // fall through to local DOI/reference extraction
    }
  }

  // Built-in local fallback: extract DOIs and reference-section lines
  const parsed = await extractPdfPagesLocal(buffer);
  const text = parsed.text || '';
  const dois = [...new Set([...text.matchAll(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/g)].map((m) => m[1].replace(/[.,;)\]]+$/, '')))];
  const refs = dois.slice(0, 40).map((doi, idx) => ({
    title: `Zitierte Referenz ${idx + 1} (${doi})`,
    doi,
    url: `https://doi.org/${doi}`,
    sourceDb: 'PDF-Referenz-Scan',
  }));
  return { ok: true, engine: 'local-regex', references: refs };
}

// ---------------- Open-Source Grey Literature & Web Crawl (SearXNG / Perplexica / Crawl4AI / Fallbacks) ----------------

export async function searchGreyLiteratureAndWeb({ query = '', maxResults = 15 } = {}) {
  const q = String(query || '').trim();
  if (q.length < 2) throw new Error('Bitte einen Suchbegriff eingeben.');

  // 1. SearXNG (self-hosted open source)
  const searxRaw = getSecret('searxng_url');
  if (searxRaw) {
    try {
      const base = await safeConnectorUrl(searxRaw);
      const res = await fetch(`${base}/search?q=${encodeURIComponent(q)}&format=json&categories=science,general`, {
        signal: AbortSignal.timeout(9000),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const hits = (Array.isArray(data.results) ? data.results : []).slice(0, maxResults).map((r) => ({
          title: String(r.title || 'Ohne Titel'),
          url: String(r.url || ''),
          abstract: String(r.content || ''),
          journal: String(r.engine || 'SearXNG'),
          type: 'preprint',
          sourceDb: 'SearXNG',
        }));
        if (hits.length) return { ok: true, engine: 'searxng', summary: '', hits };
      }
    } catch { /* fallback */ }
  }

  // 2. Perplexica (self-hosted open source answer engine)
  const perpRaw = getSecret('perplexica_url');
  if (perpRaw) {
    try {
      const base = await safeConnectorUrl(perpRaw);
      const res = await fetch(`${base}/api/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, focusMode: 'academicSearch', optimizationMode: 'balanced' }),
        signal: AbortSignal.timeout(18000),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const hits = (Array.isArray(data.sources) ? data.sources : []).slice(0, maxResults).map((s) => ({
          title: String(s?.metadata?.title || 'Perplexica-Quelle'),
          url: String(s?.metadata?.url || ''),
          abstract: String(s?.pageContent || '').slice(0, 600),
          journal: 'Perplexica',
          type: 'article',
          sourceDb: 'Perplexica',
        }));
        return { ok: true, engine: 'perplexica', summary: String(data.message || ''), hits };
      }
    } catch { /* fallback */ }
  }

  // 3. Optional Exa Cloud API
  const exaKey = getSecret('exa_key');
  if (exaKey) {
    try {
      const res = await fetch('https://api.exa.ai/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': exaKey },
        body: JSON.stringify({ query: q, numResults: Math.min(maxResults, 12), useAutoprompt: true }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const hits = (Array.isArray(data.results) ? data.results : []).map((r) => ({
          title: String(r.title || 'Exa-Treffer'),
          url: String(r.url || ''),
          authors: String(r.author || ''),
          year: r.publishedDate ? Number(String(r.publishedDate).slice(0, 4)) || null : null,
          abstract: String(r.text || '').slice(0, 800),
          sourceDb: 'Exa',
        }));
        if (hits.length) return { ok: true, engine: 'exa', summary: '', hits };
      }
    } catch { /* fallback */ }
  }

  // 4. Optional Tavily Cloud API
  const tavilyKey = getSecret('tavily_key');
  if (tavilyKey) {
    try {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: tavilyKey, query: q, max_results: Math.min(maxResults, 12), include_answer: true }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const hits = (Array.isArray(data.results) ? data.results : []).map((r) => ({
          title: String(r.title || 'Tavily-Treffer'),
          url: String(r.url || ''),
          abstract: String(r.content || '').slice(0, 800),
          sourceDb: 'Tavily',
        }));
        return { ok: true, engine: 'tavily', summary: String(data.answer || ''), hits };
      }
    } catch { /* fallback */ }
  }

  return {
    ok: true,
    engine: 'none',
    summary: 'Für Graue Literatur & Web-Grounding kannst du unter „Verbindungen“ kostenfrei SearXNG oder Perplexica (Open Source) bzw. optional Exa/Tavily aktivieren.',
    hits: [],
  };
}

export async function crawlUrlCleanMarkdown(rawUrl) {
  const safeTarget = await assertSafeOutboundUrl(rawUrl, serviceUrlOptions({ allowLoopback: false }));

  // 1. Crawl4AI (self-hosted Open Source)
  const crawlRaw = getSecret('crawl4ai_url');
  if (crawlRaw) {
    try {
      const base = await safeConnectorUrl(crawlRaw);
      const token = getSecret('crawl4ai_token');
      const res = await fetch(`${base}/crawl`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ urls: [safeTarget] }),
        signal: AbortSignal.timeout(18000),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const md = String(data?.results?.[0]?.markdown || data?.markdown || '').trim();
        if (md) return { ok: true, engine: 'crawl4ai', url: safeTarget, markdown: md.slice(0, 45000) };
      }
    } catch { /* fallback */ }
  }

  // 2. Firecrawl (optional Cloud API)
  const fcKey = getSecret('firecrawl_key');
  if (fcKey) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fcKey}` },
        body: JSON.stringify({ url: safeTarget, formats: ['markdown'] }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const md = String(data?.data?.markdown || '').trim();
        if (md) return { ok: true, engine: 'firecrawl', url: safeTarget, markdown: md.slice(0, 45000) };
      }
    } catch { /* fallback */ }
  }

  // 3. Built-in safe HTML text extractor
  const res = await fetch(safeTarget, {
    headers: { 'User-Agent': '4writing-editor/1.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Zielseite meldet HTTP ${res.status}.`);
  const html = await res.text();
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { ok: true, engine: 'builtin-html', url: safeTarget, markdown: stripped.slice(0, 35000) };
}

// ---------------- Shared Deterministic NLP Helpers (TF-IDF, Stopwords, Cosine) ----------------

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'under', 'using', 'based', 'study', 'analysis',
  'paper', 'results', 'method', 'methods', 'approach', 'system', 'systems', 'model', 'models', 'data', 'review',
  'research', 'between', 'through', 'during', 'where', 'which', 'their', 'these', 'those', 'have', 'been', 'were',
  'also', 'more', 'most', 'such', 'than', 'when', 'what', 'while', 'about', 'across', 'after', 'before', 'both',
  'eine', 'einer', 'eines', 'einem', 'einen', 'und', 'oder', 'aber', 'auch', 'dass', 'wird', 'werden', 'wurde',
  'durch', 'über', 'unter', 'nach', 'zwischen', 'sowie', 'untersuchung', 'analyse', 'studie', 'arbeit', 'ergebnisse',
]);

function tokenizeAcademic(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9äöüß-]+/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
}

function itemTextBlob(it) {
  return [
    it.title,
    it.abstract,
    (it.keywords || []).join(' '),
    (it.topics || []).join(' '),
    it.journal,
    it.aiProfile?.researchQuestion || '',
    it.aiProfile?.method || '',
    it.aiProfile?.findings || '',
  ]
    .filter(Boolean)
    .join(' ');
}

function buildTfIdfVectors(items) {
  const docs = items.map((it) => tokenizeAcademic(itemTextBlob(it)));
  const df = new Map();
  for (const tokens of docs) {
    const uniq = new Set(tokens);
    for (const t of uniq) df.set(t, (df.get(t) || 0) + 1);
  }
  const N = Math.max(1, docs.length);
  const vectors = docs.map((tokens) => {
    const tf = new Map();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    const vec = new Map();
    let normSq = 0;
    for (const [t, c] of tf.entries()) {
      const idf = Math.log((N + 1) / ((df.get(t) || 0) + 1)) + 1;
      const w = (1 + Math.log(c)) * idf;
      vec.set(t, w);
      normSq += w * w;
    }
    const norm = Math.sqrt(normSq) || 1;
    for (const [t, w] of vec.entries()) vec.set(t, w / norm);
    return vec;
  });
  return { vectors, df };
}

function cosineSim(a, b) {
  if (!a || !b || !a.size || !b.size) return 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  let sum = 0;
  for (const [k, v] of small.entries()) {
    const bv = big.get(k);
    if (bv) sum += v * bv;
  }
  return sum;
}

// ---------------- Phase 2.1: AI PDF Analysis (Single- & Multi-PDF) ----------------

export async function analyzeLibraryPdf({ itemId, manuscriptText = '', model = '' } = {}) {
  const item = getLibraryItemById(itemId);
  if (!item) throw new Error('Eintrag in „Meine Bibliothek“ nicht gefunden.');
  const { text: fullText } = getLibraryFullText(itemId);
  const sourceContent = fullText || item.abstract || '';
  if (sourceContent.length < 40) {
    throw new Error('Für dieses Paper ist weder ein PDF-Volltext noch ein Abstract vorhanden. Bitte zuerst ein PDF anhängen oder Metadaten anreichern.');
  }

  const snippet = sourceContent.slice(0, 26000);
  const msExcerpt = String(manuscriptText || '').slice(0, 3500);
  const prompt = [
    `Analysiere folgendes wissenschaftliches Paper strukturiert auf Deutsch. Nutze ausschließlich Fakten aus dem Text; erfinde nichts.`,
    `Titel: ${item.title}`,
    `Autoren: ${item.authors} (${item.year || 'o. J.'}) | BibTeX-Key: ${item.bibkey}`,
    msExcerpt ? `\nAktuelles Manuskript des Nutzers (für Relevanz-Abgleich):\n${msExcerpt}\n` : '',
    `\nPaper-Text (mit [Seite X]-Markierungen falls vorhanden):\n${snippet}`,
    `\nGib exakt folgendes JSON zurück:`,
    `{`,
    `  "researchQuestion": "zentrale Forschungsfrage (1-2 Sätze)",`,
    `  "method": "Methode, Design, Datensatz oder Modell",`,
    `  "dataset": "Stichprobe / Datensatz / Fallstudie",`,
    `  "findings": "wichtigste Ergebnisse inkl. Seitenzahl falls vorhanden",`,
    `  "keyNumbers": ["wichtige Kennzahl mit Einheit und ggf. [S. X]"],`,
    `  "limitations": "genannte Limitationen & Schwächen",`,
    `  "futureWork": "offene Forschungsfragen / Future Work",`,
    `  "qualityNote": "kurzer Methoden- & Evidenz-Qualitätscheck (1-2 Sätze)",`,
    `  "manuscriptRelation": "stützt | widerspricht | abgrenzung | kontext",`,
    `  "manuscriptRelevance": "Warum das Paper für das aktuelle Manuskript relevant ist",`,
    `  "suggestedCitationSentence": "1 fertiger wissenschaftlicher Satz auf Deutsch mit \\\\cite{${item.bibkey}}"`,
    `}`,
  ].join('\n');

  let aiUsed = false;
  let usedModel = '';
  let profile = null;

  try {
    const res = await runModel(model, {
      system: 'Du bist ein präziser wissenschaftlicher Review-Assistent. Antworte ausschließlich als valides JSON ohne Markdown-Fences.',
      prompt,
      jsonMode: true,
      timeoutMs: 45000,
      actionLabel: 'KI-PDF-Analyse',
      actionType: 'research_pdf_analysis',
    });
    const parsed = extractJson(res?.text || '');
    if (parsed && typeof parsed === 'object') {
      aiUsed = true;
      usedModel = res?.model || res?.provider || 'KI';
      profile = {
        researchQuestion: String(parsed.researchQuestion || '').trim(),
        method: String(parsed.method || '').trim(),
        dataset: String(parsed.dataset || '').trim(),
        findings: String(parsed.findings || '').trim(),
        keyNumbers: Array.isArray(parsed.keyNumbers) ? parsed.keyNumbers.map(String).slice(0, 10) : [],
        limitations: String(parsed.limitations || '').trim(),
        futureWork: String(parsed.futureWork || '').trim(),
        qualityNote: String(parsed.qualityNote || '').trim(),
        manuscriptRelation: String(parsed.manuscriptRelation || 'kontext').trim(),
        manuscriptRelevance: String(parsed.manuscriptRelevance || '').trim(),
        suggestedCitationSentence: String(parsed.suggestedCitationSentence || '').trim(),
        analyzedAt: new Date().toISOString(),
        analyzedBy: usedModel,
        basedOn: fullText ? 'pdf_fulltext' : 'abstract',
      };
    }
  } catch (err) {
    // Graceful deterministic fallback if no AI model is connected
    const nums = [...sourceContent.matchAll(/\b\d+(?:[.,]\d+)?\s*(?:%|MW|kW|GWh|MWh|tCO2|CO2|kg|EUR|USD|ms|Hz|°C|K|p\s*[<>=]\s*0\.\d+|n\s*=\s*\d+)\b/gi)]
      .map((m) => m[0])
      .slice(0, 8);
    const sentences = sourceContent.replace(/\[Seite \d+\]/g, '').split(/(?<=[.!?])\s+/).filter((s) => s.length > 35);
    profile = {
      researchQuestion: sentences.find((s) => /aim|objective|investigate|examine|ziel|untersucht|frage/i.test(s)) || sentences[0] || item.title,
      method: sentences.find((s) => /method|model|simul|survey|experiment|algorithm|dataset|daten/i.test(s)) || 'Nicht automatisch extrahiert (KI-Modell verbinden für Vollanalyse).',
      dataset: 'Siehe Paper-Volltext',
      findings: sentences.find((s) => /result|show|found|demonstrat|ergebnis|zeigt/i.test(s)) || sentences[1] || '',
      keyNumbers: [...new Set(nums)],
      limitations: sentences.find((s) => /limit|future|further|caveat|einschränk|zukunft/i.test(s)) || '',
      futureWork: '',
      qualityNote: `Lokale Heuristik (${err?.message || 'kein KI-Modell aktiv'}). Für tiefe KI-Analyse oben ein KI-Modell verbinden.`,
      manuscriptRelation: 'kontext',
      manuscriptRelevance: 'Mit verbundenem KI-Modell wird hier der direkte Abgleich zu deinem offenen Manuskript erstellt.',
      suggestedCitationSentence: `${item.authors ? item.authors.split(',')[0] : 'Die Studie'} (${item.year || 'o. J.'}) untersucht ${item.title} \\cite{${item.bibkey}}.`,
      analyzedAt: new Date().toISOString(),
      analyzedBy: 'local-heuristic',
      basedOn: fullText ? 'pdf_fulltext' : 'abstract',
    };
  }

  const saved = updateLibraryItem(itemId, { aiProfile: profile });
  return { ok: true, aiUsed, usedModel, item: saved.item, profile };
}

export async function askLibraryPdfs({ itemIds = [], question = '', manuscriptText = '', model = '' } = {}) {
  const q = String(question || '').trim();
  if (q.length < 3) throw new Error('Bitte eine konkrete Frage an die ausgewählten Paper stellen.');
  const snap = getLibrarySnapshot();
  const idSet = new Set((Array.isArray(itemIds) ? itemIds : []).map(String));
  const selected = (idSet.size ? snap.items.filter((it) => idSet.has(it.id)) : snap.items.filter((it) => it.hasFullText || it.abstract)).slice(0, 20);
  if (!selected.length) throw new Error('Keine Paper mit PDF-Volltext oder Abstract ausgewählt.');

  const qTokens = tokenizeAcademic(q);
  const perPaperBudget = Math.max(1200, Math.floor(28000 / selected.length));
  const evidenceBlocks = [];

  for (const it of selected) {
    const { text } = getLibraryFullText(it.id);
    const raw = text || it.abstract || '';
    if (!raw) continue;
    // Pick most relevant chunks containing page markers
    const chunks = raw.split(/\n{2,}/).filter((c) => c.trim().length > 25);
    const scored = chunks
      .map((ch) => {
        const low = ch.toLowerCase();
        let score = 0;
        for (const tok of qTokens) {
          if (low.includes(tok)) score += 2;
        }
        return { ch, score };
      })
      .sort((a, b) => b.score - a.score);
    const excerpt = scored.slice(0, 4).map((s) => s.ch).join('\n').slice(0, perPaperBudget);
    evidenceBlocks.push(`### Quelle [${it.bibkey}] — ${it.title} (${it.authors}, ${it.year || 'o. J.'})\n${excerpt}`);
  }

  if (!evidenceBlocks.length) throw new Error('In den gewählten Papern liegt kein extrahierbarer Text vor.');

  const prompt = [
    `Beantworte die folgende wissenschaftliche Frage ausschließlich auf Basis der bereitgestellten PDF-/Abstract-Auszüge.`,
    `Regeln: Belege jede konkrete Aussage inline mit [Bibkey] oder [Bibkey, S. X] sowie LaTeX \\cite{Bibkey}. Kennzeichne Widersprüche oder fehlende Evidenz ausdrücklich.`,
    `Frage: ${q}`,
    manuscriptText ? `\nKontext aus offenem Manuskript:\n${String(manuscriptText).slice(0, 1500)}` : '',
    `\nQuellen:\n${evidenceBlocks.join('\n\n')}`,
  ].join('\n');

  try {
    const res = await runModel(model, {
      system: 'Du bist ein quellenbasierter wissenschaftlicher Forschungsassistent. Zitiere streng nur die gegebenen Bibkeys.',
      prompt,
      timeoutMs: 45000,
      actionLabel: 'Multi-PDF-Frage',
      actionType: 'research_pdf_qa',
    });
    return {
      ok: true,
      aiUsed: true,
      usedModel: res?.model || res?.provider || 'KI',
      answer: String(res?.text || '').trim(),
      sources: selected.map((it) => ({ id: it.id, bibkey: it.bibkey, title: it.title, year: it.year, hasFullText: it.hasFullText })),
    };
  } catch (err) {
    // Deterministic grounded fallback
    const fallbackLines = selected.slice(0, 6).map((it) => {
      const { text } = getLibraryFullText(it.id);
      const snippet = (text || it.abstract || '').slice(0, 260).replace(/\s+/g, ' ');
      return `• **${it.title}** (\\cite{${it.bibkey}}): ${snippet} …`;
    });
    return {
      ok: true,
      aiUsed: false,
      usedModel: 'local-search',
      notice: err?.message || 'Kein KI-Modell verbunden — zeige relevante Textauszüge.',
      answer: `Relevante Auszüge aus ${selected.length} Papern zur Frage „${q}“:\n\n${fallbackLines.join('\n\n')}`,
      sources: selected.map((it) => ({ id: it.id, bibkey: it.bibkey, title: it.title, year: it.year, hasFullText: it.hasFullText })),
    };
  }
}

// ---------------- Phase 2.2: Corpus & Multi-PDF Review Synthesis (Hybrid Stats + LLM) ----------------

const METHOD_BUCKETS = [
  { id: 'Simulation / Modellierung', re: /simulat|model|optimiz|milp|cfd|fem|agent-based|dynamic|modell|optimier/i },
  { id: 'Empirisch / Experimentell', re: /experiment|measur|empirical|field|laboratory|prototype|sensor|messung|versuch/i },
  { id: 'Machine Learning / KI', re: /machine learning|deep learning|neural|transformer|llm|random forest|reinforcement|artificial intelligence|ki\b/i },
  { id: 'Ökonomie / LCA / Policy', re: /economic|cost|lca|life cycle|policy|market|tariff|regulation|kosten|lebenszyklus|politik/i },
  { id: 'Review / Meta-Analyse', re: /review|meta-analysis|survey|bibliometric|systematic|scoping|überblick/i },
  { id: 'Fallstudie / Umfrage', re: /case study|interview|questionnaire|survey|qualitative|stakeholder|fallstudie|befragung/i },
];

export function computeDeterministicReviewStructure(items = []) {
  const valid = items.filter((it) => it && (it.title || it.abstract));
  if (!valid.length) {
    return { themes: [], gapMatrix: { rows: [], cols: [], cells: [], whiteSpots: [] }, taxonomy: { root: 'Literaturkorpus', children: [] } };
  }

  const k = Math.max(2, Math.min(6, Math.round(Math.sqrt(valid.length / 2.2))));
  const { vectors } = buildTfIdfVectors(valid);

  // Deterministic K-Means++ style seeding (farthest-point from highest-cited / first item)
  const sortedIdx = valid
    .map((it, idx) => ({ idx, score: Number(it.cited_by_count || 0) + (it.abstract ? 10 : 0) }))
    .sort((a, b) => b.score - a.score);
  const centroidIdxs = [sortedIdx[0].idx];
  while (centroidIdxs.length < Math.min(k, valid.length)) {
    let bestIdx = -1;
    let bestMinDist = -1;
    for (let i = 0; i < valid.length; i++) {
      if (centroidIdxs.includes(i)) continue;
      let maxSim = 0;
      for (const c of centroidIdxs) {
        maxSim = Math.max(maxSim, cosineSim(vectors[i], vectors[c]));
      }
      const dist = 1 - maxSim;
      if (dist > bestMinDist) {
        bestMinDist = dist;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    centroidIdxs.push(bestIdx);
  }

  let centroids = centroidIdxs.map((idx) => new Map(vectors[idx]));
  let assignments = new Array(valid.length).fill(0);

  for (let iter = 0; iter < 8; iter++) {
    let changed = false;
    for (let i = 0; i < valid.length; i++) {
      let bestC = 0;
      let bestSim = -1;
      for (let c = 0; c < centroids.length; c++) {
        const s = cosineSim(vectors[i], centroids[c]);
        if (s > bestSim) {
          bestSim = s;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
    }
    if (!changed && iter > 0) break;
    // Recompute centroids
    centroids = centroids.map((_, c) => {
      const acc = new Map();
      let cnt = 0;
      for (let i = 0; i < valid.length; i++) {
        if (assignments[i] !== c) continue;
        cnt += 1;
        for (const [term, w] of vectors[i].entries()) {
          acc.set(term, (acc.get(term) || 0) + w);
        }
      }
      if (!cnt) return new Map();
      let normSq = 0;
      for (const [term, w] of acc.entries()) {
        const avg = w / cnt;
        acc.set(term, avg);
        normSq += avg * avg;
      }
      const norm = Math.sqrt(normSq) || 1;
      for (const [term, w] of acc.entries()) acc.set(term, w / norm);
      return acc;
    });
  }

  // Build theme objects with top terms & representative papers
  const themes = centroids
    .map((cVec, cIdx) => {
      const members = valid.filter((_, i) => assignments[i] === cIdx);
      if (!members.length) return null;
      const topTerms = [...cVec.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([t]) => t);
      const kwFreq = new Map();
      for (const m of members) {
        for (const kw of [...(m.keywords || []), ...(m.topics || [])]) {
          const clean = String(kw || '').trim();
          if (clean) kwFreq.set(clean, (kwFreq.get(clean) || 0) + 1);
        }
      }
      const topKws = [...kwFreq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k);
      const rawLabel = topKws.length
        ? topKws.slice(0, 2).join(' & ')
        : topTerms.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1)).join(' / ');
      const years = members.map((m) => Number(m.year)).filter((y) => y >= 1900);
      const avgYear = years.length ? Math.round(years.reduce((a, b) => a + b, 0) / years.length) : null;
      const avgCitations = Math.round(members.reduce((a, m) => a + (Number(m.cited_by_count) || 0), 0) / members.length);
      return {
        id: `cluster_${cIdx + 1}`,
        index: cIdx + 1,
        label: rawLabel || `Themencluster ${cIdx + 1}`,
        topKeywords: topKws.length ? topKws : topTerms,
        count: members.length,
        avgYear,
        avgCitations,
        paperIds: members.map((m) => m.id || m.bibkey || m.title),
        bibkeys: members.map((m) => m.bibkey).filter(Boolean).slice(0, 12),
        representativePapers: [...members]
          .sort((a, b) => (Number(b.cited_by_count) || 0) - (Number(a.cited_by_count) || 0))
          .slice(0, 4)
          .map((m) => ({ id: m.id, bibkey: m.bibkey, title: m.title, year: m.year, cited_by_count: m.cited_by_count || 0 })),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.count - a.count);

  // Build 2D Evidence-Gap-Map Matrix: Theme (rows) × Method Bucket (cols)
  const cols = METHOD_BUCKETS.map((b) => b.id);
  const cells = [];
  const whiteSpots = [];
  const memberByTheme = new Map(themes.map((t) => [t.id, new Set(t.paperIds)]));

  for (const theme of themes) {
    const idSet = memberByTheme.get(theme.id);
    const themeItems = valid.filter((it) => idSet.has(it.id || it.bibkey || it.title));
    for (const bucket of METHOD_BUCKETS) {
      const matching = themeItems.filter((it) => bucket.re.test(itemTextBlob(it)));
      const cell = {
        row: theme.label,
        rowId: theme.id,
        col: bucket.id,
        count: matching.length,
        bibkeys: matching.map((m) => m.bibkey).filter(Boolean).slice(0, 8),
      };
      cells.push(cell);
      if (matching.length === 0 || (themeItems.length >= 4 && matching.length <= 1)) {
        whiteSpots.push({
          theme: theme.label,
          method: bucket.id,
          count: matching.length,
          clusterSize: themeItems.length,
        });
      }
    }
  }

  const taxonomy = {
    root: `Literaturkorpus (${valid.length} Paper)`,
    children: themes.map((t) => ({
      id: t.id,
      name: t.label,
      count: t.count,
      avgYear: t.avgYear,
      subtopics: t.topKeywords.slice(0, 4),
    })),
  };

  return {
    themes,
    gapMatrix: {
      rows: themes.map((t) => t.label),
      cols,
      cells,
      whiteSpots: whiteSpots.sort((a, b) => a.count - b.count || b.clusterSize - a.clusterSize).slice(0, 10),
    },
    taxonomy,
  };
}

function buildReviewComparisonLatex(tableRows = [], columns = []) {
  const esc = (v) => String(v ?? '').replace(/\\/g, '\\textbackslash{}').replace(/([&%$#_{}])/g, '\\$1').trim();
  const cols = columns.length ? columns : ['Studie', 'Themencluster', 'Methode', 'Kernergebnis', 'Limitation'];
  const spec = cols.map(() => 'l').join('');
  const lines = [
    '\\begin{table*}[t]',
    '  \\centering',
    '  \\caption{Systematische Vergleichstabelle der analysierten Literatur.}',
    '  \\label{tab:review_comparison}',
    `  \\begin{tabular}{${spec}}`,
    '    \\toprule',
    `    ${cols.map((c) => `\\textbf{${esc(c)}}`).join(' & ')} \\\\`,
    '    \\midrule',
    ...tableRows.map((r) => `    ${cols.map((c) => esc(r[c] ?? '')).join(' & ')} \\\\`),
    '    \\bottomrule',
    '  \\end{tabular}',
    '\\end{table*}',
  ];
  return lines.join('\n');
}

export async function synthesizeReviewCorpus({ items = [], researchFocus = '', model = '' } = {}) {
  const corpus = Array.isArray(items) && items.length ? items : getLibrarySnapshot().items;
  if (corpus.length < 2) {
    throw new Error('Für die Review-Synthese werden mindestens 2 Paper benötigt.');
  }

  const det = computeDeterministicReviewStructure(corpus);
  const topSample = [...corpus]
    .sort((a, b) => (Number(b.hasFullText) - Number(a.hasFullText)) || (Number(b.cited_by_count || 0) - Number(a.cited_by_count || 0)))
    .slice(0, 28);

  const clusterSummaryText = det.themes
    .map((t) => `- ${t.id} (${t.count} Paper, Ø Jahr ${t.avgYear || '?'}): Schlagworte [${t.topKeywords.join(', ')}] | Bibkeys: ${t.bibkeys.slice(0, 6).join(', ')}`)
    .join('\n');
  const whiteSpotText = det.gapMatrix.whiteSpots
    .slice(0, 6)
    .map((w) => `- „${w.theme}“ × „${w.method}“ (${w.count} von ${w.clusterSize} Papern)`)
    .join('\n');
  const papersDigest = topSample
    .map((p) => `[${p.bibkey || p.id}] (${p.year || '?'}, ${p.cited_by_count || 0} Zit.) ${p.title} — ${(p.aiProfile?.findings || p.abstract || '').slice(0, 260)}`)
    .join('\n');

  const prompt = [
    `Erstelle eine hochwertige wissenschaftliche Review-Synthese auf Deutsch über ${corpus.length} Paper.`,
    researchFocus ? `Fokus / Leitfrage des Nutzers: ${researchFocus}` : '',
    `\nDeterministische Themencluster (aus TF-IDF-Clustering):\n${clusterSummaryText}`,
    `\nStatistische weiße Flecken (Evidence-Gap-Map):\n${whiteSpotText}`,
    `\nRepräsentative Paper (nutze ausschließlich diese Bibkeys für \\cite{...}):\n${papersDigest}`,
    `\nGib exakt folgendes JSON zurück:`,
    `{`,
    `  "clusterNames": { "cluster_1": "Prägnanter deutscher Themenname" },`,
    `  "commonalities": ["Gemeinsamkeit / Konsens im Feld mit \\\\cite{...}"],`,
    `  "contradictions": ["Spannungsfeld / Widerspruch zwischen Studien mit \\\\cite{...}"],`,
    `  "researchGaps": [{ "title": "Kurztitel der Lücke", "description": "Begründung inkl. Belegen \\\\cite{...}", "severity": "hoch | mittel" }],`,
    `  "researchQuestions": [{ "question": "Prüfbare Forschungsfrage?", "rationale": "Warum relevant & Lückenbezug mit \\\\cite{...}", "suggestedMethod": "Empfohlene Methode" }],`,
    `  "reviewOutline": ["1. Einleitung & Abgrenzung", "2. ..."],`,
    `  "comparisonRows": [{ "Studie": "Autor (Jahr) \\\\cite{key}", "Themencluster": "...", "Methode": "...", "Kernergebnis": "...", "Limitation": "..." }]`,
    `}`,
  ].join('\n');

  let aiUsed = false;
  let usedModel = '';
  let synthesis = null;

  try {
    const res = await runModel(model, {
      system: 'Du bist ein erfahrener Editor für Systematic Reviews. Antworte ausschließlich mit validem JSON und nutze nur gegebene Bibkeys.',
      prompt,
      jsonMode: true,
      timeoutMs: 55000,
      actionLabel: 'Review-Synthese',
      actionType: 'research_review_synthesis',
    });
    const parsed = extractJson(res?.text || '');
    if (parsed && typeof parsed === 'object') {
      aiUsed = true;
      usedModel = res?.model || res?.provider || 'KI';
      // Apply LLM cluster names back to deterministic themes & gapMatrix
      if (parsed.clusterNames && typeof parsed.clusterNames === 'object') {
        for (const t of det.themes) {
          if (parsed.clusterNames[t.id]) {
            const newName = String(parsed.clusterNames[t.id]).trim();
            const oldName = t.label;
            t.label = newName;
            for (const cell of det.gapMatrix.cells) {
              if (cell.rowId === t.id) cell.row = newName;
            }
            for (const ws of det.gapMatrix.whiteSpots) {
              if (ws.theme === oldName) ws.theme = newName;
            }
            const taxNode = det.taxonomy.children.find((c) => c.id === t.id);
            if (taxNode) taxNode.name = newName;
          }
        }
        det.gapMatrix.rows = det.themes.map((t) => t.label);
      }
      synthesis = {
        commonalities: Array.isArray(parsed.commonalities) ? parsed.commonalities.map(String) : [],
        contradictions: Array.isArray(parsed.contradictions) ? parsed.contradictions.map(String) : [],
        researchGaps: Array.isArray(parsed.researchGaps) ? parsed.researchGaps : [],
        researchQuestions: Array.isArray(parsed.researchQuestions) ? parsed.researchQuestions : [],
        reviewOutline: Array.isArray(parsed.reviewOutline) ? parsed.reviewOutline.map(String) : [],
        comparisonRows: Array.isArray(parsed.comparisonRows) ? parsed.comparisonRows : [],
      };
    }
  } catch {
    // Deterministic review synthesis fallback (works 100% offline / without AI key)
    const comparisonRows = topSample.slice(0, 10).map((p) => {
      const theme = det.themes.find((t) => t.paperIds.includes(p.id || p.bibkey || p.title));
      const matchedMethod = METHOD_BUCKETS.find((b) => b.re.test(itemTextBlob(p)))?.id || 'Nicht klassifiziert';
      return {
        Studie: `${(p.authors || 'Autor').split(',')[0]} (${p.year || '?'}) \\cite{${p.bibkey || 'ref'}}`,
        Themencluster: theme?.label || 'Allgemein',
        Methode: p.aiProfile?.method || matchedMethod,
        Kernergebnis: (p.aiProfile?.findings || p.tldr || p.abstract || p.title).slice(0, 120),
        Limitation: p.aiProfile?.limitations || 'Mit KI-Analyse extrahierbar',
      };
    });
    synthesis = {
      commonalities: det.themes.slice(0, 3).map(
        (t) => `Starker Forschungsschwerpunkt im Themenfeld „${t.label}“ (${t.count} Paper, Ø ${t.avgYear || 'o. J.'}, Schlüsselbegriffe: ${t.topKeywords.slice(0, 3).join(', ')}).`
      ),
      contradictions: ['Für eine feingranulare Widerspruchsanalyse zwischen Einzelstudien bitte oben ein KI-Modell verbinden.'],
      researchGaps: det.gapMatrix.whiteSpots.slice(0, 4).map((w) => ({
        title: `Unterrepräsentierte Kombination: ${w.theme} × ${w.method}`,
        description: `Im Themencluster „${w.theme}“ (${w.clusterSize} Paper) nutzen nur ${w.count} Arbeiten den Ansatz „${w.method}“.`,
        severity: w.count === 0 ? 'hoch' : 'mittel',
      })),
      researchQuestions: det.gapMatrix.whiteSpots.slice(0, 3).map((w) => ({
        question: `Wie lassen sich Ansätze aus „${w.method}“ systematisch auf „${w.theme}“ übertragen, um bestehende Evidenzlücken zu schließen?`,
        rationale: `Statistischer weißer Fleck in der Evidence-Gap-Map (${w.count}/${w.clusterSize} Paper).`,
        suggestedMethod: w.method,
      })),
      reviewOutline: [
        '1. Einleitung, Motivation & Forschungsfragen',
        '2. Methodik der systematischen Literatursuche (PRISMA-2020)',
        ...det.themes.map((t, idx) => `${idx + 3}. Themenfeld: ${t.label} (${t.count} Studien)`),
        `${det.themes.length + 3}. Forschungslücken, Synthese & Forschungsagenda`,
      ],
      comparisonRows,
    };
  }

  const comparisonLatex = buildReviewComparisonLatex(synthesis.comparisonRows);
  return {
    ok: true,
    aiUsed,
    usedModel,
    corpusSize: corpus.length,
    ...det,
    ...synthesis,
    comparisonLatex,
  };
}

// ---------------- Phase 2.3: Consensus Evidence Barometer & Elicit Extraction ----------------

export async function runConsensusEvidence({ question = '', items = [], model = '' } = {}) {
  const q = String(question || '').trim();
  if (q.length < 4) throw new Error('Bitte eine Forschungsfrage oder Hypothese eingeben.');
  const sample = (Array.isArray(items) ? items : []).slice(0, 25);
  if (!sample.length) throw new Error('Keine Treffer oder Bibliotheks-Paper zur Bewertung vorhanden.');

  const prompt = [
    `Bewerte für jedes Paper, wie stark es folgende wissenschaftliche Forschungsfrage / Hypothese stützt:`,
    `Frage: "${q}"`,
    `Paper-Liste:`,
    ...sample.map((p, idx) => `${idx + 1}. [id:${p.id || idx}] (${p.year || '?'}, ${p.cited_by_count || 0} Zit.) ${p.title} — ${(p.abstract || p.tldr || '').slice(0, 340)}`),
    `\nGib exakt folgendes JSON zurück:`,
    `{`,
    `  "summary": "Kompaktes wissenschaftliches Gesamtfazit (2-3 Sätze)",`,
    `  "verdicts": [{ "index": 1, "stance": "supports | mixed | contradicts | unclear", "rationale": "Kurze Begründung (max. 18 Wörter)" }]`,
    `}`,
  ].join('\n');

  let aiUsed = false;
  let usedModel = '';
  let summary = '';
  let verdicts = [];

  try {
    const res = await runModel(model, {
      system: 'Du bist ein wissenschaftlicher Evidenz-Analyst (Consensus-Prinzip). Antworte strikt als JSON.',
      prompt,
      jsonMode: true,
      timeoutMs: 40000,
      actionLabel: 'Evidenz-Barometer',
      actionType: 'research_consensus',
    });
    const parsed = extractJson(res?.text || '');
    if (parsed && Array.isArray(parsed.verdicts)) {
      aiUsed = true;
      usedModel = res?.model || res?.provider || 'KI';
      summary = String(parsed.summary || '').trim();
      verdicts = sample.map((p, idx) => {
        const match = parsed.verdicts.find((v) => Number(v.index) === idx + 1) || {};
        const stance = ['supports', 'mixed', 'contradicts', 'unclear'].includes(match.stance) ? match.stance : 'unclear';
        return {
          id: p.id || String(idx),
          bibkey: p.bibkey || '',
          title: p.title,
          year: p.year,
          cited_by_count: p.cited_by_count || 0,
          doi: p.doi || '',
          stance,
          rationale: String(match.rationale || '').trim(),
        };
      });
    }
  } catch {
    // Deterministic lexical fallback
    const qTokens = tokenizeAcademic(q);
    verdicts = sample.map((p, idx) => {
      const txt = `${p.title || ''} ${p.abstract || ''}`.toLowerCase();
      const overlap = qTokens.filter((t) => txt.includes(t)).length;
      const pos = /(improv|increas|reduc|significan|effectiv|confirm|support|vorteil|positiv|steiger)/i.test(txt);
      const neg = /(no effect|not significant|fail|contradict|challenge|limit|kein effekt|widerspr)/i.test(txt);
      let stance = 'unclear';
      if (overlap >= 1 && pos && neg) stance = 'mixed';
      else if (overlap >= 1 && pos) stance = 'supports';
      else if (overlap >= 1 && neg) stance = 'contradicts';
      return {
        id: p.id || String(idx),
        bibkey: p.bibkey || '',
        title: p.title,
        year: p.year,
        cited_by_count: p.cited_by_count || 0,
        doi: p.doi || '',
        stance,
        rationale: stance === 'unclear' ? 'Unklar anhand der Kurzdaten (KI verbinden für Tiefenbewertung).' : 'Lexikalische Vorabschätzung (KI-Modell für volle Evidenzprüfung empfohlen).',
      };
    });
    summary = 'Vorabschätzung ohne aktives KI-Modell — verbinde oben ein KI-Modell für präzise Evidenz-Klassifikation.';
  }

  const counts = { supports: 0, mixed: 0, contradicts: 0, unclear: 0 };
  for (const v of verdicts) counts[v.stance] = (counts[v.stance] || 0) + 1;
  const decided = Math.max(1, counts.supports + counts.mixed + counts.contradicts);
  const percentages = {
    supports: Math.round((counts.supports / decided) * 100),
    mixed: Math.round((counts.mixed / decided) * 100),
    contradicts: Math.round((counts.contradicts / decided) * 100),
  };
  return { ok: true, aiUsed, usedModel, question: q, summary, counts, percentages, verdicts };
}

export async function runElicitExtraction({ items = [], columns = ['Methode', 'Stichprobe / Daten', 'Kernergebnis', 'Limitation'], persistToLibrary = true, model = '' } = {}) {
  const cols = (Array.isArray(columns) ? columns : []).map((c) => String(c || '').trim()).filter(Boolean).slice(0, 8);
  if (!cols.length) throw new Error('Bitte mindestens eine Extraktionsspalte angeben.');
  const sample = (Array.isArray(items) ? items : []).slice(0, 20);
  if (!sample.length) throw new Error('Keine Paper zur Datenextraktion vorhanden.');

  const prompt = [
    `Extrahiere für jedes Paper präzise, knappe Werte für folgende Spalten: ${cols.join(', ')}.`,
    `Schreibe "n. a." wenn eine Angabe im Text nicht vorkommt. Erfinde nichts.`,
    ...sample.map((p, idx) => `${idx + 1}. ${p.title} (${p.year || '?'}) — ${(p.abstract || p.tldr || '').slice(0, 420)}`),
    `\nGib exakt folgendes JSON zurück:`,
    `{ "rows": [{ "index": 1, "fields": { "${cols[0]}": "..." } }] }`,
  ].join('\n');

  let aiUsed = false;
  let usedModel = '';
  let extractedRows = [];

  try {
    const res = await runModel(model, {
      system: 'Du bist ein präziser Daten-Extraktor für systematische Reviews (Elicit-Stil). Antworte ausschließlich als JSON.',
      prompt,
      jsonMode: true,
      timeoutMs: 45000,
      actionLabel: 'Elicit-Tabellenextraktion',
      actionType: 'research_elicit_extract',
    });
    const parsed = extractJson(res?.text || '');
    if (parsed && Array.isArray(parsed.rows)) {
      aiUsed = true;
      usedModel = res?.model || res?.provider || 'KI';
      extractedRows = sample.map((p, idx) => {
        const hit = parsed.rows.find((r) => Number(r.index) === idx + 1) || {};
        const fields = {};
        for (const c of cols) fields[c] = String(hit.fields?.[c] ?? 'n. a.').trim();
        if (persistToLibrary && p.id && getLibraryItemById(p.id)) {
          try { updateLibraryItem(p.id, { elicitFields: fields }); } catch { /* ignore */ }
        }
        return { id: p.id || String(idx), bibkey: p.bibkey || '', title: p.title, year: p.year, fields };
      });
    }
  } catch {
    extractedRows = sample.map((p, idx) => {
      const fields = {};
      for (const c of cols) {
        if (/methode/i.test(c)) fields[c] = METHOD_BUCKETS.find((b) => b.re.test(itemTextBlob(p)))?.id || 'n. a.';
        else if (/ergebnis|finding/i.test(c)) fields[c] = (p.tldr || p.abstract || '').slice(0, 90) || 'n. a.';
        else fields[c] = 'KI-Modell erforderlich';
      }
      return { id: p.id || String(idx), bibkey: p.bibkey || '', title: p.title, year: p.year, fields };
    });
  }

  return { ok: true, aiUsed, usedModel, columns: cols, rows: extractedRows };
}

// ---------------- Phase 2.4: Active-Learning (ASReview Pattern) + AI PRISMA ----------------

export async function derivePrismaCriteriaFromManuscript({ manuscriptText = '', model = '' } = {}) {
  const clean = String(manuscriptText || '')
    .replace(/\\(?:documentclass|usepackage|begin|end)\b[^\n]*/g, ' ')
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const excerpt = clean.slice(0, 6000);
  if (excerpt.length < 40) {
    return {
      ok: true,
      aiUsed: false,
      researchQuestion: '',
      inclusionCriteria: ['Peer-reviewed Artikel oder Konferenzbeiträge zum Kernthema', 'Empirische oder modellbasierte Auswertung'],
      exclusionCriteria: ['Duplikate und nicht-wissenschaftliche Kurznotizen', 'Themenfremde Anwendungsdomäne'],
    };
  }

  try {
    const res = await runModel(model, {
      system: 'Leite aus dem Manuskript eine präzise PRISMA-Forschungsfrage sowie Ein- und Ausschlusskriterien auf Deutsch als JSON ab.',
      prompt: `Manuskript-Auszug:\n${excerpt}\n\nJSON: { "researchQuestion": "...", "inclusionCriteria": ["..."], "exclusionCriteria": ["..."] }`,
      jsonMode: true,
      timeoutMs: 30000,
      actionLabel: 'PRISMA-Kriterien aus Manuskript',
      actionType: 'research_prisma_criteria',
    });
    const parsed = extractJson(res?.text || '');
    if (parsed && typeof parsed === 'object') {
      return {
        ok: true,
        aiUsed: true,
        usedModel: res?.model || res?.provider || 'KI',
        researchQuestion: String(parsed.researchQuestion || '').trim(),
        inclusionCriteria: Array.isArray(parsed.inclusionCriteria) ? parsed.inclusionCriteria.map(String).slice(0, 6) : [],
        exclusionCriteria: Array.isArray(parsed.exclusionCriteria) ? parsed.exclusionCriteria.map(String).slice(0, 6) : [],
      };
    }
  } catch { /* fallback */ }

  const titleMatch = String(manuscriptText || '').match(/\\title\{([^}]+)\}/);
  return {
    ok: true,
    aiUsed: false,
    researchQuestion: titleMatch ? `Systematische Literaturanalyse zu: ${titleMatch[1].trim()}` : excerpt.slice(0, 140),
    inclusionCriteria: ['Direkter Bezug zum Thema des Manuskripts', 'Begutachtete Fachpublikation (Artikel/Konferenz) mit Methodik'],
    exclusionCriteria: ['Duplikate und zurückgezogene Artikel (Retracted)', 'Themenfremde Studien ohne verwertbare Evidenz'],
  };
}

/**
 * Built-in ASReview-style Active Learning (TF-IDF + Rocchio online relevance classifier).
 * Re-ranks 100 to 10,000 papers in milliseconds after every user include/exclude click.
 */
export function rankPrismaActiveLearning({ items = [], includedIds = [], excludedIds = [], decisions = null, researchQuestion = '', criteria = null } = {}) {
  if (!Array.isArray(items) || !items.length) return { ok: true, ranked: [] };
  const incList = [...(Array.isArray(includedIds) ? includedIds : [])];
  const excList = [...(Array.isArray(excludedIds) ? excludedIds : [])];
  if (decisions && typeof decisions === 'object') {
    for (const [id, dec] of Object.entries(decisions)) {
      if (dec === 'include' || dec === 'included') incList.push(id);
      else if (dec === 'exclude' || dec === 'excluded') excList.push(id);
    }
  }
  const incSet = new Set(incList.map(String));
  const excSet = new Set(excList.map(String));
  const rqText = String(researchQuestion || criteria?.researchQuestion || '').trim();
  const { vectors } = buildTfIdfVectors(items);

  // Build query/positive/negative Rocchio centroids
  const posCentroid = new Map();
  const negCentroid = new Map();
  const qTokens = tokenizeAcademic(rqText);
  for (const t of qTokens) posCentroid.set(t, (posCentroid.get(t) || 0) + 0.6);

  let posCount = 0;
  let negCount = 0;
  items.forEach((it, idx) => {
    const id = String(it.id || it.doi || idx);
    if (incSet.has(id)) {
      posCount += 1;
      for (const [t, w] of vectors[idx].entries()) posCentroid.set(t, (posCentroid.get(t) || 0) + w);
    } else if (excSet.has(id)) {
      negCount += 1;
      for (const [t, w] of vectors[idx].entries()) negCentroid.set(t, (negCentroid.get(t) || 0) + w);
    }
  });

  const normalizeMap = (m) => {
    let n = 0;
    for (const v of m.values()) n += v * v;
    const norm = Math.sqrt(n) || 1;
    for (const [k, v] of m.entries()) m.set(k, v / norm);
  };
  normalizeMap(posCentroid);
  normalizeMap(negCentroid);

  const ranked = items.map((it, idx) => {
    const id = String(it.id || it.doi || idx);
    const posSim = cosineSim(vectors[idx], posCentroid);
    const negSim = negCount ? cosineSim(vectors[idx], negCentroid) : 0;
    const rawScore = posSim - 0.65 * negSim + (it.retracted ? -0.5 : 0);
    const probability = Math.max(1, Math.min(99, Math.round((rawScore + 0.35) * 115)));
    return {
      id,
      title: it.title,
      year: it.year,
      authors: it.authors,
      journal: it.journal,
      doi: it.doi,
      retracted: Boolean(it.retracted),
      status: incSet.has(id) ? 'included' : excSet.has(id) ? 'excluded' : 'unscreened',
      relevanceScore: Number(rawScore.toFixed(4)),
      relevancePct: probability,
    };
  });

  ranked.sort((a, b) => {
    if (a.status === 'unscreened' && b.status !== 'unscreened') return -1;
    if (b.status === 'unscreened' && a.status !== 'unscreened') return 1;
    return b.relevanceScore - a.relevanceScore;
  });

  return {
    ok: true,
    trainedOn: { included: posCount, excluded: negCount },
    ranked,
  };
}

export async function screenPrismaWithAi({ items = [], researchQuestion = '', inclusionCriteria = [], exclusionCriteria = [], model = '' } = {}) {
  const sample = (Array.isArray(items) ? items : []).slice(0, 30);
  if (!sample.length) throw new Error('Keine Paper zum PRISMA-Screening übergeben.');

  const prompt = [
    `Führe ein PRISMA-2020 Title/Abstract-Screening durch.`,
    `Forschungsfrage: ${researchQuestion || 'Systematische Literaturanalyse'}`,
    `Einschlusskriterien: ${(inclusionCriteria || []).join('; ') || 'Thematische Relevanz & wissenschaftliche Methodik'}`,
    `Ausschlusskriterien: ${(exclusionCriteria || []).join('; ') || 'Duplikate, zurückgezogene Artikel, themenfremd'}`,
    `\nPaper:`,
    ...sample.map((p, idx) => `${idx + 1}. ${p.title} (${p.year || '?'})${p.retracted ? ' [RETRACTED]' : ''} — ${(p.abstract || '').slice(0, 320)}`),
    `\nGib exakt folgendes JSON zurück:`,
    `{ "decisions": [{ "index": 1, "decision": "included | excluded | maybe", "reason": "Kurzer PRISMA-Grund (max. 14 Wörter)" }] }`,
  ].join('\n');

  let aiUsed = false;
  let usedModel = '';
  let decisions = [];

  try {
    const res = await runModel(model, {
      system: 'Du bist ein strenger PRISMA-2020 Reviewer. Antworte ausschließlich als JSON.',
      prompt,
      jsonMode: true,
      timeoutMs: 45000,
      actionLabel: 'KI-PRISMA-Screening',
      actionType: 'research_prisma_screen',
    });
    const parsed = extractJson(res?.text || '');
    if (parsed && Array.isArray(parsed.decisions)) {
      aiUsed = true;
      usedModel = res?.model || res?.provider || 'KI';
      decisions = sample.map((p, idx) => {
        const d = parsed.decisions.find((x) => Number(x.index) === idx + 1) || {};
        const dec = p.retracted ? 'excluded' : ['included', 'excluded', 'maybe'].includes(d.decision) ? d.decision : 'maybe';
        return {
          id: String(p.id || p.doi || idx),
          bibkey: p.bibkey || '',
          title: p.title,
          year: p.year,
          decision: dec,
          reason: p.retracted ? 'Zurückgezogener Artikel (Retracted)' : String(d.reason || '').trim(),
        };
      });
    }
  } catch {
    // Active-learning threshold fallback
    const ranked = rankPrismaActiveLearning({ items: sample, researchQuestion }).ranked;
    const byId = new Map(ranked.map((r) => [r.id, r]));
    decisions = sample.map((p, idx) => {
      const id = String(p.id || p.doi || idx);
      const r = byId.get(id);
      const dec = p.retracted ? 'excluded' : (r?.relevancePct || 0) >= 58 ? 'included' : (r?.relevancePct || 0) >= 40 ? 'maybe' : 'excluded';
      return {
        id,
        bibkey: p.bibkey || '',
        title: p.title,
        year: p.year,
        decision: dec,
        reason: p.retracted ? 'Retracted' : `Active-Learning-Relevanz ${r?.relevancePct || 0} % (KI verbinden für Begründung)`,
      };
    });
  }

  return { ok: true, aiUsed, usedModel, decisions };
}

// ---------------- Phase 2.5: Jenni-AI Grounded Writing (Project-RAG) ----------------

export async function generateJenniGroundedDraft({ prompt = '', manuscriptExcerpt = '', projectKey = '', model = '' } = {}) {
  const cleanPrompt = String(prompt || '').trim();
  if (cleanPrompt.length < 4) throw new Error('Bitte kurz beschreiben, welcher Absatz oder Gedanke mit Belegen formuliert werden soll.');

  const snap = getLibrarySnapshot();
  const candidates = snap.items.filter((it) => !projectKey || !(it.projects?.length) || it.projects.includes(projectKey));
  const pool = candidates.length ? candidates : snap.items;
  if (!pool.length) {
    throw new Error('Deine „Meine Bibliothek“ ist noch leer. Speichere zuerst Quellen aus der Literatursuche oder lade PDFs hoch.');
  }

  const queryVecTokens = tokenizeAcademic(`${cleanPrompt} ${manuscriptExcerpt.slice(-500)}`);
  const scored = pool
    .map((it) => {
      const { text } = getLibraryFullText(it.id);
      const blob = `${it.title} ${it.abstract} ${it.notes} ${it.aiProfile?.findings || ''} ${text.slice(0, 6000)}`.toLowerCase();
      let score = 0;
      for (const tok of queryVecTokens) {
        if (blob.includes(tok)) score += 2;
      }
      if (it.hasFullText) score += 1.5;
      if (it.projects?.includes(projectKey)) score += 1;
      return { it, score, text };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  const refsContext = scored
    .map(
      ({ it, text }) =>
        `[${it.bibkey}] ${it.title} (${it.authors}, ${it.year || '?'})\n` +
        `Erkenntnis/Abstract: ${(it.aiProfile?.findings || it.abstract || text.slice(0, 500)).slice(0, 650)}` +
        (it.notes ? `\nEigene Notiz: ${it.notes.slice(0, 300)}` : '')
    )
    .join('\n\n');

  const fullPrompt = [
    `Formuliere einen präzisen wissenschaftlichen Absatz auf Deutsch (oder in der Sprache des Manuskripts) zu folgender Aufgabe:`,
    `Aufgabe: ${cleanPrompt}`,
    manuscriptExcerpt ? `\nVorheriger Manuskriptkontext:\n${manuscriptExcerpt.slice(-1200)}` : '',
    `\nVerfügbare verifizierte Quellen aus „Meine Bibliothek“ (zitiere AUSSCHLIESSLICH diese Bibkeys via \\cite{bibkey}, erfinde KEINE anderen Quellen):`,
    refsContext,
  ].join('\n');

  try {
    const res = await runModel(model, {
      system: 'Du bist ein akademischer Schreibassistent nach dem Grounded-Writing-Prinzip. Jeder fachliche Beleg muss mit einem der bereitgestellten \\cite{bibkey}-Schlüssel verankert sein.',
      prompt: fullPrompt,
      timeoutMs: 45000,
      actionLabel: 'Belegtes Schreiben (Bibliothek-RAG)',
      actionType: 'research_jenni_rag',
    });
    const draft = String(res?.text || '').trim();
    const citedKeys = [...new Set([...draft.matchAll(/\\cite[a-z]*\{([^}]+)\}/g)].flatMap((m) => m[1].split(',').map((k) => k.trim())))];
    const verifiedSources = scored
      .map((s) => s.it)
      .filter((it) => citedKeys.includes(it.bibkey))
      .map((it) => ({ id: it.id, bibkey: it.bibkey, title: it.title, authors: it.authors, year: it.year, doi: it.doi, hasFullText: it.hasFullText }));
    return {
      ok: true,
      aiUsed: true,
      usedModel: res?.model || res?.provider || 'KI',
      draft,
      citedKeys,
      verifiedSources: verifiedSources.length ? verifiedSources : scored.slice(0, 4).map(({ it }) => ({ id: it.id, bibkey: it.bibkey, title: it.title, authors: it.authors, year: it.year, doi: it.doi, hasFullText: it.hasFullText })),
    };
  } catch (err) {
    const top = scored.slice(0, 3);
    const fallbackDraft = top
      .map(({ it }) => `${(it.authors || 'Die Studie').split(',')[0]} (${it.year || 'o. J.'}) behandelt „${it.title}“ \\cite{${it.bibkey}}.`)
      .join(' ');
    return {
      ok: true,
      aiUsed: false,
      usedModel: 'local-rag',
      notice: err?.message || 'Kein KI-Modell verbunden — lokaler Belegentwurf erstellt.',
      draft: fallbackDraft,
      citedKeys: top.map((s) => s.it.bibkey),
      verifiedSources: top.map(({ it }) => ({ id: it.id, bibkey: it.bibkey, title: it.title, authors: it.authors, year: it.year, doi: it.doi, hasFullText: it.hasFullText })),
    };
  }
}
