import { execFile, execFileSync } from 'node:child_process';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { getSecret } from './services.js';
import { validateServiceUrl } from './security.js';
import { OPENROUTER_MODELS } from './oauth.js';
import { humanizePassageLocal } from './ai_detector.js';
import { buildLocalStyleVariants } from '../manuscript_style_rules.mjs';

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const DEPRECATED_GEMINI_RE = /^gemini-(?:1\.5|2\.0|pro\b|2\.5-flash$)/i;

function resolveGeminiApiKey() {
  return String(process.env.GEMINI_API_KEY || getSecret('gemini') || '').trim();
}

function resolveGeminiModel(requested) {
  const raw = String(requested || process.env.MANUSCRIPT_GEMINI_MODEL || '').trim();
  if (!raw || DEPRECATED_GEMINI_RE.test(raw)) return DEFAULT_GEMINI_MODEL;
  return raw;
}

function createGeminiClient(apiKey) {
  return new GoogleGenAI({
    apiKey: apiKey || resolveGeminiApiKey(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export const AUTHORING_TASKS = {
  style: {
    instructions:
      'Rewrite the selected academic manuscript passage in three ways: concise, plain, and academic. Preserve every LaTeX command, citation key, number, unit, and technical claim.',
    schema: {
      type: 'object',
      properties: {
        concise: { type: 'string' },
        plain: { type: 'string' },
        academic: { type: 'string' },
      },
      required: ['concise', 'plain', 'academic'],
      additionalProperties: false,
    },
  },
  table: {
    instructions:
      'Extract a structured comparison table strictly supported by the selected passage. Each row must quote an exact supporting evidence sentence from the passage and cite only keys already present in the passage.',
    schema: {
      type: 'object',
      properties: {
        caption: { type: 'string' },
        columns: { type: 'array', items: { type: 'string' } },
        rows: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              cells: { type: 'array', items: { type: 'string' } },
              evidence: { type: 'string' },
              references: { type: 'array', items: { type: 'string' } },
            },
            required: ['cells', 'evidence', 'references'],
            additionalProperties: false,
          },
        },
      },
      required: ['caption', 'columns', 'rows'],
      additionalProperties: false,
    },
  },
};

function ollamaHost() {
  return getSecret('ollama_host') || 'http://127.0.0.1:11434';
}

function ollamaModel() {
  return getSecret('ollama_model') || '';
}

let ollamaProbeCache = { host: '', checkedAt: 0, model: '', models: [] };

async function probeOllamaModel() {
  const configured = ollamaModel();
  if (configured) return { ready: true, model: configured, models: [configured] };
  const host = ollamaHost();
  const now = Date.now();
  if (ollamaProbeCache.host === host && now - ollamaProbeCache.checkedAt < 15_000) {
    return {
      ready: Boolean(ollamaProbeCache.model),
      model: ollamaProbeCache.model,
      models: ollamaProbeCache.models,
    };
  }
  try {
    const safeHost = validateServiceUrl(host, { allowLoopback: true });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 600);
    try {
      const res = await fetch(`${safeHost}/api/tags`, { signal: controller.signal });
      if (!res.ok) throw new Error('offline');
      const data = await res.json().catch(() => ({}));
      const names = (Array.isArray(data.models) ? data.models : [])
        .map((m) => String(m?.name || '').trim())
        .filter(Boolean);
      ollamaProbeCache = { host, checkedAt: now, model: names[0] || '', models: names };
      return { ready: Boolean(names[0]), model: names[0] || '', models: names };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    ollamaProbeCache = { host, checkedAt: now, model: '', models: [] };
    return { ready: false, model: '', models: [] };
  }
}

let codexCheckCache = null;
function detectCodexCli() {
  if (codexCheckCache !== null) return codexCheckCache;
  if (process.env.MANUSCRIPT_CODEX === '0') {
    codexCheckCache = false;
    return false;
  }
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', ['codex'], {
      stdio: 'ignore',
      timeout: 1200,
    });
    codexCheckCache = true;
  } catch {
    codexCheckCache = false;
  }
  return codexCheckCache;
}

function customEndpointConfigured() {
  return Boolean(getSecret('llm_base_url') && getSecret('llm_model'));
}

function libreTranslateUrl() {
  return getSecret('libretranslate_url') || '';
}

function availableProviders(ollamaReady = Boolean(ollamaModel()), codexReady = detectCodexCli()) {
  return {
    openrouter: Boolean(getSecret('openrouter')),
    ollama: ollamaReady,
    codex: codexReady,
    custom: customEndpointConfigured(),
    gemini: Boolean(resolveGeminiApiKey()),
    openai: Boolean(getSecret('openai')),
    anthropic: Boolean(getSecret('anthropic')),
    xai: Boolean(getSecret('xai')),
    groq: Boolean(getSecret('groq')),
    perplexity: Boolean(getSecret('perplexity')),
  };
}

