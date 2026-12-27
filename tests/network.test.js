import { parseNetwork } from '../network/validate.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { summarize, investigate, lookup } from '../diagnostics/network.js';
import { createApp } from '../server.js';
import { advice, findings } from '../network/findings.js';

const fixture = {
  privateName: [{ address: '169.254.1.2', mac: 'private' }, { address: 'fe80::1' }],
  vpn: [{ address: '192.0.2.2' }, { address: '2001:db8::1' }],
  loop: [{ address: '::1' }, { address: '127.0.0.1' }, { address: '0.0.0.0' },
    { address: '::' }, { address: '192.0.2.7', internal: true }]
};

test('Counts adapters once and separates link-local assignments', () => {
  assert.deepEqual(summarize(fixture), { adapters: 2, ipv4: 2, ipv6: 2, local4: 1, local6: 1 });
});

test('Local mode strips identifiers and never calls DNS', async () => {
  const result = await investigate(false, {
    interfaces: () => fixture, servers: () => ['192.0.2.3'],
    resolve: () => assert.fail('unexpected lookup')
  });
  assert.equal(result.dns, 'skipped');
  assert.equal(result.resolvers, 1);
  assert.doesNotMatch(JSON.stringify(result), /private|192\.0|fe80|vpn/);
});

test('Missing OS evidence is distinct from a count of zero', async () => {
  const fail = () => { throw Error('local-secret'); };
  const result = await investigate(false, { interfaces: fail, servers: fail });
  assert.equal(result.interfaces, null);
  assert.equal(result.resolvers, null);
  assert.equal(findings(result)[0].label, 'Unavailable');
  assert.doesNotMatch(JSON.stringify(result), /local-secret/);
  assert.equal(findings({ ...result, interfaces: summarize({}) })[0].label, 'Review');
});

test('Link-local only gets different advice from a missing adapter', () => {
  const result = { interfaces: summarize({ a: fixture.privateName }), dns: 'skipped', resolvers: 1 };
  assert.equal(findings(result)[1].label, 'Link-local only');
  assert.match(advice(result)[0], /local links/);
});

test('Opted-in lookup uses a single fixed name and drops DNS answers', async () => {
  let calls = 0;
  const status = await lookup(() => ({ resolve4: async host => {
    calls++;
    assert.equal(host, 'example.com');
    return ['192.0.2.1'];
  }}));
  assert.equal(status, 'answered');
  assert.equal(calls, 1);
});

test('DNS deadline cancels a stalled resolver', async () => {
  let cancelled = false;
  const status = await lookup(() => ({
    resolve4: () => new Promise(() => {}),
    cancel: () => { cancelled = true; }
  }), 10);
  assert.equal(status, 'timeout');
  assert.ok(cancelled);
});

test('DNS failures never expose raw error text', async () => {
  for (const [code, expected] of [['ENODATA', 'empty'], ['ETIMEOUT', 'timeout'], ['OTHER', 'failed']]) {
    const status = await lookup(() => ({ resolve4: async () => { throw Object.assign(Error('private'), { code }); }}));
    assert.equal(status, expected);
  }
});

async function localServer(t, run) {
  const server = createApp(run);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const host = '127.0.0.1:' + server.address().port;
  return (path, headers = {}, method = 'POST', body = '') => new Promise((resolve, reject) => {
    const req = request('http://' + host + path, {
      method, headers: { origin: 'http://' + host, 'x-fixproof': 'run', ...headers }
    }, res => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end(body);
  });
}

test('Reject cross-site requests, host mismatch, payloads, preflights and arbitrary targets', async t => {
  let calls = 0;
  const send = await localServer(t, () => { calls++; });
  for (const headers of [{ origin: 'https://example.org' }, { host: 'untrusted.invalid' }, { 'x-fixproof': '' }]) {
    assert.equal(await send('/check/dns', headers), 403);
  }
  assert.equal(await send('/check/dns', {}, 'POST', 'target'), 403);
  assert.equal(await send('/check/dns', {}, 'OPTIONS'), 404);
  assert.equal(await send('/check/dns?target=other'), 404);
  assert.equal(await send('/check/local', {}, 'GET'), 404);
  assert.equal(await send('/.git/config', {}, 'GET'), 404);
  assert.equal(await send('/diagnostics/network.js', {}, 'GET'), 404);
  assert.equal(calls, 0);
});

test('Only the explicit DNS route opts in and rapid repeats are limited', async t => {
  for (const scope of ['local', 'dns']) {
    const calls = [];
    const send = await localServer(t, optIn => { calls.push(optIn); return {}; });
    assert.equal(await send('/check/' + scope), 200);
    assert.equal(await send('/check/' + scope), 429);
    assert.deepEqual(calls, [scope === 'dns']);
  }
});

test('Exports round-trip without importing extra fields or invented recommendations', async () => {
  const report = await investigate(false, { interfaces: () => fixture, servers: () => [] });
  const input = {format: 'fixproof/network/1', readings: [{...report, action:'untrusted'}]};
  assert.deepEqual(parseNetwork(JSON.stringify(input)), [report]);
});
test('Reject contradictory counts, bad timestamps and oversized network reports', () => {
  const sample = { time: new Date().toISOString(), interfaces: summarize(fixture), dns: 'skipped', resolvers: 1 };
  for (const patch of [{time:'bad'}, {dns:'<script>'}, {resolvers:-1}, {interfaces:{...sample.interfaces,local4:99}}]) {
    assert.throws(() => parseNetwork(JSON.stringify({format:'fixproof/network/1',readings:[{...sample,...patch}]})));
  }
  assert.throws(() => parseNetwork(' '.repeat(17000)));
});
