import test from 'node:test';
import assert from 'node:assert/strict';
import { addresses } from '../diagnostics/addresses.js';
import { disk } from '../diagnostics/disk.js';
import { memory } from '../diagnostics/memory.js';
import { parse, compare } from '../diagnostics/engine.js';
import { readReport } from '../src/reports.js';

test('No arbitrary target, path, duplicate flags or unknown checks', () => {
  for (const args of [['addresses','host'],['disk','/etc'],['disk','--json','--json'],['constructor'],[]]) {
    assert.equal(parse(args), null);
  }
  assert.equal(parse(['disk','--verify','--json']).verify, true);
});
test('Only external address counts survive projection', () => {
  const result = addresses(() => ({secret: [{internal:true, family:'IPv4'},
    {internal:false, family:'IPv6', address:'2001:db8::1'}]}));
  assert.deepEqual(result.evidence, { ipv4:0, ipv6:1 });
  assert.ok(!JSON.stringify(result).includes('secret'));
  assert.doesNotMatch(JSON.stringify(result), /2001:db8/);
  assert.ok(addresses(() => ({})).attention);
});
test('Disk uses unprivileged availability and a strict boundary', () => {
  const check = bavail => disk(() => ({ blocks:100n, bsize:1048576n, bavail }));
  assert.equal(check(10n).attention, false);
  assert.equal(check(9n).attention, true);
  assert.throws(() => check(101n));
});
test('Linux uses available memory, not free memory', () => {
  const result = memory('linux', path => {
    assert.equal(path, '/proc/meminfo');
    return 'MemTotal: 204800 kB\nMemFree: 0 kB\nMemAvailable: 51200 kB\n';
  });
  assert.deepEqual(result.evidence, { availableMiB:50, availablePercent:25 });
  assert.throws(() => memory('linux', () => 'MemTotal: 1024 kB'));
  assert.throws(() => memory('win32'));
});
const before = {name:'disk', time:'2026-01-01T00:00:00.000Z', status:'review',
  evidence:{availableMiB:90, availablePercent:9.1}};
const after = {...before, status:'observed', evidence:{availableMiB:120, availablePercent:12}};
const report = {format:'fixproof/1', before, after};
test('Comparison measures change without claiming resolution', () => {
  assert.deepEqual(compare(before,after), {outcome:'review condition cleared',delta:{availableMiB:30,availablePercent:2.9}});
  assert.equal(compare(before,before).outcome,'no measured change');
  assert.equal(compare(before,{...after,evidence:null}).outcome,'inconclusive');
});
test('Imported advice and comparison text are ignored', () => {
  const view = readReport(JSON.stringify({...report, before:{...before, action:'untrusted'}, comparison:'untrusted'}));
  assert.ok(!JSON.stringify(view).includes('untrusted'));
  assert.deepEqual(view.after.values, [120,12]);
});
test('Reject inconsistent, malformed and oversized reports', () => {
  for (const patch of [{name:'addresses'}, {status:'review'}, {time:'bad'}, {evidence:null},
    {evidence:{availableMiB:'<img>',availablePercent:20}}, {evidence:{availableMiB:1,availablePercent:101}}]) {
    assert.throws(() => readReport(JSON.stringify({...report, after:{...after,...patch}})));
  }
  assert.throws(() => readReport(' '.repeat(16385)+JSON.stringify(report)));
});
