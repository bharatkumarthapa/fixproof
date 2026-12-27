import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, delayText } from '../network/quality.js';
import { parseEcho, sampleGateway } from '../diagnostics/quality.js';
import { investigate } from '../diagnostics/network.js';
import { parseNetwork } from '../network/validate.js';

const ip = '192.168.50.1';
const interfaces = { demo:[{address:'192.168.50.10',cidr:'192.168.50.10/24'}] };
const windows = values => values.map(ms => ms === null ? 'Request timed out.' :
  'Reply from ' + ip + ': bytes=32 time' + (ms === '<1' ? ms : '=' + ms) + 'ms TTL=64').join('\r\n');
const linux = '64 bytes from ' + ip + ': icmp_seq=4 ttl=64 time=3.5 ms\n' +
  '64 bytes from ' + ip + ': icmp_seq=1 ttl=64 time=1.25 ms\n' +
  '5 packets transmitted, 2 received, 60% packet loss';

test('Mean latency, echo loss and successive absolute difference have distinct denominators', () => {
  assert.deepEqual(analyze([2,2,1,2,2]), { replies:5, pairs:4, below:0, latency:1.8, loss:0, jitter:0.5 });
});
test('Missing replies are neither zero latency nor consecutive replies', () => {
  assert.deepEqual(analyze([10,12,null,20,24]), {replies:4,pairs:2,below:0,latency:16.5,loss:20,jitter:3});
  assert.equal(analyze([2,null,5,null,1]).jitter,null);
  assert.equal(analyze([0,0,0,0,0]).jitter,0);
});
test('All timeouts have no latency or jitter', () => {
  assert.deepEqual(analyze(Array(5).fill(null)),{replies:0,pairs:0,below:0,latency:null,loss:100,jitter:null});
});
test('Windows keeps sub-millisecond limits and reports estimates', () => {
  const samples = ['<1',1,2,null,4];
  assert.deepEqual(parseEcho(windows(samples),ip,true),samples);
  const stats = analyze(samples);
  assert.equal(delayText(stats.latency, stats),'≈1.875 ms');
  const fast = analyze(Array(5).fill('<1'));
  assert.equal(delayText(fast.jitter,fast),'<1 ms');
});
test('Linux uses sequence numbers to restore order and identify gaps', () => {
  assert.deepEqual(parseEcho(linux,ip,false),[1.25,null,null,3.5,null]);
});
test('Partial, unreachable and inconsistent command output cannot become fabricated loss', () => {
  assert.throws(()=>parseEcho('Destination host unreachable.',ip,true));
  assert.throws(()=>parseEcho(windows([1,2]),ip,true));
  assert.throws(()=>parseEcho(linux.replace('2 received','3 received'),ip,false));
  assert.throws(()=>parseEcho(linux, '192.168.50.9', false));
});
test('Sampling is bounded, local and has no user-controlled command arguments', async () => {
  let calls = 0;
  const run = async (path,args,options) => {
    calls++;
    assert.equal(path,'/usr/bin/ping');
    assert.deepEqual(args,['-4','-n','-c','5','-W','2',ip]);
    assert.equal(options.shell,false);
    assert.equal(options.timeout,12000);
    return { stdout:linux };
  };
  assert.equal((await sampleGateway('192.168.51.1',interfaces,run,'linux')).gateway,'ineligible');
  const report = await sampleGateway(ip,interfaces,run,'linux');
  assert.equal(report.gateway,'reply');
  assert.equal(calls,1);
  assert.ok(!JSON.stringify(report).includes(ip));
});
test('Process failure and a valid no-reply exit remain distinct', async () => {
  const fail = async () => {throw {killed:true,code:1,stdout:linux};};
  assert.deepEqual(await sampleGateway(ip,interfaces,fail,'linux'),{gateway:'unavailable'});
  const noReply = async () => {throw {code:1,stdout:'5 packets transmitted, 0 received, 100% packet loss'};};
  assert.deepEqual(await sampleGateway(ip,interfaces,noReply,'linux'),{gateway:'noReply',samples:Array(5).fill(null)});
});
test('Five-ping run replaces single ping and does not turn on DNS or HTTPS', async () => {
  const routes = async (_,__,capture) => {
    capture(ip);
    return {ipv4:{defaults:1,gateways:1,lowest:5,tied:1},ipv6:null};
  };
  const forbidden = () => assert.fail('Unexpected operation');
  const reading = await investigate({quality:true,gateway:true},{
    routes, interfaces:()=>interfaces, measure:async target=>{
      assert.equal(target,ip);
      return {gateway:'reply',samples:[2,2,1,2,2]};
    },ping:forbidden, resolve:forbidden, web:forbidden,servers:()=>[]
  });
  const encode = patch=>JSON.stringify({format:'fixproof/network/1',readings:[{...reading,...patch}]});
  assert.deepEqual(parseNetwork(encode({loss:99,jitter:88})),[reading]);
  for(const samples of [[1,2], [1,1,-1,1,1], [1,1,'raw',1,1],Array(5).fill(null)]) {
    assert.throws(()=>parseNetwork(encode({samples})));
  }
});
