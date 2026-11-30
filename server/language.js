import { execFile, execFileSync } from 'node:child_process';
import { getSecret } from './services.js';
import { validateServiceUrl } from './security.js';
import { buildLocalStyleVariants } from '../manuscript_style_rules.mjs';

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
    ollama: ollamaReady,
    codex: codexReady,
    custom: customEndpointConfigured(),
    gemini: Boolean(getSecret('gemini')),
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

  const models = [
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
      id: 'gemini',
      label: 'Gemini 2.5 Flash',
      ready: providers.gemini,
      needs_key: true,
      note: 'Google Gemini API (optional, eigener API-Schlüssel).',
    },
    {
      id: 'openai',
      label: 'OpenAI',
      ready: providers.openai,
      needs_key: true,
      note: 'OpenAI Chat API.',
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
    custom: providers.custom,
    perplexity: providers.perplexity,
    slack: Boolean(getSecret('slack')),
    webhook: Boolean(getSecret('webhook')),
    libretranslate: Boolean(libreTranslateUrl()),
    freeTranslator: true,
    providers,
    models,
    tasks: AUTHORING_TASKS,
    translations: ['de', 'en', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'cs', 'sv', 'uk', 'zh', 'ja'],
  };
}

async function callOpenAiCompatible({ url, apiKey, model, system, prompt, jsonMode = false }) {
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
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error?.message || `KI-Anfrage fehlgeschlagen (HTTP ${res.status}).`);
  }
  return {
    text: data.choices?.[0]?.message?.content || '',
    citations: Array.isArray(data.citations) ? data.citations : [],
  };
}

async function callOllama({ host, model, system, prompt, jsonMode = false }) {
  const safeHost = validateServiceUrl(host, { allowLoopback: true });
  const res = await fetch(`${safeHost}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      ...(jsonMode ? { format: 'json' } : {}),
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: prompt },
      ],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Ollama-Anfrage fehlgeschlagen (HTTP ${res.status}).`);
  }
  return { text: data.message?.content || '', citations: [] };
}

async function callAnthropic({ apiKey, model, system, prompt }) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      ...(system ? { system } : {}),
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error?.message || `Anthropic-Anfrage fehlgeschlagen (HTTP ${res.status}).`);
  }
  return { text: data.content?.map((c) => c.text || '').join('') || '', citations: [] };
}

async function callGeminiNative({ apiKey, model = 'gemini-2.5-flash', system, prompt, jsonMode = false }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const runRequest = async (withThinkingZero) => {
    const generationConfig = {
      temperature: 0.2,
      ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
      ...(withThinkingZero ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    };
    const body = {
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig,
    };
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  };

  let { res, data } = await runRequest(true);
  if (!res.ok && res.status === 400 && /thinking/i.test(data?.error?.message || '')) {
    ({ res, data } = await runRequest(false));
  }
  if (!res.ok) {
    throw new Error(data.error?.message || `Gemini-Anfrage fehlgeschlagen (HTTP ${res.status}).`);
  }
  const parts = data.candidates?.[0]?.content?.parts || [];
  const text = parts
    .filter((p) => p && !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');
  return { text, citations: [] };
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
  const p = String(preferred || '').toLowerCase();
  if (p === 'claude') return 'anthropic';
  if (p === 'grok') return 'xai';
  return p;
}

async function pickProvider(preferred) {
  const pref = normalizeModelId(preferred);
  const ollamaInfo = await probeOllamaModel();
  const codexReady = detectCodexCli();
  const order = [
    ...(pref ? [pref] : []),
    'ollama',
    ...(codexReady ? ['codex'] : []),
    'custom',
    'gemini',
    'openai',
    'anthropic',
    'groq',
    'xai',
    'perplexity',
  ];
  for (const name of order) {
    if (name === 'ollama' && ollamaInfo.ready) {
      return { name: 'ollama', key: '', model: ollamaInfo.model };
    }
    if (name === 'codex' && codexReady) {
      return { name: 'codex', key: '' };
    }
    if (name === 'custom' && customEndpointConfigured()) {
      return { name: 'custom', key: getSecret('llm_api_key') };
    }
    const key = getSecret(name);
    if (key) return { name, key };
  }
  return null;
}

async function runModel(preferred, { system, prompt, jsonMode = false }) {
  const picked = await pickProvider(preferred);
  if (!picked) {
    throw new Error(
      'Kein lokales (Ollama/Codex) oder API-basiertes Sprachmodell konfiguriert. Wähle im KI-Reiter ein Modell oder hinterlege einen lokalen Endpunkt.'
    );
  }
  const { name, key } = picked;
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
      model: process.env.MANUSCRIPT_GEMINI_MODEL || 'gemini-2.5-flash',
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

export async function generateAuthoring({ feature = 'chat', text = '', model = '' }) {
  const cleanText = String(text || '').trim();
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
    const res = await runModel(model, {
      system: 'You are an expert academic copy-editor. Return ONLY the single revised LaTeX sentence or paragraph without markdown fences or explanations. Preserve all LaTeX commands, numbers, units, and citation keys verbatim.',
      prompt: cleanText,
      jsonMode: false,
    });
    return { suggestion: res.text.trim() };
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
