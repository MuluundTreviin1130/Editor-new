import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createGateway } from './gateway.mjs';

test('only the verified owner reaches the unchanged editor and its data routes', async () => {
  const upstream = createServer((req, res) => res.end(req.url === '/' ? '<html><body>editor</body></html>' : 'editor ' + req.url));
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const editorPort = upstream.address().port;
  const ownerEmail = 'owner@example.test';
  const origin = 'https://muluai.example.test';
  let emailVerified = false;
  const operations = [];
  const gateway = createGateway({origin, ownerEmail, editorPort, identity:async operation => {
    operations.push(operation);
    if (operation === 'lookup') return {users:[{email:ownerEmail, emailVerified}]};
    return {idToken:'fixture-only'};
  }});
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  const base = 'http://127.0.0.1:' + gateway.address().port;
  const post = (route, payload, headers) => fetch(base + route, {
    method:'POST', headers:{origin, 'content-type':'application/json', ...headers},
    body:JSON.stringify(payload),
  });
  try {
    const home = await fetch(base);
    assert.match(await home.text(), /Ein Editor für dein/);
    assert.equal((await fetch(base+'/demo/review.json')).status, 404);
    assert.equal((await fetch(base+'/demo/muluwrites-tour.webm')).status, 404);
    for (const path of ['/source', '/preview.pdf', '/project/image', '/project/export-zip', '/writing/shell.mjs']) {
      assert.equal((await fetch(base+path)).status, 401);
    }
    assert.equal((await fetch(base+'/editor', {redirect:'manual'})).headers.get('location'), '/?login=1');
    assert.equal((await fetch(base+'/editor-tour', {redirect:'manual'})).headers.get('location'), '/?login=1&next=tour');
    const payload = {email:ownerEmail, password:'disposable-test-passphrase'};
    assert.equal((await post('/account/register', payload, {origin:'https://outside.example.test'})).status, 403);
    assert.equal((await post('/account/register', {...payload, email:'outsider@example.test'})).status, 403);
    assert.deepEqual(operations, []);
    const setup = await post('/account/register', payload);
    assert.equal((await setup.json()).signedIn, false);
    assert.equal(setup.headers.get('set-cookie'), null);
    assert.deepEqual(operations, ['signUp', 'lookup', 'sendOobCode']);
    emailVerified = true;
    const login = await post('/account/login', payload);
    assert.equal((await login.json()).signedIn, true);
    assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal(await (await fetch(base+'/editor', {headers:{cookie}})).text(), 'editor /?ansicht=manuskript&mode=word');
    const tour = await (await fetch(base+'/editor-tour', {headers:{cookie}})).text();
    assert.match(tour, /editor-tour\.mjs/);
    assert.equal(await (await fetch(base+'/?ansicht=manuskript&doc=123', {headers:{cookie}})).text(), 'editor /?ansicht=manuskript&doc=123');
    assert.equal(await (await fetch(base+'/source', {headers:{cookie}})).text(), 'editor /source');
    await post('/account/logout', {}, {cookie});
    assert.equal((await fetch(base+'/source', {headers:{cookie}})).status, 401);
  } finally {
    gateway.close();
    upstream.close();
  }
});