export async function getCapabilities() {
  const ollamaInfo = await probeOllamaModel();
  const codexReady = detectCodexCli();
  const providers = availableProviders(ollamaInfo.ready, codexReady);
  const hasAny = Object.values(providers).some(Boolean);
  const customOrModel = getSecret('openrouter_model');

  const openRouterEntries = providers.openrouter
    ? [
        ...(customOrModel
          ? [
              {
                id: 'openrouter',
                label: `OpenRouter (${customOrModel})`,
                ready: true,
                needs_key: false,
                provider: 'openrouter',
                note: 'Verbunden über OpenRouter.',
              },
            ]
          : []),
        ...OPENROUTER_MODELS.map((m) => ({
          id: m.id,
          label: m.label,
          ready: true,
          needs_key: false,
          provider: 'openrouter',
          note: `Aktiv über OpenRouter (${m.apiModel}).`,
        })),
      ]
    : [
        {
          id: 'openrouter',
          label: 'OpenRouter (GPT, Claude, Gemini …)',
          ready: false,
          needs_key: false,
          oauth: true,
          provider: 'openrouter',
          note: 'Über „Verbindungen“ per 1-Klick-Anmeldung (OAuth) oder API-Schlüssel alle Top-Modelle freischalten.',
        },
      ];

  const models = [
    ...openRouterEntries,
    {
      id: 'gemini',
      label: 'Gemini Flash',
      ready: providers.gemini,
      needs_key: false,
      provider: 'gemini',
      note: providers.gemini
        ? 'Google Gemini Flash ist verbunden und einsatzbereit.'
        : 'Google Gemini Flash: Über „Verbindungen“ oder Settings > Secrets aktivieren.',
    },
    {
      id: 'ollama',
      label: ollamaInfo.model ? `Ollama (${ollamaInfo.model})` : 'Ollama (Lokal)',
      ready: providers.ollama,
      needs_key: false,
      note: providers.ollama
        ? `Lokales Modell über ${ollamaHost()}`
        : 'Ollama starten (http://127.0.0.1:11434) – laufende Modelle werden automatisch erkannt.',
    },
    ...(codexReady
      ? [
          {
            id: 'codex',
            label: 'Codex (Lokal CLI)',
            ready: true,
            needs_key: false,
            note: 'Lokale Codex CLI auf diesem Computer.',
          },
        ]
      : []),
    {
      id: 'custom',
      label: getSecret('llm_model') ? `Eigener Server (${getSecret('llm_model')})` : 'Eigener OpenAI-Server',
      ready: providers.custom,
      needs_key: true,
      note: providers.custom
        ? `Verbunden mit ${getSecret('llm_base_url')}`
        : 'Für vLLM, LM Studio, LiteLLM, OpenRouter oder eigene Endpunkte (LLM_BASE_URL + LLM_MODEL).',
    },
    {
      id: 'openai',
      label: 'OpenAI',
      ready: providers.openai,
      needs_key: true,
      note: 'OpenAI API (erfordert OpenAI-API-Schlüssel; OpenAI bietet keinen Direkt-Login für Dritt-Apps).',
    },
    {
      id: 'claude',
      label: 'Claude (Anthropic)',
      ready: providers.anthropic,
      needs_key: true,
      note: 'Anthropic Messages API.',
    },
    {
      id: 'grok',
      label: 'Grok (xAI)',
      ready: providers.xai,
      needs_key: true,
      note: 'xAI API.',
    },
    {
      id: 'groq',
      label: 'Groq',
      ready: providers.groq,
      needs_key: true,
      note: 'Groq LPU Inference API.',
    },
    {
      id: 'perplexity',
      label: 'Perplexity',
      ready: providers.perplexity,
      needs_key: true,
      note: 'Perplexity Sonar (inkl. Quellensuche).',
    },
  ];

  return {
    openai: hasAny,
    codex: codexReady,
    ollama: providers.ollama,
    ollamaModel: ollamaInfo.model || '',
    ollamaConfiguredModel: ollamaModel(),
    ollamaHost: ollamaHost(),
    ollamaModels: ollamaInfo.models || [],
    custom: providers.custom,
    perplexity: providers.perplexity,
    slack: Boolean(getSecret('slack')),
    webhook: Boolean(getSecret('webhook')),
    todoist: Boolean(getSecret('todoist')),
    libretranslate: Boolean(libreTranslateUrl()),
    freeTranslator: true,
    providers,
    models,
    tasks: AUTHORING_TASKS,
    translations: ['de', 'en', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'cs', 'sv', 'uk', 'zh', 'ja'],
  };
}

async function readResponseJsonSafe(res) {
  const raw = await res.text().catch(() => '');
  if (!raw) return { data: {}, raw: '' };
  try {
    return { data: JSON.parse(raw), raw };
  } catch {
    return { data: null, raw };
  }
}

function extractMessageText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

