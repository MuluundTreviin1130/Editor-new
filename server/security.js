import crypto from 'node:crypto';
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
  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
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
  if (/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host) && !allowLoopback) {
    throw new Error('Private Netzwerkadressen sind für diesen Dienst nicht zulässig.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function isPasscodeEnabled() {
  return Boolean(String(process.env.MANUSCRIPT_ACCESS_PASSCODE || '').trim());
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
  if (!isPasscodeEnabled()) return true;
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
  if (!isPasscodeEnabled() || isAuthenticatedRequest(req)) {
    return next();
  }
  return res.status(401).json({
    authRequired: true,
    message: 'Zugangscode erforderlich. Bitte zuerst anmelden.',
  });
}
