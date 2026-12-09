import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { URL } from 'node:url';

const SESSION_SECRET = crypto.randomBytes(32);
const COOKIE_NAME = 'manuscript_session';

export function assertPathWithin(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error('Ungültiger Dateipfad außerhalb des Projektverzeichnisses.');
  }
  return resolvedTarget;
}

export function sanitizeSlug(name, fallback = 'manuskript') {
  const clean = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9äöüß_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || fallback;
}

/** True for loopback, link-local, ULA, RFC1918, CGNAT, metadata, and unspecified addresses. */
export function isBlockedIpAddress(rawIp, { allowLoopback = false } = {}) {
  let ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('[') && ip.endsWith(']')) ip = ip.slice(1, -1);
  if (ip.includes('%')) ip = ip.split('%')[0];

  if (net.isIP(ip) === 4) {
    const parts = ip.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0) return true;
    if (a === 127) return !allowLoopback;
    if (a === 10) return !allowLoopback;
    if (a === 172 && b >= 16 && b <= 31) return !allowLoopback;
    if (a === 192 && b === 168) return !allowLoopback;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIP(ip) === 6) {
    if (ip === '::' || ip === '::1') return !allowLoopback;
    if (ip.startsWith('fe80:') || ip.startsWith('fec0:')) return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return !allowLoopback;
    if (ip.startsWith('ff')) return true;
    // IPv4-mapped IPv6
    const mapped = ip.match(/^:{0,2}ffff:(\d+\.\d+\.\d+\.\d+)$/i) || ip.match(/^:{0,2}ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (mapped) {
      if (mapped[1].includes('.')) return isBlockedIpAddress(mapped[1], { allowLoopback });
      const hi = parseInt(mapped[1], 16);
      const lo = parseInt(mapped[2], 16);
      const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isBlockedIpAddress(v4, { allowLoopback });
    }
    return false;
  }

  return true;
}

export function validateServiceUrl(rawUrl, { allowLoopback = false, slackOnly = false, turnitinOnly = false, httpsOnly = false } = {}) {
  const clean = String(rawUrl || '').trim();
  if (!clean) throw new Error('Leere URL.');
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('Ungültige URL-Syntax.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Nur http:// und https:// URLs sind erlaubt.');
  }
  if (httpsOnly && parsed.protocol !== 'https:') {
    throw new Error('Für diesen Dienst wird eine https://-Adresse benötigt.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs mit Benutzername oder Passwort sind nicht zulässig.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.endsWith('.internal') ||
    host.startsWith('169.254.')
  ) {
    throw new Error('Diese Zieladresse ist aus Sicherheitsgründen blockiert.');
  }
  if (slackOnly) {
    if (parsed.protocol !== 'https:' || host !== 'hooks.slack.com') {
      throw new Error('Slack-Webhooks müssen mit https://hooks.slack.com/ beginnen.');
    }
  }
  if (turnitinOnly) {
    const allowedTurnitin = /(?:^|\.)(?:turnitin\.com|turnitinuk\.com|ithenticate\.com|turnitincore\.com)$/i.test(host);
    if (parsed.protocol !== 'https:' || !allowedTurnitin) {
      throw new Error('Die Turnitin-/iThenticate-URL muss mit https:// beginnen und auf *.turnitin.com, *.turnitinuk.com, *.ithenticate.com oder *.turnitincore.com zeigen.');
    }
  }
  const isLoopback =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]';
  if (isLoopback && !allowLoopback) {
    throw new Error('Lokale Loopback-Adressen sind für diesen Dienst nicht zulässig.');
  }
  if (net.isIP(host) && isBlockedIpAddress(host, { allowLoopback })) {
    throw new Error('Private Netzwerkadressen sind für diesen Dienst nicht zulässig.');
  }
  if (/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host) && !allowLoopback) {
    throw new Error('Private Netzwerkadressen sind für diesen Dienst nicht zulässig.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

/** Validate URL syntax/host policy, then ensure DNS resolves only to public addresses. */
export async function assertSafeOutboundUrl(rawUrl, opts = {}) {
  const safe = validateServiceUrl(rawUrl, opts);
  const host = new URL(safe).hostname;
  let records;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error('Zielhost konnte nicht aufgelöst werden.');
  }
  if (!records.length) throw new Error('Zielhost konnte nicht aufgelöst werden.');
  for (const rec of records) {
    if (isBlockedIpAddress(rec.address, { allowLoopback: Boolean(opts.allowLoopback) })) {
      throw new Error('Private Netzwerkadressen sind für diesen Dienst nicht zulässig.');
    }
  }
  return safe;
}

export function allowsInsecureLocalAccess() {
  return String(process.env.MANUSCRIPT_ALLOW_INSECURE || '').trim() === '1';
}

export function isPasscodeEnabled() {
  return Boolean(String(process.env.MANUSCRIPT_ACCESS_PASSCODE || '').trim());
}

/** Sensitive routes require a passcode session unless local insecure mode is explicit. */
export function isAuthRequired() {
  if (allowsInsecureLocalAccess()) return false;
  return true;
}

/** URL options for stored outbound endpoints (LLM, webhooks, …). */
export function serviceUrlOptions(extra = {}) {
  const insecure = allowsInsecureLocalAccess();
  return {
    slackOnly: Boolean(extra.slackOnly),
    turnitinOnly: Boolean(extra.turnitinOnly),
    httpsOnly: insecure ? Boolean(extra.httpsOnly) : Boolean(extra.httpsOnly || extra.requirePublicHttps),
    allowLoopback: insecure ? Boolean(extra.allowLoopback) : false,
  };
}

function signToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [encoded, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig || '', 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    return Number(data.exp) > Date.now();
  } catch {
    return false;
  }
}

export function verifyPasscode(candidate) {
  const expected = String(process.env.MANUSCRIPT_ACCESS_PASSCODE || '').trim();
  if (!expected) return false;
  const salt = 'manuskript-access-salt-v1';
  const a = crypto.scryptSync(String(candidate || ''), salt, 32);
  const b = crypto.scryptSync(expected, salt, 32);
  return crypto.timingSafeEqual(a, b);
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function isAuthenticatedRequest(req) {
  if (!isAuthRequired()) return true;
  if (!isPasscodeEnabled()) return false;
  const cookies = parseCookies(req.headers.cookie);
  if (verifyToken(cookies[COOKIE_NAME])) return true;
  const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (bearer && verifyPasscode(bearer)) return true;
  return false;
}

export function issueSessionCookie(res) {
  const token = signToken({ exp: Date.now() + 7 * 24 * 60 * 60 * 1000 });
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}`
  );
}

export function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function requireAuthIfEnabled(req, res, next) {
  if (!isAuthRequired()) return next();
  if (!isPasscodeEnabled()) {
    return res.status(503).json({
      authRequired: true,
      message: 'Geschützter Modus: bitte MANUSCRIPT_ACCESS_PASSCODE setzen (oder lokal MANUSCRIPT_ALLOW_INSECURE=1).',
    });
  }
  if (isAuthenticatedRequest(req)) return next();
  return res.status(401).json({
    authRequired: true,
    message: 'Zugangscode erforderlich. Bitte zuerst anmelden.',
  });
}