async function callOpenAiCompatible({ url, apiKey, model, system, prompt, jsonMode = false, timeoutMs = 28000, extraHeaders = {} }) {
  const body = {
    model,
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      { role: 'user', content: prompt },
    ],
    temperature: 0.2,
  };
  if (jsonMode) {
    body.response_format = { type: 'json_object' };
  }
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json', ...extraHeaders };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const { data, raw } = await readResponseJsonSafe(res);
    if (!res.ok) {
      const detail = data?.error?.message || data?.message || (raw ? raw.slice(0, 180) : '');
      throw new Error(detail ? `KI-Anfrage fehlgeschlagen (HTTP ${res.status}): ${detail}` : `KI-Anfrage fehlgeschlagen (HTTP ${res.status}).`);
    }
    if (!data) {
      throw new Error('Die KI-API hat keine gültige JSON-Antwort geliefert.');
    }
    return {
      text: extractMessageText(data.choices?.[0]?.message?.content),
      citations: Array.isArray(data.citations) ? data.citations : [],
    };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Zeitüberschreitung bei der KI-Anfrage. Bitte erneut versuchen.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callOllama({ host, model, system, prompt, jsonMode = false, timeoutMs = 26000 }) {
  const safeHost = validateServiceUrl(host, { allowLoopback: true });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${safeHost}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        ...(jsonMode ? { format: 'json' } : {}),
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          { role: 'user', content: prompt },
        ],
      }),
      signal: controller.signal,
    });
    const { data, raw } = await readResponseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data?.error || (raw ? raw.slice(0, 180) : '') || `Ollama-Anfrage fehlgeschlagen (HTTP ${res.status}).`);
    }
    return { text: data?.message?.content || '', citations: [] };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Ollama hat nicht rechtzeitig geantwortet.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callAnthropic({ apiKey, model, system, prompt, timeoutMs = 28000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        ...(system ? { system } : {}),
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: controller.signal,
    });
    const { data, raw } = await readResponseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data?.error?.message || (raw ? raw.slice(0, 180) : '') || `Anthropic-Anfrage fehlgeschlagen (HTTP ${res.status}).`);
    }
    return { text: data?.content?.map((c) => c.text || '').join('') || '', citations: [] };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Zeitüberschreitung bei der Claude-Anfrage.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiNative({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  system,
  prompt,
  jsonMode = false,
  useGoogleSearch = false,
  timeoutMs = 30000,
}) {
  const effectiveKey = String(apiKey || resolveGeminiApiKey()).trim();
  if (!effectiveKey) {
    throw new Error('Gemini ist noch nicht verbunden. Bitte den API-Schlüssel in Settings > Secrets hinterlegen.');
  }
  const activeModel = resolveGeminiModel(model);
  const ai = createGeminiClient(effectiveKey);

  const runOnce = async (withJsonMode) => {
    const config = {};
    if (system) config.systemInstruction = system;
    if (withJsonMode && !useGoogleSearch) config.responseMimeType = 'application/json';
    if (useGoogleSearch) config.tools = [{ googleSearch: {} }];
    if (/^gemini-[34]-/i.test(activeModel) && !useGoogleSearch) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }
    const callPromise = ai.models.generateContent({
      model: activeModel,
      contents: prompt,
      ...(Object.keys(config).length ? { config } : {}),
    });
    const timeoutPromise = new Promise((_, reject) => {
      const t = setTimeout(() => reject(new Error('Zeitüberschreitung bei der Gemini-Anfrage.')), timeoutMs);
      t.unref?.();
    });
    return Promise.race([callPromise, timeoutPromise]);
  };

  let response;
  try {
    response = await runOnce(jsonMode);
  } catch (err) {
    const msg = String(err?.message || err || '');
    if (/PERMISSION_DENIED|API_KEY_INVALID|403|401/i.test(msg)) {
      throw new Error('Gemini API-Schlüssel ungültig oder ohne Berechtigung. Bitte in Settings > Secrets prüfen.');
    }
    if (/RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
      throw new Error('Das Gemini-Kontingent wurde vorübergehend erreicht (429). Bitte kurz warten oder in Settings > Secrets einen Tarif mit höherem Kontingent wählen.');
    }
    throw new Error(`Gemini-Anfrage fehlgeschlagen: ${msg.slice(0, 220)}`);
  }

  let text = String(response?.text || '').trim();
  if (!text) {
    const parts = response?.candidates?.[0]?.content?.parts || [];
    text = parts
      .filter((p) => p && !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();
  }
  // If JSON mode yielded empty output, retry once without strict responseMimeType
  if (!text && jsonMode) {
    const retryRes = await runOnce(false).catch(() => null);
    text = String(retryRes?.text || '').trim();
    if (retryRes) response = retryRes;
  }
  if (!text) {
    const finish = response?.candidates?.[0]?.finishReason || response?.promptFeedback?.blockReason || '';
    throw new Error(
      finish
        ? `Gemini hat keine Textantwort ausgegeben (Grund: ${finish}). Bitte Formulierung kürzen oder erneut versuchen.`
        : 'Gemini hat eine leere Antwort zurückgegeben. Bitte erneut versuchen.'
    );
  }

  const groundingChunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const citations = [];
  const groundingSources = [];
  for (const ch of groundingChunks) {
    const uri = ch?.web?.uri;
    const title = ch?.web?.title;
    if (typeof uri === 'string' && /^https?:\/\//i.test(uri)) {
      citations.push(uri);
      groundingSources.push({ title: String(title || uri).trim(), url: uri });
    }
  }
  return { text, citations, groundingSources };
}

function callCodexCli({ system, prompt }) {
  return new Promise((resolve, reject) => {
    const combined = system ? `${system}\n\n${prompt}` : prompt;
    execFile(
      'codex',
      ['exec', '--skip-git-repo-check', combined],
      { timeout: 25_000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr?.trim() || error.message || 'Codex CLI ist nicht verfügbar.'));
          return;
        }
        resolve({ text: String(stdout || '').trim(), citations: [] });
      }
    );
  });
}

function normalizeModelId(preferred) {
  const p = String(preferred || '').trim().toLowerCase();
  if (p === 'claude') return 'anthropic';
  if (p === 'grok') return 'xai';
  if (p.startsWith('openrouter:')) return p;
  return p;
}

const PROVIDER_LABELS = {
  openrouter: 'OpenRouter',
  ollama: 'Ollama (lokal)',
  codex: 'Codex CLI',
  custom: 'Eigener OpenAI-Server',
  gemini: 'Gemini',
  openai: 'OpenAI',
  anthropic: 'Claude (Anthropic)',
  groq: 'Groq',
  xai: 'Grok (xAI)',
  perplexity: 'Perplexity',
};

function resolveOpenRouterApiModel(prefId) {
  const exact = OPENROUTER_MODELS.find((m) => m.id === prefId);
  if (exact) return exact.apiModel;
  const custom = getSecret('openrouter_model');
  if (custom) return custom;
  return 'openai/gpt-4o-mini';
}

async function pickProvider(preferred, { strict = false } = {}) {
  const pref = normalizeModelId(preferred);
  const ollamaInfo = await probeOllamaModel();
  const codexReady = detectCodexCli();

  const resolveOne = (name) => {
    if (name === 'openrouter' || name.startsWith('openrouter:')) {
      const key = getSecret('openrouter');
      return key ? { name: 'openrouter', key, apiModel: resolveOpenRouterApiModel(name) } : null;
    }
    if (name === 'ollama') return ollamaInfo.ready ? { name: 'ollama', key: '', model: ollamaInfo.model } : null;
    if (name === 'codex') return codexReady ? { name: 'codex', key: '' } : null;
    if (name === 'custom') return customEndpointConfigured() ? { name: 'custom', key: getSecret('llm_api_key') } : null;
    if (name === 'gemini') {
      const gKey = resolveGeminiApiKey();
      return gKey ? { name: 'gemini', key: gKey } : null;
    }
    const key = getSecret(name);
    return key ? { name, key } : null;
  };

  const basePref = pref.startsWith('openrouter:') ? 'openrouter' : pref;
  if (pref && PROVIDER_LABELS[basePref]) {
    const direct = resolveOne(pref);
    if (direct) return direct;
    if (strict) {
      if (basePref === 'gemini') {
        throw new Error('Gemini Flash ist noch nicht verbunden. Bitte unter „Verbindungen“ oder Settings > Secrets einrichten.');
      }
      throw new Error(
        `${PROVIDER_LABELS[basePref]} ist noch nicht verbunden. Bitte oben unter „Verbindungen“ anmelden oder API-Schlüssel hinterlegen.`
      );
    }
  }

  const order = [
    'openrouter',
    'gemini',
    'ollama',
    ...(codexReady ? ['codex'] : []),
    'custom',
    'openai',
    'anthropic',
    'groq',
    'xai',
    'perplexity',
  ];
  for (const name of order) {
    const hit = resolveOne(name);
    if (hit) return hit;
  }
  return null;
}

