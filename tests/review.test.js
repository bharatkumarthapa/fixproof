import test from 'node:test';
import assert from 'node:assert/strict';
import { pingGateway } from '../diagnostics/connectivity.js';
import { parseNetwork } from '../network/validate.js';
import { linuxRoutes } from '../diagnostics/routes.js';
import { advice, findings, routingFinding, probeChange } from '../network/findings.js';
import { addresses } from '../diagnostics/addresses.js';
import { readReport } from '../src/reports.js';
import { measure } from '../network/speed.js';

const host = { test: [{ address: '192.168.50.21', cidr: '192.168.50.21/24' }] };
const ipv4 = { defaults: 1, gateways: 1, tied: 1, lowest: 30 };
const reading = {
  time: '2026-01-01T00:00:00.000Z',
  interfaces: { adapters: 1, ipv4: 1, ipv6: 0, local4: 0, local6: 0 },
  routing: { ipv4, ipv6: null },
  gateway: 'reply',
  dns: 'skipped',
  https: 'skipped',
  resolvers: 1,
};
const parse = (patch) =>
  parseNetwork(
    JSON.stringify({ format: 'fixproof/network/1', readings: [{ ...reading, ...patch }] }),
  );

test('Windows tool failures are not ping loss', async () => {
  const original = process.env.SystemRoot;
  try {
    process.env.SystemRoot ||= '/Windows';
    for (const [stdout, killed, expected] of [
      ['General failure.', false, 'unavailable'],
      ['', true, 'unavailable'],
      ['Request timed out.', false, 'noReply'],
    ]) {
      const run = async () => {
        throw { code: 1, killed, stdout };
      };
      assert.equal(await pingGateway('192.168.50.1', host, run, 'win32'), expected);
    }
  } finally {
    if (original === undefined) delete process.env.SystemRoot;
  }
});
test('Reject impossible gateway and route combinations', () => {
  for (const patch of [
    { gateway: 'ambiguous' },
    { gateway: 'noGateway' },
    { interfaces: null },
    { interfaces: { ...reading.interfaces, adapters: 0, ipv4: 0 } },
    { interfaces: { ...reading.interfaces, ipv4: 0, ipv6: 1 } },
    { routing: { ipv4: { ...ipv4, defaults: 2 }, ipv6: null } },
  ])
    assert.throws(() => parse(patch));
  assert.deepEqual(parse({}), [reading]);
});
test('Linux inactive defaults cannot supply a gateway', () => {
  for (const flag of ['dead', 'linkdown']) {
    const hops = [];
    const route = linuxRoutes(
      JSON.stringify([{ dst: 'default', gateway: '192.168.50.1', flags: [flag] }]),
      4,
      (ip) => hops.push(ip),
    );
    assert.equal(route.defaults, 0);
    assert.equal(route.inactive, 1);
    assert.deepEqual(hops, []);
    assert.match(routingFinding({ ipv4: route })[1], /inactive/);
  }
});
test('DNS timeout remains visible alongside multiple routes', () => {
  const summary = advice({
    ...reading,
    gateway: 'ambiguous',
    dns: 'timeout',
    https: 'noDns',
    routing: { ipv4: { ...ipv4, defaults: 2 }, ipv6: null },
  }).join(' ');
  assert.match(summary, /DNS/i);
  assert.match(summary, /multiple/i);
});
test('Missing route tables warn about incomplete evidence', () => {
  assert.match(
    advice({ ...reading, gateway: 'skipped', routing: { ipv4: null, ipv6: null } }).join(' '),
    /unavailable|incomplete/i,
  );
});
test('CLI ignores unspecified addresses', () => {
  assert.equal(
    addresses(() => ({ test: [{ address: '0.0.0.0', family: 'IPv4' }] })).evidence.ipv4,
    0,
  );
});
test('Recognize unavailable CLI evidence without accepting untrusted advice', () => {
  const report = readReport(
    JSON.stringify({
      format: 'fixproof/1',
      before: {
        time: reading.time,
        name: 'memory',
        status: 'unavailable',
        evidence: null,
        action: 'untrusted',
      },
    }),
  );
  assert.equal(report.before.unavailable, true);
  assert.ok(!JSON.stringify(report).includes('untrusted'));
});
test('HTTP 200 with an error page is not upload success', async () => {
  const send = async (url, opt) =>
    opt.method === 'GET'
      ? new Response(new Uint8Array(Number(new URL(url).searchParams.get('bytes'))))
      : new Response('<html>Error</html>', { headers: { 'Content-Type': 'text/html' } });
  let clock = 0;
  await assert.rejects(
    measure(
      new AbortController().signal,
      () => {},
      send,
      () => (clock += 100),
    ),
  );
});

