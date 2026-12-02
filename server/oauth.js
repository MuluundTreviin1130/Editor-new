import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getSecret, saveSecret, getCloudInfo } from './services.js';
import { getGitHubStatus } from './integrations.js';
import { validateServiceUrl } from './security.js';
import { ROOT, projectKey } from './projects.js';

const STATE_TTL_MS = 10 * 60 * 1000;
const pendingStates = new Map();

export const OPENROUTER_MODELS = [
  { id: 'openrouter:gpt-4o-mini', apiModel: 'openai/gpt-4o-mini', label: 'GPT-4o mini (OpenRouter)' },
  { id: 'openrouter:gpt-4o', apiModel: 'openai/gpt-4o', label: 'GPT-4o (OpenRouter)' },
  { id: 'openrouter:claude', apiModel: 'anthropic/claude-3.7-sonnet', label: 'Claude 3.7 Sonnet (OpenRouter)' },
  { id: 'openrouter:gemini', apiModel: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (OpenRouter)' },
  { id: 'openrouter:llama', apiModel: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B (OpenRouter)' },
];

function pruneStates() {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (now - v.createdAt > STATE_TTL_MS) pendingStates.delete(k);
  }
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function base64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function resolvePublicAppUrl(fallbackOrigin = '') {
  const envUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https?:\/\/[^/\s]+/i.test(envUrl)) return envUrl;
  const cleanOrigin = String(fallbackOrigin || '').trim().replace(/\/+$/, '');
  if (cleanOrigin) {
    try {
      const parsed = new URL(cleanOrigin);
      const isAllowed =
        (parsed.protocol === 'https:' && parsed.hostname.endsWith('.run.app')) ||
        (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));
      if (isAllowed) return `${parsed.protocol}//${parsed.host}`;
    } catch {
      // ignore invalid origin
    }
  }
  const port = Number(process.env.APP_PORT || process.env.PORT || 3000);
  return `http://127.0.0.1:${port}`;
}

export function callbackUrlFor(provider, origin = '') {
  const base = resolvePublicAppUrl(origin);
  return `${base}/auth/callback/${encodeURIComponent(provider)}`;
}

function getOAuthClientCreds(provider) {
  if (provider === 'github') {
    return {
      clientId: String(getSecret('github_client_id') || process.env.GITHUB_CLIENT_ID || '').trim(),
      clientSecret: String(getSecret('github_client_secret') || process.env.GITHUB_CLIENT_SECRET || '').trim(),
    };
  }
  if (provider === 'todoist') {
    return {
      clientId: String(getSecret('todoist_client_id') || process.env.TODOIST_CLIENT_ID || '').trim(),
      clientSecret: String(getSecret('todoist_client_secret') || process.env.TODOIST_CLIENT_SECRET || '').trim(),
    };
  }
  if (provider === 'slack') {
    return {
      clientId: String(getSecret('slack_client_id') || process.env.SLACK_CLIENT_ID || '').trim(),
      clientSecret: String(getSecret('slack_client_secret') || process.env.SLACK_CLIENT_SECRET || '').trim(),
    };
  }
  if (provider === 'dropbox') {
    return {
      clientId: String(getSecret('dropbox_client_id') || process.env.DROPBOX_CLIENT_ID || '').trim(),
      clientSecret: String(getSecret('dropbox_client_secret') || process.env.DROPBOX_CLIENT_SECRET || '').trim(),
    };
  }
  if (provider === 'onedrive') {
    return {
      clientId: String(getSecret('onedrive_client_id') || process.env.ONEDRIVE_CLIENT_ID || '').trim(),
      clientSecret: String(getSecret('onedrive_client_secret') || process.env.ONEDRIVE_CLIENT_SECRET || '').trim(),
    };
  }
  return { clientId: '', clientSecret: '' };
}