async function runModel(preferred, { system, prompt, jsonMode = false }) {
  const pref = normalizeModelId(preferred);
  const basePref = pref.startsWith('openrouter:') ? 'openrouter' : pref;
  const picked = await pickProvider(pref, { strict: Boolean(pref && PROVIDER_LABELS[basePref]) });
  if (!picked) {
    throw new Error(
      'Kein KI-Modell verbunden. Klicke oben auf „Verbindungen“, um OpenRouter (1-Klick-Login), Gemini, OpenAI, Claude oder Ollama zu verbinden.'
    );
  }
  const { name, key } = picked;
  if (name === 'openrouter') {
    return callOpenAiCompatible({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: key,
      model: picked.apiModel || resolveOpenRouterApiModel(pref),
      system,
      prompt,
      jsonMode,
      extraHeaders: {
        'HTTP-Referer': process.env.APP_URL || 'https://manuskript-editor.local',
        'X-Title': 'Manuskript-Editor',
      },
    });
  }
  if (name === 'ollama') {
    return callOllama({ host: ollamaHost(), model: picked.model || ollamaModel(), system, prompt, jsonMode });
  }
  if (name === 'codex') {
    return callCodexCli({ system, prompt });
  }
  if (name === 'custom') {
    const base = validateServiceUrl(getSecret('llm_base_url'), { allowLoopback: true });
    const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    return callOpenAiCompatible({
      url: endpoint,
      apiKey: key,
      model: getSecret('llm_model'),
      system,
      prompt,
      jsonMode,
    });
  }
  if (name === 'gemini') {
    return callGeminiNative({
      apiKey: key,
      model: resolveGeminiModel(),
      system,
      prompt,
      jsonMode,
    });
  }
  if (name === 'openai') {
    return callOpenAiCompatible({
      url: 'https://api.openai.com/v1/chat/completions',
      apiKey: key,
      model: process.env.MANUSCRIPT_OPENAI_MODEL || 'gpt-4o-mini',
      system,
      prompt,
      jsonMode,
    });
  }
  if (name === 'groq') {
    return callOpenAiCompatible({
      url: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: key,
      model: 'llama-3.3-70b-versatile',
      system,
      prompt,
      jsonMode,
    });
  }
  if (name === 'xai') {
    return callOpenAiCompatible({
      url: 'https://api.x.ai/v1/chat/completions',
      apiKey: key,
      model: process.env.MANUSCRIPT_GROK_MODEL || 'grok-2-latest',
      system,
      prompt,
      jsonMode,
    });
  }
  if (name === 'perplexity') {
    return callOpenAiCompatible({
      url: 'https://api.perplexity.ai/chat/completions',
      apiKey: key,
      model: process.env.MANUSCRIPT_PERPLEXITY_MODEL || 'sonar',
      system,
      prompt,
      jsonMode: false,
    });
  }
  if (name === 'anthropic') {
    return callAnthropic({
      apiKey: key,
      model: process.env.MANUSCRIPT_CLAUDE_MODEL || 'claude-3-5-sonnet-latest',
      system,
      prompt,
    });
  }
  throw new Error('Kein unterstütztes KI-Modell verfügbar.');
}

export function extractJson(raw) {
  let trimmed = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(trimmed);
  if (fenced) trimmed = fenced[1].trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new SyntaxError('Ungültiges JSON in der Modellantwort.');
  }
}

function extractUrlsAsSources(text, apiCitations = []) {
  const seen = new Set();
  const sources = [];
  for (const url of apiCitations) {
    if (typeof url === 'string' && url.startsWith('http') && !seen.has(url)) {
      seen.add(url);
      sources.push({ title: url, url });
    }
  }
  for (const m of String(text || '').matchAll(/\[([^\]]{2,140})\]\((https?:\/\/[^\s)]+)\)/g)) {
    if (!seen.has(m[2])) {
      seen.add(m[2]);
      sources.push({ title: m[1], url: m[2] });
    }
  }
  return sources;
}