test('Older reports distinguish unrecorded probes from deliberately skipped checks', () => {
  const [legacy] = parse({ gateway: undefined, https: undefined });
  assert.equal(findings(legacy)[3].label, 'Not recorded');
  assert.equal(findings(legacy)[6].label, 'Not recorded');
});

test('Linux prefers only eligible defaults when a VPN and an inactive default coexist', () => {
  const rows = [
    { dst: 'default', dev: 'vpn', gateway: '192.168.1.1', flags: ['linkdown'] },
    { dst: 'default', dev: 'eth', gateway: '192.168.2.1', metric: 42 },
    { dst: '0.0.0.0/1', dev: 'other' },
  ];
  const hops = [];
  const result = linuxRoutes(JSON.stringify(rows), 4, (hop) => hops.push(hop));
  assert.deepEqual(hops, ['192.168.2.1']);
  assert.equal(result.lowest, 42);
});
test('Reject an unexpected plain upload response and timings below resolution', async () => {
  const send = async (url, opt) =>
    opt.method === 'GET'
      ? new Response(new Uint8Array(Number(new URL(url).searchParams.get('bytes'))))
      : new Response('Error');
  for (const elapsed of [0.1, 100]) {
    let t = 0;
    await assert.rejects(
      measure(
        new AbortController().signal,
        () => {},
        send,
        () => (t += elapsed),
      ),
      elapsed < 1 ? /Timing resolution/ : /Unexpected upload/,
    );
  }
});

test('Gateway evidence survives combined DNS and HTTPS outcomes', () => {
  for (const [dns, https] of [
    ['answered', 'ok'],
    ['answered', 'failed'],
    ['timeout', 'noDns'],
    ['answered', 'skipped'],
  ]) {
    for (const count of [0, 1, 4, 5]) {
      const samples = Array.from({ length: 5 }, (_, i) => (i < count ? 2 : null));
      const summary = advice({
        ...reading,
        samples,
        gateway: count ? 'reply' : 'noReply',
        dns,
        https,
      }).join(' ');
      assert.ok(summary.includes(count + ' of 5'), summary);
      if (https === 'ok') assert.match(summary, /HTTPS/);
      if (dns === 'timeout') assert.match(summary, /DNS/);
    }
  }
});
test('Quality preview describes all five requests', () => {
  assert.match(findings(null, false, true, false, true)[3].detail, /Five/);
  assert.match(findings(null, false, true)[3].detail, /One/);
});
test('An observed zero inactive routes remains distinct from unknown', () => {
  assert.equal(linuxRoutes('[]', 4).inactive, 0);
  assert.equal(parse({})[0].routing.ipv4.inactive, undefined);
});

test('Only compare matching gateway measurements', () => {
  const five = { ...reading, samples: [1, 2, 3, 4, 5] };
  const one = { ...reading, samples: [1, null, null, null, null] };
  assert.equal(probeChange('gateway', reading, five), 'Different tests');
  assert.equal(probeChange('gateway', five, one), '-4 replies');
  assert.equal(probeChange('gateway', one, five), '+4 replies');
  assert.equal(probeChange('gateway', reading, reading), 'Same');
  assert.equal(probeChange('gateway', reading, { ...reading, gateway: 'skipped' }), '—');
  assert.equal(
    probeChange('dns', { ...reading, dns: 'empty' }, { ...reading, dns: 'answered' }),
    'Changed',
  );
});

test('Successful HTTPS summaries distinguish partial, missing and complete gateway replies', () => {
  const title = (samples) =>
    advice({
      ...reading,
      dns: 'answered',
      https: 'ok',
      gateway: samples.every((ms) => ms === null) ? 'noReply' : 'reply',
      samples,
    })[0];
  assert.match(title([14, 18, null, 22, null]), /HTTPS worked, but some pings went unanswered/);
  assert.equal(title(Array(5).fill(null)), 'HTTPS worked without a ping reply');
  assert.equal(title([10, 12, 14, 12, 12]), 'HTTPS verified for one site');
});
