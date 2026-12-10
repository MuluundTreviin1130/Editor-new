import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getSecret, saveSecret, getCloudInfo } from './services.js';
import { getGitHubStatus } from './integrations.js';
import { testTurnitinConnection, isTurnitinConfigured } from './plagiarism.js';
import { allowsInsecureLocalAccess, validateServiceUrl } from './security.js';
import { ROOT, projectKey } from './projects.js';

const STATE_TTL_MS = 10 * 60 * 1000;
const pendingStates = new Map();

export const OPENROUTER_MODELS = [
  { id: 'openrouter:free', apiModel: 'openrouter/free', label: 'OpenRouter Free (Auto · kostenlos)' },
  { id: 'openrouter:llama-free', apiModel: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B Free (OpenRouter)' },
  { id: 'openrouter:gemma-free', apiModel: 'google/gemma-3-27b-it:free', label: 'Gemma 3 27B Free (OpenRouter)' },
  { id: 'openrouter:auto', apiModel: 'openrouter/auto', label: 'Auto-Router (OpenRouter)' },
  { id: 'openrouter:gpt-6.2-astra', apiModel: 'openai/gpt-6.2-astra', label: 'GPT-6.2 Astra (OpenRouter)' },
  { id: 'openrouter:gpt-6.2-sol', apiModel: 'openai/gpt-6.2-sol', label: 'GPT-6.2 Sol (OpenRouter)' },
  { id: 'openrouter:gpt-6.1-terra', apiModel: 'openai/gpt-6.1-terra', label: 'GPT-6.1 Terra (OpenRouter)' },
  { id: 'openrouter:gpt-5.4', apiModel: 'openai/gpt-5.4', label: 'GPT-5.4 (OpenRouter)' },
  { id: 'openrouter:gpt-5.4-mini', apiModel: 'openai/gpt-5.4-mini', label: 'GPT-5.4 mini (OpenRouter)' },
  { id: 'openrouter:gpt-5', apiModel: 'openai/gpt-5', label: 'GPT-5 (OpenRouter)' },
  { id: 'openrouter:o4-mini', apiModel: 'openai/o4-mini', label: 'o4-mini (OpenRouter)' },
  { id: 'openrouter:claude', apiModel: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5 (OpenRouter)' },
  { id: 'openrouter:gemini-pro', apiModel: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro (OpenRouter)' },
  { id: 'openrouter:gemini', apiModel: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (OpenRouter)' },
  { id: 'openrouter:mistral', apiModel: 'mistralai/mistral-large-2411', label: 'Mistral Large (OpenRouter)' },
  { id: 'openrouter:deepseek', apiModel: 'deepseek/deepseek-chat', label: 'DeepSeek V3 (OpenRouter)' },
  { id: 'openrouter:qwen', apiModel: 'qwen/qwen-2.5-72b-instruct', label: 'Qwen 2.5 72B (OpenRouter)' },
  { id: 'openrouter:grok', apiModel: 'x-ai/grok-2-1212', label: 'Grok 2 (OpenRouter)' },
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

const OAUTH_PROVIDERS = new Set(['openrouter', 'github', 'todoist', 'slack', 'dropbox', 'onedrive', 'notion', 'mendeley', 'orcid', 'zenodo']);

function isAllowedOAuthOrigin(parsed) {
  if (!parsed || !parsed.hostname) return false;
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1')) return true;
  if (parsed.protocol !== 'https:') return false;
  if (host.endsWith('.run.app')) return true;
  if (host.endsWith('.cursor.app') || host.endsWith('.cursor.sh')) return true;
  if (host.endsWith('.grok.computer') || host.endsWith('.any.dev')) return true;
  return false;
}

function originFromUrl(raw) {
  try {
    const parsed = new URL(String(raw || '').trim());
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '';
  }
}

export function resolvePublicAppUrl(fallbackOrigin = '') {
  const envUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https?:\/\/[^/\s]+/i.test(envUrl)) return envUrl;
  const cleanOrigin = String(fallbackOrigin || '').trim().replace(/\/+$/, '');
  if (cleanOrigin) {
    try {
      const parsed = new URL(cleanOrigin);
      if (isAllowedOAuthOrigin(parsed)) return `${parsed.protocol}//${parsed.host}`;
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
  if (provider === 'notion') {
    return {
      clientId: String(getSecret('notion_client_id') || process.env.NOTION_CLIENT_ID || '').trim(),
      clientSecret: String(getSecret('notion_client_secret') || process.env.NOTION_CLIENT_SECRET || '').trim(),
    };
  }
  if (provider === 'mendeley') {
    return {
      clientId: String(getSecret('mendeley_client_id') || process.env.MENDELEY_CLIENT_ID || '').trim(),
      clientSecret: String(getSecret('mendeley_client_secret') || process.env.MENDELEY_CLIENT_SECRET || '').trim(),
    };
  }
  if (provider === 'orcid') {
    return {
      clientId: String(getSecret('orcid_client_id') || process.env.ORCID_CLIENT_ID || '').trim(),
      clientSecret: String(getSecret('orcid_client_secret') || process.env.ORCID_CLIENT_SECRET || '').trim(),
    };
  }
  if (provider === 'zenodo') {
    return {
      clientId: String(getSecret('zenodo_client_id') || process.env.ZENODO_CLIENT_ID || '').trim(),
      clientSecret: String(getSecret('zenodo_client_secret') || process.env.ZENODO_CLIENT_SECRET || '').trim(),
    };
  }
  return { clientId: '', clientSecret: '' };
}

export function buildOAuthStart(provider, { origin = '' } = {}) {
  pruneStates();
  const id = String(provider || '').toLowerCase().trim();
  if (!OAUTH_PROVIDERS.has(id)) {
    throw new Error('OAuth wird für diesen Anbieter nicht unterstützt.');
  }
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
      state,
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
      state,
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
      state,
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
      state,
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
      state,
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
      state,
      callbackUrl,
      url: `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`,
    };
  }

  if (id === 'notion') {
    const { clientId, clientSecret } = getOAuthClientCreds('notion');
    if (!clientId || !clientSecret) {
      return {
        ready: false,
        provider: 'notion',
        callbackUrl,
        setupHint: 'Für Notion OAuth bitte Client-ID & Client-Secret eintragen oder direkt ein Notion Internal Integration Token verwenden.',
      };
    }
    pendingStates.set(state, { provider: 'notion', callbackUrl, createdAt: Date.now() });
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      owner: 'user',
      redirect_uri: callbackUrl,
      state,
    });
    return {
      ready: true,
      provider: 'notion',
      oauthMode: 'oauth2',
      state,
      callbackUrl,
      url: `https://api.notion.com/v1/oauth/authorize?${params.toString()}`,
    };
  }

  if (id === 'mendeley') {
    const { clientId, clientSecret } = getOAuthClientCreds('mendeley');
    if (!clientId || !clientSecret) {
      return {
        ready: false,
        provider: 'mendeley',
        callbackUrl,
        setupHint: 'Für Mendeley OAuth bitte Elsevier/Mendeley Client-ID & Client-Secret eintragen oder direkt ein Access-Token bzw. .bib/.ris nutzen.',
      };
    }
    pendingStates.set(state, { provider: 'mendeley', callbackUrl, createdAt: Date.now() });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'all',
      state,
    });
    return {
      ready: true,
      provider: 'mendeley',
      oauthMode: 'oauth2',
      state,
      callbackUrl,
      url: `https://api.mendeley.com/oauth/authorize?${params.toString()}`,
    };
  }

  if (id === 'orcid') {
    const { clientId, clientSecret } = getOAuthClientCreds('orcid');
    if (!clientId || !clientSecret) {
      return {
        ready: false,
        provider: 'orcid',
        callbackUrl,
        setupHint: 'Für ORCID OAuth bitte ORCID Client-ID & Client-Secret eintragen (orcid.org/developer-tools).',
      };
    }
    pendingStates.set(state, { provider: 'orcid', callbackUrl, createdAt: Date.now() });
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      scope: '/authenticate',
      redirect_uri: callbackUrl,
      state,
    });
    return {
      ready: true,
      provider: 'orcid',
      oauthMode: 'oauth2',
      state,
      callbackUrl,
      url: `https://orcid.org/oauth/authorize?${params.toString()}`,
    };
  }

  if (id === 'zenodo') {
    const { clientId, clientSecret } = getOAuthClientCreds('zenodo');
    if (!clientId || !clientSecret) {
      return {
        ready: false,
        provider: 'zenodo',
        callbackUrl,
        setupHint: 'Für Zenodo OAuth bitte Zenodo Client-ID & Client-Secret eintragen oder direkt per Personal Access Token verbinden.',
      };
    }
    pendingStates.set(state, { provider: 'zenodo', callbackUrl, createdAt: Date.now() });
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      scope: 'deposit:write deposit:actions',
      redirect_uri: callbackUrl,
      state,
    });
    return {
      ready: true,
      provider: 'zenodo',
      oauthMode: 'oauth2',
      state,
      callbackUrl,
      url: `https://zenodo.org/oauth/authorize?${params.toString()}`,
    };
  }

  throw new Error('OAuth wird für diesen Anbieter nicht unterstützt.');
}