export async function generateAuthoring({
  feature = 'chat',
  text = '',
  model = '',
  topic = '',
  words = 200,
  arguments: argList = '',
  argumentation = '',
  argumentChain = '',
  language = 'en',
  tone = 'academic',
  context = '',
} = {}) {
  const cleanText = String(text || '').trim();

  if (feature === 'humanize') {
    if (!cleanText) throw new Error('Kein Textabschnitt zum Umformulieren vorhanden.');
    const provider = await pickProvider(model);
    if (provider) {
      try {
        const isGerman = /[äöüß]|(?:\b(?:und|der|die|das|nicht|wird|werden|jedoch|allerdings)\b)/i.test(cleanText);
        const system = [
          'You are a senior scientific editor helping a researcher make a passage read naturally, concretely, and authentically human.',
          'Rewrite the passage in the same language (' + (isGerman ? 'German' : 'English') + ') with varied sentence lengths and natural academic cadence.',
          'Eliminate generic AI clichés (e.g., "delve into", "plays a crucial role", "tapestry", "underscore the importance", "it is worth noting", repetitive "Furthermore/Moreover/Additionally" chains, "spielt eine entscheidende Rolle", "ganzheitlicher Ansatz").',
          'Preserve EVERY factual claim, number, unit, symbol, and EVERY LaTeX command (\\cite{...}, \\ref{...}, \\eqref{...}, $...$, \\label{...}) verbatim.',
          'Do NOT add invented claims, citations, or commentary. Return ONLY the rewritten passage.',
        ].join(' ');
        const raw = await runModel(provider, { system, prompt: cleanText, jsonMode: false });
        const rewritten = String(raw.text || '').replace(/^```(?:latex|tex)?\s*|```$/g, '').trim();
        if (rewritten) {
          return {
            text: rewritten,
            answer: rewritten,
            model: raw.model || provider.label,
            source: 'ai',
          };
        }
      } catch {
        // fall through to deterministic local naturalizer
      }
    }
    const local = humanizePassageLocal(cleanText);
    return {
      text: local || cleanText,
      answer: local || cleanText,
      model: 'Lokale Stil-Glättung',
      source: 'local',
      unchanged: !local || local === cleanText,
    };
  }

  if (feature === 'draft') {
    const goal = String(topic || cleanText).trim();
    if (!goal) throw new Error('Bitte beschreibe kurz, was der Text aussagen soll.');
    const targetWords = Math.max(40, Math.min(2500, Math.round(Number(words) || 200)));
    const chain = String(argumentChain || argumentation || argList || '').trim();
    const langLabel = language === 'de' ? 'German' : 'academic English';
    const toneMap = {
      academic: 'rigorous peer-reviewed scientific manuscript prose',
      clear: 'clear, direct, well-structured technical prose',
      abstract: 'concise structured journal abstract prose',
      discussion: 'analytical discussion prose contrasting mechanisms, limitations, and implications',
    };
    const styleDesc = toneMap[tone] || String(tone || '').trim() || toneMap.academic;
    const ctxSnippet = String(context || '').trim().slice(0, 1600);
    const system = [
      `You are an expert scientific author writing in ${langLabel}.`,
      `Write ${styleDesc}.`,
      `Aim closely for approximately ${targetWords} words (within ±12%).`,
      'Follow the user argumentation chain in logical order with smooth transitions between points.',
      'Return ONLY the finished manuscript text (plain paragraphs or clean LaTeX prose, no markdown headings, no bullet lists unless explicitly requested, no meta commentary).',
      'Do not invent fake citation keys or fabricated experimental measurements; if a reference slot is appropriate, keep claims general or use only citations already present in the provided manuscript context.',
    ].join('\n');
    const prompt = [
      `Goal / Core message:\n${goal}`,
      chain ? `Argumentation chain (follow in order):\n${chain}` : '',
      `Target length: ~${targetWords} words.`,
      ctxSnippet ? `Surrounding manuscript context (match terminology & style):\n${ctxSnippet}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    const res = await runModel(model, { system, prompt, jsonMode: false });
    const draft = cleanContextSuggestion(res.text);
    const wordCount = draft ? draft.split(/\s+/).filter(Boolean).length : 0;
    return { text: draft, answer: draft, words: wordCount };
  }

  if (!cleanText) throw new Error('Bitte zuerst eine Textstelle eingeben oder markieren.');

  if (feature === 'chat') {
    const res = await runModel(model, {
      system: 'You are an expert scientific manuscript editor. Answer concisely and preserve LaTeX commands, numbers, and citations.',
      prompt: cleanText,
      jsonMode: false,
    });
    return { answer: res.text };
  }

  if (feature === 'wording') {
    try {
      const res = await runModel(model, {
        system: 'You are an expert academic copy-editor. Return ONLY the single revised LaTeX sentence or paragraph without markdown fences or explanations. Preserve all LaTeX commands, numbers, units, and citation keys verbatim.',
        prompt: cleanText,
        jsonMode: false,
      });
      return { suggestion: cleanContextSuggestion(res.text) };
    } catch (err) {
      const local = buildLocalStyleVariants(cleanText);
      const fallback = local.concise || local.academic || local.plain;
      if (fallback && fallback !== cleanText) {
        return { suggestion: fallback, _source: 'local', note: 'Lokale Regel-Überarbeitung (kein KI-Modell aktiv).' };
      }
      throw err;
    }
  }

  if (feature === 'sources') {
    const res = await runModel(model || 'perplexity', {
      system: 'Check the academic claim and cite verifiable scholarly sources with exact HTTPS URLs.',
      prompt: cleanText,
      jsonMode: false,
    });
    return {
      answer: res.text,
      sources: extractUrlsAsSources(res.text, res.citations),
    };
  }

  if (feature === 'buildfix') {
    const res = await runModel(model, {
      system: 'Analyze the LaTeX build log. Return ONLY JSON with keys "find" (exact short snippet to fix, or empty string), "replace" (fixed LaTeX snippet), and "note" (brief German explanation).',
      prompt: cleanText,
      jsonMode: true,
    });
    try {
      const parsed = extractJson(res.text);
      return {
        find: String(parsed.find || ''),
        replace: String(parsed.replace || ''),
        note: String(parsed.note || ''),
      };
    } catch {
      return { find: '', replace: '', note: res.text.trim() };
    }
  }

  const task = AUTHORING_TASKS[feature];
  if (!task) throw new Error('Unbekannte Authoring-Funktion.');
  const prompt = `${task.instructions}\n\nReturn ONLY a JSON object with this schema:\n${JSON.stringify(task.schema)}\n\nManuscript selection:\n${cleanText}`;
  if (feature === 'style') {
    try {
      const res = await runModel(model, {
        system: 'Return valid JSON only with keys "concise", "plain", and "academic". Preserve every LaTeX command, citation key, and number.',
        prompt,
        jsonMode: true,
      });
      const parsed = extractJson(res.text);
      const local = buildLocalStyleVariants(cleanText);
      const merged = {
        concise: typeof parsed?.concise === 'string' && parsed.concise.trim() ? parsed.concise.trim() : local.concise || '',
        plain: typeof parsed?.plain === 'string' && parsed.plain.trim() ? parsed.plain.trim() : local.plain || '',
        academic: typeof parsed?.academic === 'string' && parsed.academic.trim() ? parsed.academic.trim() : local.academic || '',
      };
      if (merged.concise || merged.plain || merged.academic) return merged;
    } catch {
      const local = buildLocalStyleVariants(cleanText);
      return { ...local, _source: 'local' };
    }
  }
  const res = await runModel(model, {
    system: 'Return valid JSON only.',
    prompt,
    jsonMode: true,
  });
  return extractJson(res.text);
}

export async function suggestContextSynonyms({
  word = '',
  before = '',
  after = '',
  sentence = '',
  lang = 'en',
  model = '',
} = {}) {
  const cleanWord = String(word || '').trim();
  if (!cleanWord) return null;
  const picked = await pickProvider(model, { strict: false }).catch(() => null);
  if (!picked) return null;

  const leftCtx = String(before || '').slice(-100).trim();
  const rightCtx = String(after || '').slice(0, 100).trim();
  const ctxSentence =
    String(sentence || '').trim() ||
    `${leftCtx} [${cleanWord}] ${rightCtx}`.trim();
  const langLabel = lang === 'de' ? 'German' : 'academic English';
  const grammarRules =
    lang === 'de'
      ? [
          'CRITICAL GERMAN GRAMMAR CHECK (ZERO CASE OR GENDER ERRORS):',
          '- Match the EXACT grammatical case (Nominativ, Genitiv, Dativ, Akkusativ), number (Singular/Plural), adjective declension (-e/-en/-er/-es/-em), verb conjugation/tense, and capitalization.',
          '- If an article/pronoun/preposition precedes the word (e.g. "der/die/das/dem/den/des/einem/einer/dieses"), ONLY propose nouns that have the EXACT SAME grammatical gender (Genus) so the preceding article remains 100% grammatically valid without changing any other word in the sentence!',
          '- Mentally substitute each candidate directly into the sentence and reject any candidate that creates a Kasus-, Genus-, Numerus- or Valenzfehler.',
        ].join('\n')
      : [
          'CRITICAL ENGLISH GRAMMAR CHECK:',
          '- Match exact part of speech, verb tense/person (-s/-ed/-ing), singular/plural, capitalization, and compatibility with preceding articles (a vs an) and following prepositions.',
          '- Mentally substitute each candidate directly into the sentence and reject any ungrammatical replacement.',
        ].join('\n');

  const system = [
    `You are a precision scientific editor for ${langLabel}.`,
    'Given a target word inside its exact sentence context, return ONLY valid JSON: {"synonyms":[{"word":"...","meaning":"..."}]}.',
    grammarRules,
    'Return 5 to 7 replacements that preserve the exact technical/scientific meaning. Do NOT repeat the original word. Keep "meaning" to a concise 2-5 word nuance note in German.',
  ].join('\n');
  const prompt = `Target word: "${cleanWord}"\nPreceding words: "${leftCtx.slice(-50)}"\nFollowing words: "${rightCtx.slice(0, 50)}"\nFull sentence: ${ctxSentence}\nReturn ONLY JSON: {"synonyms":[{"word":"...","meaning":"..."}]}`;

  try {
    const res = await runModel(picked.name, { system, prompt, jsonMode: true });
    const parsed = extractJson(res.text);
    const rawList = Array.isArray(parsed?.synonyms) ? parsed.synonyms : [];
    const seen = new Set([cleanWord.toLowerCase()]);
    const synonyms = [];
    for (const item of rawList) {
      const cand = typeof item === 'string' ? item.trim() : String(item?.word || '').trim();
      if (!cand || seen.has(cand.toLowerCase()) || cand.length > 48) continue;
      seen.add(cand.toLowerCase());
      synonyms.push({
        word: cand,
        meaning: typeof item === 'object' && item?.meaning ? String(item.meaning).trim().slice(0, 60) : 'KI-Kontext',
        source: 'ai',
      });
    }
    if (!synonyms.length) return null;
    const capped = synonyms.slice(0, 8);
    return { synonyms: capped, words: capped.map((s) => s.word), source: 'ai', model: picked.name };
  } catch {
    return null;
  }
}

export async function searchWebWithGoogle({ query = '', language = 'de' } = {}) {
  const q = String(query || '').trim();
  if (!q) return { available: false, summary: '', results: [] };
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    return {
      available: false,
      summary: '',
      results: [],
      note: 'Google-Live-Suche nutzt Gemini Search Grounding (API-Schlüssel in Settings > Secrets).',
    };
  }
  try {
    const langInstruction =
      language === 'en'
        ? 'Provide a concise factual summary in English (3-5 sentences) based strictly on Google Search results.'
        : 'Gib eine präzise, sachliche Zusammenfassung auf Deutsch (3–5 Sätze) streng auf Basis der Google-Suchergebnisse.';
    const res = await callGeminiNative({
      apiKey,
      model: DEFAULT_GEMINI_MODEL,
      system: langInstruction,
      prompt: q,
      jsonMode: false,
      useGoogleSearch: true,
      timeoutMs: 26000,
    });
    const seen = new Set();
    const results = [];
    for (const src of res.groundingSources || []) {
      if (!src.url || seen.has(src.url)) continue;
      seen.add(src.url);
      let domain = '';
      try {
        domain = new URL(src.url).hostname.replace(/^www\./, '');
      } catch {
        continue;
      }
      results.push({
        title: src.title || domain,
        url: src.url,
        domain,
        snippet: 'Verifizierte Quelle aus Google Search Grounding',
        engine: 'google',
        engineLabel: 'Google',
      });
    }
    return {
      available: true,
      summary: res.text,
      results,
    };
  } catch (err) {
    return {
      available: false,
      summary: '',
      results: [],
      note: err?.message || 'Google-Suche derzeit nicht verfügbar.',
    };
  }
}

export async function calibrateAiPassagesWithLlm({ passages = [], model = '' } = {}) {
  if (!Array.isArray(passages) || !passages.length) return null;
  const picked = await pickProvider(model, { strict: false }).catch(() => null);
  if (!picked) return null;
  const top = passages.slice(0, 6);
  const numbered = top.map((p, i) => `[${i}] ${p.quote}`).join('\n\n');
  const system = [
    'You are a forensic stylometry assistant assessing whether academic manuscript passages show typical LLM-generated writing traits (low burstiness, formulaic transitions, generic AI clichés) vs. authentic human technical writing.',
    'Return ONLY JSON: {"assessments":[{"index":0,"confidence":55,"reason":"Kurze Begründung auf Deutsch"}]}',
    'Use calibrated probabilities 5-95. Never claim 100% certainty.',
  ].join('\n');
  try {
    const res = await runModel(picked.name, { system, prompt: numbered, jsonMode: true });
    const parsed = extractJson(res.text);
    const items = Array.isArray(parsed?.assessments) ? parsed.assessments : [];
    return { model: picked.name, assessments: items };
  } catch {
    return null;
  }
}

function cleanContextSuggestion(raw) {
  return String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:latex|tex|json)?\s*|\s*```$/gi, '')
    .trim();
}

export async function suggestOllamaContext({ text = '', before = '', after = '' } = {}) {
  const selected = String(text || '').trim();
  const configuredModel = ollamaModel();
  const rawHost = ollamaHost();

  if (selected.length < 3) {
    return {
      ok: false,
      host: rawHost,
      model: configuredModel,
      configuredModel,
      source: 'invalid',
      message: 'Bitte eine Textstelle oder einen Satz markieren.',
      revision: '',
      extension: '',
    };
  }

  let safeHost = rawHost;
  try {
    safeHost = validateServiceUrl(rawHost, { allowLoopback: true });
  } catch (err) {
    return {
      ok: false,
      host: rawHost,
      model: configuredModel,
      configuredModel,
      source: 'invalid',
      message: err?.message || 'Ungültige Ollama-Adresse in .env (OLLAMA_HOST).',
      revision: '',
      extension: '',
    };
  }

  let activeModel = configuredModel;
  if (!activeModel) {
    const probed = await probeOllamaModel();
    activeModel = probed.model || '';
  }

  if (!activeModel) {
    return {
      ok: false,
      host: safeHost,
      model: '',
      configuredModel: '',
      source: 'unconfigured',
      message: 'Kein Ollama-Modell gewählt. Trage OLLAMA_MODEL oder MANUSCRIPT_OLLAMA_MODEL in .env ein oder starte Ollama lokal.',
      revision: '',
      extension: '',
    };
  }

  const beforeCtx = String(before || '').slice(-320).trim();
  const afterCtx = String(after || '').slice(0, 260).trim();
  const system = [
    'You are an expert academic manuscript copy-editor.',
    'Respond ONLY with a valid JSON object containing exactly two string keys: "revision" and "extension".',
    '- "revision": Rewrite ONLY the selected passage in the exact same language so it is clearer, tighter, and publication-ready. Preserve every LaTeX command, citation (\\cite{...}), reference (\\ref{...}), formula ($...$), number, and unit verbatim.',
    '- "extension": Write 1–2 concise academic continuation sentences that immediately extend or deepen the selected passage in the exact same language and style, without repeating the selected text.',
    'Do not wrap the response in markdown fences or add commentary outside the JSON.',
  ].join('\n');

  const prompt = [
    beforeCtx ? `Preceding context:\n${beforeCtx}` : '',
    `Selected passage:\n${selected.slice(0, 1800)}`,
    afterCtx ? `Following context:\n${afterCtx}` : '',
    'Return ONLY JSON: {"revision":"...","extension":"..."}',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const res = await callOllama({
      host: safeHost,
      model: activeModel,
      system,
      prompt,
      jsonMode: true,
      timeoutMs: 22000,
    });
    const parsed = extractJson(res.text);
    const revision = cleanContextSuggestion(parsed?.revision);
    const extension = cleanContextSuggestion(parsed?.extension);
    if (!revision && !extension) {
      return {
        ok: false,
        host: safeHost,
        model: activeModel,
        configuredModel,
        source: 'empty',
        message: `Ollama (${activeModel}) hat keinen verwertbaren Vorschlag geliefert.`,
        revision: '',
        extension: '',
      };
    }
    return {
      ok: true,
      host: safeHost,
      model: activeModel,
      configuredModel,
      source: 'ollama',
      revision: revision && revision !== selected ? revision : revision || '',
      extension,
    };
  } catch (err) {
    const reason = err?.name === 'AbortError' ? 'Zeitüberschreitung' : err?.message || 'Verbindungsfehler';
    return {
      ok: false,
      host: safeHost,
      model: activeModel,
      configuredModel,
      source: 'offline',
      message: `Ollama (${activeModel}) unter ${safeHost} nicht erreichbar (${reason}).`,
      revision: '',
      extension: '',
    };
  }
}

const LANG_NAMES = {
  de: 'German',
  en: 'academic British English',
  fr: 'French',
  es: 'Spanish',
  it: 'Italian',
  pt: 'Portuguese',
  nl: 'Dutch',
  pl: 'Polish',
  cs: 'Czech',
  sv: 'Swedish',
  uk: 'Ukrainian',
  zh: 'Chinese',
  ja: 'Japanese',
};

export function protectLatexTokens(text) {
  const tokens = [];
  const pattern = /\\begin\{[^}]+\}(?:\[[^\]]*\])?|\\end\{[^}]+\}|\\[A-Za-z*]+(?:\[[^\]]*\])*\{[^{}]*\}|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\[A-Za-z]+\b/g;
  const masked = String(text || '').replace(pattern, (match) => {
    const id = `[[TEX${tokens.length}]]`;
    tokens.push(match);
    return id;
  });
  return { masked, tokens };
}

