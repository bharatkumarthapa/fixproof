import test from 'node:test';
import assert from 'node:assert/strict';
import { windowsRoutes, linuxRoutes, readRoutes } from '../diagnostics/routes.js';
import { routingFinding, advice } from '../network/findings.js';
import { parseNetwork } from '../network/validate.js';

const table = lines => [
  '================', 'Interfaces', '================', 'Routes',
  '================', 'Active', ...lines, '================',
  'Persistent', '0.0.0.0 0.0.0.0 192.0.2.55 42'
].join('\r\n');

test('Count Windows defaults only and ignore persistent and more specific entries', () => {
  const value = windowsRoutes(table([
    '0.0.0.0 0.0.0.0 192.0.2.1 192.0.2.20 35',
    '0.0.0.0 128.0.0.0 On-link 192.0.2.20 1',
    '0.0.0.0 0.0.0.0 On-link 192.0.2.20 10'
  ]), 4);
  assert.deepEqual(value, { defaults: 2, gateways: 1, lowest: 10, tied: 1 });
  assert.doesNotMatch(JSON.stringify(value), /192\.0/);
});

test('IPv6 link-local next hop is a valid gateway and tied metrics stay visible', () => {
  const value = windowsRoutes(table(['7 40 ::/0 fe80::1', '8 40 ::/0 fe80::2', '2 1 ::1/128 On-link']), 6);
  assert.deepEqual(value, { defaults: 2, gateways: 2, lowest: 40, tied: 2 });
  assert.match(routingFinding({ipv6:value})[1], /tie/);
});

test('Unrecognized output is unavailable rather than an absent default', () => {
  assert.throws(() => windowsRoutes('unreadable', 4));
  assert.throws(() => windowsRoutes(table(['0.0.0.0 0.0.0.0 invalid']), 4));
  assert.equal(windowsRoutes(table(['127.0.0.0 255.0.0.0 On-link 127.0.0.1 35']),4).defaults,0);
  assert.equal(routingFinding({ipv4:null, ipv6:null})[0],'Unavailable');
});

test('Linux counts main-table unicast defaults including device routes', () => {
  const data = [
    {dst:'default', gateway:'192.0.2.1', metric:20},
    {dst:'default', dev:'test'},
    {dst:'default', type:'unreachable'},
    {dst:'192.0.2.0/24', dev:'test'}
  ];
  assert.deepEqual(linuxRoutes(JSON.stringify(data),4),{ defaults:2, gateways:1, lowest:0, tied:1, inactive:0 });
  assert.equal(linuxRoutes('[{"dst":"::/0","gateway":"fe80::1","metric":1024}]',6).lowest,1024);
  assert.throws(() => linuxRoutes('[{"dst":"default","nexthops":[]}]',4));
});

test('Fixed commands have no shell and failures stay isolated by family', async () => {
  const calls = [];
  const result = await readRoutes('linux', async (path, args, options) => {
    calls.push([path,args,options.shell,options.timeout]);
    if (args.includes('-6')) throw Error('sensitive');
    return {stdout:'[]'};
  });
  assert.deepEqual(calls, ['-4','-6'].map(flag => ['/usr/sbin/ip',['-j',flag,'route','show','table','main'],false,1800]));
  assert.equal(result.ipv6, null);
  assert.equal(result.ipv4.defaults, 0);
  assert.equal(routingFinding(result)[0], 'Partial');
  assert.deepEqual(await readRoutes('unsupported'), {ipv4:null,ipv6:null});
});

test('No default route does not imply all destinations are unreachable', () => {
  const missing = linuxRoutes('[]',4);
  const data = { adapters:1, ipv4:1, ipv6:0, local4:0, local6:0 };
  assert.match(advice({interfaces:data,routing:{ipv4:missing,ipv6:missing}})[1],/Specific routes/);
});

test('Report reader accepts old reports and drops gateway identifiers', () => {
  const base = {time:new Date().toISOString(), interfaces:null, resolvers:null, dns:'skipped'};
  const parse = row => parseNetwork(JSON.stringify({format:'fixproof/network/1', readings:[row]}))[0];
  assert.deepEqual(parse(base),base);
  const ipv4 = { defaults:1, gateways:1, lowest:35, tied:1, address:'private' };
  const sample = {...base,routing:{ipv4,ipv6:null}};
  assert.doesNotMatch(JSON.stringify(parse(sample)),/private/);
  for(const patch of [{gateways:2},{tied:0},{lowest:-1},{defaults:0}]) {
    assert.throws(() => parse({...base,routing:{ipv4:{...ipv4,...patch},ipv6:null}}));
  }
});
