import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { busyPercent, cpuAsync } from '../diagnostics/cpu.js';
import { memoryAsync, memory } from '../diagnostics/memory.js';
import { systemUptime } from '../diagnostics/uptime.js';
import { runBatch } from '../diagnostics/engine.js';

const options = { signal: new AbortController().signal };
const core = (user, idle, sys = 0, nice = 0, irq = 0) => ({
  model: 'private', times: { user, idle, sys, nice, irq }
});

test('CPU uses elapsed time across cores, excluding counters from before the sample', () => {
  const before = [core(500, 100), core(30, 600)];
  const after = [core(550, 100), core(30, 750)];
  for (const os of ['win32', 'linux']) {
    assert.equal(busyPercent(before, after, os), 25);
    assert.equal(busyPercent([core(0, 0)], [core(0, 100)], os), 0);
    assert.equal(busyPercent([core(0, 0)], [core(0, 0, 50)], os), 100);
  }
  assert.equal(busyPercent([core(0, 0)], [core(10, 60, 10, 10, 10)], 'linux'), 40);
  assert.equal(busyPercent([core(0, 0)], [core(10, 60, 10, 0, 10)], 'win32'), 25);
});

test('CPU rejects empty, stale, reset or malformed counters and changed core counts', () => {
  const before = [core(1, 1)];
  assert.throws(() => busyPercent([], []));
  for (const after of [before, [core(0, 50)], [core(2, NaN)], [core(2, 2), core(2, 2)]]) {
    assert.throws(() => busyPercent(before, after));
  }
});

test('Aborting a CPU sample cancels the wait before a second read', async () => {
  let calls = 0;
  const controller = new AbortController();
  const sample = cpuAsync(controller, () => { calls++; return [core(0, 0)]; });
  controller.abort();
  await assert.rejects(sample, { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('Windows bytes and Linux KiB use the same MiB units and strict 10% threshold', async () => {
  for (const n of [0, 9, 10, 100]) {
    const win = await memoryAsync(options, 'win32', {
      freemem: () => n * 1048576, totalmem: () => 100 * 1048576
    });
    const linux = memory('linux', () => 'MemTotal: 102400 kB\nMemAvailable: ' + n * 1024 + ' kB\n');
    assert.deepEqual(win.evidence, { availableMiB: n, availablePercent: n });
    assert.deepEqual(linux.evidence, win.evidence);
    assert.equal(win.attention, n < 10);
    assert.equal(linux.attention, win.attention);
  }
});

test('Invalid memory and uptime are never converted into healthy readings', async () => {
  for (const value of [-1, Infinity, 101, NaN]) {
    await assert.rejects(memoryAsync(options, 'win32', { freemem: () => value, totalmem: () => 100 }));
  }
  for (const value of [-1, NaN, Infinity]) assert.throws(() => systemUptime(options, () => value));
  assert.deepEqual(systemUptime(options, () => 90061.9).evidence, { seconds: 90061 });
});

test('Already cancelled health batch returns no measurements', async () => {
  const readings = await runBatch(['cpu', 'memory', 'disk', 'uptime'], { signal: AbortSignal.abort() });
  assert.equal(readings.length, 4);
  assert.ok(readings.every(r => r.reason === 'cancelled' && r.evidence === null));
});

const cli = fileURLToPath(new URL('../diagnostics/health.js', import.meta.url));
const execute = promisify(execFile);
test('Health command rejects custom input before collection', async () => {
  for (const args of [['--json', '--json'], ['--target'], ['../']]) {
    await assert.rejects(execute(process.execPath, [cli, ...args]), e => e.code === 2 && e.stdout === '');
  }
});

test('Health JSON reports only the registered numeric fields on supported hosts', {
  skip: !['win32', 'linux'].includes(process.platform)
}, async () => {
  const { stdout } = await execute(process.execPath, [cli, '--json']);
  const { format, readings } = JSON.parse(stdout);
  assert.equal(format, 'fixproof/health/1');
  assert.deepEqual(readings.map(r => r.name), ['cpu', 'memory', 'disk', 'uptime']);
  const capacity = ['availableMiB', 'availablePercent'];
  assert.deepEqual(readings.map(r => Object.keys(r.evidence)), [['busyPercent'], capacity, capacity, ['seconds']]);
  assert.ok(readings.every(r => ['observed', 'review'].includes(r.status)));
});