export function restoreLatexTokens(text, tokens = []) {
  return String(text || '').replace(/\[\[\s*TEX\s*(\d+)\s*\]\]/gi, (full, idx) => {
    const n = Number(idx);
    return Number.isInteger(n) && tokens[n] !== undefined ? tokens[n] : full;
  });
}

export function chunkForTranslation(text, maxLen = 440) {
  const input = String(text || '');
  if (input.length <= maxLen) return [input];
  const chunks = [];
  let remaining = input;
  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf('\n', maxLen);
    if (splitAt < maxLen * 0.4) {
      const sentenceMatch = remaining.slice(0, maxLen).match(/[\s\S]*[.!?]\s/);
      if (sentenceMatch && sentenceMatch[0].length > maxLen * 0.35) {
        splitAt = sentenceMatch[0].length;
      }
    }
    if (splitAt < maxLen * 0.3) splitAt = remaining.lastIndexOf(' ', maxLen);
    if (splitAt <= 0) splitAt = maxLen;
    chunks.push(remaining.slice(0, splitAt).trimEnd());
    remaining = remaining.slice(splitAt).trimStart();
  }
  if (remaining) chunks.push(remaining.trim());
  return chunks;
}

async function translateMyMemory(text, sourceLang, targetLang) {
  const src = /^[a-z]{2,3}$/i.test(sourceLang) && sourceLang !== 'auto' ? sourceLang.toLowerCase() : 'de';
  const tgt = /^[a-z]{2,3}$/i.test(targetLang) ? targetLang.toLowerCase() : 'en';
  if (src === tgt) return text;
  const { masked, tokens } = protectLatexTokens(text);
  const chunks = chunkForTranslation(masked, 440);
  const out = [];
  for (const chunk of chunks) {
    const trimmed = chunk.trim();
    if (!trimmed) {
      out.push(chunk);
      continue;
    }
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=${encodeURIComponent(`${src}|${tgt}`)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
      const data = await res.json();
      if (data.responseStatus && Number(data.responseStatus) >= 400) {
        throw new Error(data.responseDetails || 'Übersetzungsdienst hat die Anfrage abgelehnt.');
      }
      out.push(String(data.responseData?.translatedText || trimmed));
    } finally {
      clearTimeout(timer);
    }
  }
  return restoreLatexTokens(out.join(' '), tokens).replace(/\s+([.,;:!?])/g, '$1').trim();
}