export function buildOAuthStart(provider, { origin = '' } = {}) {
  pruneStates();
  const id = String(provider || '').toLowerCase().trim();
  const callbackUrl = callbackUrlFor(id, origin);
  const state = base64Url(crypto.randomBytes(24));

  if (id === 'openrouter') {
    const codeVerifier = base64Url(crypto.randomBytes(48));
    const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
    pendingStates.set(state, { provider: 'openrouter', codeVerifier, callbackUrl, createdAt: Date.now() });
    const fullCallback = `${callbackUrl}?state=${encodeURIComponent(state)}`;
    const params = new URLSearchParams({
      callback_url: fullCallback,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });
    return {
      ready: true,
      provider: 'openrouter',
      oauthMode: 'pkce',
      callbackUrl,
      url: `https://openrouter.ai/auth?${params.toString()}`,
    };
  }

  if (id === 'github') {
    const { clientId, clientSecret } = getOAuthClientCreds('github');
    if (!clientId || !clientSecret) {
      return {
        ready: false,
        provider: 'github',
        callbackUrl,
        setupHint:
          'Für GitHub OAuth bitte unten Client-ID & Client-Secret eintragen (oder direkt mit Personal Access Token verbinden).',
      };
    }
    pendingStates.set(state, { provider: 'github', callbackUrl, createdAt: Date.now() });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      scope: 'repo read:user',
      state,
    });
    return {
      ready: true,
      provider: 'github',
      oauthMode: 'oauth2',
      callbackUrl,
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    };
  }

  if (id === 'todoist') {
    const { clientId, clientSecret } = getOAuthClientCreds('todoist');
    if (!clientId || !clientSecret) {
      return {
        ready: false,
        provider: 'todoist',
        callbackUrl,
        setupHint:
          'Für Todoist OAuth bitte unten Client-ID & Client-Secret eintragen (oder direkt mit API-Token verbinden).',
      };
    }
    pendingStates.set(state, { provider: 'todoist', callbackUrl, createdAt: Date.now() });
    const params = new URLSearchParams({
      client_id: clientId,
      scope: 'data:read_write',
      state,
      redirect_uri: callbackUrl,
    });
    return {
      ready: true,
      provider: 'todoist',
      oauthMode: 'oauth2',
      callbackUrl,
      url: `https://todoist.com/oauth/authorize?${params.toString()}`,
    };
  }

  if (id === 'slack') {
    const { clientId, clientSecret } = getOAuthClientCreds('slack');
    if (!clientId || !clientSecret) {
      return {
        ready: false,
        provider: 'slack',
        callbackUrl,
        setupHint:
          'Für Slack OAuth bitte unten Client-ID & Client-Secret eintragen (oder direkt mit Webhook-URL verbinden).',
      };
    }
    pendingStates.set(state, { provider: 'slack', callbackUrl, createdAt: Date.now() });
    const params = new URLSearchParams({
      client_id: clientId,
      scope: 'incoming-webhook',
      redirect_uri: callbackUrl,
      state,
    });
    return {
      ready: true,
      provider: 'slack',
      oauthMode: 'oauth2',
      callbackUrl,
      url: `https://slack.com/oauth/v2/authorize?${params.toString()}`,
    };
  }

  if (id === 'dropbox') {
    const { clientId, clientSecret } = getOAuthClientCreds('dropbox');
    if (!clientId || !clientSecret) {
      return {
        ready: false,
        provider: 'dropbox',
        callbackUrl,
        setupHint: 'Für Dropbox OAuth bitte App-Key (Client-ID) & App-Secret eintragen oder direkt per Access-Token verbinden.',
      };
    }
    pendingStates.set(state, { provider: 'dropbox', callbackUrl, createdAt: Date.now() });
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      token_access_type: 'offline',
      redirect_uri: callbackUrl,
      state,
    });
    return {
      ready: true,
      provider: 'dropbox',
      oauthMode: 'oauth2',
      callbackUrl,
      url: `https://www.dropbox.com/oauth2/authorize?${params.toString()}`,
    };
  }

  if (id === 'onedrive') {
    const { clientId, clientSecret } = getOAuthClientCreds('onedrive');
    if (!clientId || !clientSecret) {
      return {
        ready: false,
        provider: 'onedrive',
        callbackUrl,
        setupHint: 'Für Microsoft OneDrive OAuth bitte Azure Client-ID & Client-Secret eintragen oder den lokalen OneDrive-Ordner verbinden.',
      };
    }
    pendingStates.set(state, { provider: 'onedrive', callbackUrl, createdAt: Date.now() });
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      scope: 'Files.ReadWrite User.Read offline_access',
      redirect_uri: callbackUrl,
      state,
    });
    return {
      ready: true,
      provider: 'onedrive',
      oauthMode: 'oauth2',
      callbackUrl,
      url: `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`,
    };
  }

  throw new Error('OAuth wird für diesen Anbieter nicht unterstützt.');
}

