import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';

const cookieName = 'mulu_owner';
const sessionSeconds = 8 * 60 * 60;
const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/launch.css', ['launch.css', 'text/css; charset=utf-8']],
  ['/launch.mjs', ['launch.mjs', 'text/javascript; charset=utf-8']],
  ['/landing-demo.mjs', ['landing-demo.mjs', 'text/javascript; charset=utf-8']],
  ...['editor-tour.mjs', 'tour-overlay.mjs'].map(name => ['/guide/' + name, [name, 'text/javascript; charset=utf-8']]),
  ['/guide/tour.css', ['tour.css', 'text/css; charset=utf-8']],
]);
const localDemoFiles = new Map([
  ['/demo/review.json', ['review.json', 'application/json; charset=utf-8']],
  ['/demo/muluwrites-tour.webm', ['muluwrites-tour.webm', 'video/webm']],
]);
const editorEntry = new Set(['ansicht', 'mode', 'doc', 'closed', 'einladung']);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function firebaseIdentity(key) {
  return async (operation, payload) => {
    if (!key) throw new RequestError(503, 'Die E-Mail-Anmeldung ist noch nicht verbunden.');
    const endpoint = new URL('https://identitytoolkit.googleapis.com/v1/accounts:' + operation);
    endpoint.searchParams.set('key', key);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    const result = await response.json();
    if (!response.ok) throw new RequestError(401, 'E-Mail oder Passwort stimmt nicht oder das Konto ist bereits eingerichtet.');
    return result;
  };
}

async function credentials(req) {
  if (req.headers['content-type'] !== 'application/json') throw new RequestError(415, 'Ungültiges Formular.');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 4096) throw new RequestError(413, 'Das Formular ist zu groß.');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks));
    return {
      email: typeof data.email === 'string' ? data.email.trim().toLowerCase() : '',
      password: typeof data.password === 'string' ? data.password : '',
    };
  } catch {
    throw new RequestError(400, 'Ungültiges Formular.');
  }
}