export async function translateDraft({ language = '', from = '', targetLanguage = '', to = '', text = '', model = '' }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return { text: '' };
  const target = String(targetLanguage || to || 'en').trim().toLowerCase() || 'en';
  const source = String(language || from || 'de').trim().toLowerCase() || 'de';
  if (source === target) return { text: cleanText, engine: 'same' };

  const ltUrl = libreTranslateUrl();
  if (ltUrl) {
    try {
      const safeUrl = validateServiceUrl(ltUrl, { allowLoopback: true });
      const endpoint = safeUrl.endsWith('/translate') ? safeUrl : `${safeUrl}/translate`;
      const { masked, tokens } = protectLatexTokens(cleanText);
      const ltRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: masked,
          source: source || 'auto',
          target,
          format: 'text',
          ...(getSecret('libretranslate_key') ? { api_key: getSecret('libretranslate_key') } : {}),
        }),
      });
      if (ltRes.ok) {
        const data = await ltRes.json().catch(() => ({}));
        if (data.translatedText) {
          return { text: restoreLatexTokens(String(data.translatedText).trim(), tokens), engine: 'libretranslate' };
        }
      }
    } catch {
      // fall through to LLM or free MyMemory
    }
  }

  if (await pickProvider(model)) {
    try {
      const targetName = LANG_NAMES[target] || target;
      const res = await runModel(model, {
        system: `Translate the following scientific manuscript passage accurately into ${targetName}. Preserve all LaTeX commands, citations, numbers, formulas, and units verbatim. Return only the translated text.`,
        prompt: `Source language (${source}) -> Target (${targetName}):\n\n${cleanText}`,
      });
      if (res?.text?.trim()) return { text: res.text.trim(), engine: 'llm' };
    } catch {
      // fall back to free MyMemory translator when API key fails or lacks quota
    }
  }

  const translated = await translateMyMemory(cleanText, source, target);
  return { text: translated, engine: 'mymemory' };
}