function popupResultHtml({ ok, provider, message }) {
  const safeMsg = escapeHtml(message);
  const payload = JSON.stringify({
    type: ok ? 'OAUTH_AUTH_SUCCESS' : 'OAUTH_AUTH_ERROR',
    provider: String(provider || ''),
    message: String(message || ''),
  }).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Verbindung</title><style>body{font:14px/1.5 "Segoe UI",system-ui,sans-serif;padding:28px;color:#142624;background:#f4f8f7;text-align:center}.card{max-width:420px;margin:24px auto;padding:22px;background:#fff;border:1px solid #cddad6;border-radius:10px;box-shadow:0 8px 24px #14312e18}h2{margin:0 0 8px;color:${ok ? '#16665b' : '#a1262c'}}p{margin:0 0 12px;color:#3d524f}</style></head><body><div class="card"><h2>${ok ? 'Verbindung erfolgreich' : 'Verbindung fehlgeschlagen'}</h2><p>${safeMsg}</p><p><small>Dieses Fenster schließt sich automatisch.</small></p></div><script>try{if(window.opener){window.opener.postMessage(${payload},'*');setTimeout(function(){window.close();},450);}}catch(e){}</script></body></html>`;
}

export async function handleOAuthCallback(provider, query = {}) {
  pruneStates();
  const id = String(provider || '').toLowerCase().trim();
  const code = String(query.code || '').trim();
  const state = String(query.state || '').trim();
  const oauthErr = String(query.error_description || query.error || '').trim();

  if (oauthErr) {
    return { status: 400, html: popupResultHtml({ ok: false, provider: id, message: `Anmeldung abgebrochen: ${oauthErr}` }) };
  }
  if (!code || !state) {
    return { status: 400, html: popupResultHtml({ ok: false, provider: id, message: 'Fehlender Autorisierungscode oder Status-Parameter.' }) };
  }

  const entry = pendingStates.get(state);
  pendingStates.delete(state);
  if (!entry || entry.provider !== id || Date.now() - entry.createdAt > STATE_TTL_MS) {
    return { status: 400, html: popupResultHtml({ ok: false, provider: id, message: 'Die Anmeldesitzung ist abgelaufen. Bitte erneut verbinden.' }) };
  }

  try {
    if (id === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/auth/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          code,
          code_verifier: entry.codeVerifier,
          code_challenge_method: 'S256',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.key) {
        throw new Error(data?.error?.message || data?.message || `OpenRouter-Tokenaustausch fehlgeschlagen (HTTP ${res.status}).`);
      }
      saveSecret('openrouter', data.key);
      return {
        status: 200,
        html: popupResultHtml({
          ok: true,
          provider: 'openrouter',
          message: 'OpenRouter wurde verbunden – GPT-4o, Claude, Gemini & Llama stehen jetzt im Editor bereit.',
        }),
      };
    }

    if (id === 'github') {
      const { clientId, clientSecret } = getOAuthClientCreds('github');
      const res = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: entry.callbackUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.access_token) {
        throw new Error(data?.error_description || data?.error || 'GitHub-Tokenaustausch fehlgeschlagen.');
      }
      saveSecret('github', data.access_token);
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'github', message: 'GitHub wurde erfolgreich verbunden.' }),
      };
    }

    if (id === 'todoist') {
      const { clientId, clientSecret } = getOAuthClientCreds('todoist');
      const res = await fetch('https://todoist.com/oauth/access_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: entry.callbackUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.access_token) {
        throw new Error(data?.error || 'Todoist-Tokenaustausch fehlgeschlagen.');
      }
      saveSecret('todoist', data.access_token);
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'todoist', message: 'Todoist wurde erfolgreich verbunden.' }),
      };
    }

    if (id === 'slack') {
      const { clientId, clientSecret } = getOAuthClientCreds('slack');
      const body = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: entry.callbackUrl,
      });
      const res = await fetch('https://slack.com/api/oauth.v2.access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
      });
      const data = await res.json().catch(() => ({}));
      const webhookUrl = data?.incoming_webhook?.url || '';
      if (!res.ok || !data?.ok || !webhookUrl) {
        throw new Error(data?.error || 'Slack-Webhook konnte über OAuth nicht abgerufen werden.');
      }
      saveSecret('slack', webhookUrl);
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'slack', message: 'Slack-Kanal wurde erfolgreich verbunden.' }),
      };
    }

    if (id === 'dropbox') {
      const { clientId, clientSecret } = getOAuthClientCreds('dropbox');
      const body = new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: entry.callbackUrl,
      });
      const res = await fetch('https://api.dropboxapi.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.access_token) {
        throw new Error(data?.error_description || data?.error || 'Dropbox-Tokenaustausch fehlgeschlagen.');
      }
      saveSecret('dropbox', data.access_token);
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'dropbox', message: 'Dropbox wurde erfolgreich verbunden.' }),
      };
    }

    if (id === 'onedrive') {
      const { clientId, clientSecret } = getOAuthClientCreds('onedrive');
      const body = new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: entry.callbackUrl,
        scope: 'Files.ReadWrite User.Read offline_access',
      });
      const res = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.access_token) {
        throw new Error(data?.error_description || data?.error || 'OneDrive-Tokenaustausch fehlgeschlagen.');
      }
      saveSecret('onedrive', data.access_token);
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'onedrive', message: 'Microsoft OneDrive wurde erfolgreich verbunden.' }),
      };
    }

    throw new Error('Unbekannter OAuth-Anbieter.');
  } catch (err) {
    return {
      status: 500,
      html: popupResultHtml({ ok: false, provider: id, message: err?.message || 'OAuth-Anmeldung fehlgeschlagen.' }),
    };
  }
}