function json(res, code, body) {
  res.writeHead(code, {'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(body));
}

function sessionToken(req) {
  return (req.headers.cookie || '').split(';').map(value => value.trim())
    .find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1) || '';
}

function stripHopHeaders(headers) {
  const connection = String(headers.connection || '').toLowerCase().split(',').map(value => value.trim());
  const excluded = new Set([...connection, 'connection', 'keep-alive', 'transfer-encoding',
    'te', 'trailer', 'upgrade', 'proxy-authenticate', 'proxy-authorization']);
  return Object.fromEntries(Object.entries(headers).filter(([key]) => !excluded.has(key)));
}

function forward(req, res, path, editorPort) {
  const headers = stripHopHeaders(req.headers);
  headers.host = '127.0.0.1:' + editorPort;
  delete headers.cookie;
  delete headers.authorization;
  const upstream = request({host:'127.0.0.1', port:editorPort, path, method:req.method, headers}, reply => {
    const outgoing = stripHopHeaders(reply.headers);
    outgoing['cache-control'] = 'private, no-store';
    delete outgoing['set-cookie'];
    res.writeHead(reply.statusCode, outgoing);
    reply.pipe(res);
  });
  upstream.setTimeout(300_000, () => upstream.destroy());
  upstream.on('error', () => {
    if (res.headersSent) res.destroy();
    else json(res, 502, {message:'Der Gemini-Editor ist gerade nicht erreichbar.'});
  });
  res.on('close', () => { if (!res.writableFinished) upstream.destroy(); });
  req.pipe(upstream);
}

export function createGateway({ origin, ownerEmail, editorPort, identity, localAccount, localDemo }) {
  const target = new URL(origin);
  if (origin !== target.origin || (target.protocol !== 'https:' &&
      !(target.protocol === 'http:' && ['localhost','127.0.0.1'].includes(target.hostname)))) {
    throw new Error('PUBLIC_ORIGIN muss die HTTPS-Adresse der Website sein. Für lokale Tests ist Loopback-HTTP erlaubt.');
  }
  const owner = ownerEmail.trim().toLowerCase();
  if (!owner.includes('@')) throw new Error('MULU_OWNER_EMAIL fehlt.');
  if (localAccount && !(target.protocol === 'http:' && ['localhost','127.0.0.1'].includes(target.hostname))) {
    throw new Error('Der lokale Zugang erfordert eine Loopback-Adresse.');
  }
  if (localDemo && !localAccount) throw new Error('Der Review-Ausschnitt ist nur für die lokale Vorschau vorgesehen.');
  const sessions = new Map();
  let attempts = [];
  const authCookie = (value, seconds) => `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}` +
    (target.protocol === 'https:' ? '; Secure' : '');

  async function handle(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) {
      throw new RequestError(400, 'Ungültige Adresse.');
    }
    const url = new URL(req.url, origin);
    const path = url.pathname;
    const read = ['GET','HEAD'].includes(req.method);
    if (!read && req.headers.origin !== origin) throw new RequestError(403, 'Ungültiger Ursprung.');
    const token = sessionToken(req);
    const now = Date.now();
    for (const [key, expires] of sessions) if (expires <= now) sessions.delete(key);
    const signedIn = sessions.has(token);
    const landing = path === '/' && ![...url.searchParams.keys()].some(key => editorEntry.has(key));
    if (read && localDemoFiles.has(path)) {
      if (!localDemo) throw new RequestError(404, 'Lokales Beispiel nicht vorhanden.');
      const [file, type] = localDemoFiles.get(path);
      let content;
      try {
        content = await readFile(new URL(file, localDemo));
      } catch (error) {
        if (error.code === 'ENOENT') throw new RequestError(404, 'Lokales Beispiel nicht vorhanden.');
        throw error;
      }
      res.writeHead(200, {'Content-Type':type, 'Content-Length':content.length});
      return res.end(req.method === 'HEAD' ? undefined : content);
    }
    if (read && staticFiles.has(path) && (path !== '/' || landing)) {
      const [file, contentType] = staticFiles.get(path);
      const bytes = await readFile(new URL(file, import.meta.url));
      res.writeHead(200, {'Content-Type':contentType, 'Content-Length':bytes.length,
        'Content-Security-Policy':"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});
      return res.end(req.method === 'HEAD' ? undefined : bytes);
    }
    if (path === '/account/status' && read) return json(res, 200, {signedIn, local:!!localAccount});
    if (path === '/account/logout' && req.method === 'POST') {
      sessions.delete(token);
      res.setHeader('Set-Cookie', authCookie('', 0));
      return json(res, 200, {signedIn:false});
    }
    if (req.method === 'POST' && ['/account/register','/account/login'].includes(path)) {
      const {email, password} = await credentials(req);
      const registering = path.endsWith('/register');
      if (email !== owner) throw new RequestError(403, 'Dieses Konto hat keinen Zugriff.');
      if (password.length < (registering ? 15 : 1) || password.length > 128) {
        throw new RequestError(400, registering ? 'Wähle ein Passwort mit mindestens 15 Zeichen.' : 'Bitte gib dein Passwort ein.');
      }
      attempts = attempts.filter(attempt => now - attempt < 60_000);
      if (attempts.length >= 8) throw new RequestError(429, 'Bitte warte eine Minute.');
      attempts.push(now);
      if (localAccount) {
        const result = await localAccount(email, password, registering);
        if (result === 'already-registered') throw new RequestError(409, 'Das lokale Konto ist bereits eingerichtet. Geh zur Anmeldung.');
        if (result === 'setup-required') throw new RequestError(401, 'Wähle zuerst „Konto einrichten“.');
        if (result !== 'verified') throw new RequestError(401, 'E-Mail oder Passwort stimmt nicht.');
      } else {
        const account = await identity(registering ? 'signUp' : 'signInWithPassword',
          {email, password, returnSecureToken:true});
        const verified = await identity('lookup', {idToken:account.idToken});
        const user = verified.users?.[0];
        if (user?.email?.toLowerCase() !== owner || user.disabled) throw new RequestError(403, 'Dieses Konto hat keinen Zugriff.');
        if (!user.emailVerified) {
          await identity('sendOobCode', {requestType:'VERIFY_EMAIL', idToken:account.idToken, continueUrl:origin+'/?login=1'});
          return json(res, 200, {signedIn:false, message:'Bestätigungsmail gesendet. Öffne den Link und melde dich anschließend an.'});
        }
      }
      const next = randomBytes(32).toString('base64url');
      sessions.delete(token);
      sessions.set(next, now + sessionSeconds * 1000);
      res.setHeader('Set-Cookie', authCookie(next, sessionSeconds));
      return json(res, 200, {signedIn:true});
    }
    if (path.startsWith('/account/')) throw new RequestError(404, 'Unbekannte Kontoaktion.');
    if (!signedIn) {
      if (read && ['/', '/editor', '/editor.html', '/editor-tour', '/word'].includes(path)) {
        res.writeHead(303, {Location: path === '/editor-tour' ? '/?login=1&next=tour' : '/?login=1'});
        return res.end();
      }
      throw new RequestError(401, 'Bitte bei MuluWrites anmelden.');
    }
    if (read && path === '/editor-tour') {
      if (!url.searchParams.has('mode')) {
        url.searchParams.set('mode', 'word');
        res.writeHead(303, {Location:path + url.search});
        return res.end();
      }
      const editorResponse = await fetch('http://127.0.0.1:' + editorPort + '/', {
        redirect:'error', signal:AbortSignal.timeout(10_000),
      });
      if (!editorResponse.ok) throw new RequestError(502, 'Der Editor ist gerade nicht erreichbar.');
      const original = await editorResponse.text();
      if (!original.includes('</html>')) throw new RequestError(502, 'Der Editor konnte nicht für die Tour geladen werden.');
      const page = original.replace('</html>', '<script type="module" src="/guide/editor-tour.mjs"></script></html>');
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
      return res.end(req.method === 'HEAD' ? undefined : page);
    }
    const route = path === '/editor' || path === '/editor.html' ? '/' : path;
    const search = route === '/' && !url.search ? '?ansicht=manuskript&mode=word' : url.search;
    forward(req, res, route + search, editorPort);
  }

  return createServer((req, res) => {
    handle(req, res).catch(error => {
      if (res.headersSent) return res.destroy();
      json(res, error.status || 503, {message:error.status ? error.message : 'Der Anmeldedienst ist gerade nicht verfügbar.'});
    });
  });
}
