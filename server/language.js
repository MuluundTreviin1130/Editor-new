import { execFile, execFileSync } from 'node:child_process';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { getSecret, searchLiterature } from './services.js';
import { allowsInsecureLocalAccess, validateServiceUrl } from './security.js';
import { OPENROUTER_MODELS } from './oauth.js';
import { humanizePassageLocal } from './ai_detector.js';
import {
  buildLocalStyleVariants,
  normalizeStyleComparable,
  extractRepeatedWord,
  countWordOccurrences,
} from '../manuscript_style_rules.mjs';
import { recordAiUsage } from './billing.js';
import {
  resolveManuscriptContext,
  extractReferencedAnchors,
  parseManuscriptStructure,
} from './context_engine.js';

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const DEFAULT_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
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
    const safeHost = validateServiceUrl(host, { allowLoopback: allowsInsecureLocalAccess() });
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
    mistral: Boolean(getSecret('mistral')),
    deepseek: Boolean(getSecret('deepseek')),
    qwen: Boolean(getSecret('qwen')),
    cohere: Boolean(getSecret('cohere')),
    copilot: Boolean(getSecret('copilot') || getSecret('github')),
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
      label: (() => {
        const m = getSecret('openai_model') || process.env.MANUSCRIPT_OPENAI_MODEL || 'gpt-6.2-sol';
        const eff = getSecret('openai_reasoning_effort') || process.env.MANUSCRIPT_OPENAI_REASONING_EFFORT || 'medium';
        return providers.openai
          ? (/^(?:o[134]|gpt-[56789]|astra|sol|terra|luna)/i.test(m) ? `OpenAI (${m} · ${eff})` : `OpenAI (${m})`)
          : 'OpenAI';
      })(),
      ready: providers.openai,
      needs_key: true,
      note: providers.openai
        ? `OpenAI API aktiv (${getSecret('openai_model') || process.env.MANUSCRIPT_OPENAI_MODEL || 'gpt-6.2-sol'} · Reasoning: ${getSecret('openai_reasoning_effort') || process.env.MANUSCRIPT_OPENAI_REASONING_EFFORT || 'medium'} · Verbosity: ${getSecret('openai_verbosity') || 'medium'}).`
        : 'OpenAI API (erfordert OpenAI-API-Schlüssel; GPT-6.2 Astra/Sol, Reasoning & Token-Limit unter Verbindungen wählbar).',
    },
    {
      id: 'claude',
      label: 'Claude (Anthropic)',
      ready: providers.anthropic,
      needs_key: true,
      note: 'Anthropic Messages API.',
    },
    {
      id: 'mistral',
      label: 'Mistral Large',
      ready: providers.mistral,
      needs_key: true,
      note: 'Mistral AI API (europäische Sprachmodelle, stark in Deutsch & Englisch).',
    },
    {
      id: 'deepseek',
      label: 'DeepSeek',
      ready: providers.deepseek,
      needs_key: true,
      note: 'DeepSeek API (stark für Analyse, Struktur & Formeln).',
    },
    {
      id: 'qwen',
      label: 'Qwen (DashScope)',
      ready: providers.qwen,
      needs_key: true,
      note: 'Alibaba Cloud DashScope OpenAI-kompatible Qwen API.',
    },
    {
      id: 'cohere',
      label: 'Cohere Command',
      ready: providers.cohere,
      needs_key: true,
      note: 'Cohere v2 Chat API (Command A · stark für präzise Zusammenfassungen & Quellenarbeit).',
    },
    {
      id: 'copilot',
      label: 'GitHub Copilot / Models',
      ready: providers.copilot,
      needs_key: false,
      note: providers.copilot
        ? 'Aktiv über dein verbundenes GitHub-Konto / Copilot-Token (GitHub Models).'
        : 'GitHub über „Verbindungen“ anmelden oder GitHub-Models-Token eintragen.',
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
    openaiModel: getSecret('openai_model') || process.env.MANUSCRIPT_OPENAI_MODEL || 'gpt-6.2-sol',
    openaiReasoningEffort: getSecret('openai_reasoning_effort') || process.env.MANUSCRIPT_OPENAI_REASONING_EFFORT || 'medium',
    openaiVerbosity: getSecret('openai_verbosity') || process.env.MANUSCRIPT_OPENAI_VERBOSITY || 'medium',
    openaiMaxTokens: Number(getSecret('openai_max_tokens') || process.env.MANUSCRIPT_OPENAI_MAX_TOKENS || 16384),
    openaiTemperature: Number(getSecret('openai_temperature') || process.env.MANUSCRIPT_OPENAI_TEMPERATURE || 0.2),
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

export function sanitizeModelOutputText(val) {
  const s = String(val == null ? '' : val).trim();
  if (!s || /^null$/i.test(s) || /^undefined$/i.test(s)) return '';
  return s;
}

function extractMessageText(content) {
  if (typeof content === 'string') return sanitizeModelOutputText(content);
  if (Array.isArray(content)) {
    return sanitizeModelOutputText(
      content
        .map((part) => {
          if (typeof part === 'string') return part;
          if (typeof part?.text === 'string') return part.text;
          if (typeof part?.content === 'string') return part.content;
          return '';
        })
        .join('')
    );
  }
  if (content && typeof content === 'object' && typeof content.text === 'string') {
    return sanitizeModelOutputText(content.text);
  }
  return '';
}

function formatProviderError(status, detail, url = '') {
  const rawDetail = String(detail || '').trim();
  const isOpenRouter = /openrouter\.ai/i.test(url);
  const isOpenAi = /api\.openai\.com/i.test(url);
  if (isOpenRouter && (status === 402 || /insufficient credits|more credits|afford|payment required/i.test(rawDetail))) {
    return 'OpenRouter-Guthaben erforderlich: Für dieses kostenpflichtige Modell ist kein OpenRouter-Guthaben geladen. Wähle im KI-Chat einfach „OpenRouter Free (Auto · kostenlos)“ oder „Gemini“ – oder lade Guthaben unter openrouter.ai/credits auf.';
  }
  if (isOpenAi && (status === 429 || /insufficient_quota|exceeded your current quota|billing/i.test(rawDetail))) {
    return 'OpenAI API-Guthaben erschöpft (insufficient_quota): Ein ChatGPT-Plus-Abo enthält kein API-Guthaben. Bitte unter platform.openai.com/settings/organization/billing Prepaid-Guthaben aufladen oder im KI-Chat Gemini / OpenRouter Free wählen.';
  }
  if (status === 401 || /invalid_api_key|incorrect api key|unauthorized/i.test(rawDetail)) {
    return `API-Schlüssel ungültig oder widerrufen (HTTP ${status || 401}). Bitte unter „Verbindungen“ prüfen und erneut speichern.`;
  }
  if (status === 429 || /rate.?limit/i.test(rawDetail)) {
    return `Anfrage-Limit kurzzeitig erreicht (HTTP 429). Bitte wenige Sekunden warten oder ein anderes Modell wählen.${rawDetail ? ` (${rawDetail.slice(0, 140)})` : ''}`;
  }
  return rawDetail
    ? `KI-Anfrage fehlgeschlagen${status ? ` (HTTP ${status})` : ''}: ${rawDetail.slice(0, 240)}`
    : `KI-Anfrage fehlgeschlagen${status ? ` (HTTP ${status})` : ''}.`;
}

export async function callOpenAiCompatible({ url, apiKey, model, system, prompt, jsonMode = false, timeoutMs = 35000, extraHeaders = {}, reasoningEffort = '', verbosity = '', maxTokens = 0, temperature = null }) {
  const isOpenRouter = /openrouter\.ai/i.test(url);
  const isOpenAi = /api\.openai\.com/i.test(url);
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json', ...extraHeaders };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const invoke = async (useJsonMode, targetModel, includeReasoning = true, includeExtras = true) => {
    const isReasoningModel = isOpenAi && /^(?:o[134]|gpt-[56789])/i.test(String(targetModel || ''));
    const body = {
      model: targetModel,
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: prompt },
      ],
    };
    const eff = String(reasoningEffort || '').toLowerCase();
    const validEfforts = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'];
    if (!isReasoningModel) {
      const tempVal = Number.isFinite(Number(temperature)) && temperature !== null ? Math.max(0, Math.min(1.5, Number(temperature))) : 0.2;
      body.temperature = tempVal;
      if (includeExtras && Number(maxTokens) >= 512) body.max_tokens = Math.min(65536, Math.round(Number(maxTokens)));
    } else {
      if (includeReasoning && eff && validEfforts.includes(eff)) {
        body.reasoning_effort = eff;
      }
      if (includeExtras && verbosity && ['low', 'medium', 'high'].includes(String(verbosity).toLowerCase())) {
        body.verbosity = String(verbosity).toLowerCase();
      }
      if (includeExtras && Number(maxTokens) >= 512) {
        body.max_completion_tokens = Math.min(100000, Math.round(Number(maxTokens)));
      }
    }
    if (useJsonMode) {
      body.response_format = { type: 'json_object' };
    }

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
        const detail = data?.error?.message || data?.message || (raw ? raw.slice(0, 220) : '');
        const err = new Error(formatProviderError(res.status, detail, url));
        err.httpStatus = res.status;
        err.rawDetail = detail;
        throw err;
      }
      if (!data) {
        throw new Error('Die KI-API hat keine gültige JSON-Antwort geliefert.');
      }
      // OpenRouter can return HTTP 200 with a top-level { error: { message, code } } payload
      if (data.error) {
        const errCode = Number(data.error?.code || 0);
        const errMsg = data.error?.message || JSON.stringify(data.error).slice(0, 200);
        const err = new Error(formatProviderError(errCode, errMsg, url));
        err.httpStatus = errCode;
        err.rawDetail = errMsg;
        throw err;
      }
      const choice = data.choices?.[0] || {};
      const msg = choice.message || {};
      let text = extractMessageText(msg.content);
      if (!text) text = extractMessageText(choice.text);
      if (!text) text = extractMessageText(msg.reasoning_content);
      if (!text) text = extractMessageText(msg.reasoning);
      if (!text) text = extractMessageText(msg.refusal);
      if (!text) {
        const finish = choice.finish_reason || '';
        const err = new Error(
          finish
            ? `Das Modell (${targetModel}) hat keinen Text ausgegeben (Grund: ${finish}). Bitte ein anderes Modell wählen oder Frage präzisieren.`
            : `Das Modell (${targetModel}) hat eine leere Antwort zurückgegeben. Bitte ein anderes Modell (z. B. OpenRouter Free oder Gemini) wählen.`
        );
        err.emptyResponse = true;
        throw err;
      }
      return {
        text,
        citations: Array.isArray(data.citations) ? data.citations : [],
        tokens: Number(data.usage?.total_tokens || 0),
        resolvedModel: data.model || targetModel,
      };
    } catch (err) {
      if (err?.name === 'AbortError') {
        const timeoutErr = new Error('Zeitüberschreitung bei der KI-Anfrage. Bitte erneut versuchen.');
        timeoutErr.isTimeout = true;
        throw timeoutErr;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  const isJsonFormatError = (err) => {
    const status = Number(err?.httpStatus || 0);
    const detail = `${err?.rawDetail || ''} ${err?.message || ''}`;
    return (
      status === 400 ||
      status === 422 ||
      /response_format|json_object|json mode|structured output|not supported|unsupported|provider returned error/i.test(detail)
    );
  };

  const isRetryableOpenRouterFreeError = (err) => {
    if (!isOpenRouter) return false;
    if (err?.emptyResponse || err?.isTimeout) return true;
    const status = Number(err?.httpStatus || 0);
    if (status === 401 || status === 402) return false;
    return (
      status === 400 ||
      status === 404 ||
      status === 429 ||
      status === 500 ||
      status === 502 ||
      status === 503 ||
      /provider returned error|no endpoints found|temporarily rate-limited|overloaded|not a valid model/i.test(`${err?.rawDetail || ''} ${err?.message || ''}`)
    );
  };

  const OPENROUTER_FREE_FALLBACKS = [
    'openrouter/free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'google/gemma-3-27b-it:free',
    'qwen/qwen3-235b-a22b:free',
    'mistralai/mistral-small-3.1-24b-instruct:free',
  ];

  const isFreeModel = isOpenRouter && (model === 'openrouter/free' || /:free$/i.test(model));

  try {
    return await invoke(jsonMode, model, true, true);
  } catch (firstErr) {
    let lastErr = firstErr;
    // Retry once without verbosity/max_completion_tokens/reasoning_effort if a specific model snapshot rejects an optional parameter
    if (isOpenAi && Number(firstErr?.httpStatus || 0) === 400 && /reasoning_effort|verbosity|max_completion_tokens|max_tokens|temperature|unsupported/i.test(`${firstErr?.rawDetail || ''} ${firstErr?.message || ''}`)) {
      try {
        const keepReasoning = !/reasoning_effort/i.test(`${firstErr?.rawDetail || ''} ${firstErr?.message || ''}`);
        return await invoke(jsonMode, model, keepReasoning, false);
      } catch (noExtrasErr) {
        lastErr = noExtrasErr;
        if (/reasoning_effort|unsupported/i.test(`${noExtrasErr?.rawDetail || ''} ${noExtrasErr?.message || ''}`)) {
          try {
            return await invoke(jsonMode, model, false, false);
          } catch (noReasErr) {
            lastErr = noReasErr;
          }
        }
      }
    }
    // Retry once without response_format when json_object mode is unsupported by the upstream model
    if (jsonMode && isJsonFormatError(lastErr)) {
      try {
        return await invoke(false, model, false, false);
      } catch (noJsonErr) {
        lastErr = noJsonErr;
      }
    }
    // On OpenRouter free models, cycle through verified free fallback models so transient upstream failures never return null
    if (isFreeModel && isRetryableOpenRouterFreeError(lastErr)) {
      for (const alt of OPENROUTER_FREE_FALLBACKS) {
        if (alt === model) continue;
        try {
          return await invoke(false, alt);
        } catch (altErr) {
          lastErr = altErr;
          if (Number(altErr?.httpStatus || 0) === 401 || Number(altErr?.httpStatus || 0) === 402) break;
        }
      }
    }
    throw lastErr;
  }
}

async function callOllama({ host, model, system, prompt, jsonMode = false, timeoutMs = 26000 }) {
  const safeHost = validateServiceUrl(host, { allowLoopback: allowsInsecureLocalAccess() });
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

async function callCohere({ apiKey, model, system, prompt, timeoutMs = 28000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const messages = [];
    if (system) messages.push({ role: 'system', content: system });
    messages.push({ role: 'user', content: prompt });
    const res = await fetch('https://api.cohere.com/v2/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, messages }),
      signal: controller.signal,
    });
    const { data, raw } = await readResponseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data?.message || (raw ? raw.slice(0, 180) : '') || `Cohere-Anfrage fehlgeschlagen (HTTP ${res.status}).`);
    }
    const contentArr = Array.isArray(data?.message?.content) ? data.message.content : [];
    const text = sanitizeModelOutputText(contentArr.map((p) => (typeof p?.text === 'string' ? p.text : '')).join(''));
    if (!text) throw new Error('Cohere hat eine leere Antwort zurückgegeben.');
    return {
      text,
      citations: [],
      tokens: Number(data?.usage?.tokens?.input_tokens || 0) + Number(data?.usage?.tokens?.output_tokens || 0),
    };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Zeitüberschreitung bei der Cohere-Anfrage.');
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

  const runOnce = async (withJsonMode, targetModel = activeModel) => {
    const config = {};
    if (system) config.systemInstruction = system;
    if (withJsonMode && !useGoogleSearch) config.responseMimeType = 'application/json';
    if (useGoogleSearch) config.tools = [{ googleSearch: {} }];
    if (/^gemini-[34]-/i.test(targetModel) && !useGoogleSearch) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }
    const callPromise = ai.models.generateContent({
      model: targetModel,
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
    response = await runOnce(jsonMode, activeModel);
  } catch (err) {
    const msg = String(err?.message || err || '');
    if (useGoogleSearch && activeModel !== 'gemini-2.5-flash' && /not found|unsupported|invalid|tool|search|400|404/i.test(msg)) {
      try {
        response = await runOnce(false, 'gemini-2.5-flash');
      } catch (fallbackErr) {
        const fbMsg = String(fallbackErr?.message || fallbackErr || '');
        throw new Error(`Gemini Google-Suche fehlgeschlagen: ${fbMsg.slice(0, 220)}`);
      }
    } else if (/PERMISSION_DENIED|API_KEY_INVALID|403|401/i.test(msg)) {
      throw new Error('Gemini API-Schlüssel ungültig oder ohne Berechtigung. Bitte in Settings > Secrets prüfen.');
    } else if (/RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
      throw new Error('Das Gemini-Kontingent wurde vorübergehend erreicht (429). Bitte kurz warten oder in Settings > Secrets einen Tarif mit höherem Kontingent wählen.');
    } else {
      throw new Error(`Gemini-Anfrage fehlgeschlagen: ${msg.slice(0, 220)}`);
    }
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
    const uri = ch?.web?.uri || ch?.retrievedContext?.uri || '';
    const title = ch?.web?.title || ch?.retrievedContext?.title || '';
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
  mistral: 'Mistral AI',
  deepseek: 'DeepSeek',
  qwen: 'Qwen (DashScope)',
  cohere: 'Cohere Command',
  copilot: 'GitHub Copilot / Models',
  groq: 'Groq',
  xai: 'Grok (xAI)',
  perplexity: 'Perplexity',
};

function resolveOpenRouterApiModel(prefId) {
  const exact = OPENROUTER_MODELS.find((m) => m.id === prefId);
  if (exact) return exact.apiModel;
  const custom = getSecret('openrouter_model');
  if (custom) return custom;
  return 'openrouter/free';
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
    if (name === 'copilot') {
      const cKey = getSecret('copilot') || getSecret('github');
      return cKey ? { name: 'copilot', key: cKey } : null;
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
    'mistral',
    'deepseek',
    'qwen',
    'cohere',
    'copilot',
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

export async function runModel(preferred, { system, prompt, jsonMode = false, useGoogleSearch = false, timeoutMs = 35000, actionLabel = 'KI-Anfrage', actionType = 'chat_standard' }) {
  if (useGoogleSearch) {
    const gKey = resolveGeminiApiKey();
    if (!gKey) {
      throw new Error('Für den KI-Chat mit Google-Suche ist Gemini erforderlich. Bitte Gemini API-Schlüssel verbinden.');
    }
    const res = await callGeminiNative({
      apiKey: gKey,
      model: resolveGeminiModel(),
      system,
      prompt,
      jsonMode: false,
      useGoogleSearch: true,
    });
    const isByok = Boolean(getSecret('gemini') && getSecret('gemini') !== process.env.GEMINI_API_KEY);
    recordAiUsage({
      action: 'KI-Chat mit Google-Suche',
      actionType: 'chat_search',
      provider: 'gemini',
      model: resolveGeminiModel(),
      byok: isByok,
      tokens: Math.round((String(prompt || '').length + String(res.text || '').length) / 4),
    });
    return { ...res, model: resolveGeminiModel(), provider: 'gemini' };
  }
  const pref = normalizeModelId(preferred);
  const basePref = pref.startsWith('openrouter:') ? 'openrouter' : pref;
  const picked = await pickProvider(pref, { strict: Boolean(pref && PROVIDER_LABELS[basePref]) });
  if (!picked) {
    throw new Error(
      'Kein KI-Modell verbunden. Klicke oben auf „Verbindungen“, um OpenRouter (1-Klick-Login), Gemini, OpenAI, Claude oder Ollama zu verbinden.'
    );
  }
  const { name, key } = picked;
  let result;
  let usedModel = name;
  let isByok = true;
  if (name === 'openrouter') {
    usedModel = picked.apiModel || resolveOpenRouterApiModel(pref);
    result = await callOpenAiCompatible({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: key,
      model: usedModel,
      system,
      prompt,
      jsonMode,
      timeoutMs,
      extraHeaders: {
        'HTTP-Referer': process.env.APP_URL || 'https://manuskript-editor.local',
        'X-Title': 'Manuskript-Editor',
      },
    });
    if (result?.resolvedModel) usedModel = result.resolvedModel;
  } else if (name === 'ollama') {
    usedModel = picked.model || ollamaModel();
    result = await callOllama({ host: ollamaHost(), model: usedModel, system, prompt, jsonMode, timeoutMs });
  } else if (name === 'codex') {
    usedModel = 'codex-cli';
    result = await callCodexCli({ system, prompt });
  } else if (name === 'custom') {
    const base = validateServiceUrl(getSecret('llm_base_url'), { allowLoopback: allowsInsecureLocalAccess() });
    const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    usedModel = getSecret('llm_model');
    result = await callOpenAiCompatible({ url: endpoint, apiKey: key, model: usedModel, system, prompt, jsonMode, timeoutMs });
  } else if (name === 'gemini') {
    usedModel = resolveGeminiModel();
    isByok = Boolean(getSecret('gemini') && getSecret('gemini') !== process.env.GEMINI_API_KEY);
    result = await callGeminiNative({ apiKey: key, model: usedModel, system, prompt, jsonMode });
  } else if (name === 'openai') {
    usedModel = getSecret('openai_model') || process.env.MANUSCRIPT_OPENAI_MODEL || 'gpt-6.2-sol';
    const reasoningEffort = getSecret('openai_reasoning_effort') || process.env.MANUSCRIPT_OPENAI_REASONING_EFFORT || 'medium';
    const verbosity = getSecret('openai_verbosity') || process.env.MANUSCRIPT_OPENAI_VERBOSITY || 'medium';
    const maxTokens = Number(getSecret('openai_max_tokens') || process.env.MANUSCRIPT_OPENAI_MAX_TOKENS || 16384);
    const tempRaw = getSecret('openai_temperature') || process.env.MANUSCRIPT_OPENAI_TEMPERATURE;
    const temperature = tempRaw !== '' && tempRaw != null && Number.isFinite(Number(tempRaw)) ? Number(tempRaw) : 0.2;
    result = await callOpenAiCompatible({
      url: 'https://api.openai.com/v1/chat/completions',
      apiKey: key,
      model: usedModel,
      system,
      prompt,
      jsonMode,
      timeoutMs: /^(?:o[134]|gpt-[56789]|astra|sol|terra|luna)/i.test(usedModel) ? Math.max(timeoutMs, 65000) : timeoutMs,
      reasoningEffort,
      verbosity,
      maxTokens,
      temperature,
    });
  } else if (name === 'mistral') {
    usedModel = process.env.MANUSCRIPT_MISTRAL_MODEL || 'mistral-large-latest';
    result = await callOpenAiCompatible({ url: 'https://api.mistral.ai/v1/chat/completions', apiKey: key, model: usedModel, system, prompt, jsonMode, timeoutMs });
  } else if (name === 'deepseek') {
    usedModel = process.env.MANUSCRIPT_DEEPSEEK_MODEL || 'deepseek-chat';
    result = await callOpenAiCompatible({ url: 'https://api.deepseek.com/chat/completions', apiKey: key, model: usedModel, system, prompt, jsonMode, timeoutMs });
  } else if (name === 'qwen') {
    usedModel = process.env.MANUSCRIPT_QWEN_MODEL || 'qwen-plus';
    result = await callOpenAiCompatible({ url: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions', apiKey: key, model: usedModel, system, prompt, jsonMode, timeoutMs });
  } else if (name === 'cohere') {
    usedModel = process.env.MANUSCRIPT_COHERE_MODEL || 'command-a-03-2025';
    result = await callCohere({ apiKey: key, model: usedModel, system, prompt, timeoutMs });
  } else if (name === 'copilot') {
    usedModel = process.env.MANUSCRIPT_COPILOT_MODEL || 'gpt-4o';
    result = await callOpenAiCompatible({ url: 'https://models.inference.ai.azure.com/chat/completions', apiKey: key, model: usedModel, system, prompt, jsonMode, timeoutMs });
  } else if (name === 'groq') {
    usedModel = 'llama-3.3-70b-versatile';
    result = await callOpenAiCompatible({ url: 'https://api.groq.com/openai/v1/chat/completions', apiKey: key, model: usedModel, system, prompt, jsonMode, timeoutMs });
  } else if (name === 'xai') {
    usedModel = process.env.MANUSCRIPT_GROK_MODEL || 'grok-2-latest';
    result = await callOpenAiCompatible({ url: 'https://api.x.ai/v1/chat/completions', apiKey: key, model: usedModel, system, prompt, jsonMode, timeoutMs });
  } else if (name === 'perplexity') {
    usedModel = process.env.MANUSCRIPT_PERPLEXITY_MODEL || 'sonar';
    result = await callOpenAiCompatible({ url: 'https://api.perplexity.ai/chat/completions', apiKey: key, model: usedModel, system, prompt, jsonMode: false, timeoutMs });
  } else if (name === 'anthropic') {
    usedModel = process.env.MANUSCRIPT_CLAUDE_MODEL || 'claude-3-5-sonnet-latest';
    result = await callAnthropic({ apiKey: key, model: usedModel, system, prompt, timeoutMs });
  } else {
    throw new Error('Kein unterstütztes KI-Modell verfügbar.');
  }
  const usage = recordAiUsage({
    action: actionLabel,
    actionType,
    provider: name,
    model: usedModel,
    byok: isByok,
    tokens: result?.tokens || Math.round((String(prompt || '').length + String(result?.text || '').length) / 4),
  });
  return { ...result, model: usedModel, provider: name, usage };
}

export async function transcribeAudioDictation({ base64Audio, mimeType = 'audio/webm', language = 'de' } = {}) {
  const effectiveKey = resolveGeminiApiKey();
  if (!effectiveKey) {
    throw new Error('Für Sprachdiktat wird Gemini benötigt. Bitte Gemini API-Schlüssel hinterlegen.');
  }
  const cleanB64 = String(base64Audio || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanB64) throw new Error('Keine Audiodaten empfangen.');
  const safeMime = /^audio\/[a-z0-9.+-]+$/i.test(String(mimeType || '')) ? String(mimeType) : 'audio/webm';
  const ai = createGeminiClient(effectiveKey);
  const langLabel = language === 'en' ? 'English' : 'German';
  const response = await ai.models.generateContent({
    model: DEFAULT_TRANSCRIBE_MODEL,
    contents: {
      parts: [
        { inlineData: { mimeType: safeMime, data: cleanB64 } },
        {
          text: `Transcribe this spoken scientific manuscript dictation cleanly into ${langLabel} prose with proper punctuation and academic capitalization. Output only the transcribed text without extra commentary.`,
        },
      ],
    },
  });
  const text = String(response?.text || '').trim();
  if (!text) throw new Error('Es konnte kein gesprochener Text erkannt werden.');
  const isByok = Boolean(getSecret('gemini') && getSecret('gemini') !== process.env.GEMINI_API_KEY);
  const usage = recordAiUsage({
    action: 'Sprachdiktat (Gemini Audio)',
    actionType: 'dictation',
    provider: 'gemini',
    model: DEFAULT_TRANSCRIBE_MODEL,
    byok: isByok,
    tokens: Math.round(text.length / 4),
  });
  return { text, usage };
}

export function extractJson(raw) {
  let trimmed = String(raw == null ? '' : raw)
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(trimmed);
  if (fenced) trimmed = fenced[1].trim();
  const tryParse = (s) => {
    let parsed;
    try {
      parsed = JSON.parse(s);
    } catch {
      const cleaned = s.replace(/,\s*([}\]])/g, '$1');
      parsed = JSON.parse(cleaned);
    }
    if (parsed === null || typeof parsed !== 'object') {
      throw new SyntaxError('JSON-Antwort ist leer oder kein Objekt.');
    }
    return parsed;
  };
  try {
    return tryParse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return tryParse(trimmed.slice(start, end + 1));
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
  question = '',
  model = '',
  topic = '',
  words = 200,
  arguments: argList = '',
  argumentation = '',
  argumentChain = '',
  language = 'en',
  tone = 'academic',
  context = '',
  useGoogleSearch = false,
  contextMode = '',
  sourceText = '',
  projectId = 'current',
  projectName = 'Aktuelles Manuskript',
  selection = null,
  extraProjects = [],
  chatHistory = [],
  includeComments = false,
  commentsText = '',
  includeAttachments = false,
  attachmentsText = '',
  includeReviewerNotes = false,
  reviewerNoteText = '',
  budgetOverride = 0,
  reason = '',
} = {}) {
  const cleanText = String(text || '').trim();
  const cleanReason = String(reason || '').trim();
  const userQuestion = String(question || cleanText).trim();

  if (feature === 'humanize') {
    if (!cleanText) throw new Error('Kein Textabschnitt zum Umformulieren vorhanden.');
    const provider = await pickProvider(model, { strict: Boolean(model && model !== 'auto') });
    if (provider) {
      const isGerman = /[äöüß]|(?:\b(?:und|der|die|das|nicht|wird|werden|jedoch|allerdings)\b)/i.test(cleanText);
      const system = [
        'You are a senior scientific editor helping a researcher make a passage read naturally, concretely, and authentically human.',
        'Rewrite the passage in the same language (' + (isGerman ? 'German' : 'English') + ') with varied sentence lengths and natural academic cadence.',
        'Eliminate generic AI clichés (e.g., "delve into", "plays a crucial role", "tapestry", "underscore the importance", "it is worth noting", repetitive "Furthermore/Moreover/Additionally" chains, "spielt eine entscheidende Rolle", "ganzheitlicher Ansatz").',
        'Preserve EVERY factual claim, number, unit, symbol, and EVERY LaTeX command (\\cite{...}, \\ref{...}, \\eqref{...}, $...$, \\label{...}) verbatim.',
        'Do NOT add invented claims, citations, or commentary. Return ONLY the rewritten passage.',
      ].join(' ');
      const raw = await runModel(model || provider.name, { system, prompt: cleanText, jsonMode: false }).catch(error=>{
        if (model && model !== 'auto') throw error;
        return {text:''};
      });
      const rewritten = String(raw.text || '').replace(/^```(?:latex|tex)?\s*|```$/g, '').trim();
      if (rewritten) {
        return {
          text: rewritten,
          answer: rewritten,
          model: raw.model || provider.label,
          provider: raw.provider || provider.name,
          source: 'ai',
        };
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

    // Shared manuscript context for draft generation (uses live unsaved manuscript)
    let ctxPack = null;
    if (sourceText && contextMode !== 'chat_only') {
      ctxPack = resolveManuscriptContext({
        mode: contextMode || 'auto',
        task: 'draft',
        question: `${goal} ${chain} ${tone}`,
        sourceText,
        projectId,
        projectName,
        selection,
        extraProjects,
        modelId: model,
        budgetOverride,
      });
    }
    const ctxSnippet = ctxPack?.contextText || String(context || '').trim().slice(0, 2400);
    const system = [
      `You are an expert scientific author writing in ${langLabel}.`,
      `Write ${styleDesc}.`,
      `Aim closely for approximately ${targetWords} words (within ±12%).`,
      'Follow the user argumentation chain in logical order with smooth transitions between points.',
      'Use ONLY real results, figures, limitations, terminology, and citation keys present in the provided manuscript context. If a required number or piece of evidence is missing from the manuscript, explicitly mark it as [OFFEN: fehlende Angabe] rather than inventing data or fake citations.',
      'Return ONLY the finished manuscript text (plain paragraphs or clean LaTeX prose, no markdown headings, no meta commentary).',
    ].join('\n');
    const prompt = [
      `Goal / Core message:\n${goal}`,
      chain ? `Argumentation chain (follow in order):\n${chain}` : '',
      `Target length: ~${targetWords} words.`,
      ctxSnippet ? `Current manuscript context (use real findings, numbers, limitations, and terminology):\n${ctxSnippet}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    const res = await runModel(model, { system, prompt, jsonMode: false, actionLabel: 'KI-Textentwurf', actionType: 'draft' });
    const draft = cleanContextSuggestion(res.text);
    const wordCount = draft ? draft.split(/\s+/).filter(Boolean).length : 0;
    return {
      text: draft,
      answer: draft,
      words: wordCount,
      model: res.model,
      provider: res.provider,
      contextMeta: ctxPack
        ? {
            mode: ctxPack.mode,
            summaryLabel: ctxPack.summaryLabel,
            sectionsUsed: ctxPack.sectionsUsed,
            projectsUsed: ctxPack.projectsUsed,
            skippedSections: ctxPack.skippedSections,
          }
        : null,
    };
  }

  if (!userQuestion) throw new Error('Bitte zuerst eine Frage oder Textstelle eingeben.');

  if (feature === 'chat') {
    const useSearch = Boolean(useGoogleSearch);
    const effMode = contextMode || (sourceText ? 'auto' : 'chat_only');
    const ctxPack = resolveManuscriptContext({
      mode: effMode,
      task: 'chat',
      question: userQuestion,
      sourceText,
      projectId,
      projectName,
      selection,
      extraProjects,
      modelId: model,
      budgetOverride,
      includeComments,
      commentsText,
      includeAttachments,
      attachmentsText,
      includeReviewerNotes,
      reviewerNoteText,
    });

    if (ctxPack.emptySelection) {
      return {
        answer: ctxPack.warning,
        emptySelection: true,
        sources: [],
        anchors: [],
        contextMeta: {
          mode: 'selection',
          summaryLabel: ctxPack.summaryLabel,
          sectionsUsed: [],
          projectsUsed: [projectName],
          skippedSections: [],
          chunksProcessed: 0,
        },
      };
    }

    const historyLines = Array.isArray(chatHistory) && chatHistory.length
      ? chatHistory.slice(-8).map((t) => `${t.role || 'Nutzer'}: ${String(t.text || '').trim()}`).join('\n')
      : '';

    const groundedSystem = useSearch
      ? [
          'You are an expert scientific research assistant with live Google Search access.',
          'Answer accurately in the user language, cite verifiable web sources, and preserve LaTeX commands and citations.',
        ].join(' ')
      : ctxPack.mode === 'chat_only'
        ? 'You are an expert scientific assistant. Answer concisely and clearly in the user language without assuming hidden manuscript text.'
        : [
            'You are an expert scientific manuscript editor for 4writing.',
            'Base your answer strictly on the provided live manuscript context (and conversation history).',
            'CITATION & ANCHOR RULES:',
            '- Reference concrete passages using their exact bracketed anchor IDs from the context (e.g., [S2.P1], [Tab.1], [Fig.1], or [P2:S3.P1] for cross-project references) so the user can jump directly to each paragraph.',
            '- Clearly separate what is stated in the manuscript ("Manuskript-Befund:") from your own recommendations ("Vorschlag:").',
            '- Use only actual results, numbers, and citation keys present in the manuscript. If the evidence is missing or does not support a claim, state this explicitly—NEVER invent sources, measurements, or edits claimed as already done.',
            '- Changes remain suggestions until applied by the author.',
          ].join('\n');

    // Long manuscript Map-Reduce analysis when full/cross-project exceeds model budget (NO silent truncation!)
    if (ctxPack.requiresMapReduce && ctxPack.chunks.length > 1 && !useSearch) {
      const partialFindings = [];
      let lastRes = null;
      for (const chunk of ctxPack.chunks) {
        const mapPrompt = [
          `Aufgabe / Frage des Autors: ${userQuestion}`,
          `Teil ${chunk.index} von ${ctxPack.chunks.length} (${chunk.sectionLabels.join(', ')}):`,
          chunk.text,
          'Extrahiere alle für die Frage relevanten Befunde, Zahlen, Zitate und Widersprüche dieses Abschnitts. Bewahre die exakten Anker-IDs wie [S2.P1] oder [P2:S1.P2]. Antworte knapp und faktenbasiert.',
        ].join('\n\n');
        lastRes = await runModel(model, {
          system: 'Du analysierst einen Teilabschnitt eines langen wissenschaftlichen Manuskripts. Bewahre alle exakten Absatz-Anker [S#.P#] und erfinde keine Angaben.',
          prompt: mapPrompt,
          jsonMode: false,
          actionLabel: `KI-Analyse Teil ${chunk.index}/${ctxPack.chunks.length}`,
          actionType: 'chat_standard',
        });
        partialFindings.push(`### Auswertung Teil ${chunk.index} (${chunk.sectionLabels.join(', ')})\n${lastRes.text}`);
      }
      const reducePrompt = [
        historyLines ? `Bisheriger Gesprächsverlauf:\n${historyLines}` : '',
        `Frage des Autors:\n${userQuestion}`,
        `Zusammengeführte Teilbefunde aus ${ctxPack.chunks.length} Abschnitts-Analysen:\n\n${partialFindings.join('\n\n')}`,
        ctxPack.optInText || '',
        ctxPack.skippedSections.length
          ? `Hinweis: Folgende Abschnitte wurden wegen des maximalen Analyse-Budgets übersprungen und müssen als ungeprüft benannt werden: ${ctxPack.skippedSections.join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      const finalRes = await runModel(model, {
        system: groundedSystem,
        prompt: reducePrompt,
        jsonMode: false,
        actionLabel: 'KI-Gesamtantwort (Synthese)',
        actionType: 'chat_standard',
      });
      const anchors = extractReferencedAnchors(finalRes.text, ctxPack.anchors, ctxPack.tables, ctxPack.figures);
      const sources = extractUrlsAsSources(finalRes.text, finalRes.citations);
      return {
        answer: finalRes.text,
        sources,
        anchors,
        provider: finalRes.provider,
        model: finalRes.model,
        usage: finalRes.usage || null,
        contextMeta: {
          mode: ctxPack.mode,
          provider: finalRes.provider,
          model: finalRes.model,
          summaryLabel: ctxPack.summaryLabel,
          sectionsUsed: ctxPack.sectionsUsed,
          projectsUsed: ctxPack.projectsUsed,
          skippedSections: ctxPack.skippedSections,
          chunksProcessed: ctxPack.chunks.length,
          mapReduce: true,
        },
      };
    }

    const promptParts = [];
    if (ctxPack.contextText) {
      promptParts.push(`=== MANUSKRIPTKONTEXT (${ctxPack.summaryLabel}) ===\n${ctxPack.contextText}`);
    }
    if (historyLines) {
      promptParts.push(`=== GESPRÄCHSVERLAUF ===\n${historyLines}`);
    }
    promptParts.push(`=== AKTUELLE FRAGE ===\n${userQuestion}`);
    const finalPrompt = ctxPack.mode === 'chat_only'
      ? (historyLines ? `${historyLines}\nNutzer: ${userQuestion}` : userQuestion)
      : promptParts.join('\n\n');

    const res = await runModel(model, {
      system: groundedSystem,
      prompt: finalPrompt,
      jsonMode: false,
      useGoogleSearch: useSearch,
      actionLabel: useSearch ? 'KI-Chat mit Google-Suche' : 'KI-Chat',
      actionType: useSearch ? 'chat_search' : 'chat_standard',
    });
    const sources = Array.isArray(res.groundingSources) && res.groundingSources.length
      ? res.groundingSources
      : extractUrlsAsSources(res.text, res.citations);
    const anchors = extractReferencedAnchors(res.text, ctxPack.anchors, ctxPack.tables, ctxPack.figures);
    return {
      answer: res.text,
      sources,
      anchors,
      provider: res.provider,
      model: res.model,
      usage: res.usage || null,
      contextMeta: {
        mode: ctxPack.mode,
        provider: res.provider,
        model: res.model,
        summaryLabel: ctxPack.summaryLabel,
        sectionsUsed: ctxPack.sectionsUsed,
        projectsUsed: ctxPack.projectsUsed,
        skippedSections: ctxPack.skippedSections,
        chunksProcessed: 1,
        mapReduce: false,
      },
    };
  }

  if (feature === 'wording') {
    const selCtx = sourceText
      ? resolveManuscriptContext({
          mode: 'selection',
          task: 'style',
          sourceText,
          projectId,
          projectName,
          selection: selection || { text: cleanText, start: sourceText.indexOf(cleanText), end: sourceText.indexOf(cleanText) + cleanText.length },
          modelId: model,
        })
      : null;
    try {
      const prompt = selCtx?.contextText
        ? `${selCtx.contextText}\n\nÜberarbeite ausschließlich die markierte Textstelle. Nutze die bestehende Terminologie und Nachbarsätze für Konsistenz, gib aber NUR die überarbeitete Zielpassage zurück.`
        : cleanText;
      const res = await runModel(model, {
        system: 'You are an expert academic copy-editor. Return ONLY the single revised LaTeX sentence or paragraph without markdown fences or explanations. Preserve all LaTeX commands, numbers, units, and citation keys verbatim.',
        prompt,
        jsonMode: false,
      });
      return { suggestion: cleanContextSuggestion(res.text), provider: res.provider, model: res.model };
    } catch (err) {
      if (model && model !== 'auto') throw err;
      const local = buildLocalStyleVariants(cleanText);
      const fallback = local.concise || local.academic || local.plain;
      if (fallback && fallback !== cleanText) {
        return { suggestion: fallback, _source: 'local', note: 'Lokale Regel-Überarbeitung (kein KI-Modell aktiv).' };
      }
      throw err;
    }
  }

  if (feature === 'literature_query') {
    const rawQ = cleanText.slice(0, 1200);
    const picked = await pickProvider(model, { strict: false }).catch(() => null);
    if (!picked) {
      const fallbackTerms = rawQ
        .replace(/\\[a-zA-Z*]+(?:\[[^\]]*\])?(?:\{[^{}]*\})?/g, ' ')
        .replace(/[^a-zA-Z0-9ÄÖÜäöüß\s-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4)
        .slice(0, 7)
        .join(' ');
      return {
        query: fallbackTerms || rawQ.slice(0, 100),
        keywords: fallbackTerms.split(/\s+/).filter(Boolean),
        explanation: 'Lokale Stichwort-Extraktion (kein KI-Modell aktiv).',
      };
    }
    const res = await runModel(model || picked.name, {
      system:
        'Convert the user research question or manuscript passage into an optimal concise English academic literature search query (5–10 high-signal domain terms) for OpenAlex/Crossref/IEEE/ScienceDirect. Return ONLY JSON: {"query":"...","keywords":["..."],"explanation":"Kurze Erklärung auf Deutsch"}.',
      prompt: rawQ,
      jsonMode: true,
      actionLabel: 'KI-Literatursuche formulieren',
      actionType: 'literature_query',
    });
    let parsed = null;
    try {
      parsed = extractJson(res.text);
    } catch {
      parsed = { query: cleanContextSuggestion(res.text).slice(0, 140), keywords: [], explanation: '' };
    }
    return {
      query: sanitizeModelOutputText(parsed?.query) || rawQ.slice(0, 120),
      keywords: Array.isArray(parsed?.keywords) ? parsed.keywords.map(sanitizeModelOutputText).filter(Boolean).slice(0, 8) : [],
      explanation: sanitizeModelOutputText(parsed?.explanation),
      model: res.model,
      provider: res.provider,
    };
  }

  if (feature === 'sources') {
    const reqPref = normalizeModelId(model);
    const usePerplexity = reqPref === 'perplexity' && Boolean(getSecret('perplexity'));
    if (usePerplexity) {
      const res = await runModel('perplexity', {
        system: 'Check the academic claim and cite verifiable scholarly sources with exact HTTPS URLs. Respond in German.',
        prompt: cleanText,
        jsonMode: false,
        actionLabel: 'Quellensuche (Perplexity)',
        actionType: 'sources',
      });
      return {
        answer: sanitizeModelOutputText(res.text),
        sources: extractUrlsAsSources(res.text, res.citations),
        model: res.model,
        provider: res.provider,
      };
    }

    // Active AI model + live OpenAlex/Crossref/arXiv/Europe PMC lookup (never hallucinates fake URLs)
    const picked = await pickProvider(model, { strict: false }).catch(() => null);
    let searchQuery = cleanText
      .replace(/^Prüfe diese Aussage[^\n]*\n+/i, '')
      .replace(/\\[a-zA-Z*]+(?:\[[^\]]*\])?(?:\{[^{}]*\})?/g, ' ')
      .replace(/[^a-zA-Z0-9ÄÖÜäöüß\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);

    if (picked) {
      try {
        const qRes = await runModel(model || picked.name, {
          system: 'Extract the single best concise English scholarly database search query (4-9 keywords) to verify the scientific claim. Return ONLY the plain search query string, no quotes or commentary.',
          prompt: cleanText.slice(0, 1500),
          jsonMode: false,
          timeoutMs: 18000,
          actionLabel: 'Suchanfrage für Quellensuche',
          actionType: 'sources',
        });
        const refined = cleanContextSuggestion(qRes.text).replace(/^["']|["']$/g, '').slice(0, 140);
        if (refined.length >= 4) searchQuery = refined;
      } catch {
        // fallback to extracted searchQuery
      }
    }

    const lit = await searchLiterature(searchQuery, { perPage: 12 }).catch(() => ({ hits: [] }));
    const realHits = (lit.hits || []).filter((h) => h.title && (h.url || h.doi)).slice(0, 8);
    const sources = realHits.map((h) => ({
      title: `${h.title}${h.year ? ` (${h.year})` : ''}${h.journal ? ` — ${h.journal}` : ''}`,
      url: h.url || (h.doi ? `https://doi.org/${h.doi}` : ''),
      authors: h.authors || '',
      year: h.year || '',
      journal: h.journal || '',
      publisher: h.publisher || '',
      doi: h.doi || '',
      type: h.type || 'article',
    })).filter((s) => s.url && s.url.startsWith('http'));

    if (picked) {
      const hitListText = realHits.length
        ? realHits
            .map((h, idx) => `[${idx + 1}] ${h.authors || 'Unbekannt'} (${h.year || 'o. J.'}): "${h.title}" — ${h.journal || h.publisher || h.databaseLabel || 'Datenbank'}${h.doi ? ` | DOI: ${h.doi}` : ''}${h.abstract ? `\n    Abstract: ${h.abstract.slice(0, 260)}` : ''}`)
            .join('\n')
        : 'Keine direkten Treffer aus OpenAlex/Crossref/arXiv für diese Stichwörter gefunden.';
      const evalRes = await runModel(model || picked.name, {
        system: [
          'Du bist ein wissenschaftlicher Faktenchecker. Bewerte die Aussage streng anhand der bereitgestellten realen Literaturtreffer (OpenAlex/Crossref/arXiv/Europe PMC).',
          'Nenne ausschließlich Quellen aus der bereitgestellten Trefferliste (z. B. [1], [2]). Erfinde KEINE neuen DOIs, URLs oder Artikel.',
          'Gib auf Deutsch eine klare, prägnante Einschätzung (Beleglage, passende Quellen, ggf. Lücken oder Einschränkungen).',
        ].join('\n'),
        prompt: `Zu prüfende Aussage:\n${cleanText.slice(0, 1800)}\n\nSuchbegriff: ${searchQuery}\n\nReale gefundene Quellen:\n${hitListText}`,
        jsonMode: false,
        actionLabel: 'Quellensuche & Bewertung',
        actionType: 'sources',
      });
      return {
        answer: sanitizeModelOutputText(evalRes.text),
        sources,
        query: searchQuery,
        model: evalRes.model,
        provider: evalRes.provider,
      };
    }

    return {
      answer: sources.length
        ? `Es wurden ${sources.length} reale Fachquellen zu „${searchQuery}“ in OpenAlex/Crossref gefunden (ohne aktives KI-Modell für die inhaltliche Zusammenfassung).`
        : `Zu „${searchQuery}“ wurden keine direkten Treffer gefunden. Verbinde optional ein KI-Modell für präzisere Suchbegriffe.`,
      sources,
      query: searchQuery,
      model: 'OpenAlex / Crossref',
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
  const styleCtx = feature === 'style' && sourceText
    ? resolveManuscriptContext({
        mode: 'selection',
        task: 'style',
        sourceText,
        projectId,
        projectName,
        selection: selection || { text: cleanText, start: Math.max(0, sourceText.indexOf(cleanText)), end: Math.max(0, sourceText.indexOf(cleanText)) + cleanText.length },
        modelId: model,
      })
    : null;
  const termNote = styleCtx?.terminology?.length
    ? `\n\nManuscript domain terminology to preserve consistently: ${styleCtx.terminology.slice(0, 16).join(', ')}`
    : '';
  const reasonNote = cleanReason
    ? `\n\nSPECIFIC CRITIQUE TO FIX (MANDATORY): ${cleanReason}\nYou MUST directly resolve this exact issue in ALL three variants (e.g., if a word repetition is flagged, replace or restructure so that word no longer repeats in the same sentence; if sentence length/nesting is flagged, split or tighten cleanly; if passive voice is flagged, rewrite in active voice).`
    : '';
  const prompt = `${task.instructions}\n\nReturn ONLY a JSON object with this schema:\n${JSON.stringify(task.schema)}${termNote}${reasonNote}\n\nManuscript selection (return revised variants ONLY for this passage):\n${cleanText}`;
  if (feature === 'style') {
    const local = buildLocalStyleVariants(cleanText, cleanReason);
    const hasLocal = Boolean(local.concise || local.plain || local.academic);
    const origNorm = normalizeStyleComparable(cleanText);
    const repeatedWord = extractRepeatedWord(cleanReason, cleanText);
    const origRepeatCount = repeatedWord ? countWordOccurrences(cleanText, repeatedWord) : 0;
    const cleanStyleCandidate = (rawVal) => {
      let out = sanitizeModelOutputText(rawVal)
        .replace(/^```(?:latex|tex|text|json)?\s*|\s*```$/gi, '')
        .trim();
      if (!out || /^(?:null|undefined|nullnull)$/i.test(out)) return '';
      out = out
        .replace(/\t+ext\{%\}/g, '\\%')
        .replace(/\t+ext%/g, '\\%')
        .replace(/\\text\{\\?%\}/g, '\\%')
        .replace(/(\d+(?:[.,]\d+)?)\s*ext\{?\\?%\}?/g, '$1\\%')
        .replace(/\t+ext\{([^{}]*)\}/g, '$1')
        .replace(/\t+extbf\{([^{}]*)\}/g, '\\textbf{$1}')
        .replace(/\t+extit\{([^{}]*)\}/g, '\\textit{$1}')
        .replace(/\t+(imes|heta|au|o)\b/g, '\\t$1')
        .replace(/\x0c(rac)\b/g, '\\f$1')
        .replace(/\x08(eta|egin)\b/g, '\\b$1');
      if (/\\%/.test(cleanText)) {
        out = out.replace(/(\d)(?<!\\)%/g, '$1\\%');
      }
      return out.replace(/\bnullnull\b/gi, '').replace(/\s{2,}/g, ' ').trim();
    };
    const isResolvedVariant = (cand, seenNorms) => {
      if (!cand) return false;
      const norm = normalizeStyleComparable(cand);
      if (!norm || norm === origNorm || seenNorms.has(norm)) return false;
      if (repeatedWord && origRepeatCount >= 2 && countWordOccurrences(cand, repeatedWord) >= origRepeatCount) {
        return false;
      }
      return true;
    };
    try {
      const res = await runModel(model, {
        system: [
          'Return ONLY a single valid JSON object with exact keys "concise", "plain", and "academic" (string values).',
          'Each of the three variants MUST be genuinely rewritten and meaningfully different from the original and from each other: NEVER return the original sentence unchanged or with only whitespace edits.',
          cleanReason
            ? `MANDATORY FIX: Directly resolve the flagged style issue ("${cleanReason}") in EVERY variant.${repeatedWord ? ` Specifically, the word "${repeatedWord}" must appear at most once per sentence (eliminate the repetition using natural academic wording or sentence restructuring).` : ''}`
            : 'Focus on eliminating word repetition, unnecessary nominalizations, passive clutter, and overly nested clauses.',
          'Keep the same language as the input sentence, stay consistent with manuscript terminology, and preserve every LaTeX command, citation key (\\cite{...}), reference (\\ref{...}), number, and unit.',
          'IMPORTANT: For percentages write "\\%" (properly JSON-escaped as "\\\\%"), NEVER write "\\text{%}". Never output null or empty strings.',
        ].join('\n'),
        prompt,
        jsonMode: true,
        timeoutMs: 40000,
        actionLabel: 'Satz stilistisch überarbeiten',
        actionType: 'rewrite_style',
      });
      let parsed = null;
      try {
        parsed = extractJson(res.text);
      } catch {
        const plainReply = cleanStyleCandidate(res.text);
        if (plainReply && normalizeStyleComparable(plainReply) !== origNorm) {
          parsed = { concise: plainReply };
        }
      }
      const seenNorms = new Set([origNorm]);
      const pickField = (obj, keys) => {
        if (!obj || typeof obj !== 'object') return '';
        const lowerMap = new Map(Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v]));
        for (const k of keys) {
          const val = lowerMap.get(k);
          if (typeof val === 'string') {
            const cleaned = cleanStyleCandidate(val);
            if (isResolvedVariant(cleaned, seenNorms)) return cleaned;
          }
        }
        return '';
      };
      const chooseDistinct = (aiVal, locVal) => {
        for (const cand of [aiVal, cleanStyleCandidate(locVal)]) {
          if (isResolvedVariant(cand, seenNorms)) {
            seenNorms.add(normalizeStyleComparable(cand));
            return cand;
          }
        }
        return '';
      };
      const merged = {
        concise: chooseDistinct(pickField(parsed, ['concise', 'straffer', 'short', 'shorter']), local.concise),
        plain: chooseDistinct(pickField(parsed, ['plain', 'verständlich', 'verstaendlich', 'clear', 'clearer']), local.plain),
        academic: chooseDistinct(pickField(parsed, ['academic', 'akademisch', 'formal', 'scholarly']), local.academic),
        _model: res.model || model || '',
        _provider: res.provider || '',
        contextMeta: styleCtx ? { mode: 'selection', summaryLabel: styleCtx.summaryLabel, terminologyUsed: styleCtx.terminology.slice(0, 10) } : null,
      };
      if (merged.concise || merged.plain || merged.academic) return merged;
      throw new Error('Das KI-Modell hat keine verbesserte Alternative geliefert, die das Problem behebt.');
    } catch (err) {
      if (hasLocal) {
        return { ...local, _source: 'local', aiError: err?.message || 'KI-Anfrage fehlgeschlagen.' };
      }
      throw err;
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
      const rawMeaning = typeof item === 'object' && item?.meaning ? String(item.meaning).trim().slice(0, 60) : '';
      const cleanMeaning = /^ki[- ]kontext$/i.test(rawMeaning) ? '' : rawMeaning;
      synonyms.push({
        word: cand,
        meaning: cleanMeaning,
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
    safeHost = validateServiceUrl(rawHost, { allowLoopback: allowsInsecureLocalAccess() });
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
  const pattern = /\\begin\{[^}]+\}(?:\[[^\]]*\])?|\\end\{[^}]+\}|\\[A-Za-z*]+(?:\[[^\]]*\])*\{[^{}]*\}|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\[%&#_$~^]|\\[A-Za-z]+\b/g;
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

export async function translateDraft({ language = '', from = '', targetLanguage = '', to = '', text = '', model = '', sourceText = '', selection = null }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return { text: '' };
  const target = String(targetLanguage || to || 'en').trim().toLowerCase() || 'en';
  const source = String(language || from || 'de').trim().toLowerCase() || 'de';
  if (source === target) return { text: cleanText, engine: 'same' };

  const termStruct = sourceText ? parseManuscriptStructure(sourceText) : null;
  const termHint = termStruct?.terminology?.length
    ? `\nPreserve consistent domain terminology from the manuscript: ${termStruct.terminology.slice(0, 14).join(', ')}`
    : '';

  const ltUrl = libreTranslateUrl();
  if (ltUrl && !model) {
    try {
      const safeUrl = validateServiceUrl(ltUrl, { allowLoopback: allowsInsecureLocalAccess() });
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

  const explicitProvider = Boolean(model && model !== 'auto');
  if (await pickProvider(model, { strict: explicitProvider }).catch(() => null)) {
    try {
      const targetName = LANG_NAMES[target] || target;
      const res = await runModel(model, {
        system: `Translate the following scientific manuscript passage accurately into ${targetName}. Preserve all LaTeX commands, citations, numbers, formulas, and units verbatim. Return ONLY the translated target passage.${termHint}`,
        prompt: `Source language (${source}) -> Target (${targetName}):\n\n${cleanText}`,
        actionLabel: 'KI-Übersetzung',
        actionType: 'translate',
      });
      if (res?.text?.trim()) {
        return {
          text: res.text.trim(),
          engine: res.provider || 'llm',
          model: res.model || '',
          contextMeta: termStruct ? { terminologyCount: termStruct.terminology.length } : null,
        };
      }
    } catch (err) {
      // Strict data-flow rule: if user explicitly chose an external provider, report failure instead of silently switching providers
      if (explicitProvider) throw err;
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

export async function checkLanguageTool({ text = '', usePublic = false, language = 'en-GB' }) {
  const rawEndpoint = getSecret('languagetool_url') || (usePublic ? 'https://api.languagetool.org/v2/check' : '');
  if (!rawEndpoint) return { available: false, matches: [] };
  const sample = String(text || '').slice(0, 10000);
  if (!sample.trim()) return { available: true, matches: [] };
  const ltLang = language === 'en-US' ? 'en-US' : 'en-GB';
  try {
    const endpoint = validateServiceUrl(rawEndpoint, { allowLoopback: allowsInsecureLocalAccess() });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ language: ltLang, text: sample }),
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

// ---------------- Structured Academic Pre-Flight & Peer-Review Engines ----------------

function schemaToPromptTemplate(schema) {
  if (!schema || typeof schema !== 'object') return '{}';
  if (schema.type === Type.OBJECT || schema.type === 'OBJECT') {
    const out = {};
    for (const [k, v] of Object.entries(schema.properties || {})) {
      out[k] = schemaToPromptTemplate(v);
    }
    return out;
  }
  if (schema.type === Type.ARRAY || schema.type === 'ARRAY') {
    return [schemaToPromptTemplate(schema.items || { type: Type.STRING })];
  }
  if (schema.type === Type.INTEGER || schema.type === 'INTEGER' || schema.type === Type.NUMBER || schema.type === 'NUMBER') {
    return 7;
  }
  if (schema.type === Type.BOOLEAN || schema.type === 'BOOLEAN') {
    return true;
  }
  if (Array.isArray(schema.enum) && schema.enum.length) {
    return schema.enum.join(' | ');
  }
  return 'string';
}

async function runStructuredGeminiJson({ system, prompt, schema, model = '', feature = 'preflight' }) {
  const cleanModel = normalizeModelId(model);
  const explicitNonGemini = Boolean(cleanModel && cleanModel !== 'gemini' && !cleanModel.startsWith('gemini-'));
  const apiKey = resolveGeminiApiKey();

  const runViaFallbackModel = async (preferredModel) => {
    const templateJson = JSON.stringify(schemaToPromptTemplate(schema), null, 2);
    const enrichedSystem = [
      system,
      'CRITICAL OUTPUT FORMAT: Respond with ONLY a single valid JSON object (no markdown fences, no commentary outside JSON) that matches this exact key structure:',
      templateJson,
    ].join('\n\n');
    const res = await runModel(preferredModel, {
      system: enrichedSystem,
      prompt,
      jsonMode: true,
      timeoutMs: 75000,
      actionLabel: `Pre-Flight (${feature})`,
      actionType: feature,
    });
    return {
      data: extractJson(res.text),
      model: res.model || preferredModel || 'llm',
      engine: res.provider || 'llm',
    };
  };

  // Honor user's explicitly selected non-Gemini model (e.g. OpenRouter, OpenAI, Claude, Ollama)
  if (explicitNonGemini) {
    return await runViaFallbackModel(cleanModel);
  }

  if (apiKey) {
    const useModel = resolveGeminiModel(cleanModel && !cleanModel.includes(':') ? cleanModel : DEFAULT_GEMINI_MODEL);
    try {
      const ai = createGeminiClient(apiKey);
      const response = await ai.models.generateContent({
        model: useModel,
        contents: prompt,
        config: {
          systemInstruction: system,
          responseMimeType: 'application/json',
          responseSchema: schema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const raw = String(response?.text || '').trim();
      const parsed = extractJson(raw);
      try {
        recordAiUsage({
          provider: 'gemini',
          model: useModel,
          feature,
          inputChars: prompt.length,
          outputChars: raw.length,
          byok: Boolean(getSecret('gemini') && !process.env.GEMINI_API_KEY),
        });
      } catch {
        // ignore billing log issues
      }
      return { data: parsed, model: useModel, engine: 'gemini' };
    } catch (geminiErr) {
      // Never silently switch to a different external provider when Gemini was explicitly requested
      if (cleanModel === 'gemini' || cleanModel.startsWith('gemini-')) {
        throw geminiErr;
      }
      const alt = await pickProvider('', { strict: false }).catch(() => null);
      if (alt && alt.name !== 'gemini') {
        return await runViaFallbackModel(alt.name);
      }
      throw geminiErr;
    }
  }

  // Fallback to any user-configured provider (OpenRouter / OpenAI / Claude / Ollama / etc.)
  return await runViaFallbackModel(cleanModel);
}

export async function evaluateJournalChecklistAi({
  manuscriptText = '',
  journalName = 'Scientific Journal',
  guidelinesText = '',
  checklistItems = [],
  language = 'de',
  model = '',
}) {
  const items = (Array.isArray(checklistItems) ? checklistItems : []).slice(0, 35);
  if (!items.length) throw new Error('Keine Checklistenpunkte vorhanden.');
  const langLabel = language === 'en' ? 'English' : 'German';
  const prompt = [
    `Journal: ${journalName}`,
    guidelinesText ? `Author Guidelines Excerpt:\n${String(guidelinesText).slice(0, 14000)}` : '',
    `Checklist Items to verify:\n${items.map((it, i) => `${i + 1}. ${it}`).join('\n')}`,
    `Manuscript Excerpt:\n${String(manuscriptText || '').slice(0, 26000)}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const schema = {
    type: Type.OBJECT,
    properties: {
      summary: { type: Type.STRING },
      items: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            index: { type: Type.INTEGER },
            status: { type: Type.STRING, enum: ['passed', 'warning', 'open'] },
            note: { type: Type.STRING },
            excerpt: { type: Type.STRING },
          },
          required: ['index', 'status', 'note'],
        },
      },
    },
    required: ['summary', 'items'],
  };

  const result = await runStructuredGeminiJson({
    system: `You are a strict journal managing editor verifying submission compliance against authentic publisher checklists. Respond concisely in ${langLabel}. Never invent guidelines outside the provided list.`,
    prompt,
    schema,
    model,
    feature: 'preflight-checklist',
  });

  const evaluated = items.map((text, idx) => {
    const found = (result.data?.items || []).find((r) => Number(r.index) === idx + 1) || {};
    return {
      id: `jc-${idx + 1}`,
      text,
      status: ['passed', 'warning', 'open'].includes(found.status) ? found.status : 'warning',
      note: String(found.note || '').trim(),
      excerpt: String(found.excerpt || '').trim(),
    };
  });
  return {
    summary: String(result.data?.summary || '').trim(),
    items: evaluated,
    model: result.model,
  };
}

export async function runPaperCritiqueAi({
  manuscriptText = '',
  bibKeys = [],
  journalName = '',
  language = 'de',
  model = '',
  budgetOverride = 0,
  reviewFocus = '',
}) {
  const text = String(manuscriptText || '').trim();
  if (text.length < 80) throw new Error('Das Manuskript ist für ein KI-Gesamtgutachten noch zu kurz.');
  const langLabel = language === 'en' ? 'English' : 'German';
  const fullCtx = resolveManuscriptContext({
    mode: 'full',
    task: 'critique',
    question: 'Prüfe ob Schlussfolgerungen durch Ergebnisse gedeckt sind und ob Methode, Ergebnisse und Diskussion zusammenpassen.',
    sourceText: text,
    modelId: model,
    budgetOverride,
  });

  let manuscriptPayload = fullCtx.contextText;
  if (fullCtx.requiresMapReduce && fullCtx.chunks.length > 1) {
    const notes = [];
    for (const chunk of fullCtx.chunks) {
      const mapRes = await runModel(model, {
        system: `Summarize scientific strengths, methodology, quantitative findings, citations, and concrete weaknesses in ${langLabel}. Keep exact anchor IDs like [S2.P1].`,
        prompt: `Part ${chunk.index}/${fullCtx.chunks.length} (${chunk.sectionLabels.join(', ')}):\n\n${chunk.text}`,
        jsonMode: false,
        actionLabel: `Gutachten Teil ${chunk.index}/${fullCtx.chunks.length}`,
        actionType: 'preflight-critique',
      });
      notes.push(`### Teil ${chunk.index} (${chunk.sectionLabels.join(', ')})\n${mapRes.text}`);
    }
    manuscriptPayload = notes.join('\n\n');
  }

  const prompt = [
    reviewFocus ? `Review focus: ${reviewFocus}` : '',
    journalName ? `Target Journal / Template: ${journalName}` : '',
    `Known Bibliography Keys (${bibKeys.length}): ${bibKeys.slice(0, 80).join(', ')}`,
    fullCtx.skippedSections.length ? `Skipped sections (budget limit): ${fullCtx.skippedSections.join(', ')}` : '',
    `Structured Full Manuscript:\n${manuscriptPayload}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const dimensionSchema = {
    type: Type.OBJECT,
    properties: {
      score: { type: Type.INTEGER },
      verdict: { type: Type.STRING },
      improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ['score', 'verdict', 'improvements'],
  };

  const schema = {
    type: Type.OBJECT,
    properties: {
      overallDecision: { type: Type.STRING, enum: ['accept_minor', 'minor_revision', 'major_revision', 'reject_resubmit'] },
      executiveSummary: { type: Type.STRING },
      dimensions: {
        type: Type.OBJECT,
        properties: {
          writingStyle: dimensionSchema,
          structure: dimensionSchema,
          goldenThread: dimensionSchema,
          literature: dimensionSchema,
          methodology: dimensionSchema,
        },
        required: ['writingStyle', 'structure', 'goldenThread', 'literature', 'methodology'],
      },
      strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
      findings: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            dimension: { type: Type.STRING },
            severity: { type: Type.STRING, enum: ['major', 'minor', 'suggestion'] },
            title: { type: Type.STRING },
            detail: { type: Type.STRING },
            quote: { type: Type.STRING },
            question: { type: Type.STRING },
            recommendation: { type: Type.STRING },
          },
          required: ['dimension', 'severity', 'title', 'detail', 'quote', 'question'],
        },
      },
      likelyReviewerObjections: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ['overallDecision', 'executiveSummary', 'dimensions', 'strengths', 'findings', 'likelyReviewerObjections'],
  };

  const result = await runStructuredGeminiJson({
    system: `You are a demanding senior peer reviewer for a top-tier scientific journal conducting an in-depth, concrete pre-submission peer review in ${langLabel}.
CRITICAL QUALITY RULES:
- Avoid generic boilerplate ("improve clarity", "expand discussion")! Every single point MUST cite concrete sections, claims, metrics, figures, tables, equations, or methods actually present in this manuscript.
- In "executiveSummary", write a thorough 2-paragraph editorial synthesis naming the manuscript's actual research question, main methodological approach, central strengths, and the 2-3 most decisive scientific/structural issues to fix before submission.
- For each of the 5 dimensions (writingStyle, structure, goldenThread, literature, methodology), provide a concrete 2-3 sentence assessment referencing actual parts of the paper, plus 2-4 actionable, specific improvement steps grounded in the manuscript.
- In "findings", return 6 to 10 concrete, high-impact findings across the manuscript. For EVERY finding, include "quote": an EXACT verbatim 5-14 word plain-text phrase copied directly from the manuscript prose (no LaTeX commands, no ellipses, no fabricated wording) so the editor can jump straight to that exact spot and highlight it.
- For each finding ask one specific, answerable reviewer question in "question", ending with a question mark. Preserve the wording and language of the original quote.
- In "likelyReviewerObjections", provide 4-6 sharp, specific objections a tough specialist reviewer would raise about THIS exact paper's methodology, validation, assumptions, or framing.
- Never output "null", "nullnull", or "undefined".`,
    prompt,
    schema,
    model,
    feature: 'preflight-critique',
  });

  const raw = result.data && typeof result.data === 'object' ? result.data : {};
  const rawDims = raw.dimensions && typeof raw.dimensions === 'object' ? raw.dimensions : {};
  const cleanField = (val) => sanitizeModelOutputText(val).replace(/\bnullnull\b/gi, '').replace(/^(?:null|undefined)$/i, '').trim();
  const pickDim = (aliases) => {
    for (const k of aliases) {
      const d = rawDims[k] || raw[k];
      if (d && typeof d === 'object') {
        const num = Number(d.score);
        return {
          score: Number.isFinite(num) ? Math.max(1, Math.min(10, Math.round(num))) : 7,
          verdict: cleanField(d.verdict || d.summary || d.assessment || ''),
          improvements: Array.isArray(d.improvements)
            ? d.improvements.map(cleanField).filter(Boolean)
            : Array.isArray(d.suggestions)
              ? d.suggestions.map(cleanField).filter(Boolean)
              : [],
        };
      }
    }
    return { score: 7, verdict: '', improvements: [] };
  };
  const validDecisions = new Set(['accept_minor', 'minor_revision', 'major_revision', 'reject_resubmit']);
  const decisionRaw = String(raw.overallDecision || raw.overall_decision || raw.decision || 'minor_revision')
    .trim()
    .toLowerCase();
  const overallDecision = validDecisions.has(decisionRaw) ? decisionRaw : 'minor_revision';

  const findings = Array.isArray(raw.findings)
    ? raw.findings
        .filter((f) => f && typeof f === 'object')
        .map((f) => ({
          dimension: cleanField(f.dimension || f.category || 'writingStyle') || 'writingStyle',
          severity: ['major', 'minor', 'suggestion'].includes(String(f.severity || '').toLowerCase())
            ? String(f.severity).toLowerCase()
            : 'minor',
          title: cleanField(f.title || f.issue || 'Hinweis') || 'Hinweis',
          detail: cleanField(f.detail || f.explanation || f.recommendation || ''),
          quote: cleanField(f.quote || f.excerpt || ''),
          question: cleanField(f.question || ''),
          recommendation: cleanField(f.recommendation || f.action || ''),
        }))
        .filter((f) => f.title || f.detail)
    : [];

  return {
    overallDecision,
    executiveSummary: cleanField(raw.executiveSummary || raw.executive_summary || raw.summary || ''),
    dimensions: {
      writingStyle: pickDim(['writingStyle', 'writing_style', 'style']),
      structure: pickDim(['structure', 'organization']),
      goldenThread: pickDim(['goldenThread', 'golden_thread', 'coherence']),
      literature: pickDim(['literature', 'citations', 'references']),
      methodology: pickDim(['methodology', 'methods', 'rigor']),
    },
    strengths: Array.isArray(raw.strengths) ? raw.strengths.map(cleanField).filter(Boolean) : [],
    findings,
    likelyReviewerObjections: Array.isArray(raw.likelyReviewerObjections || raw.likely_reviewer_objections)
      ? (raw.likelyReviewerObjections || raw.likely_reviewer_objections).map(cleanField).filter(Boolean)
      : [],
    model: result.model,
    provider: result.engine,
    contextMeta: {
      mode: 'full',
      summaryLabel: fullCtx.summaryLabel,
      sectionsUsed: fullCtx.sectionsUsed,
      skippedSections: fullCtx.skippedSections,
      chunksProcessed: fullCtx.requiresMapReduce ? fullCtx.chunks.length : 1,
    },
    checkedAt: new Date().toISOString(),
  };
}

export async function auditCodebaseConsistencyAi({
  manuscriptText = '',
  repoFiles = [],
  language = 'de',
  model = '',
}) {
  if (!Array.isArray(repoFiles) || !repoFiles.length) {
    throw new Error('Keine Dateien aus dem GitHub-Repository zum Abgleich ausgewählt.');
  }
  const langLabel = language === 'en' ? 'English' : 'German';
  const filesBlock = repoFiles
    .slice(0, 14)
    .map((f) => `=== FILE: ${f.path} ===\n${String(f.content || '').slice(0, 14000)}`)
    .join('\n\n');

  const prompt = [
    `Manuscript:\n${String(manuscriptText || '').slice(0, 22000)}`,
    `Repository Code & Results Files:\n${filesBlock.slice(0, 32000)}`,
  ].join('\n\n');

  const schema = {
    type: Type.OBJECT,
    properties: {
      summary: { type: Type.STRING },
      findings: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            status: { type: Type.STRING, enum: ['match', 'mismatch', 'unverified'] },
            metric: { type: Type.STRING },
            manuscriptValue: { type: Type.STRING },
            repoFile: { type: Type.STRING },
            repoLine: { type: Type.INTEGER },
            repoValue: { type: Type.STRING },
            explanation: { type: Type.STRING },
            manuscriptQuote: { type: Type.STRING },
          },
          required: ['status', 'metric', 'manuscriptValue', 'repoFile', 'repoValue', 'explanation'],
        },
      },
    },
    required: ['summary', 'findings'],
  };

  const result = await runStructuredGeminiJson({
    system: `You are a scientific reproducibility auditor comparing quantitative claims, sample sizes, statistical metrics, model parameters, datasets, and table values in a manuscript against the provided GitHub code and results files. Respond in ${langLabel}. Flag any discrepancy as "mismatch", verified figures as "match", and missing evidence as "unverified". Never fabricate file paths or values.`,
    prompt,
    schema,
    model,
    feature: 'preflight-code-audit',
  });

  const findings = Array.isArray(result.data?.findings) ? result.data.findings : [];
  return {
    checkedAt: new Date().toISOString(),
    model: result.model,
    summary: String(result.data?.summary || '').trim(),
    filesScanned: repoFiles.length,
    matches: findings.filter((f) => f.status === 'match').length,
    mismatches: findings.filter((f) => f.status === 'mismatch').length,
    unverified: findings.filter((f) => f.status === 'unverified').length,
    findings,
  };
}

export async function parseReviewerEmailAi({ rawEmail = '', manuscriptOutline = '', model = '' }) {
  const emailText = String(rawEmail || '').trim();
  if (emailText.length < 20) throw new Error('Bitte den Text der Reviewer-E-Mail einfügen.');

  const schema = {
    type: Type.OBJECT,
    properties: {
      roundSummary: { type: Type.STRING },
      items: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            code: { type: Type.STRING },
            reviewer: { type: Type.STRING },
            severity: { type: Type.STRING, enum: ['major', 'minor', 'editorial'] },
            quote: { type: Type.STRING },
            anchorQuote: { type: Type.STRING },
          },
          required: ['code', 'reviewer', 'severity', 'quote'],
        },
      },
    },
    required: ['roundSummary', 'items'],
  };

  const result = await runStructuredGeminiJson({
    system: 'Split a scientific journal peer-review decision email into atomic, actionable numbered points grouped by Editor, Reviewer 1, Reviewer 2, etc. Assign clean codes like E1, R1.1, R1.2, R2.1 and classify severity as major, minor, or editorial. Keep reviewer quotes faithful to the original wording.',
    prompt: [
      manuscriptOutline ? `Manuscript Sections:\n${manuscriptOutline.slice(0, 3000)}` : '',
      `Decision / Reviewer Email:\n${emailText.slice(0, 28000)}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    schema,
    model,
    feature: 'peer-review-parse',
  });

  return {
    roundSummary: String(result.data?.roundSummary || '').trim(),
    items: Array.isArray(result.data?.items) ? result.data.items : [],
    model: result.model,
  };
}

export async function draftReviewerResponseAi({
  item = {},
  manuscriptExcerpt = '',
  manuscriptText = '',
  changedExcerpt = '',
  tone = 'polite_academic',
  language = 'en',
  model = '',
}) {
  const langLabel = language === 'de' ? 'German' : 'English';
  const ctxPack = manuscriptText
    ? resolveManuscriptContext({
        mode: 'auto',
        task: 'reviewer_response',
        question: String(item.quote || ''),
        sourceText: manuscriptText,
        modelId: model,
        includeReviewerNotes: true,
        reviewerNoteText: `${item.reviewer || 'Reviewer'} [${item.code || 'R1.1'}]: ${item.quote || ''}`,
        diffSummary: changedExcerpt,
      })
    : null;
  const schema = {
    type: Type.OBJECT,
    properties: {
      response: { type: Type.STRING },
      suggestedManuscriptEdit: { type: Type.STRING },
    },
    required: ['response', 'suggestedManuscriptEdit'],
  };

  const result = await runStructuredGeminiJson({
    system: `You are an experienced academic author drafting a respectful, precise, evidence-based point-by-point response to a peer reviewer in ${langLabel} (tone: ${tone}). CRITICAL RULE: Formulate ONLY changes as already implemented if they are verifiably present in the provided Revised Passage / diff. If no change has been implemented yet, state clearly what is proposed and provide a concrete suggestedManuscriptEdit without falsely claiming it was already changed.`,
    prompt: [
      `Reviewer: ${item.reviewer || 'Reviewer'} [${item.code || 'R1.1'}] (${item.severity || 'minor'})`,
      `Reviewer Comment:\n${String(item.quote || '').slice(0, 4000)}`,
      manuscriptExcerpt ? `Target Manuscript Excerpt:\n${String(manuscriptExcerpt).slice(0, 4000)}` : '',
      ctxPack?.contextText ? `Relevant Manuscript Sections:\n${ctxPack.contextText.slice(0, 9000)}` : '',
      changedExcerpt ? `Verified Changes Since Submitted Baseline:\n${String(changedExcerpt).slice(0, 4500)}` : 'Verified Changes Since Submitted Baseline: NONE YET (do not claim edits were already implemented).',
    ]
      .filter(Boolean)
      .join('\n\n'),
    schema,
    model,
    feature: 'peer-review-draft',
  });

  return {
    response: String(result.data?.response || '').trim(),
    suggestedManuscriptEdit: String(result.data?.suggestedManuscriptEdit || '').trim(),
    model: result.model,
    provider: result.engine,
    contextMeta: ctxPack ? { summaryLabel: ctxPack.summaryLabel, sectionsUsed: ctxPack.sectionsUsed } : null,
  };
}

const FOURWRITING_HELP_KNOWLEDGE = `
4writing ist ein wissenschaftlicher Manuskript-Editor mit synchroner Word- und LaTeX-Ansicht sowie PDF-Vorschau.
Wichtigste Bereiche & Funktionen:
- Linke Seitenleiste: Projektwechsel, Gliederung (Kapitel-Sprung), Design & Arbeitsbereich, Tarife & Credits (BYOK immer 0 Credits), Hilfe & Guide (Tour, Erklärvideo, KI-Hilfe).
- Obere Leiste & Menüband: Reiter Datei, Start, Einfügen, Layout, Referenzen, Überprüfen, Ansicht. Per Rechtsklick direkt im Menüband lässt sich das gesamte Menüband reduzieren/fixieren (die Top-Reiter bleiben immer sichtbar).
- Schreibansicht & Review: Oben sind LaTeX und Word gebündelt; der Review-Bereich (Peer-Review-Runden & Gutachterantworten) ist leicht abgesetzt daneben platziert.
- Rechte Seitenleiste: KI-Chat (mit 5 Kontext-Modi: Automatisch, Markierte Stelle, Gesamtes Manuskript, Projektübergreifend, Nur Chat), Schreibprüfung, Kommentare, Aufgaben, Nachverfolgung. Eingeklappt öffnet sie sich ergonomisch über den schwebenden Knopf rechts unten.
- Rechtsklick im Text: 4 Aktionen – (1) Fragen stellen, (2) Überarbeiten, (3) Quellen recherchieren (klassische Literatursuche + KI), (4) Passendes Zitat aus Projekt-Bibliothek & Zitierprogrammen (Zotero, Mendeley, JabRef, EndNote, Citavi).
- Literatursuche & Webrecherche: 10+ kostenlose Datenbanken, echte Verlags-Vollsuche (IEEE Xplore, ScienceDirect, Springer Nature, Wiley), Journal-Quartilfilter (Q1–Q4), 3-Tab Advanced Search (Advanced, Command, Citation Search), Google Scholar in der Literatursuche und Google Gemini (Google-Suche) in der Webrecherche.
- Verbindungen: Reiter für KI-Modelle, Apps & Dienste (GitHub PAT-Standard + OAuth), Zitierprogramme (Zotero, Mendeley, JabRef, EndNote, Citavi) und Cloud-Anbieter.
- Lesemodus: Ruhige Leseansicht ohne Schwebebalken, Lesefortschritt, optionale Fokus-Zeile; bei Maus-Hover am oberen Rand gleitet der gesamte Top-Header samt Menüband voll bedienbar herein; Design- & Helligkeitsregler liegen dezent in der Seitenleiste.
- Barrierefreiheit (WCAG 2.2 AA): Ansicht → Darstellung bietet Petrol-Standard, Nachtmodus, Warmes Papier, Hoher Kontrast · Hell, Hoher Kontrast · Dunkel sowie größere Oberflächenschrift, reduzierte Bewegung und eine barrierearme HTML-/MathML-Ansicht neben der PDF-Vorschau.
`;

export async function answerHelpGuideQuestion({ question = '', model = '' } = {}) {
  const q = String(question || '').trim();
  if (!q) throw new Error('Bitte stelle eine Frage zur Oberfläche von 4writing.');
  try {
    const picked = await pickProvider(model, { strict: false }).catch(() => null);
    if (picked) {
      const res = await runModel(model || picked.name, {
        system: `Du bist der integrierte 4writing-Hilfeassistent. Beantworte Fragen zur Bedienung von 4writing knapp, freundlich und präzise auf Deutsch anhand dieses Handbuchs:\n${FOURWRITING_HELP_KNOWLEDGE}`,
        prompt: q,
        jsonMode: false,
        actionLabel: '4writing Hilfe-Assistent',
        actionType: 'chat_standard',
      });
      return { answer: res.text, source: 'ai', model: res.model, provider: res.provider };
    }
  } catch {
    // Graceful offline guide fallback so Help always answers
  }
  const low = q.toLowerCase();
  if (/menüband|ribbon|reduzier|einklapp/.test(low)) {
    return {
      answer: 'Mache einen Rechtsklick direkt in das Menüband und wähle „Menüband reduzieren“. Die oberen Reiter (Datei, Start, Einfügen …) bleiben immer sichtbar; ein Klick auf einen Reiter öffnet die Werkzeuge kurzzeitig.',
      source: 'guide',
      model: '4writing Handbuch',
    };
  }
  if (/zitat|zotero|mendeley|jabref|endnote|citavi/.test(low)) {
    return {
      answer: 'Unter „Verbindungen → Zitierprogramme“ kannst du Zotero, Mendeley, JabRef (.bib), EndNote (.ris/.xml) und Citavi anbinden. Markiere danach im Text einen Satz, mache einen Rechtsklick und wähle „Passendes Zitat finden“.',
      source: 'guide',
      model: '4writing Handbuch',
    };
  }
  if (/kontext|projektübergreifend|ki|chat/.test(low)) {
    return {
      answer: 'Im KI-Chat rechts findest du direkt neben der Modellauswahl das Menü „Kontext“ mit Automatisch, Markierte Stelle, Gesamtes Manuskript, Projektübergreifend (mehrere Projekte wählbar) und Nur Chat.',
      source: 'guide',
      model: '4writing Handbuch',
    };
  }
  if (/lesemodus|dark|kontrast|barriere|wcag|helligkeit/.test(low)) {
    return {
      answer: 'Unter „Ansicht → Darstellung“ wählst du zwischen Petrol-Standard, Nachtmodus, Warmes Papier sowie Hoher Kontrast · Hell/Dunkel, größerer Schrift und reduzierter Bewegung. Im Lesemodus blendet sich bei Maus-Hover oben der komplette Top-Header ein.',
      source: 'guide',
      model: '4writing Handbuch',
    };
  }
  if (/literatur|ieee|q1|quartil|advanced|search|scholar|web/.test(low)) {
    return {
      answer: 'Öffne „Referenzen → Literatur suchen“ für die 3-Tab Erweiterte Suche (Advanced, Command, Citation Search), Verlags-Vollsuche (IEEE Xplore, ScienceDirect, Springer, Wiley), Q1–Q4-Filter und Google Scholar. In der Webrecherche steht zusätzlich Google Gemini mit Google-Suche bereit.',
      source: 'guide',
      model: '4writing Handbuch',
    };
  }
  if (/github|openai|openrouter/.test(low)) {
    return {
      answer: 'Öffne oben rechts „Verbindungen“. Für GitHub genügt der einfache Token-Login (PAT) ohne Developer-App (OAuth bleibt parallel mit gespeicherter Client-ID/Secret verfügbar). Bei OpenAI prüft „Testen“ direkt die Antwortfähigkeit inkl. API-Guthaben.',
      source: 'guide',
      model: '4writing Handbuch',
    };
  }
  return {
    answer: '4writing gliedert sich in die linke Projekt-/Hilfe-Leiste, das per Rechtsklick reduzierbare Menüband oben, die synchrone Word-/LaTeX-/PDF-Fläche in der Mitte (mit entkoppeltem Review-Bereich und SI-Bereich) und die rechte Seitenleiste für KI-Chat, Schreibprüfung und Kommentare. Nutze oben die Register „Oberfläche“ oder „Erklärvideo“ für eine visuelle Tour!',
    source: 'guide',
    model: '4writing Handbuch',
  };
}

// ---------------- Passage Fact-Check (Stelle prüfen) ----------------
function parseBibEntriesForFactCheck(bibStr = '') {
  const entries = new Map();
  const raw = String(bibStr || '');
  const entryRe = /@(\w+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)(?=\n\s*@|\s*$)/g;
  const extractField = (body, field) => {
    const re = new RegExp(`\\b${field}\\s*=\\s*(?:\\{([\\s\\S]*?)\\}|"([^"]*)"|(\\d+))`, 'i');
    const m = re.exec(body);
    if (!m) return '';
    return String(m[1] ?? m[2] ?? m[3] ?? '')
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  };
  let m;
  while ((m = entryRe.exec(raw)) !== null) {
    const key = m[2].trim();
    const body = m[3] || '';
    const title = extractField(body, 'title');
    const author = extractField(body, 'author') || extractField(body, 'editor');
    const year = extractField(body, 'year');
    const venue = extractField(body, 'journal') || extractField(body, 'booktitle') || extractField(body, 'publisher');
    const abstract = extractField(body, 'abstract') || extractField(body, 'note');
    const doi = extractField(body, 'doi');
    const url = extractField(body, 'url') || (doi ? `https://doi.org/${doi}` : '');
    entries.set(key.toLowerCase(), {
      key,
      bibkey: key,
      title,
      author,
      authors: author,
      creator: author,
      year,
      date: year,
      venue,
      abstract,
      doi,
      url,
    });
  }
  return entries;
}

export async function verifyPassageFactCheck({ passage = '', bibText = '', sourceText = '', model = '', engine = '' } = {}) {
  const cleanPassage = String(passage || '').trim();
  if (!cleanPassage) throw new Error('Bitte zuerst eine Textstelle zum Prüfen markieren.');

  // 1) Extract cited keys (\cite{...}) AND inline author-year mentions, and match against .bib
  const citeKeys = [];
  for (const m of cleanPassage.matchAll(/\\cite[a-zA-Z*]*(?:\[[^\]]*\])*\{([^}]+)\}/g)) {
    for (const k of m[1].split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!citeKeys.includes(k)) citeKeys.push(k);
    }
  }
  const allBib = parseBibEntriesForFactCheck(bibText);
  const bibMatches = [];
  const missingBibKeys = [];
  const matchedKeysLower = new Set();

  for (const key of citeKeys) {
    const hit = allBib.get(key.toLowerCase());
    if (hit) {
      bibMatches.push(hit);
      matchedKeysLower.add(key.toLowerCase());
    } else {
      missingBibKeys.push(key);
    }
  }

  // Also resolve inline (Author, 2023) / [Author 2023] mentions when no \cite key was found
  for (const m of cleanPassage.matchAll(/\b([A-ZÄÖÜ][a-zäöüß-]{2,})(?:\s+et\s+al\.?)?,?\s*\(?((?:19|20)\d{2})\)?/g)) {
    const surname = m[1].toLowerCase();
    const yr = m[2];
    for (const [kLow, entry] of allBib.entries()) {
      if (matchedKeysLower.has(kLow)) continue;
      if (entry.year === yr && entry.author.toLowerCase().includes(surname)) {
        bibMatches.push(entry);
        matchedKeysLower.add(kLow);
        break;
      }
    }
  }

  // 2) Live OpenAlex scholarly corroboration lookup (free, no key needed)
  const plainQuery = cleanPassage
    .replace(/\\[a-zA-Z*]+(?:\[[^\]]*\])?(?:\{[^{}]*\})?/g, ' ')
    .replace(/[{}$\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  const literatureHits = [];
  if (plainQuery.length >= 12) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(
          `https://api.openalex.org/works?search=${encodeURIComponent(plainQuery)}&per-page=5&select=id,doi,title,publication_year,authorships,cited_by_count,primary_location`,
          { headers: { Accept: 'application/json', 'User-Agent': '4writing/1.0' }, signal: controller.signal }
        );
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          for (const w of data.results || []) {
            const authors = (w.authorships || []).slice(0, 3).map((a) => a.author?.display_name).filter(Boolean).join(', ');
            const doiUrl = w.doi ? (w.doi.startsWith('http') ? w.doi : `https://doi.org/${w.doi}`) : w.id || '';
            literatureHits.push({
              title: String(w.title || '').trim(),
              authors,
              year: w.publication_year || '',
              journal: w.primary_location?.source?.display_name || '',
              citations: Number(w.cited_by_count || 0),
              doi: w.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//i, '') : '',
              url: doiUrl,
            });
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // non-fatal offline lookup
    }
  }

  // 3) AI Fact & Citation-Alignment Check (supports active AI model OR Perplexity)
  const requestedEngine = String(engine || '').trim().toLowerCase();
  const preferredModel = requestedEngine === 'perplexity' ? 'perplexity' : (model || '');

  const schema = {
    type: Type.OBJECT,
    properties: {
      verdict: { type: Type.STRING, enum: ['supported', 'partially_supported', 'needs_check', 'unsupported'] },
      confidence: { type: Type.STRING },
      summary: { type: Type.STRING },
      findings: { type: Type.ARRAY, items: { type: Type.STRING } },
      suggestedCheck: { type: Type.STRING },
    },
    required: ['verdict', 'summary', 'findings'],
  };

  let aiResult = null;
  let aiError = '';
  const picked = await pickProvider(preferredModel, { strict: requestedEngine === 'perplexity' }).catch((e) => {
    if (requestedEngine === 'perplexity') aiError = e?.message || 'Perplexity ist nicht verbunden (Verbindungen → KI-Modelle).';
    return null;
  });

  if (picked) {
    try {
      const ctxSnip = sourceText
        ? resolveManuscriptContext({ mode: 'selection', task: 'chat', question: cleanPassage, sourceText, modelId: preferredModel }).contextText.slice(0, 4000)
        : '';
      const bibBlock = bibMatches.length
        ? `Zitierte Quellen in deiner .bib:\n${bibMatches.map((b) => [
            `- [${b.key}] ${b.author || 'Unbekannter Autor'} (${b.year || 'o. J.'}): „${b.title || 'Ohne Titel'}“`,
            b.venue ? `  Publikation: ${b.venue}` : '',
            b.abstract ? `  Abstract/Notiz: ${b.abstract.slice(0, 500)}` : '',
            b.doi ? `  DOI: ${b.doi}` : '',
          ].filter(Boolean).join('\n')).join('\n')}`
        : 'Zitierte Quellen in .bib: Keine zugeordneten Zitat-Keys in dieser Stelle.';
      const prompt = [
        `Zu prüfende Textstelle:\n${cleanPassage}`,
        bibBlock,
        missingBibKeys.length ? `FEHLENDE BibTeX-Einträge (im Text zitiert, aber nicht in .bib gefunden): ${missingBibKeys.join(', ')}` : '',
        literatureHits.length
          ? `Gefundene OpenAlex-Fachliteratur:\n${literatureHits.map((h) => `- ${h.authors} (${h.year}): ${h.title}${h.journal ? ` — ${h.journal}` : ''} (${h.citations} Zitationen)`).join('\n')}`
          : '',
        ctxSnip ? `Manuskript-Umgebung:\n${ctxSnip}` : '',
      ].filter(Boolean).join('\n\n');

      if (picked.name === 'perplexity') {
        const res = await runModel('perplexity', {
          system: [
            'Du bist ein strenger wissenschaftlicher Fakten- und Quellenprüfer mit Webzugang.',
            'Prüfe die Textstelle auf (1) fachliche Korrektheit aller Zahlen/Behauptungen, (2) ob die zitierte .bib-Quelle thematisch und quantitativ überhaupt zur Aussage passt (warne explizit bei Fehlzuordnung!), und (3) fehlende Kontextangaben/Einheiten.',
            'Antworte ausschließlich als JSON mit den Feldern {"verdict":"supported|partially_supported|needs_check|unsupported","confidence":"...","summary":"...","findings":["..."],"suggestedCheck":"..."} auf Deutsch.',
          ].join('\n'),
          prompt,
          jsonMode: true,
          actionLabel: 'Stelle prüfen (Perplexity)',
          actionType: 'fact-check',
        });
        let parsed = null;
        try {
          parsed = extractJson(res.text);
        } catch {
          parsed = { verdict: 'needs_check', summary: sanitizeModelOutputText(res.text), findings: [] };
        }
        aiResult = { data: parsed, model: res.model || 'Perplexity', engine: 'perplexity' };
      } else {
        aiResult = await runStructuredGeminiJson({
          system: [
            'Du bist ein strenger wissenschaftlicher Fakten- und Quellenprüfer.',
            'Prüfe die markierte Aussage systematisch auf:',
            '1) QUELLEN-PASSUNG (sehr wichtig!): Vergleiche die konkrete Aussage und jede genannte Zahl/Prozentangabe direkt mit Titel, Thema und Abstract der zitierten .bib-Quelle(n). Wenn eine zitierte Quelle ein ganz anderes Thema behandelt (z. B. ein Bericht zu saisonaler Flexibilität als Beleg für eine globale 70-%-Treibhausgas-Aussage), benenne diese Fehlzuordnung KLAR und wähle "unsupported" oder "partially_supported"!',
            '2) FACHLICHE PLAUSIBILITÄT: Prüfe Größenordnungen, Einheiten, Zeiträume, geografischen Geltungsbereich und Übergeneralisierungen.',
            '3) BELEGLAGE: Prüfe ob Zitate fehlen oder in .bib nicht definiert sind.',
            'Antworte präzise auf Deutsch. Wähle verdict: "supported" (Aussage & Zitat passen sauber), "partially_supported" (Kernaussage plausibel, aber Zitat-Passung/Kontext unvollständig), "needs_check" (Beleg fehlt oder Zahlen ungeklärt) oder "unsupported" (Widerspruch, Fehlzitation oder unbelegte starke Behauptung). Erfinde KEINE Quellen.',
          ].join('\n'),
          prompt,
          schema,
          model: preferredModel || picked.name,
          feature: 'fact-check',
        });
      }
    } catch (err) {
      aiError = err?.message || 'KI-Prüfung nicht erreichbar.';
    }
  }

  const normalizeVerdict = (v) => {
    const rawV = String(v || '').toLowerCase();
    if (['supported', 'partially_supported', 'needs_check', 'unsupported'].includes(rawV)) return rawV;
    if (rawV === 'questionable') return 'unsupported';
    if (rawV === 'caution' || rawV === 'needs_citation') return 'needs_check';
    return missingBibKeys.length ? 'unsupported' : citeKeys.length ? 'partially_supported' : 'needs_check';
  };
  const verdict = normalizeVerdict(aiResult?.data?.verdict);

  const cleanList = (arr) =>
    (Array.isArray(arr) ? arr : [])
      .map((x) => sanitizeModelOutputText(x))
      .filter((x) => x && !/^(?:null|undefined|nullnull)$/i.test(x));

  const aiFindings = cleanList(aiResult?.data?.findings);
  const findings = aiFindings.length
    ? aiFindings
    : [
        ...(missingBibKeys.length ? [`Fehlende Einträge in der Bibliografie (.bib): ${missingBibKeys.join(', ')}`] : []),
        ...(bibMatches.length
          ? [`${bibMatches.length} zitierte Quelle(n) in deiner .bib gefunden (${bibMatches.map((b) => b.key).join(', ')}). Prüfe, ob deren Inhalt die konkrete Zahl/Aussage stützt.`]
          : ['Diese Aussage enthält derzeit keinen Literaturverweis (\\cite{...}).']),
        ...(literatureHits.length ? [`${literatureHits.length} thematisch passende Fachartikel über OpenAlex gefunden.`] : []),
      ];

  const cleanSummary = sanitizeModelOutputText(aiResult?.data?.summary);
  const modelLabel = aiResult?.model || 'Lokaler Quellenabgleich';

  return {
    ok: true,
    verdict,
    confidence: sanitizeModelOutputText(aiResult?.data?.confidence) || (aiResult ? 'KI + Quellenabgleich' : 'Lokaler Quellenabgleich'),
    summary:
      cleanSummary ||
      (missingBibKeys.length
        ? `Achtung: ${missingBibKeys.length} zitierte Quelle(n) fehlen in der .bib-Datei.`
        : bibMatches.length
          ? `${bibMatches.length} zitierte Quelle(n) aus .bib geladen; prüfe die inhaltliche Deckung anhand der Quellenliste.`
          : 'Die Aussage enthält noch keine direkte Quellenangabe. Prüfe die unten gefundenen Fachartikel als Beleg.'),
    findings,
    suggestedCheck: sanitizeModelOutputText(aiResult?.data?.suggestedCheck),
    citedSources: bibMatches,
    bibMatches,
    missingBibKeys,
    literatureHits,
    model: modelLabel,
    modelLabel,
    provider: aiResult?.engine || 'local',
    aiUsed: Boolean(aiResult),
    aiError: aiError || '',
  };
}

// ---------------- AI Submission Assets (Highlights, Cover Letter, Title, Abstract, Keywords) ----------------
function stripSubmissionLatexArtifacts(val = '') {
  return String(val || '')
    .replace(/\bnullnull\b/gi, '')
    .replace(/^(?:null|undefined)$/i, '')
    .replace(/\\(?:title|textbf|textit|emph|texttt|textrm|underline)\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:begin|end)\{[^{}]*\}/g, '')
    .replace(/\\sep\b/g, '; ')
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\_/g, '_')
    .replace(/\\\\/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export async function generateSubmissionAssetsAi({
  kind = 'highlights',
  latex = '',
  profile = null,
  language = 'en',
  model = '',
  variation = 0,
  previous = [],
} = {}) {
  const src = String(latex || '').trim();
  if (src.length < 40) throw new Error('Das Manuskript enthält noch zu wenig Text.');
  const venue = profile?.name || 'Scientific Journal';
  const publisher = profile?.publisher || 'Academic Publisher';
  const langLabel = language === 'de' ? 'German' : 'academic English';
  const prevList = (Array.isArray(previous) ? previous : [previous]).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8);
  const variationClause = variation || prevList.length
    ? `\n\nVARIATION REQUEST #${Number(variation) || 1}: Produce a distinctly different, fresh alternative with a new angle and phrasing. Do NOT repeat or closely paraphrase these previous suggestions:\n${prevList.map((p) => `- ${p.slice(0, 220)}`).join('\n')}`
    : '';

  const ctx = resolveManuscriptContext({
    mode: 'full',
    task: 'chat',
    question: `Generate submission asset: ${kind} for ${venue}`,
    sourceText: src,
    modelId: model,
  }).contextText.slice(0, 14000);

  if (kind === 'highlights') {
    const schema = {
      type: Type.OBJECT,
      properties: {
        highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['highlights'],
    };
    const res = await runStructuredGeminiJson({
      system: `You are a managing editor for ${venue} (${publisher}). Write 4 crisp Research Highlights in ${langLabel}. STRICT RULES: Each highlight MUST be <= 85 characters including spaces, summarize a concrete core finding/method/implication strictly present in the manuscript, contain ZERO LaTeX commands, and NEVER be a keyword list. Do NOT invent results.${variationClause}`,
      prompt: `Manuscript:\n${ctx}`,
      schema,
      model,
      feature: 'submission-highlights',
    });
    const list = (Array.isArray(res.data?.highlights) ? res.data.highlights : [])
      .map((h) => stripSubmissionLatexArtifacts(h).replace(/^[-•*]\s*/, '').trim().slice(0, 85))
      .filter((h) => h.length >= 12)
      .slice(0, 5);
    return { ok: true, kind, items: list, highlights: list, text: list.map((h) => `• ${h}`).join('\n'), model: res.model };
  }

  if (kind === 'seo_keywords') {
    const schema = {
      type: Type.OBJECT,
      properties: {
        keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
        rationale: { type: Type.STRING },
      },
      required: ['keywords'],
    };
    const res = await runStructuredGeminiJson({
      system: `You are an academic indexing & SEO specialist for ${venue}. Propose 6 to 8 high-discoverability scholarly keywords / taxonomy phrases in ${langLabel} optimized for Scopus, Web of Science, OpenAlex, and Google Scholar. Plain text only (no LaTeX commands). Return strictly JSON.${variationClause}`,
      prompt: `Manuscript:\n${ctx}`,
      schema,
      model,
      feature: 'submission-seo-keywords',
    });
    const keywords = (Array.isArray(res.data?.keywords) ? res.data.keywords : [])
      .map((k) => stripSubmissionLatexArtifacts(k))
      .filter(Boolean)
      .slice(0, 8);
    return {
      ok: true,
      kind,
      items: keywords,
      keywords,
      rationale: stripSubmissionLatexArtifacts(res.data?.rationale || ''),
      text: keywords.join('; '),
      model: res.model,
    };
  }

  if (kind === 'title') {
    const schema = {
      type: Type.OBJECT,
      properties: {
        titles: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['titles'],
    };
    const res = await runStructuredGeminiJson({
      system: `Propose 4 strong, precise, searchable scientific paper titles in ${langLabel} tailored for ${venue} (${publisher}): (1) concise descriptive, (2) result-oriented, (3) method-focused, (4) SEO-optimized. Output plain text titles ONLY (zero LaTeX commands, no numbering prefixes, no quotes). Grounded strictly in the manuscript.${variationClause}`,
      prompt: `Manuscript:\n${ctx}`,
      schema,
      model,
      feature: 'submission-title',
    });
    const titles = (Array.isArray(res.data?.titles) ? res.data.titles : [])
      .map((t) => stripSubmissionLatexArtifacts(t).replace(/^["'„“]|["'“”]$/g, '').trim())
      .filter(Boolean)
      .slice(0, 5);
    return { ok: true, kind, items: titles, titles, text: titles[0] || '', model: res.model };
  }

  if (kind === 'abstract') {
    const maxWords = Number(profile?.wordBudget?.abstractMax || profile?.abstractMaxWords || 250);
    const res = await runModel(model, {
      system: `Write a publication-ready structured scientific abstract in ${langLabel} tailored for ${venue} (${publisher}), strictly under ${maxWords} words (Background, Objective, Methods, Key Quantitative Results, Conclusions). Use ONLY real results and numbers from the manuscript. Output ONLY clean plain-text abstract prose (zero LaTeX commands, zero markdown headers).${variationClause}`,
      prompt: `Manuscript:\n${ctx}`,
      jsonMode: false,
      actionLabel: 'KI-Abstract',
      actionType: 'submission-abstract',
    });
    return { ok: true, kind, text: stripSubmissionLatexArtifacts(cleanContextSuggestion(res.text)), model: res.model };
  }

  // Default: cover_letter — formal academic cover letter, NEVER auto-inserting suggested reviewers
  const res = await runModel(model, {
    system: `Write a formal, publication-ready submission Cover Letter in ${langLabel} addressed to the Editor-in-Chief of ${venue} (${publisher}).
Structure it cleanly like a formal journal cover letter:
- Date, Editor-in-Chief, Journal Name
- Re: Submission of "<Manuscript Title>"
- Opening paragraph naming the manuscript title, article type, and target journal
- 2 concise paragraphs summarizing the main scientific contribution, concrete findings from the manuscript, and fit with the journal's scope
- Brief lines for Article type, Authors and affiliations (from the manuscript), Prior dissemination (None unless stated), Special issue connection (None unless stated)
- Standard originality, approval by all authors, competing interests, funding, and data availability confirmation paragraph
- Ethics-in-publishing compliance sentence and formal sign-off
STRICT RULES:
- Use ONLY facts actually present in the manuscript.
- Do NOT invent or insert a "Recommended reviewers" / "Suggested reviewers" list into the cover letter (reviewers are managed separately).
- Output clean plain text with ZERO LaTeX commands and ZERO markdown fences.${variationClause}`,
    prompt: `Manuscript:\n${ctx}`,
    jsonMode: false,
    actionLabel: 'KI-Cover-Letter',
    actionType: 'submission-cover-letter',
  });
  return { ok: true, kind: 'cover_letter', text: stripSubmissionLatexArtifacts(cleanContextSuggestion(res.text)), model: res.model };
}

// ---------------- AI Reviewer #2 Simulator (Structured + Exact Quotes for Jump) ----------------
export async function simulateReviewer2Ai({ latex = '', profile = null, model = '' } = {}) {
  const venue = profile?.name || 'Top-Tier Scientific Journal';
  const ctx = resolveManuscriptContext({
    mode: 'full',
    task: 'critique',
    question: 'Identify the toughest Reviewer #2 objections with exact short quotes from the manuscript.',
    sourceText: String(latex || ''),
    modelId: model,
  }).contextText.slice(0, 16000);

  const schema = {
    type: Type.OBJECT,
    properties: {
      aiPerspective: { type: Type.STRING },
      comments: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            code: { type: Type.STRING },
            category: { type: Type.STRING },
            severity: { type: Type.STRING, enum: ['major', 'minor'] },
            title: { type: Type.STRING },
            critique: { type: Type.STRING },
            quote: { type: Type.STRING },
            action: { type: Type.STRING },
          },
          required: ['category', 'severity', 'title', 'critique', 'action'],
        },
      },
    },
    required: ['aiPerspective', 'comments'],
  };

  const res = await runStructuredGeminiJson({
    system: `Du bist ein kompromisslos gründlicher, aber konstruktiver „Reviewer #2“ für ${venue}. Analysiere das Manuskript streng auf methodische Schwächen, fehlende Statistik/Konfidenzintervalle/Stichprobengrößen, fehlende Baselines/Ablationen, Übergeneralisierungen, Neuheitslücken und unklare Darstellungen. Antworte auf Deutsch. WICHTIG: Gib zu jedem Kritikpunkt im Feld "quote" ein kurzes, EXAKTES wörtliches Zitat (6–16 Wörter) direkt aus dem Manuskript an, damit der Autor per Klick direkt an diese Stelle springen kann.`,
    prompt: `Manuskript:\n${ctx}`,
    schema,
    model,
    feature: 'reviewer2-ai',
  });

  const cleanR2 = (v) => sanitizeModelOutputText(v).replace(/\bnullnull\b/gi, '').trim();
  const comments = (Array.isArray(res.data?.comments) ? res.data.comments : []).slice(0, 10).map((c, idx) => ({
    code: cleanR2(c.code || `R2-AI.${idx + 1}`),
    category: cleanR2(c.category || 'Methodik') || 'Methodik',
    severity: c.severity === 'minor' ? 'minor' : 'major',
    title: cleanR2(c.title || 'Gutachter-Einwand') || 'Gutachter-Einwand',
    critique: cleanR2(c.critique || ''),
    quote: cleanR2(c.quote || ''),
    action: cleanR2(c.action || ''),
    source: 'ai',
  })).filter((c) => c.title || c.critique);

  return {
    aiPerspective: cleanR2(res.data?.aiPerspective || ''),
    aiComments: comments,
    model: res.model,
    provider: res.engine,
  };
}

// ---------------- Unified Proactive Manuscript AI Assistant ----------------
export async function generateProactiveAssistantInsights({
  sourceText = '',
  bibText = '',
  reviewSummary = null,
  audit = null,
  activeUploads = [],
  model = '',
  useAi = false,
} = {}) {
  const src = String(sourceText || '');
  const parsed = parseManuscriptStructure(src);
  const insights = [];

  // 1. Deterministic cross-feature signals (instant, zero latency)
  const figLabels = [...src.matchAll(/\\label\{(fig:[^}]+)\}/g)].map((m) => m[1]);
  const unrefFigs = figLabels.filter((lbl) => !new RegExp(`\\\\(?:eq|auto|page|[cC])?ref\\*?\\{${lbl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`).test(src));
  if (unrefFigs.length) {
    insights.push({
      id: 'sig-unref-fig',
      category: 'Verweise',
      title: `${unrefFigs.length} Abbildung${unrefFigs.length === 1 ? '' : 'en'} ohne Textverweis`,
      body: `Die Abbildung ${unrefFigs.slice(0, 2).join(', ')} ist im Dokument enthalten, wird aber im Fließtext noch nicht referenziert.`,
      actionPrompt: `Welche Stelle im Manuskript eignet sich am besten, um ${unrefFigs.slice(0, 2).join(', ')} im Fließtext sauber zu referenzieren und einzuordnen? Schlage einen konkreten Satz vor.`,
      source: 'local',
    });
  }

  const citeKeys = new Set();
  for (const m of src.matchAll(/\\(?:[a-zA-Z]*cite[a-zA-Z]*)\*?(?:\[[^\]]*\])*\{([^}]+)\}/g)) {
    for (const k of m[1].split(',')) {
      const clean = k.trim();
      if (clean) citeKeys.add(clean);
    }
  }
  const bibKeys = new Set([...String(bibText || '').matchAll(/@[a-zA-Z]+\s*\{\s*([^,\s]+)\s*,/g)].map((m) => m[1].trim()));
  const missingBib = [...citeKeys].filter((k) => !bibKeys.has(k));
  if (missingBib.length) {
    insights.push({
      id: 'sig-missing-bib',
      category: 'Quellen',
      title: `${missingBib.length} Zitat-Schlüssel fehlen in references.bib`,
      body: `Im Text zitiert, aber nicht in der Literaturdatei gefunden: ${missingBib.slice(0, 3).join(', ')}.`,
      actionPrompt: `Folgende Zitatschlüssel fehlen in references.bib: ${missingBib.slice(0, 5).join(', ')}. Hilf mir, die passenden Quellen zu identifizieren oder sauber zu ersetzen.`,
      source: 'local',
    });
  }

  if (reviewSummary && typeof reviewSummary === 'object') {
    const styleCount = Number(reviewSummary.style || 0);
    const grammarCount = Number(reviewSummary.grammar || 0);
    const dialectCount = Number(reviewSummary.dialect || 0);
    if (grammarCount > 0 || styleCount >= 8) {
      insights.push({
        id: 'sig-writing',
        category: 'Schreibprüfung',
        title: `${grammarCount} Grammatik- & ${styleCount} Stilhinweise offen`,
        body: dialectCount > 0
          ? `Zusätzlich gibt es ${dialectCount} UK/US-Abweichungen. Ich kann die wichtigsten Stellen direkt priorisieren.`
          : 'Ich kann dir die wirkungsvollsten stilistischen und grammatikalischen Verbesserungen priorisiert vorschlagen.',
        actionPrompt: `Aus der Schreibprüfung sind aktuell ${grammarCount} Grammatik- und ${styleCount} Stilhinweise offen. Nenne mir die 3 wichtigsten sprachlichen Schwachstellen im Manuskript und zeige konkrete Vorher/Nachher-Formulierungen.`,
        source: 'local',
      });
    }
  }

  if (Array.isArray(activeUploads) && activeUploads.length) {
    insights.push({
      id: 'sig-uploads',
      category: 'Material',
      title: `${activeUploads.length} hochgeladene Datei${activeUploads.length === 1 ? '' : 'en'} im KI-Kontext`,
      body: `Aktiv eingebunden: ${activeUploads.slice(0, 3).join(', ')}. Ich kann Ergebnisse, Tabellen oder Quellen daraus direkt mit dem Text abgleichen.`,
      actionPrompt: `Gleiche die aktivierten Projekt-Dateien (${activeUploads.slice(0, 4).join(', ')}) mit dem aktuellen Manuskript ab: Wo fehlen noch Zahlen, Belege oder Zitate aus diesen Unterlagen?`,
      source: 'local',
    });
  }

  const todoMatches = [...src.matchAll(/\b(?:TODO|TBD|FIXME|XXX|\?\?\?)\b/g)];
  if (todoMatches.length) {
    insights.push({
      id: 'sig-todo',
      category: 'Vollständigkeit',
      title: `${todoMatches.length} offene Platzhalter (TODO/TBD) im Text`,
      body: 'Vor einer Einreichung sollten alle offenen Markierungen geschlossen oder durch konkrete Werte/Belege ersetzt werden.',
      actionPrompt: 'Liste alle offenen TODO/TBD/???-Stellen im Manuskript auf und schlage für jede Stelle eine konkrete Fertigstellung vor.',
      source: 'local',
    });
  }

  const sectionCount = Array.isArray(parsed?.sections) ? parsed.sections.length : 0;
  if (!insights.length && sectionCount > 0) {
    insights.push({
      id: 'sig-redthread',
      category: 'Roter Faden',
      title: `${sectionCount} Abschnitte erkannt – bereit für Gesamtcheck`,
      body: 'Lass mich Abstract, Forschungsfrage, Ergebnisse und Fazit auf logische Durchgängigkeit und Reviewer-#2-Risiken prüfen.',
      actionPrompt: 'Prüfe Abstract, Methodik, Ergebnisse und Fazit meines Manuskripts auf einen klaren roten Faden und nenne mir die 3 wichtigsten Verbesserungen vor der Einreichung.',
      source: 'local',
    });
  }

  const qaSignals = [
    ['consistency', 'Konsistenz', audit?.consistencyIssues, 'Zitate, Verweise oder Abkürzungen prüfen'],
    ['claims', 'Belege', audit?.claims, 'Aussagen ohne direkten Beleg prüfen'],
    ['numbers', 'Kennzahlen', audit?.numbers?.conflicts, 'Kennzahlen zwischen Abschnitten abgleichen'],
    ['rigor', 'Methodik', audit?.rigorFindings, 'Methodik und Aussagekraft schärfen'],
    ['redthread', 'Roter Faden', audit?.redThread?.items?.filter(item => !item.complete), 'Forschungsfragen mit Ergebnissen verbinden'],
  ].filter(([, , items]) => items?.length);
  for (const [tab, category, items, title] of qaSignals) {
    const first = items[0];
    const detail = first.excerpt || first.message || first.text || first.title || '';
    insights.push({
      id: 'qa-' + tab,
      category,
      title: `${title} (${items.length})`,
      body: detail,
      actionPrompt: `${title}. Erste Fundstelle: ${detail}. Schlage einen konkreten nächsten Schritt vor.`,
      qaTab: tab,
      source: 'local',
    });
  }

  let usedModel = '';
  let aiError = '';
  if (useAi) {
    try {
      const ctx = resolveManuscriptContext({
        mode: 'full',
        task: 'chat',
        sourceText: src,
        modelId: model,
        includeAttachments: activeUploads.length > 0,
      });
      const featureBrief = [
        `Abschnitte: ${sectionCount}, Zitate im Text: ${citeKeys.size}, Fehlende .bib-Keys: ${missingBib.length}, Unreferenzierte Abbildungen: ${unrefFigs.length}.`,
        reviewSummary ? `Schreibprüfung: Grammatik=${reviewSummary.grammar || 0}, Stil=${reviewSummary.style || 0}, Klarheit=${reviewSummary.clarity || 0}, Konsistenz=${reviewSummary.consistency || 0}, UK/US=${reviewSummary.dialect || 0}.` : '',
        activeUploads.length ? `Aktive hochgeladene Projekt-Dateien: ${activeUploads.join(', ')}.` : '',
        ...qaSignals.map(([tab, category, items]) => `${category} (${tab}): ${items.length} Hinweise. ${items[0].excerpt || items[0].message || items[0].text || ''}`),
      ].filter(Boolean).join('\n');

      const res = await runModel(model, {
        system: [
          'Du bist ein proaktiver wissenschaftlicher Co-Autor und Editor für das gesamte Manuskript.',
          'Kombiniere alle verfügbaren Signale (Text, Struktur, Schreibprüfung, Zitate, Abbildungen, hochgeladene Projekt-Dateien, Reviewer-#2-Perspektive) und liefere bis zu 6 präzise, sofort umsetzbare Kommentare für tatsächlich relevante Bereiche. Verknüpfe Methodik, Belege, Zahlen, Struktur, Schreibstil und Material. Nenne die Fundstelle oder die konkrete Aussage und gib eine nächste Aktion an.',
          'Gib AUSSCHLIESSLICH gültiges JSON im Format {"comments":[{"category":"Stil|Methodik|Quellen|Struktur|Material|Einreichung","title":"Kurzer Titel (max 8 Wörter)","body":"Konkreter, textbezogener Hinweis (1-2 Sätze)","actionPrompt":"Konkrete Folgefrage für den Chat"}]} zurück.',
        ].join('\n'),
        prompt: `Projekt-Signale:\n${featureBrief}\n\nManuskript-Kontext:\n${(ctx?.contextText || src).slice(0, 18000)}`,
        jsonMode: true,
        timeoutMs: 45000,
        actionLabel: 'Proaktiver Manuskript-Check',
        actionType: 'proactive_assistant',
      });
      usedModel = res.model || model || '';
      const parsedJson = extractJson(res.text);
      const aiList = Array.isArray(parsedJson?.comments) ? parsedJson.comments : [];
      const aiCards = aiList.slice(0, 6).map((c, idx) => ({
        id: `ai-pro-${idx + 1}-${Date.now()}`,
        category: sanitizeModelOutputText(c?.category || 'Empfehlung') || 'Empfehlung',
        title: sanitizeModelOutputText(c?.title || 'Hinweis zum Manuskript'),
        body: sanitizeModelOutputText(c?.body || ''),
        actionPrompt: sanitizeModelOutputText(c?.actionPrompt || `Hilf mir bei diesem Punkt: ${c?.title || ''} – ${c?.body || ''}`),
        source: 'ai',
      })).filter((c) => c.title && c.body);
      if (aiCards.length) {
        return { ok: true, insights: [...aiCards, ...insights], usedAi: true, model: usedModel };
      }
    } catch (err) {
      aiError = err?.message || 'KI-Analyse nicht verfügbar.';
    }
  }

  return {
    ok: true,
    insights,
    usedAi: false,
    model: usedModel,
    aiError,
  };
}

export function extractManuscriptNotation(sourceText = '') {
  const src = String(sourceText || '');
  const mathChunks = [];
  const blockRe = /\\begin\{(equation\*?|align\*?|gather\*?|multline\*?)\}([\s\S]*?)\\end\{\1\}/g;
  const equations = [];
  let m;
  while ((m = blockRe.exec(src)) !== null) {
    const eq = String(m[2] || '').replace(/\\label\{[^}]*\}/g, '').trim();
    if (eq) {
      mathChunks.push(eq);
      if (equations.length < 8) equations.push(eq.slice(0, 260));
    }
  }
  const inlineRe = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$([^$\n]{1,180})\$/g;
  while ((m = inlineRe.exec(src)) !== null) {
    const expr = String(m[1] || m[2] || m[3] || '').trim();
    if (expr) mathChunks.push(expr);
  }

  const symbolCounts = new Map();
  const addSym = (sym) => {
    const clean = String(sym || '').trim();
    if (!clean || clean.length > 48) return;
    if (/^\\(?:begin|end|left|right|frac|sqrt|text|mathrm|mathbf|label|nonumber|quad|qquad|cdot|times|leq|geq|neq|approx|sum|int|prod|lim|partial|mathrm|operatorname)$/i.test(clean)) return;
    symbolCounts.set(clean, (symbolCounts.get(clean) || 0) + 1);
  };

  // Subscripted / accented variables e.g. \eta_{\mathrm{el}}, \dot{Q}_{\text{th}}, T_{in}, P_{\mathrm{el}}
  const varRe = /(?:\\(?:dot|ddot|bar|hat|tilde|vec|overline)\{[A-Za-z\\]+\}|\\[a-zA-Z]+|[A-Za-z])(?:_(?:\{(?:[^{}]|\{[^{}]{1,18}\}){1,28}\}|[A-Za-z0-9]))+(?:\^(?:\{(?:[^{}]|\{[^{}]{1,12}\}){1,16}\}|[A-Za-z0-9*']))?/g;
  const greekRe = /\\(?:alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega)\b/g;

  for (const chunk of mathChunks) {
    let vm;
    while ((vm = varRe.exec(chunk)) !== null) addSym(vm[0]);
    let gm;
    while ((gm = greekRe.exec(chunk)) !== null) addSym(gm[0]);
  }

  const units = new Set();
  const unitRe = /\\(?:si|SI|unit)\{([^}]{1,24})\}|\b(\d+(?:[.,]\d+)?\s*(?:kW|MW|GW|kWh|MWh|GWh|kJ|MJ|GJ|kg|mg|bar|MPa|kPa|Pa|Hz|kHz|MHz|mol|°C|K|%))\b/g;
  while ((m = unitRe.exec(src)) !== null) {
    const u = String(m[1] || m[2] || '').replace(/^\d+(?:[.,]\d+)?\s*/, '').trim();
    if (u) units.add(u);
  }

  const symbols = [...symbolCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 32)
    .map(([symbol, count]) => ({ symbol, count }));

  return {
    symbols,
    equations,
    units: [...units].slice(0, 20),
  };
}

export async function assistFormulaWithAi({
  prompt = '',
  currentLatex = '',
  sourceText = '',
  mode = 'create',
  model = '',
} = {}) {
  const cleanPrompt = String(prompt || '').trim();
  const current = String(currentLatex || '').trim();
  if (!cleanPrompt && !current) {
    throw new Error('Bitte beschreibe die gewünschte Formel oder gib eine bestehende Formel an.');
  }
  const notation = extractManuscriptNotation(sourceText);
  const symbolSummary = notation.symbols.length
    ? notation.symbols.map((s) => `${s.symbol} (${s.count}×)`).join(', ')
    : 'Noch keine Formelsymbole im Manuskript erkannt.';
  const eqSummary = notation.equations.length
    ? notation.equations.map((e, i) => `(${i + 1}) ${e}`).join('\n')
    : 'Keine bisherigen Gleichungen im Manuskript.';
  const unitSummary = notation.units.length ? notation.units.join(', ') : 'Keine spezifischen Einheiten erkannt.';

  const system = [
    'Du bist ein wissenschaftlicher Formel-Assistent für LaTeX-Manuskripte.',
    'WICHTIGSTE REGEL: Halte alle Formelzeichen, Indizes (z. B. \\mathrm{el}, \\mathrm{th}), griechischen Buchstaben, Ableitungen (\\dot{m}, \\Delta) und Einheiten STRIKT konsistent zu den bereits im Manuskript verwendeten Bezeichnungen!',
    'Gib AUSSCHLIESSLICH gültiges JSON im folgenden Schema zurück:',
    '{"candidates":[{"label":"Kurzer Titel (max 6 Wörter)","latex":"Reiner LaTeX-Mathe-Code OHNE $ oder \\begin{equation}","explanation":"Kurze Erklärung auf Deutsch (1-2 Sätze)","reusedSymbols":["verwendetes Symbol 1"]}]}',
    'Erstelle 2 bis 3 sinnvolle, sauber formatierte LaTeX-Varianten (z. B. Standardform, ausführliche Form, dimensionslose/kompakte Form).',
  ].join('\n');

  const userPrompt = [
    `Aufgabe (${mode === 'refine' ? 'Bestehende Formel verfeinern' : 'Neue Formel erstellen'}): ${cleanPrompt || 'Formel konsistent formatieren und verbessern'}`,
    current ? `Aktuelle Formel im Editor: ${current}` : '',
    `Bereits im Manuskript genutzte Symbole (VORRANGIG wiederverwenden!):\n${symbolSummary}`,
    `Einheiten im Manuskript: ${unitSummary}`,
    `Bestehende Gleichungen im Manuskript (Notationsstil übernehmen):\n${eqSummary}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const res = await runModel(model, {
    system,
    prompt: userPrompt,
    jsonMode: true,
    timeoutMs: 35000,
    actionLabel: 'Formel-Assistent',
    actionType: 'formula_assist',
  });

  const parsed = extractJson(res.text);
  const rawList = Array.isArray(parsed?.candidates) ? parsed.candidates : [];
  const candidates = rawList
    .slice(0, 4)
    .map((item, idx) => ({
      label: sanitizeModelOutputText(item?.label || `Variante ${idx + 1}`),
      latex: String(item?.latex || '')
        .replace(/^```(?:latex|tex)?\s*|```$/g, '')
        .replace(/^\$\$?|\$\$?$/g, '')
        .replace(/^\\begin\{equation\*?\}|\\end\{equation\*?\}$/g, '')
        .trim(),
      explanation: sanitizeModelOutputText(item?.explanation || ''),
      reusedSymbols: Array.isArray(item?.reusedSymbols)
        ? item.reusedSymbols.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 8)
        : [],
    }))
    .filter((c) => c.latex);

  if (!candidates.length) {
    throw new Error('Das KI-Modell konnte keine gültige Formel erzeugen. Bitte Formulierung präzisieren.');
  }

  return {
    ok: true,
    candidates,
    detectedNotation: notation,
    model: res.model || model || '',
    provider: res.provider || '',
  };
}

export async function reviseTableWithAnnotations({
  table = null,
  excerpt = '',
  comment = '',
  annotatedImage = '',
  model = '',
} = {}) {
  if (!table || !Array.isArray(table.columns) || !Array.isArray(table.rows)) {
    throw new Error('Keine gültige Ausgangstabelle zur Überarbeitung vorhanden.');
  }
  const cleanComment = String(comment || '').trim();
  const hasSketch = typeof annotatedImage === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(annotatedImage);
  if (!cleanComment && !hasSketch) {
    throw new Error('Bitte zeichne Anmerkungen in die Vorschau oder gib einen Änderungswunsch ein.');
  }

  const system = [
    'You are a scientific table editor refining a structured manuscript table based on the author’s review comments and visual sketch annotations.',
    'STRICT ACCURACY RULES:',
    '- Every number and factual value MUST remain strictly supported by the original manuscript excerpt.',
    '- Keep every row’s "evidence" as an exact supporting quote from the manuscript excerpt, and keep only valid citation keys already present in the excerpt in "references".',
    '- Apply the requested structural, wording, column-order, header, unit, or grouping changes cleanly.',
    '- Return ONLY valid JSON matching: {"caption":"...","columns":["..."],"rows":[{"cells":["..."],"evidence":"...","references":["..."]}]}',
  ].join('\n');

  const promptText = [
    `Original manuscript excerpt:\n${String(excerpt || '').slice(0, 6000)}`,
    `Current table JSON:\n${JSON.stringify(table)}`,
    cleanComment ? `Author comment / requested changes:\n${cleanComment}` : 'Apply the visual markups/annotations drawn on the attached table preview image.',
  ].join('\n\n');

  // If the user sketched on the preview AND Gemini is configured, send the annotated image multimodally!
  const geminiKey = resolveGeminiApiKey();
  if (hasSketch && geminiKey && (!model || model === 'gemini' || model === 'auto')) {
    try {
      const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(annotatedImage);
      if (match) {
        const ai = createGeminiClient(geminiKey);
        const activeModel = resolveGeminiModel();
        const response = await ai.models.generateContent({
          model: activeModel,
          contents: [
            {
              role: 'user',
              parts: [
                { text: `${system}\n\n${promptText}\n\nThe attached image shows the current table preview with colored hand-drawn annotations/circles/arrows from the author. Interpret the visual markups together with the comment.` },
                { inlineData: { mimeType: match[1], data: match[2] } },
              ],
            },
          ],
          config: { responseMimeType: 'application/json' },
        });
        const rawText = String(response?.text || '').trim();
        const parsed = extractJson(rawText);
        if (parsed && Array.isArray(parsed.columns) && Array.isArray(parsed.rows)) {
          return { ...parsed, model: activeModel, usedSketch: true };
        }
      }
    } catch {
      // Fall through cleanly to standard text model revision
    }
  }

  const res = await runModel(model, {
    system,
    prompt: hasSketch
      ? `${promptText}\n\n(Hinweis: Der Autor hat zusätzlich Stellen in der Vorschau visuell markiert — setze insbesondere den Kommentar präzise um.)`
      : promptText,
    jsonMode: true,
    timeoutMs: 35000,
    actionLabel: 'Tabelle überarbeiten',
    actionType: 'table_revise',
  });
  const parsed = extractJson(res.text);
  if (!parsed || !Array.isArray(parsed.columns) || !Array.isArray(parsed.rows)) {
    throw new Error('Die überarbeitete Tabelle konnte nicht gelesen werden. Bitte erneut versuchen.');
  }
  return { ...parsed, model: res.model || model || '', usedSketch: false };
}

export async function translateNaturalLanguageToBoolean({ text = '', model = '' } = {}) {
  const raw = String(text || '').trim();
  if (raw.length < 3) {
    throw new Error('Bitte beschreibe kurz in eigenen Worten, wonach du suchen möchtest.');
  }

  // Deterministic local fallback builder if no AI model is connected
  const buildLocalBoolean = (input) => {
    const yearMatch = /\b(?:ab|seit|from|after|since)\s*((?:19|20)\d{2})\b/i.exec(input);
    const yearFrom = yearMatch ? Number(yearMatch[1]) : null;
    const negParts = [];
    let cleaned = input.replace(/\b(?:ab|seit|from|after|since)\s*(?:19|20)\d{2}\b/gi, '');
    cleaned = cleaned.replace(/\b(?:aber\s+keine?n?|ohne|nicht|exclude|excluding|without|not)\s+([^,.;]+)/gi, (_m, exc) => {
      const term = String(exc || '').trim();
      if (term) negParts.push(term);
      return '';
    });
    const stop = new Set(['ich', 'suche', 'studien', 'paper', 'papers', 'artikel', 'arbeiten', 'über', 'zu', 'zur', 'zum', 'und', 'mit', 'für', 'der', 'die', 'das', 'von', 'im', 'in', 'ein', 'eine', 'einer', 'the', 'and', 'for', 'with', 'about', 'papers', 'studies']);
    const groups = cleaned
      .split(/[,;]+|\b(?:und|sowie|mit|and|with)\b/i)
      .map((g) => g.trim())
      .filter((g) => g.length >= 2)
      .map((g) => {
        const words = g.split(/\s+/).filter((w) => w.length > 2 && !stop.has(w.toLowerCase()));
        return words.join(' ').trim();
      })
      .filter(Boolean)
      .slice(0, 5);
    const posExpr = groups.length
      ? groups.map((g) => (g.includes(' ') ? `"${g}"` : g)).join(' AND ')
      : `"${raw.slice(0, 60)}"`;
    const negExpr = negParts
      .slice(0, 3)
      .map((n) => `NOT ${n.includes(' ') ? `"${n}"` : n}`)
      .join(' ');
    const booleanQuery = [posExpr, negExpr].filter(Boolean).join(' ').trim();
    const explanation = [
      `Diese Suche findet Publikationen, die ${groups.length ? groups.map((g) => `„${g}“` ).join(' sowie ') : `„${raw}“` } gemeinsam behandeln`,
      negParts.length ? `und schließt Arbeiten zu ${negParts.map((n) => `„${n}“` ).join(', ')} gezielt aus` : '',
      yearFrom ? `(Zeitraum ab ${yearFrom})` : '',
    ]
      .filter(Boolean)
      .join(' ') + '.';
    return {
      ok: true,
      booleanQuery,
      explanation,
      yearFrom,
      yearTo: null,
      source: 'local',
    };
  };

  try {
    const provider = await pickProvider(model, { strict: false });
    if (!provider) return buildLocalBoolean(raw);
    const system = [
      'Du bist ein wissenschaftlicher Recherche-Assistent.',
      'Übersetze eine natürlichsprachliche Literatursuche in eine präzise englische Boolean-Abfrage für wissenschaftliche Datenbanken (OpenAlex, Crossref, Scopus, IEEE, PubMed) mit Operatoren AND, OR, NOT und Anführungszeichen für Mehrwortbegriffe.',
      'Ergänze sinnvolle fachliche Synonyme in (A OR B)-Klammern, bleibe aber kompakt (max. 3–4 Hauptgruppen).',
      'Gib AUSSCHLIESSLICH gültiges JSON zurück:',
      '{"booleanQuery":"(...) AND (...) NOT (...)","explanation":"Verständliche Erklärung in 1-2 deutschen Sätzen, was genau gesucht und was ausgeschlossen wird","yearFrom":null,"yearTo":null}',
    ].join('\n');
    const res = await runModel(model || provider.name, {
      system,
      prompt: `Suchbeschreibung:\n${raw}`,
      jsonMode: true,
      timeoutMs: 25000,
      actionLabel: 'Boolean-Suchanfrage',
      actionType: 'literature_boolean',
    });
    const parsed = extractJson(res.text);
    const booleanQuery = String(parsed?.booleanQuery || '').trim();
    const explanation = sanitizeModelOutputText(parsed?.explanation || '');
    if (booleanQuery) {
      return {
        ok: true,
        booleanQuery,
        explanation:
          explanation ||
          `Sucht gezielt nach der erzeugten Boolean-Kombination: ${booleanQuery}`,
        yearFrom: Number.isFinite(Number(parsed?.yearFrom)) && Number(parsed.yearFrom) > 1900 ? Number(parsed.yearFrom) : null,
        yearTo: Number.isFinite(Number(parsed?.yearTo)) && Number(parsed.yearTo) > 1900 ? Number(parsed.yearTo) : null,
        source: 'ai',
        model: res.model || '',
      };
    }
  } catch {
    // fall back cleanly to deterministic Boolean builder
  }
  return buildLocalBoolean(raw);
}

export async function auditManuscriptAgainstVerifiedGuidelines({
  manuscriptText = '',
  verifiedText = '',
  sourceUrl = '',
  journalName = '',
  model = '',
} = {}) {
  const cleanGuide = String(verifiedText || '').trim();
  if (cleanGuide.length < 80) {
    throw new Error('Für den verifizierten KI-Abgleich fehlt der abgerufene Richtlinientext. Bitte zuerst die offizielle Website abrufen oder eine Richtliniendatei hochladen.');
  }
  const cleanMs = String(manuscriptText || '').trim();
  if (!cleanMs) throw new Error('Kein Manuskripttext zum Prüfen vorhanden.');

  const system = [
    'Du bist ein streng faktenbasierter Journal-Compliance-Prüfer.',
    'WICHTIGE REGEL: Prüfe das Manuskript AUSSCHLIESSLICH anhand des unten beigefügten, real abgerufenen Richtlinientexts. Erfinde KEINE Regeln, Wortlimits oder Anforderungen, die nicht wörtlich oder sinngemäß in diesem Richtlinientext stehen!',
    'Gib AUSSCHLIESSLICH gültiges JSON zurück:',
    '{"summary":"Kurzes Gesamtfazit (2 Sätze, Deutsch)","checks":[{"rule":"Anforderung laut abgerufener Richtlinie","quote":"Kurzes Belegzitat aus dem Richtlinientext","status":"pass|warn|fail","finding":"Konkreter Befund im Manuskript","action":"Konkrete Korrekturmaßnahme (falls nötig)"}]}',
  ].join('\n');

  const prompt = [
    `Zieljournal: ${journalName || 'Offizielles Journal'}`,
    `Verifizierte Quelle: ${sourceUrl || 'Hochgeladene Richtlinien'}`,
    `--- VERIFIZIERTER RICHTLINIENTEXT (Auszug) ---\n${cleanGuide.slice(0, 12000)}`,
    `--- AKTUELLES MANUSKRIPT (Auszug) ---\n${cleanMs.slice(0, 14000)}`,
  ].join('\n\n');

  const res = await runModel(model, {
    system,
    prompt,
    jsonMode: true,
    timeoutMs: 40000,
    actionLabel: 'Verifizierter Richtlinien-Abgleich',
    actionType: 'guideline_audit',
  });
  const parsed = extractJson(res.text);
  const checks = Array.isArray(parsed?.checks)
    ? parsed.checks.slice(0, 15).map((c) => ({
        rule: sanitizeModelOutputText(c?.rule || ''),
        quote: sanitizeModelOutputText(c?.quote || ''),
        status: ['pass', 'warn', 'fail'].includes(c?.status) ? c.status : 'warn',
        finding: sanitizeModelOutputText(c?.finding || ''),
        action: sanitizeModelOutputText(c?.action || ''),
      })).filter((c) => c.rule)
    : [];
  return {
    ok: true,
    summary: sanitizeModelOutputText(parsed?.summary || 'Abgleich gegen die verifizierten Richtlinien abgeschlossen.'),
    checks,
    sourceUrl,
    model: res.model || '',
  };
}