export async function testProviderConnection(provider) {
  const id = String(provider || '').toLowerCase().trim();
  const started = Date.now();
  const timedFetch = async (url, options = {}, timeoutMs = 8000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    if (id === 'openrouter') {
      const key = getSecret('openrouter');
      if (!key) return { ok: false, message: 'OpenRouter ist noch nicht verbunden.' };
      const res = await timedFetch('https://openrouter.ai/api/v1/auth/key', {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      });
      if (!res.ok) return { ok: false, message: `OpenRouter meldet HTTP ${res.status} – Schlüssel bitte prüfen.` };
      const data = await res.json().catch(() => ({}));
      const label = data?.data?.label ? ` (${data.data.label})` : '';
      return { ok: true, latencyMs: Date.now() - started, message: `OpenRouter aktiv${label} · alle Modelle bereit.` };
    }

    if (id === 'gemini') {
      const key = String(process.env.GEMINI_API_KEY || getSecret('gemini') || '').trim();
      if (!key) return { ok: false, message: 'Kein Gemini-Schlüssel konfiguriert (Settings > Secrets oder API-Schlüssel).' };
      const res = await timedFetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(key)}`);
      if (!res.ok) return { ok: false, message: `Gemini meldet HTTP ${res.status} – bitte Schlüssel prüfen.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'Google Gemini antwortet einwandfrei.' };
    }

    if (id === 'openai') {
      const key = getSecret('openai');
      if (!key) return { ok: false, message: 'Kein OpenAI-API-Schlüssel hinterlegt.' };
      const res = await timedFetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!res.ok) return { ok: false, message: `OpenAI meldet HTTP ${res.status} – bitte Schlüssel prüfen.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'OpenAI API verbunden und aktiv.' };
    }

    if (id === 'claude' || id === 'anthropic') {
      const key = getSecret('anthropic');
      if (!key) return { ok: false, message: 'Kein Anthropic-API-Schlüssel hinterlegt.' };
      const res = await timedFetch('https://api.anthropic.com/v1/models', {
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      });
      if (!res.ok) return { ok: false, message: `Anthropic meldet HTTP ${res.status} – bitte Schlüssel prüfen.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'Claude (Anthropic) verbunden und aktiv.' };
    }

    if (id === 'groq') {
      const key = getSecret('groq');
      if (!key) return { ok: false, message: 'Kein Groq-API-Schlüssel hinterlegt.' };
      const res = await timedFetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!res.ok) return { ok: false, message: `Groq meldet HTTP ${res.status}.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'Groq API aktiv.' };
    }

    if (id === 'grok' || id === 'xai') {
      const key = getSecret('xai');
      if (!key) return { ok: false, message: 'Kein xAI-API-Schlüssel hinterlegt.' };
      const res = await timedFetch('https://api.x.ai/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!res.ok) return { ok: false, message: `xAI meldet HTTP ${res.status}.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'Grok (xAI) aktiv.' };
    }

    if (id === 'perplexity') {
      const key = getSecret('perplexity');
      if (!key) return { ok: false, message: 'Kein Perplexity-API-Schlüssel hinterlegt.' };
      return { ok: true, latencyMs: Date.now() - started, message: 'Perplexity-Schlüssel ist gespeichert.' };
    }

    if (id === 'ollama') {
      const host = validateServiceUrl(getSecret('ollama_host') || 'http://127.0.0.1:11434', { allowLoopback: true });
      const res = await timedFetch(`${host}/api/tags`, {}, 2500);
      if (!res.ok) return { ok: false, message: `Ollama unter ${host} nicht erreichbar.` };
      const data = await res.json().catch(() => ({}));
      const count = Array.isArray(data.models) ? data.models.length : 0;
      return { ok: true, latencyMs: Date.now() - started, message: `Ollama erreichbar (${count} lokale Modelle erkannt).` };
    }

    if (id === 'custom') {
      const base = getSecret('llm_base_url');
      if (!base) return { ok: false, message: 'Keine Basis-URL für eigenen Server gespeichert.' };
      const safe = validateServiceUrl(base, { allowLoopback: true });
      const key = getSecret('llm_api_key');
      const res = await timedFetch(`${safe.replace(/\/+$/, '')}/models`, {
        headers: key ? { Authorization: `Bearer ${key}` } : {},
      });
      if (!res.ok) return { ok: false, message: `Eigener Server meldet HTTP ${res.status}.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'Eigener OpenAI-Server erreichbar.' };
    }

    if (id === 'github') {
      const st = await getGitHubStatus();
      return st.connected
        ? { ok: true, latencyMs: Date.now() - started, message: st.message }
        : { ok: false, message: st.message || 'GitHub ist nicht verbunden.' };
    }

    if (id === 'todoist') {
      const tok = getSecret('todoist');
      if (!tok) return { ok: false, message: 'Todoist ist nicht verbunden.' };
      const res = await timedFetch('https://api.todoist.com/rest/v2/projects', {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (!res.ok) return { ok: false, message: `Todoist meldet HTTP ${res.status}.` };
      const projs = await res.json().catch(() => []);
      return { ok: true, latencyMs: Date.now() - started, message: `Todoist aktiv (${Array.isArray(projs) ? projs.length : 0} Projekte).` };
    }

    if (id === 'zotero') {
      const uid = getSecret('zotero_user');
      const key = getSecret('zotero_key');
      if (!uid || !key) return { ok: false, message: 'Zotero User-ID und API-Schlüssel fehlen.' };
      const res = await timedFetch(`https://api.zotero.org/users/${encodeURIComponent(uid)}/items?limit=1`, {
        headers: { 'Zotero-API-Key': key, 'Zotero-API-Version': '3' },
      });
      if (!res.ok) return { ok: false, message: `Zotero meldet HTTP ${res.status}.` };
      return { ok: true, latencyMs: Date.now() - started, message: `Zotero-Bibliothek (ID ${uid}) aktiv.` };
    }

    if (id === 'slack') {
      const hook = getSecret('slack');
      if (!hook) return { ok: false, message: 'Kein Slack-Webhook verbunden.' };
      validateServiceUrl(hook, { slackOnly: true, allowLoopback: false });
      return { ok: true, latencyMs: Date.now() - started, message: 'Slack-Webhook ist gültig und bereit.' };
    }

    if (id === 'dropbox') {
      const tok = getSecret('dropbox');
      if (!tok) return { ok: false, message: 'Dropbox ist nicht verbunden.' };
      const res = await timedFetch('https://api.dropboxapi.com/2/users/get_current_account', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (!res.ok) return { ok: false, message: `Dropbox meldet HTTP ${res.status} – Token bitte prüfen.` };
      const data = await res.json().catch(() => ({}));
      const who = data?.email || data?.name?.display_name || '';
      return { ok: true, latencyMs: Date.now() - started, message: `Dropbox verbunden${who ? ` (${who})` : ''}.` };
    }

    if (id === 'onedrive') {
      const tok = getSecret('onedrive');
      if (!tok) return { ok: false, message: 'Microsoft OneDrive ist nicht verbunden.' };
      const res = await timedFetch('https://graph.microsoft.com/v1.0/me', {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (!res.ok) return { ok: false, message: `OneDrive meldet HTTP ${res.status} – Token bitte prüfen.` };
      const data = await res.json().catch(() => ({}));
      const who = data?.userPrincipalName || data?.displayName || '';
      return { ok: true, latencyMs: Date.now() - started, message: `OneDrive verbunden${who ? ` (${who})` : ''}.` };
    }

    if (id === 'nextcloud') {
      const url = getSecret('nextcloud_url');
      const user = getSecret('nextcloud_user');
      const pass = getSecret('nextcloud_password');
      if (!url || !user || !pass) return { ok: false, message: 'Bitte WebDAV-URL, Benutzername und App-Passwort angeben.' };
      const safe = validateServiceUrl(url, { httpsOnly: true, allowLoopback: true });
      const auth = Buffer.from(`${user}:${pass}`).toString('base64');
      const res = await timedFetch(safe, {
        method: 'PROPFIND',
        headers: { Authorization: `Basic ${auth}`, Depth: '0' },
      });
      if (res.status !== 207 && !res.ok) {
        return { ok: false, message: `Nextcloud / WebDAV meldet HTTP ${res.status} – Zugangsdaten prüfen.` };
      }
      return { ok: true, latencyMs: Date.now() - started, message: `Nextcloud / WebDAV erreichbar (${user}).` };
    }

    return { ok: false, message: 'Unbekannter Dienst.' };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: err?.name === 'AbortError' ? 'Zeitüberschreitung beim Verbindungstest.' : err?.message || 'Verbindungstest fehlgeschlagen.',
    };
  }
}

