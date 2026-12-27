import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { setImmediate as tick } from 'node:timers/promises';
import { createAsyncEngine } from '../diagnostics/async-runner.js';
import { runBatch, compare } from '../diagnostics/engine.js';
import { readReport } from '../src/reports.js';

const result = (count = 1) => ({
  attention: count === 0, evidence: { count }, explanation: 'Simulated.', action: 'Repeat.'
});
const check = (name, read = async () => result()) => ({
  name, read, fields: { count: Number.isSafeInteger }
});

test('Only two collectors run at once, with results in request order', async () => {
  const gates = Array.from({ length: 4 }, () => Promise.withResolvers());
  const started = [];
  const checks = gates.map((gate, i) => check('c' + i, async () => {
    started.push(i);
    await gate.promise;
    return result(i);
  }));
  const { runBatch } = createAsyncEngine(checks);
  const pending = runBatch(checks.map(c => c.name));
  await tick();
  assert.deepEqual(started, [0, 1]);
  gates[1].resolve();
  await tick();
  assert.deepEqual(started, [0, 1, 2]);
  gates[2].resolve();
  await tick();
  assert.deepEqual(started, [0, 1, 2, 3]);
  gates[3].resolve();
  gates[0].resolve();
  const readings = await pending;
  assert.deepEqual(readings.map(r => r.evidence.count), [0, 1, 2, 3]);
  assert.equal(readings[0].status, 'review');
});

test('Timeout signals the collector and a cooperative collector frees the slot', async () => {
  let aborted = false;
  const slow = check('slow', ({ signal }) => new Promise(resolve => {
    signal.addEventListener('abort', () => { aborted = true; resolve(result()); }, { once: true });
  }));
  const engine = createAsyncEngine([slow, check('next')], { concurrency: 1, timeoutMs: 15 });
  const [first, next] = await engine.runBatch(['slow', 'next']);
  assert.equal(aborted, true);
  assert.equal(first.reason, 'timeout');
  assert.equal(first.evidence, null);
  assert.equal(next.status, 'observed');
});

test('An uncooperative reader cannot oversubscribe the engine or overwrite a timeout', async () => {
  const gate = Promise.withResolvers();
  let calls = 0;
  const engine = createAsyncEngine([check('stuck', () => gate.promise),
    check('next', () => { calls++; return result(); })], { concurrency: 1, timeoutMs: 10 });
  const readings = await engine.runBatch(['stuck', 'next']);
  assert.deepEqual(readings.map(r => r.reason), ['timeout', 'capacity']);
  assert.equal((await engine.runBatch(['next']))[0].reason, 'capacity');
  assert.equal(calls, 0);
  gate.reject(Error('private'));
  await tick();
  assert.equal((await engine.runBatch(['next']))[0].status, 'observed');
  assert.equal(readings[0].reason, 'timeout');
});

test('Cancellation stops active work, skips queued work and releases listeners', async () => {
  const controller = new AbortController();
  const { signal } = controller;
  const started = [];
  const checks = ['one', 'two', 'three'].map(name => check(name, ({ signal }) => {
    started.push(signal);
    return new Promise(resolve => signal.addEventListener('abort', () => resolve(result())));
  }));
  const engine = createAsyncEngine(checks);
  const names = checks.map(c => c.name);
  const pending = engine.runBatch(names, { signal });
  await tick();
  await assert.rejects(engine.runBatch(names), /progress/);
  controller.abort(Error('private'));
  const readings = await pending;
  assert.equal(started.length, 2);
  assert.ok(started.every(s => s.aborted));
  assert.deepEqual(readings.map(r => r.reason), Array(3).fill('cancelled'));
  assert.doesNotMatch(JSON.stringify(readings), /private/);
  assert.equal(getEventListeners(signal, 'abort').length, 0);
  assert.deepEqual((await engine.runBatch(names, { signal })).map(r => r.reason), Array(3).fill('cancelled'));
  assert.equal(started.length, 2);
});

test('One failure or invalid reading leaves the other results intact', async () => {
  const engine = createAsyncEngine([
    check('failed', async () => { throw Error('private'); }),
    check('invalid', () => result(Infinity)), check('good')
  ]);
  const controller = new AbortController();
  const readings = await engine.runBatch(['failed', 'invalid', 'good'], { signal: controller.signal });
  assert.deepEqual(readings.map(r => r.status), ['unavailable', 'unavailable', 'observed']);
  assert.doesNotMatch(JSON.stringify(readings), /private/);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
});

test('Reject invalid limits or selections before any work starts', async () => {
  let calls = 0;
  const checks = [check('ok', () => { calls++; return result(); })];
  for (const options of [{ concurrency: 0 }, { concurrency: 1.5 }, { concurrency: 9 },
    { timeoutMs: 0 }, { timeoutMs: Infinity }, { timeoutMs: 2147483648 }]) {
    assert.throws(() => createAsyncEngine(checks, options), RangeError);
  }
  const engine = createAsyncEngine(checks);
  for (const names of [['ok', 'unknown'], ['ok', 'ok'], 'ok']) {
    await assert.rejects(engine.runBatch(names));
  }
  await assert.rejects(engine.runBatch(['ok'], { signal: {} }));
  assert.deepEqual(await engine.runBatch([]), []);
  assert.equal(calls, 0);
});

test('Local async collectors produce compatible readings for comparison and import', async () => {
  const [disk, memory] = await runBatch(['disk', 'memory']);
  assert.ok(disk.evidence);
  assert.equal(compare(disk, disk).outcome, 'no measured change');
  for (const before of [disk, memory]) readReport(JSON.stringify({ format: 'fixproof/1', before }));
  if (process.platform === 'win32') assert.ok(memory.evidence);
  else if (process.platform !== 'linux') assert.equal(memory.status, 'unavailable');
});

test('Cancelling a later check preserves completed results and the original selection', async () => {
  const controller = new AbortController();
  const gate = Promise.withResolvers();
  const engine = createAsyncEngine([check('first'), check('second', ({ signal }) => {
    gate.resolve();
    return new Promise(resolve => signal.addEventListener('abort', () => resolve(result())));
  })], { concurrency: 1 });
  const names = ['first', 'second'];
  const pending = engine.runBatch(names, { signal: controller.signal });
  names.pop();
  await gate.promise;
  controller.abort();
  const [first, second] = await pending;
  assert.equal(first.status, 'observed');
  assert.equal(second.reason, 'cancelled');
});