function popupResultHtml({ ok, provider, message, targetOrigin = '' }) {
  const safeMsg = escapeHtml(message);
  const payload = JSON.stringify({
    type: ok ? 'OAUTH_AUTH_SUCCESS' : 'OAUTH_AUTH_ERROR',
    provider: String(provider || ''),
    message: String(message || ''),
  }).replace(/</g, '\\u003c');
  const safeOrigin = originFromUrl(targetOrigin);
  const postTarget = JSON.stringify(safeOrigin || 'null');
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Verbindung</title><style>body{font:14px/1.5 "Segoe UI",system-ui,sans-serif;padding:28px;color:#142624;background:#f4f8f7;text-align:center}.card{max-width:420px;margin:24px auto;padding:22px;background:#fff;border:1px solid #cddad6;border-radius:10px;box-shadow:0 8px 24px #14312e18}h2{margin:0 0 8px;color:${ok ? '#16665b' : '#a1262c'}}p{margin:0 0 12px;color:#3d524f}</style></head><body><div class="card"><h2>${ok ? 'Verbindung erfolgreich' : 'Verbindung fehlgeschlagen'}</h2><p>${safeMsg}</p><p><small>Dieses Fenster schließt sich automatisch.</small></p></div><script>try{if(window.opener){var t=${postTarget};if(t&&t!=='null'){window.opener.postMessage(${payload},t);}setTimeout(function(){window.close();},450);}}catch(e){}</script></body></html>`;
}

export async function handleOAuthCallback(provider, query = {}) {
  pruneStates();
  const id = String(provider || '').toLowerCase().trim();
  const code = String(query.code || '').trim();
  const state = String(query.state || '').trim();
  const oauthErr = String(query.error_description || query.error || '').trim();
  if (!OAUTH_PROVIDERS.has(id)) {
    return { status: 400, html: popupResultHtml({ ok: false, provider: id, message: 'Unbekannter OAuth-Anbieter.', targetOrigin: '' }) };
  }

  if (oauthErr) {
    return { status: 400, html: popupResultHtml({ ok: false, provider: id, message: `Anmeldung abgebrochen: ${oauthErr}`, targetOrigin: '' }) };
  }
  if (!code || !state) {
    return { status: 400, html: popupResultHtml({ ok: false, provider: id, message: 'Fehlender Autorisierungscode oder Status-Parameter.', targetOrigin: '' }) };
  }

  const entry = pendingStates.get(state);
  pendingStates.delete(state);
  if (!entry || entry.provider !== id || Date.now() - entry.createdAt > STATE_TTL_MS) {
    return { status: 400, html: popupResultHtml({ ok: false, provider: id, message: 'Die Anmeldesitzung ist abgelaufen. Bitte erneut verbinden.', targetOrigin: '' }) };
  }
  const targetOrigin = originFromUrl(entry.callbackUrl);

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
          targetOrigin,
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
      try {
        const { recordGitHubOAuthConnected } = await import('./integrations.js');
        await recordGitHubOAuthConnected(data.access_token);
      } catch {
        // non-blocking metadata hydration
      }
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'github', message: 'GitHub wurde erfolgreich verbunden.' , targetOrigin }),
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
        html: popupResultHtml({ ok: true, provider: 'todoist', message: 'Todoist wurde erfolgreich verbunden.' , targetOrigin }),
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
        html: popupResultHtml({ ok: true, provider: 'slack', message: 'Slack-Kanal wurde erfolgreich verbunden.' , targetOrigin }),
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
      if (data.refresh_token) saveSecret('dropbox_refresh_token', data.refresh_token);
      if (data.expires_in) {
        saveSecret('dropbox_expires_at', String(Date.now() + Number(data.expires_in) * 1000));
      }
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'dropbox', message: 'Dropbox wurde erfolgreich verbunden.' , targetOrigin }),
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
      if (data.refresh_token) saveSecret('onedrive_refresh_token', data.refresh_token);
      if (data.expires_in) {
        saveSecret('onedrive_expires_at', String(Date.now() + Number(data.expires_in) * 1000));
      }
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'onedrive', message: 'Microsoft OneDrive wurde erfolgreich verbunden.' , targetOrigin }),
      };
    }

    if (id === 'notion') {
      const { clientId, clientSecret } = getOAuthClientCreds('notion');
      const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      const res = await fetch('https://api.notion.com/v1/oauth/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code,
          redirect_uri: entry.callbackUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.access_token) {
        throw new Error(data?.error_description || data?.error || 'Notion-Tokenaustausch fehlgeschlagen.');
      }
      saveSecret('notion', data.access_token);
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'notion', message: `Notion wurde verbunden${data.workspace_name ? ` (${data.workspace_name})` : ''}.`, targetOrigin }),
      };
    }

    if (id === 'mendeley') {
      const { clientId, clientSecret } = getOAuthClientCreds('mendeley');
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: entry.callbackUrl,
        client_id: clientId,
        client_secret: clientSecret,
      });
      const res = await fetch('https://api.mendeley.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.access_token) {
        throw new Error(data?.error_description || data?.error || 'Mendeley-Tokenaustausch fehlgeschlagen.');
      }
      saveSecret('mendeley_token', data.access_token);
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'mendeley', message: 'Mendeley wurde erfolgreich über OAuth verbunden.', targetOrigin }),
      };
    }

    if (id === 'orcid') {
      const { clientId, clientSecret } = getOAuthClientCreds('orcid');
      const body = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: entry.callbackUrl,
      });
      const res = await fetch('https://orcid.org/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.access_token) {
        throw new Error(data?.error_description || data?.error || 'ORCID-Tokenaustausch fehlgeschlagen.');
      }
      saveSecret('orcid', data.access_token);
      if (data.orcid) saveSecret('orcid_id', String(data.orcid));
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'orcid', message: `ORCID verbunden${data.orcid ? ` (${data.orcid})` : ''}.`, targetOrigin }),
      };
    }

    if (id === 'zenodo') {
      const { clientId, clientSecret } = getOAuthClientCreds('zenodo');
      const body = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: entry.callbackUrl,
      });
      const res = await fetch('https://zenodo.org/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.access_token) {
        throw new Error(data?.error_description || data?.error || 'Zenodo-Tokenaustausch fehlgeschlagen.');
      }
      saveSecret('zenodo_token', data.access_token);
      return {
        status: 200,
        html: popupResultHtml({ ok: true, provider: 'zenodo', message: 'Zenodo wurde erfolgreich über OAuth verbunden.', targetOrigin }),
      };
    }

    throw new Error('Unbekannter OAuth-Anbieter.');
  } catch (err) {
    return {
      status: 500,
      html: popupResultHtml({ ok: false, provider: id, message: err?.message || 'OAuth-Anmeldung fehlgeschlagen.', targetOrigin }),
    };
  }
}

