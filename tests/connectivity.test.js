import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { eligibleGateway, pingGateway, checkWeb } from '../diagnostics/connectivity.js';
import { investigate } from '../diagnostics/network.js';
import { parseNetwork } from '../network/validate.js';
import { advice } from '../network/findings.js';

const adapters = { example: [{ address: '192.168.50.21', cidr: '192.168.50.21/24', internal: false }] };
const hop = '192.168.50.1';
const fixture = {
  interfaces: () => adapters,
  servers: () => [],
  routes: async (_, __, capture) => {
    capture(hop);
    return { ipv4: { defaults: 1, gateways: 1, lowest: 30, tied: 1 }, ipv6: null };
  },
  resolve: async (_, __, capture) => { capture('93.184.216.34'); return 'answered'; },
  ping: async () => 'reply',
  web: async () => 'ok'
};
const unexpected = () => assert.fail('unexpected probe');

test('No probe runs without opt-in', async () => {
  const reading = await investigate(false, { ...fixture, ping: unexpected, web: unexpected, resolve: unexpected });
  assert.deepEqual([reading.gateway,reading.dns,reading.https], ['skipped','skipped','skipped']);
});
test('Gateway must be a different private host on the current subnet', () => {
  assert.ok(eligibleGateway(hop, adapters));
  for (const value of ['192.168.50.0','192.168.50.255','192.168.50.21','192.168.51.1','127.0.0.1','8.8.8.8','-t','::1']) {
    assert.equal(eligibleGateway(value, adapters), false);
  }
});
test('Missing and ambiguous routes never trigger a ping', async () => {
  for (const [ipv4, expected] of [[null,'unavailable'],[{defaults:2,gateways:2},'ambiguous'],[{defaults:1,gateways:0},'noGateway']]) {
    const result = await investigate({gateway:true}, { ...fixture, routes:async()=>({ipv4}), ping:unexpected });
    assert.equal(result.gateway, expected);
  }
});
test('Linux ping is bounded to a single packet without a shell', async () => {
  const status = await pingGateway(hop, adapters, async (path,args,options) => {
    assert.equal(path, '/usr/bin/ping');
    assert.deepEqual(args, ['-4','-n','-c','1','-W','2',hop]);
    assert.equal(options.shell, false);
    assert.ok(options.timeout < 3000);
    return {stdout:''};
  }, 'linux');
  assert.equal(status, 'reply');
});
test('Windows unreachable message is not a successful echo reply', async () => {
  const prior = process.env.SystemRoot;
  try {
    process.env.SystemRoot ||= '/Windows';
    for (const [stdout,status] of [['Destination host unreachable.','noReply'],['Reply from '+hop+': bytes=32 time=1ms TTL=64','reply']]) {
      assert.equal(await pingGateway(hop,adapters,async()=>({stdout}),'win32'),status);
    }
  } finally {
    if (prior === undefined) delete process.env.SystemRoot;
  }
});
test('HTTPS excludes private and special DNS answers before opening a socket', async () => {
  for (const value of [hop,'127.0.0.1','::1','169.254.169.254','100.64.0.5','224.0.0.1','192.0.2.1','abc']) {
    assert.equal(await checkWeb(value,unexpected),'blocked');
  }
});
test('Failed DNS prevents the HTTPS request', async () => {
  const result = await investigate({https:true}, { ...fixture, resolve:async()=> 'timeout', web:unexpected });
  assert.equal(result.https,'noDns');
});
test('HTTPS pins the validated answer, checks the hostname and never follows redirects', async () => {
  for (const [statusCode,expected] of [[200,'ok'],[302,'response'],[503,'response']]) {
    const calls = [];
    const status = await checkWeb('93.184.216.34', (options, callback) => {
      calls.push(options);
      return Object.assign(new EventEmitter(), {
        end() { callback({statusCode,resume(){},headers:{ location:'https://other.invalid/' }}); }, destroy(){}
      });
    });
    assert.equal(status,expected);
    assert.equal(calls.length,1);
    assert.equal(calls[0].hostname,'93.184.216.34');
    assert.equal(calls[0].method,'HEAD');
    assert.equal(calls[0].servername,'example.com');
    assert.equal(calls[0].headers.Host,'example.com');
    assert.equal(calls[0].rejectUnauthorized,true);
  }
});
test('Timeout aborts a hung request and TLS failures stay distinct', async () => {
  for (const mode of ['timeout','tls']) {
    let destroyed = false;
    const result = await checkWeb('93.184.216.34', () => Object.assign(new EventEmitter(), {
      end(){ if (mode === 'tls') this.emit('error',{code:'CERT_HAS_EXPIRED'}); },
      destroy(){ destroyed = true; }
    }), 10);
    assert.equal(result, mode);
    assert.ok(destroyed);
  }
});
test('HTTPS can work when a gateway does not reply. Reports omit targets and reject unknown states', async () => {
  const reading = await investigate({gateway:true,https:true}, { ...fixture, ping:async()=> 'noReply' });
  assert.match(advice(reading)[0],/HTTPS worked/);
  const encode = value => JSON.stringify({ format:'fixproof/network/1', readings:[value] });
  assert.doesNotMatch(encode(reading),/192\.168|93\.184/);
  assert.deepEqual(parseNetwork(encode(reading)), [reading]);
  assert.throws(() => parseNetwork(encode({...reading, gateway:'fake'})));
  assert.throws(() => parseNetwork(encode({...reading, dns:'skipped'})));
});
