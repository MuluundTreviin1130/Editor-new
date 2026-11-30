import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createGateway, firebaseIdentity } from './gateway.mjs';
import { localAccount } from './local-account.mjs';

const { GEMINI_EDITOR_DIR, FIREBASE_WEB_API_KEY, MULU_OWNER_EMAIL } = process.env;
if (!GEMINI_EDITOR_DIR || !MULU_OWNER_EMAIL) {
  throw new Error('GEMINI_EDITOR_DIR und MULU_OWNER_EMAIL müssen gesetzt sein.');
}
const origin = process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:18764';
const port = Number(process.env.PORT || 18764);
const host = process.env.BIND_HOST || '127.0.0.1';
const editorPort = Number(process.env.EDITOR_PORT || 18765);
if (new URL(origin).protocol === 'https:' && !FIREBASE_WEB_API_KEY) {
  throw new Error('Für die gehostete Anmeldung fehlt FIREBASE_WEB_API_KEY.');
}
const local = !FIREBASE_WEB_API_KEY;
if (local && !['127.0.0.1','localhost'].includes(host)) {
  throw new Error('Der lokale Kontozugang darf nur auf Loopback lauschen.');
}
const gateway = createGateway({
  origin, ownerEmail:MULU_OWNER_EMAIL, editorPort, identity:firebaseIdentity(FIREBASE_WEB_API_KEY),
  localAccount:local ? localAccount(join(process.env.LOCALAPPDATA || homedir(), 'MuluWrites', 'admin.json')) : undefined,
  localDemo:local ? new URL('../.mulu-demo/', import.meta.url) : undefined,
});
const editorEnvironment = {...process.env, HOST:'127.0.0.1', APP_PORT:String(editorPort)};
// The public gateway owns sign-in. The editor only accepts loopback connections.
for (const name of ['MANUSCRIPT_ACCESS_PASSCODE','FIREBASE_WEB_API_KEY','MULU_OWNER_EMAIL']) delete editorEnvironment[name];
const editor = spawn(process.execPath, ['server.js'], {
  cwd: resolve(GEMINI_EDITOR_DIR), env: editorEnvironment, stdio:'inherit', windowsHide:true,
});
editor.once('error', error => { console.error(error.message); process.exit(1); });
editor.once('exit', code => {
  gateway.close();
  process.exitCode = code ?? 1;
});
gateway.once('error', error => { console.error(error.message); editor.kill(); process.exitCode = 1; });
for (const signal of ['SIGINT','SIGTERM']) {
  process.once(signal, () => {
    gateway.close();
    editor.kill();
  });
}
gateway.listen(port, host, () => console.log('MuluWrites · ' + origin));