export async function ensureFreshCloudToken(provider, { forceRefresh = false } = {}) {
  const id = String(provider || '').toLowerCase().trim();
  if (id !== 'dropbox' && id !== 'onedrive') return getSecret(id);
  const current = getSecret(id);
  const refresh = getSecret(`${id}_refresh_token`);
  const expiresAt = Number(getSecret(`${id}_expires_at`) || 0);
  const needsRefresh = forceRefresh || !current || (expiresAt > 0 && Date.now() >= expiresAt - 120_000);
  if (!needsRefresh) return current;
  if (!refresh) return current;

  const { clientId, clientSecret } = getOAuthClientCreds(id);
  if (!clientId || !clientSecret) return current;

  try {
    if (id === 'dropbox') {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refresh,
        client_id: clientId,
        client_secret: clientSecret,
      });
      const res = await fetch('https://api.dropboxapi.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.access_token) {
        saveSecret('dropbox', data.access_token);
        if (data.refresh_token) saveSecret('dropbox_refresh_token', data.refresh_token);
        if (data.expires_in) saveSecret('dropbox_expires_at', String(Date.now() + Number(data.expires_in) * 1000));
        return data.access_token;
      }
    } else if (id === 'onedrive') {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refresh,
        client_id: clientId,
        client_secret: clientSecret,
        scope: 'Files.ReadWrite User.Read offline_access',
      });
      const res = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.access_token) {
        saveSecret('onedrive', data.access_token);
        if (data.refresh_token) saveSecret('onedrive_refresh_token', data.refresh_token);
        if (data.expires_in) saveSecret('onedrive_expires_at', String(Date.now() + Number(data.expires_in) * 1000));
        return data.access_token;
      }
    }
  } catch {
    // keep existing token as fallback if refresh fails transiently
  }
  return current;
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
      const info = data?.data || {};
      const label = info.label ? ` (${info.label})` : '';
      const isFreeTier = Boolean(info.is_free_tier);
      const limitRemaining = typeof info.limit_remaining === 'number' ? info.limit_remaining : null;
      let paidReady = !isFreeTier && (limitRemaining === null || limitRemaining > 0.001);
      // Also check credits endpoint when available for accurate balance reporting
      let creditBalance = null;
      try {
        const credRes = await timedFetch('https://openrouter.ai/api/v1/credits', {
          headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
        }, 4500);
        if (credRes.ok) {
          const credJson = await credRes.json().catch(() => ({}));
          const total = Number(credJson?.data?.total_credits ?? 0);
          const used = Number(credJson?.data?.total_usage ?? 0);
          if (Number.isFinite(total) && Number.isFinite(used)) {
            creditBalance = Math.max(0, total - used);
            paidReady = creditBalance > 0.001;
          }
        }
      } catch {
        // optional credits check
      }
      if (!paidReady) {
        return {
          ok: true,
          paidReady: false,
          freeReady: true,
          latencyMs: Date.now() - started,
          message: `OpenRouter verbunden${label} · Free-Modelle aktiv (Guthaben: 0 $ – für kostenpflichtige Modelle wie GPT-4o/Claude bitte unter openrouter.ai/credits Guthaben aufladen).`,
        };
      }
      const balStr = creditBalance !== null ? ` · Guthaben: $${creditBalance.toFixed(2)}` : '';
      return {
        ok: true,
        paidReady: true,
        freeReady: true,
        latencyMs: Date.now() - started,
        message: `OpenRouter aktiv${label}${balStr} · Free- und Bezahlmodelle bereit.`,
      };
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
      const testModel = getSecret('openai_model') || process.env.MANUSCRIPT_OPENAI_MODEL || 'gpt-6.2-sol';
      const reasoningEffort = String(getSecret('openai_reasoning_effort') || process.env.MANUSCRIPT_OPENAI_REASONING_EFFORT || 'medium').toLowerCase();
      const isReasoning = /^(?:o[134]|gpt-[56789])/i.test(testModel);
      const validEfforts = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'];
      // Perform a real minimal inference check so zero-quota keys (insufficient_quota) are caught immediately
      const body = {
        model: testModel,
        messages: [{ role: 'user', content: 'OK' }],
        ...(isReasoning
          ? {
              max_completion_tokens: 32,
              ...(reasoningEffort && validEfforts.includes(reasoningEffort) ? { reasoning_effort: reasoningEffort } : {}),
            }
          : { max_tokens: 8 }),
      };
      let res = await timedFetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }, 18000);
      let data = await res.json().catch(() => ({}));
      if (!res.ok && res.status === 400 && /reasoning_effort|unsupported/i.test(String(data?.error?.message || ''))) {
        const retryBody = { ...body };
        delete retryBody.reasoning_effort;
        res = await timedFetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(retryBody),
        }, 18000);
        data = await res.json().catch(() => ({}));
      }
      if (!res.ok) {
        const errCode = String(data?.error?.code || '');
        const errMsg = String(data?.error?.message || '');
        if (res.status === 401 || /invalid_api_key|incorrect api key/i.test(errCode + errMsg)) {
          return { ok: false, latencyMs: Date.now() - started, message: 'OpenAI API-Schlüssel ist ungültig oder widerrufen (HTTP 401). Bitte neuen Secret Key (sk-proj-...) erstellen.' };
        }
        if (res.status === 429 && (/insufficient_quota|exceeded your current quota|billing/i.test(errCode + errMsg))) {
          return {
            ok: false,
            keyValid: true,
            quotaExhausted: true,
            latencyMs: Date.now() - started,
            message: 'OpenAI-Schlüssel ist gültig, aber das API-Prepaid-Guthaben ist erschöpft (insufficient_quota). Ein ChatGPT-Plus-Abo deckt die API nicht ab – bitte unter platform.openai.com/settings/organization/billing Guthaben aufladen oder im Chat „OpenRouter Free“ wählen.',
          };
        }
        if (res.status === 404 || /model_not_found|does not have access/i.test(errCode + errMsg)) {
          return {
            ok: false,
            keyValid: true,
            latencyMs: Date.now() - started,
            message: `OpenAI-Schlüssel gültig, aber kein Zugriff auf Modell „${testModel}“ (${errMsg || `HTTP ${res.status}`}). Bitte anderes OpenAI-Modell wählen oder im OpenAI-Projekt freischalten.`,
          };
        }
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: `OpenAI Antwort-Test fehlgeschlagen (HTTP ${res.status}): ${errMsg || 'Bitte Schlüssel und Abrechnung prüfen.'}`,
        };
      }
      return {
        ok: true,
        latencyMs: Date.now() - started,
        message: `OpenAI API verbunden & antwortet einwandfrei (${testModel}${isReasoning ? ` · Reasoning: ${reasoningEffort}` : ''}).`,
      };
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

    if (id === 'mistral') {
      const key = getSecret('mistral');
      if (!key) return { ok: false, message: 'Kein Mistral-API-Schlüssel hinterlegt.' };
      const res = await timedFetch('https://api.mistral.ai/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!res.ok) return { ok: false, message: `Mistral meldet HTTP ${res.status} – Schlüssel bitte prüfen.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'Mistral AI verbunden und aktiv.' };
    }

    if (id === 'deepseek') {
      const key = getSecret('deepseek');
      if (!key) return { ok: false, message: 'Kein DeepSeek-API-Schlüssel hinterlegt.' };
      const res = await timedFetch('https://api.deepseek.com/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!res.ok) return { ok: false, message: `DeepSeek meldet HTTP ${res.status} – Schlüssel bitte prüfen.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'DeepSeek API aktiv.' };
    }

    if (id === 'qwen') {
      const key = getSecret('qwen');
      if (!key) return { ok: false, message: 'Kein Qwen / DashScope-API-Schlüssel hinterlegt.' };
      const res = await timedFetch('https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!res.ok) return { ok: false, message: `Qwen / DashScope meldet HTTP ${res.status} – Schlüssel bitte prüfen.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'Qwen (DashScope) verbunden und aktiv.' };
    }

    if (id === 'cohere') {
      const key = getSecret('cohere');
      if (!key) return { ok: false, message: 'Kein Cohere-API-Schlüssel hinterlegt.' };
      const res = await timedFetch('https://api.cohere.com/v1/models?page_size=1', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!res.ok) return { ok: false, message: `Cohere meldet HTTP ${res.status} – Schlüssel bitte prüfen.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'Cohere Command API aktiv.' };
    }

    if (id === 'copilot') {
      const key = getSecret('copilot') || getSecret('github');
      if (!key) return { ok: false, message: 'Weder Copilot-Token noch GitHub-Konto verbunden.' };
      const res = await timedFetch('https://models.inference.ai.azure.com/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'OK' }], max_tokens: 4 }),
      });
      if (!res.ok) return { ok: false, message: `GitHub Models / Copilot meldet HTTP ${res.status} – GitHub-Token (models:read) prüfen.` };
      return { ok: true, latencyMs: Date.now() - started, message: 'GitHub Copilot / Models antwortet einwandfrei.' };
    }

    if (id === 'ollama') {
      const host = validateServiceUrl(getSecret('ollama_host') || 'http://127.0.0.1:11434', { allowLoopback: allowsInsecureLocalAccess() });
      const res = await timedFetch(`${host}/api/tags`, {}, 2500);
      if (!res.ok) return { ok: false, message: `Ollama unter ${host} nicht erreichbar.` };
      const data = await res.json().catch(() => ({}));
      const count = Array.isArray(data.models) ? data.models.length : 0;
      return { ok: true, latencyMs: Date.now() - started, message: `Ollama erreichbar (${count} lokale Modelle erkannt).` };
    }

    if (id === 'custom') {
      const base = getSecret('llm_base_url');
      if (!base) return { ok: false, message: 'Keine Basis-URL für eigenen Server gespeichert.' };
      const safe = validateServiceUrl(base, { allowLoopback: allowsInsecureLocalAccess() });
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
      let tok = await ensureFreshCloudToken('dropbox');
      if (!tok) return { ok: false, message: 'Dropbox ist nicht verbunden.' };
      let res = await timedFetch('https://api.dropboxapi.com/2/users/get_current_account', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (res.status === 401 && getSecret('dropbox_refresh_token')) {
        tok = await ensureFreshCloudToken('dropbox', { forceRefresh: true });
        res = await timedFetch('https://api.dropboxapi.com/2/users/get_current_account', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok}` },
        });
      }
      if (!res.ok) return { ok: false, message: `Dropbox meldet HTTP ${res.status} – Token bitte prüfen.` };
      const data = await res.json().catch(() => ({}));
      const who = data?.email || data?.name?.display_name || '';
      return { ok: true, latencyMs: Date.now() - started, message: `Dropbox verbunden${who ? ` (${who})` : ''}.` };
    }

    if (id === 'onedrive') {
      let tok = await ensureFreshCloudToken('onedrive');
      if (!tok) return { ok: false, message: 'Microsoft OneDrive ist nicht verbunden.' };
      let res = await timedFetch('https://graph.microsoft.com/v1.0/me', {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (res.status === 401 && getSecret('onedrive_refresh_token')) {
        tok = await ensureFreshCloudToken('onedrive', { forceRefresh: true });
        res = await timedFetch('https://graph.microsoft.com/v1.0/me', {
          headers: { Authorization: `Bearer ${tok}` },
        });
      }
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
      const safe = validateServiceUrl(url, { httpsOnly: true, allowLoopback: allowsInsecureLocalAccess() });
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

    if (id === 'turnitin' || id === 'ithenticate') {
      return await testTurnitinConnection();
    }

    if (id === 'mendeley') {
      const tok = getSecret('mendeley_token');
      if (!tok) return { ok: false, message: 'Kein Mendeley Access-Token hinterlegt.' };
      const res = await timedFetch('https://api.mendeley.com/profiles/me', {
        headers: { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.mendeley-profiles.1+json' },
      });
      if (!res.ok) return { ok: false, message: `Mendeley meldet HTTP ${res.status} – Access-Token bitte prüfen oder erneuern.` };
      const prof = await res.json().catch(() => ({}));
      const who = [prof.first_name, prof.last_name].filter(Boolean).join(' ') || prof.display_name || '';
      return { ok: true, latencyMs: Date.now() - started, message: `Mendeley verbunden${who ? ` (${who})` : ''}.` };
    }

    if (id === 'notion') {
      const tok = getSecret('notion');
      if (!tok) return { ok: false, message: 'Notion ist noch nicht verbunden.' };
      const res = await timedFetch('https://api.notion.com/v1/users/me', {
        headers: { Authorization: `Bearer ${tok}`, 'Notion-Version': '2022-06-28' },
      });
      if (!res.ok) return { ok: false, message: `Notion meldet HTTP ${res.status} – Token oder OAuth-Verbindung prüfen.` };
      const user = await res.json().catch(() => ({}));
      return { ok: true, latencyMs: Date.now() - started, message: `Notion verbunden${user?.name ? ` (${user.name})` : ''}.` };
    }

    if (id === 'orcid') {
      const tok = getSecret('orcid');
      const oid = getSecret('orcid_id');
      if (!tok && !oid) return { ok: false, message: 'ORCID ist noch nicht verbunden.' };
      return { ok: true, latencyMs: Date.now() - started, message: `ORCID verbunden${oid ? ` (${oid})` : ''}.` };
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
  const dropboxConnected = Boolean(getSecret('dropbox') || getSecret('dropbox_refresh_token'));
  const onedriveConnected = Boolean(getSecret('onedrive') || getSecret('onedrive_refresh_token'));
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
      openai: {
        connected: Boolean(providers.openai),
        model: getSecret('openai_model') || process.env.MANUSCRIPT_OPENAI_MODEL || 'gpt-6.2-sol',
        reasoningEffort: getSecret('openai_reasoning_effort') || process.env.MANUSCRIPT_OPENAI_REASONING_EFFORT || 'medium',
        verbosity: getSecret('openai_verbosity') || process.env.MANUSCRIPT_OPENAI_VERBOSITY || 'medium',
        maxTokens: Number(getSecret('openai_max_tokens') || process.env.MANUSCRIPT_OPENAI_MAX_TOKENS || 16384),
        temperature: Number(getSecret('openai_temperature') || process.env.MANUSCRIPT_OPENAI_TEMPERATURE || 0.2),
      },
      claude: { connected: Boolean(providers.anthropic) },
      ollama: {
        connected: Boolean(providers.ollama),
        host: caps?.ollamaHost || 'http://127.0.0.1:11434',
        model: caps?.ollamaModel || caps?.ollamaConfiguredModel || '',
        models: caps?.ollamaModels || [],
      },
      perplexity: { connected: Boolean(providers.perplexity) },
      mistral: { connected: Boolean(providers.mistral) },
      deepseek: { connected: Boolean(providers.deepseek) },
      qwen: { connected: Boolean(providers.qwen) },
      cohere: { connected: Boolean(providers.cohere) },
      copilot: {
        connected: Boolean(providers.copilot),
        viaGithub: Boolean(!getSecret('copilot') && getSecret('github')),
      },
      groq: { connected: Boolean(providers.groq) },
      grok: { connected: Boolean(providers.xai) },
      custom: {
        connected: Boolean(providers.custom),
        baseUrl: getSecret('llm_base_url') || '',
        model: getSecret('llm_model') || '',
      },
      idealensLora: {
        connected: Boolean(getSecret('idealens_lora_url') || process.env.IDEALENS_LORA_URL),
        url: getSecret('idealens_lora_url') || process.env.IDEALENS_LORA_URL || '',
      },
    },
    apps: {
      github: {
        connected: Boolean(gh.connected),
        account: gh.account || '',
        repository: gh.repository || '',
        oauthReady: Boolean(getOAuthClientCreds('github').clientId && getOAuthClientCreds('github').clientSecret),
        hasClientId: Boolean(getOAuthClientCreds('github').clientId),
        hasClientSecret: Boolean(getOAuthClientCreds('github').clientSecret),
        callbackUrl: callbackUrlFor('github', origin),
      },
      zenodo: {
        connected: Boolean(getSecret('zenodo_token')),
        sandbox: String(getSecret('zenodo_sandbox') || '').toLowerCase() === 'true',
        oauthReady: Boolean(getOAuthClientCreds('zenodo').clientId && getOAuthClientCreds('zenodo').clientSecret),
        callbackUrl: callbackUrlFor('zenodo', origin),
      },
      notion: {
        connected: Boolean(getSecret('notion')),
        oauthReady: Boolean(getOAuthClientCreds('notion').clientId && getOAuthClientCreds('notion').clientSecret),
        callbackUrl: callbackUrlFor('notion', origin),
      },
      orcid: {
        connected: Boolean(getSecret('orcid') || getSecret('orcid_id')),
        orcidId: getSecret('orcid_id') || '',
        oauthReady: Boolean(getOAuthClientCreds('orcid').clientId && getOAuthClientCreds('orcid').clientSecret),
        callbackUrl: callbackUrlFor('orcid', origin),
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
      mendeley: {
        connected: Boolean(getSecret('mendeley_token')),
        oauthReady: Boolean(getOAuthClientCreds('mendeley').clientId && getOAuthClientCreds('mendeley').clientSecret),
        callbackUrl: callbackUrlFor('mendeley', origin),
      },
      openalex: {
        connected: true,
        free: true,
        hasKey: Boolean(getSecret('openalex')),
      },
      scopus: {
        connected: Boolean(getSecret('scopus')),
        hasInstToken: Boolean(getSecret('elsevier_insttoken')),
      },
      springer: {
        connected: Boolean(getSecret('springer')),
      },
      ieee: {
        connected: Boolean(getSecret('ieee')),
      },
      turnitin: {
        connected: isTurnitinConfigured(),
        tenantUrl: getSecret('turnitin_url') || '',
        integrationName: getSecret('turnitin_integration_name') || 'Manuskript-Editor',
      },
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
      providers.mistral,
      providers.deepseek,
      providers.qwen,
      providers.cohere,
      providers.copilot,
      providers.ollama,
      providers.perplexity,
      providers.groq,
      providers.xai,
      providers.custom,
    ].filter(Boolean).length,
    connectedAppsCount: [
      gh.connected,
      Boolean(getSecret('zenodo_token')),
      Boolean(getSecret('notion')),
      Boolean(getSecret('orcid') || getSecret('orcid_id')),
      Boolean(getSecret('todoist')),
      Boolean(getSecret('slack')),
      Boolean(getSecret('zotero_user') && getSecret('zotero_key')),
      Boolean(getSecret('mendeley_token')),
      isTurnitinConfigured(),
    ].filter(Boolean).length,
    connectedCloudCount: [onedriveConnected, dropboxConnected, nextcloudConnected, folderConnected].filter(Boolean).length,
  };
}

export const CURATED_OPENAI_MODELS = [
  { id: 'gpt-6.2-astra', label: 'gpt-6.2-astra (Flaggschiff · Tiefstes Reasoning · 1M)', reasoning: true },
  { id: 'gpt-6.2-sol', label: 'gpt-6.2-sol (Empfohlen · Ausgewogen & Reasoning · 1M)', reasoning: true },
  { id: 'gpt-6.1-terra', label: 'gpt-6.1-terra (Schnell · Schreib- & Vision-stark)', reasoning: true },
  { id: 'gpt-6-luna', label: 'gpt-6-luna (Ultraschnell · Hoher Durchsatz)', reasoning: true },
  { id: 'gpt-oss-120b', label: 'gpt-oss-120b (Open-Weight Reasoning)', reasoning: true },
  { id: 'gpt-5.4', label: 'gpt-5.4 (Legacy · Reasoning)', reasoning: true },
  { id: 'gpt-5.4-pro', label: 'gpt-5.4-pro (Legacy · Maximales Reasoning)', reasoning: true },
  { id: 'gpt-5.4-mini', label: 'gpt-5.4-mini (Legacy · Schnelles Reasoning)', reasoning: true },
  { id: 'gpt-5.4-nano', label: 'gpt-5.4-nano (Legacy · Ultraschnell)', reasoning: true },
  { id: 'gpt-5.3', label: 'gpt-5.3 (Legacy)', reasoning: true },
  { id: 'gpt-5.2', label: 'gpt-5.2 (Legacy)', reasoning: true },
  { id: 'gpt-5.2-pro', label: 'gpt-5.2-pro (Legacy)', reasoning: true },
  { id: 'gpt-5.1', label: 'gpt-5.1 (Legacy)', reasoning: true },
  { id: 'gpt-5', label: 'gpt-5 (Legacy)', reasoning: true },
  { id: 'gpt-5-mini', label: 'gpt-5-mini (Legacy)', reasoning: true },
  { id: 'gpt-5-nano', label: 'gpt-5-nano (Legacy)', reasoning: true },
  { id: 'o3-pro', label: 'o3-pro (Legacy · Reasoning)', reasoning: true },
  { id: 'o3', label: 'o3 (Legacy · Reasoning)', reasoning: true },
  { id: 'o4-mini', label: 'o4-mini (Legacy · Reasoning)', reasoning: true },
  { id: 'o3-mini', label: 'o3-mini (Legacy · Reasoning)', reasoning: true },
  { id: 'gpt-4.1', label: 'gpt-4.1 (Legacy · Ohne Reasoning)', reasoning: false },
  { id: 'gpt-4.1-mini', label: 'gpt-4.1-mini (Legacy)', reasoning: false },
  { id: 'gpt-4o', label: 'gpt-4o (Legacy)', reasoning: false },
  { id: 'gpt-4o-mini', label: 'gpt-4o-mini (Legacy)', reasoning: false },
];

const OPENAI_MODELS_CACHE = { ts: 0, keyHash: '', models: null };

function scoreOpenAiModelId(id) {
  const s = String(id || '').toLowerCase();
  if (/^gpt-7/.test(s)) return 1100;
  if (/^gpt-6\.2-astra/.test(s)) return 1060;
  if (/^gpt-6\.2-sol/.test(s)) return 1055;
  if (/^gpt-6\.2/.test(s)) return 1050;
  if (/^gpt-6\.1-terra/.test(s)) return 1035;
  if (/^gpt-6\.1/.test(s)) return 1030;
  if (/^gpt-6-luna/.test(s)) return 1015;
  if (/^gpt-6/.test(s)) return 1010;
  if (/^(astra|sol|terra|luna)/.test(s)) return 1005;
  if (/^gpt-oss/.test(s)) return 980;
  if (/^gpt-5\.6/.test(s)) return 960;
  if (/^gpt-5\.5/.test(s)) return 950;
  if (/^gpt-5\.4-pro$/.test(s)) return 945;
  if (/^gpt-5\.4$/.test(s)) return 944;
  if (/^gpt-5\.4-mini$/.test(s)) return 942;
  if (/^gpt-5\.4-nano$/.test(s)) return 940;
  if (/^gpt-5\.4/.test(s)) return 935;
  if (/^gpt-5\.3/.test(s)) return 920;
  if (/^gpt-5\.2/.test(s)) return 910;
  if (/^gpt-5\.1/.test(s)) return 905;
  if (/^gpt-5($|-)/.test(s)) return 900;
  if (/^o4-mini$/.test(s)) return 860;
  if (/^o4/.test(s)) return 855;
  if (/^o3-pro$/.test(s)) return 850;
  if (/^o3$/.test(s)) return 848;
  if (/^o3-mini$/.test(s)) return 845;
  if (/^o3/.test(s)) return 840;
  if (/^o1/.test(s)) return 810;
  if (/^gpt-4\.5/.test(s)) return 790;
  if (/^gpt-4\.1($|-)/.test(s)) return 780;
  if (/^gpt-4o($|-)/.test(s)) return 760;
  if (/^chatgpt-4o/.test(s)) return 750;
  return 500;
}

function isUsefulOpenAiChatModel(id) {
  const s = String(id || '').toLowerCase();
  if (!/^(gpt-|o1|o3|o4|chatgpt-|astra|sol|terra|luna)/.test(s)) return false;
  if (/(realtime|audio|transcribe|tts|whisper|embedding|dall-e|image|moderation|search|instruct|codex|sora|babbage|davinci|0301|0314|0613|1106|0125)/.test(s)) {
    return false;
  }
  return true;
}

export async function fetchOpenAiLiveModels({ force = false } = {}) {
  const key = (getSecret('openai') || process.env.OPENAI_API_KEY || '').trim();
  const currentModel = (getSecret('openai_model') || 'gpt-6.2-sol').trim();
  const currentEffort = (getSecret('openai_reasoning_effort') || 'medium').trim().toLowerCase();
  const currentVerbosity = (getSecret('openai_verbosity') || 'medium').trim().toLowerCase();
  const currentMaxTokens = (getSecret('openai_max_tokens') || '16384').trim();
  const currentTemperature = (getSecret('openai_temperature') || '0.2').trim();

  if (!key) {
    return {
      source: 'curated',
      connected: false,
      currentModel,
      currentEffort,
      currentVerbosity,
      currentMaxTokens,
      currentTemperature,
      models: CURATED_OPENAI_MODELS,
    };
  }

  const keyHash = crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
  if (!force && OPENAI_MODELS_CACHE.models && OPENAI_MODELS_CACHE.keyHash === keyHash && Date.now() - OPENAI_MODELS_CACHE.ts < 10 * 60 * 1000) {
    return {
      source: 'live-cache',
      connected: true,
      currentModel,
      currentEffort,
      currentVerbosity,
      currentMaxTokens,
      currentTemperature,
      models: OPENAI_MODELS_CACHE.models,
    };
  }

  try {
    const resp = await fetch('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return {
        source: 'curated-fallback',
        connected: true,
        error: `OpenAI /v1/models HTTP ${resp.status}`,
        currentModel,
        currentEffort,
        currentVerbosity,
        currentMaxTokens,
        currentTemperature,
        models: CURATED_OPENAI_MODELS,
      };
    }
    const json = await resp.json();
    const raw = Array.isArray(json?.data) ? json.data : [];
    const curatedMap = new Map(CURATED_OPENAI_MODELS.map((m) => [m.id, m]));
    const liveIds = raw
      .map((item) => String(item?.id || '').trim())
      .filter((id) => id && isUsefulOpenAiChatModel(id));

    // Prefer clean aliases over dated snapshots unless no alias exists
    const idSet = new Set(liveIds);
    const filteredIds = liveIds.filter((id) => {
      const datedMatch = id.match(/^(.+)-\d{4}-\d{2}-\d{2}$/);
      if (datedMatch && idSet.has(datedMatch[1])) return false;
      return true;
    });

    const merged = new Map();
    for (const id of filteredIds) {
      const curated = curatedMap.get(id);
      const isReasoning = /^(gpt-[56789]|o[134])/.test(id.toLowerCase());
      merged.set(id, {
        id,
        label: curated ? curated.label : `${id}${isReasoning ? ' (Live · Reasoning)' : ' (Live)'}`,
        reasoning: isReasoning,
        live: true,
      });
    }
    // Always preserve active selected model even if custom
    if (currentModel && !merged.has(currentModel)) {
      const isReasoning = /^(gpt-[56789]|o[134])/.test(currentModel.toLowerCase());
      merged.set(currentModel, {
        id: currentModel,
        label: `${currentModel} (Aktiv)`,
        reasoning: isReasoning,
        live: false,
      });
    }
    const sorted = [...merged.values()].sort((a, b) => {
      const diff = scoreOpenAiModelId(b.id) - scoreOpenAiModelId(a.id);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });
    const finalList = sorted.length ? sorted : CURATED_OPENAI_MODELS;
    OPENAI_MODELS_CACHE.ts = Date.now();
    OPENAI_MODELS_CACHE.keyHash = keyHash;
    OPENAI_MODELS_CACHE.models = finalList;
    return {
      source: 'live',
      connected: true,
      totalLiveCount: raw.length,
      currentModel,
      currentEffort,
      currentVerbosity,
      currentMaxTokens,
      currentTemperature,
      models: finalList,
    };
  } catch (error) {
    return {
      source: 'curated-fallback',
      connected: true,
      error: error?.message || 'Netzwerkfehler bei /v1/models',
      currentModel,
      currentEffort,
      currentVerbosity,
      currentMaxTokens,
      currentTemperature,
      models: CURATED_OPENAI_MODELS,
    };
  }
}

