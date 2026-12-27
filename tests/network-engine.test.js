import { readRoutes } from '../diagnostics/routes.js';
import { pingGateway, checkWeb } from '../diagnostics/connectivity.js';
import { sampleGateway } from '../diagnostics/quality.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { createScheduler } from '../diagnostics/async-runner.js';
import { investigate, lookup } from '../diagnostics/network.js';
import { parseNetwork } from '../network/validate.js';
import { createApp } from '../server.js';

function fixture(calls) {
  return {
    interfaces: () => ({ privateAdapter: [{ address: '192.168.1.2' }] }),
    servers: () => ['192.168.1.3'],
    routes: async (_, __, capture) => {
      calls.push('routes');
      capture('192.168.1.1');
      return { ipv4: { defaults: 1, gateways: 1, lowest: 5, tied: 1 }, ipv6: null };
    },
    resolve: async (_, __, capture) => {
      calls.push('dns');
      capture('192.0.2.1');
      return 'answered';
    },
    ping: async () => { calls.push('ping'); return 'reply'; },
    measure: async () => {
      calls.push('quality');
      return { gateway: 'reply', samples: [2, 3, 2, 3, 2], private: 'private' };
    },
    web: async () => { calls.push('https'); return 'ok'; }
  };
}

function verify(reading) {
  const report = JSON.stringify({ format: 'fixproof/network/1', readings: [reading] });
  assert.doesNotMatch(report, /private|192\./);
  assert.deepEqual(parseNetwork(report), [reading]);
}

test('All nine scopes run only consented operations and preserve the report format', async () => {
  for (const local of ['', 'gateway', 'quality']) {
    for (const external of ['', 'dns', 'https']) {
      const calls = [];
      const options = {};
      if (local) options[local] = true;
      if (external) options[external] = true;
      const flags = local || external === 'https' ? options : external === 'dns';
      const reading = await investigate(flags, fixture(calls));
      const expected = ['routes'];
      if (local) expected.push(local === 'gateway' ? 'ping' : 'quality');
      if (external) expected.push('dns');
      if (external === 'https') expected.push('https');
      assert.deepEqual(calls.slice().sort(), expected.sort());
      if (external === 'https') assert.ok(calls.indexOf('dns') < calls.indexOf('https'));
      verify(reading);
    }
  }
});

test('Both chains start independently and a gateway failure preserves routes and HTTPS', async () => {
  const calls = [];
  const deps = fixture(calls);
  const gate = Promise.withResolvers();
  const routes = deps.routes;
  deps.routes = async (...args) => { await gate.promise; return routes(...args); };
  deps.ping = async () => { throw Error('private'); };
  const pending = investigate({ gateway: true, https: true }, deps);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['dns', 'https']);
  gate.resolve();
  const report = await pending;
  assert.equal(report.gateway, 'unavailable');
  assert.equal(report.routing.ipv4.defaults, 1);
  assert.equal(report.https, 'ok');
  verify(report);
});

test('Deadlines keep prior evidence and prevent late follow-up operations', async () => {
  for (const stage of ['routes', 'resolve', 'web', 'measure']) {
    const calls = [];
    const deps = fixture(calls);
    const schedule = createScheduler({ timeoutMs: 20 });
    deps.schedule = (jobs, signal) => schedule(jobs.map(({ run }) => ({ run })), signal);
    let aborted = false;
    const original = deps[stage];
    deps[stage] = async (...args) => {
      await new Promise(resolve => args.at(-1).addEventListener('abort', () => {
        aborted = true;
        resolve();
      }, { once: true }));
      return original(...args);
    };
    const reading = await investigate({ quality: true, https: true }, deps);
    assert.ok(aborted);
    if (stage === 'routes') assert.ok(!calls.includes('quality'));
    if (stage === 'resolve') assert.ok(!calls.includes('https'));
    assert.equal(reading.dns, stage === 'resolve' ? 'timeout' : 'answered');
    assert.equal(reading.https, stage === 'resolve' ? 'noDns' : stage === 'web' ? 'timeout' : 'ok');
    assert.equal(reading.gateway, ['routes', 'measure'].includes(stage) ? 'unavailable' : 'reply');
    if (stage === 'measure') assert.equal(reading.routing.ipv4.defaults, 1);
    verify(reading);
  }
});

test('Cancelling before a run prevents collection and cancelling DNS stops the resolver', async () => {
  const calls = [];
  await assert.rejects(investigate(true, fixture(calls), AbortSignal.abort()), { name: 'AbortError' });
  assert.deepEqual(calls, []);
  const controller = new AbortController();
  const pending = lookup(() => ({
    resolve4: () => new Promise(() => {}),
    cancel: () => calls.push('cancel')
  }), 3000, undefined, controller.signal);
  controller.abort();
  assert.equal(await pending, 'failed');
  assert.deepEqual(calls, ['cancel']);
});

test('Closing a loopback request aborts both jobs before either follow-up', { timeout: 3000 }, async t => {
  const calls = [];
  const deps = fixture(calls);
  const started = Promise.withResolvers();
  const ended = Promise.withResolvers();
  const signals = [];
  deps.routes = deps.resolve = (_, __, capture, signal) => new Promise(resolve => {
    signals.push(signal);
    signal.addEventListener('abort', () => resolve(null), { once: true });
    if (signals.length === 2) started.resolve();
  });
  const server = createApp(async (flags, signal) => {
    try { return await investigate(flags, deps, signal); }
    finally { ended.resolve(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const req = request(origin + '/check/gateway-https', {
    method: 'POST', headers: { origin, 'x-fixproof': 'run' }
  });
  req.on('error', () => {});
  req.end();
  await started.promise;
  req.destroy();
  await ended.promise;
  assert.ok(signals.every(signal => signal.aborted));
  assert.deepEqual(calls, []);
});

test('Native route, ping, quality and HTTPS adapters forward cancellation to their I/O', async () => {
  const controller = new AbortController();
  const forwarded = [];
  const run = async (_, __, options) => {
    forwarded.push(options.signal);
    return { stdout: '[]' };
  };
  const adapters = { test: [{ address: '192.168.1.2', cidr: '192.168.1.2/24' }] };
  await readRoutes('linux', run, undefined, controller.signal);
  await pingGateway('192.168.1.1', adapters, run, 'linux', controller.signal);
  await sampleGateway('192.168.1.1', adapters, run, 'linux', controller.signal);
  await checkWeb('93.184.216.34', options => {
    forwarded.push(options.signal);
    throw Error('Simulated transport');
  }, 100, controller.signal);
  assert.equal(forwarded.length, 5);
  assert.ok(forwarded.every(signal => signal === controller.signal));
});