export async function buildConnectionsSummary(sourcePath, caps, origin = '') {
  const gh = await getGitHubStatus(sourcePath);
  const providers = caps?.providers || {};
  const gdriveConfigured = fs.existsSync(path.join(ROOT, 'firebase-applet-config.json'));
  const cloudInfo = sourcePath ? getCloudInfo(projectKey(sourcePath)) : { target: null };
  const nextcloudConnected = Boolean(getSecret('nextcloud_url') && getSecret('nextcloud_user') && getSecret('nextcloud_password'));
  const dropboxConnected = Boolean(getSecret('dropbox'));
  const onedriveConnected = Boolean(getSecret('onedrive'));
  const folderConnected = Boolean(cloudInfo?.target?.folder);

  return {
    appUrl: resolvePublicAppUrl(origin),
    ai: {
      openrouter: {
        connected: Boolean(providers.openrouter),
        oauthReady: true,
        callbackUrl: callbackUrlFor('openrouter', origin),
        customModel: getSecret('openrouter_model') || '',
      },
      gemini: {
        connected: Boolean(providers.gemini),
        envManaged: Boolean(process.env.GEMINI_API_KEY),
      },
      openai: { connected: Boolean(providers.openai) },
      claude: { connected: Boolean(providers.anthropic) },
      ollama: {
        connected: Boolean(providers.ollama),
        host: caps?.ollamaHost || 'http://127.0.0.1:11434',
        model: caps?.ollamaModel || caps?.ollamaConfiguredModel || '',
        models: caps?.ollamaModels || [],
      },
      perplexity: { connected: Boolean(providers.perplexity) },
      groq: { connected: Boolean(providers.groq) },
      grok: { connected: Boolean(providers.xai) },
      custom: {
        connected: Boolean(providers.custom),
        baseUrl: getSecret('llm_base_url') || '',
        model: getSecret('llm_model') || '',
      },
    },
    apps: {
      github: {
        connected: Boolean(gh.connected),
        account: gh.account || '',
        repository: gh.repository || '',
        oauthReady: Boolean(getOAuthClientCreds('github').clientId && getOAuthClientCreds('github').clientSecret),
        callbackUrl: callbackUrlFor('github', origin),
      },
      todoist: {
        connected: Boolean(getSecret('todoist')),
        oauthReady: Boolean(getOAuthClientCreds('todoist').clientId && getOAuthClientCreds('todoist').clientSecret),
        callbackUrl: callbackUrlFor('todoist', origin),
      },
      slack: {
        connected: Boolean(getSecret('slack')),
        oauthReady: Boolean(getOAuthClientCreds('slack').clientId && getOAuthClientCreds('slack').clientSecret),
        callbackUrl: callbackUrlFor('slack', origin),
      },
      zotero: {
        connected: Boolean(getSecret('zotero_user') && getSecret('zotero_key')),
        userId: getSecret('zotero_user') || '',
      },
      openalex: { connected: Boolean(getSecret('openalex')) },
      scopus: { connected: Boolean(getSecret('scopus')) },
    },
    cloud: {
      gdrive: {
        configured: gdriveConfigured,
      },
      onedrive: {
        connected: onedriveConnected,
        oauthReady: Boolean(getOAuthClientCreds('onedrive').clientId && getOAuthClientCreds('onedrive').clientSecret),
        callbackUrl: callbackUrlFor('onedrive', origin),
      },
      dropbox: {
        connected: dropboxConnected,
        oauthReady: Boolean(getOAuthClientCreds('dropbox').clientId && getOAuthClientCreds('dropbox').clientSecret),
        callbackUrl: callbackUrlFor('dropbox', origin),
      },
      nextcloud: {
        connected: nextcloudConnected,
        url: getSecret('nextcloud_url') || '',
        user: getSecret('nextcloud_user') || '',
      },
      folder: {
        connected: folderConnected,
        path: cloudInfo?.target?.folder || '',
        auto: Boolean(cloudInfo?.target?.auto),
      },
    },
    connectedAiCount: [
      providers.openrouter,
      providers.gemini,
      providers.openai,
      providers.anthropic,
      providers.ollama,
      providers.perplexity,
      providers.groq,
      providers.xai,
      providers.custom,
    ].filter(Boolean).length,
    connectedAppsCount: [
      gh.connected,
      Boolean(getSecret('todoist')),
      Boolean(getSecret('slack')),
      Boolean(getSecret('zotero_user') && getSecret('zotero_key')),
    ].filter(Boolean).length,
    connectedCloudCount: [onedriveConnected, dropboxConnected, nextcloudConnected, folderConnected].filter(Boolean).length,
  };
}