export async function reviewComment({ quote = '', source_text = '', comment = '', model = '' }) {
  const excerpt = String(source_text || quote || '').trim();
  const note = String(comment || '').trim();
  if (!excerpt || !note) throw new Error('Kommentar oder Textstelle fehlt.');

  const prompt = [
    'Review this manuscript excerpt according to the author comment.',
    'Return ONLY JSON with keys "answer" (brief explanation in German) and "replacement" (revised LaTeX/prose excerpt preserving numbers, units, and LaTeX commands, or empty string if only advice is requested).',
    `Comment: ${note}`,
    `Excerpt:\n${excerpt}`,
  ].join('\n\n');

  const res = await runModel(model, {
    system: 'Return valid JSON with keys "answer" and "replacement".',
    prompt,
    jsonMode: true,
  });
  const parsed = extractJson(res.text);
  return {
    response: {
      answer: String(parsed.answer || '').trim(),
      replacement: String(parsed.replacement || '').trim(),
    },
  };
}

export async function checkLanguageTool({ text = '', usePublic = false }) {
  const rawEndpoint = getSecret('languagetool_url') || (usePublic ? 'https://api.languagetool.org/v2/check' : '');
  if (!rawEndpoint) return { available: false, matches: [] };
  const sample = String(text || '').slice(0, 10000);
  if (!sample.trim()) return { available: true, matches: [] };
  try {
    const endpoint = validateServiceUrl(rawEndpoint, { allowLoopback: true });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ language: 'en-GB', text: sample }),
        signal: controller.signal,
      });
      if (!res.ok) return { available: false, matches: [] };
      const data = await res.json();
      const matches = (data.matches || []).map((m) => ({
        offset: m.offset,
        length: m.length,
        message: m.message,
        type:
          m.rule?.issueType === 'misspelling'
            ? 'spelling'
            : m.rule?.issueType === 'style' || m.rule?.category?.id === 'STYLE'
              ? 'style'
              : 'grammar',
        replacements: (m.replacements || []).map((r) => r.value).slice(0, 3),
      }));
      return { available: true, matches };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { available: false, matches: [] };
  }
}
