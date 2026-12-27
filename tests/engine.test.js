import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../diagnostics/runner.js';
import { names, sample, compare } from '../diagnostics/engine.js';
import { readReport } from '../src/reports.js';

const fixture = {
  name: 'example',
  fields: { count: Number.isSafeInteger },
  read: () => ({
    evidence: { count: 3 }, attention: false, explanation: 'Example count.', action: 'Repeat.'
  })
};

test('A check can be registered and compared without changing the runner', () => {
  let count = 0;
  const engine = createEngine([{ ...fixture, read() {
    return { ...fixture.read(), evidence: { count: ++count }, status: 'override', extra: 'private' };
  }}]);
  assert.equal(count, 0);
  assert.deepEqual(engine.parse(['example', '--json']), { name: 'example', json: true, verify: false });
  assert.equal(engine.parse(['disk']), null);
  assert.throws(() => engine.sample('disk'), /Unknown check/);
  const before = engine.sample('example');
  assert.equal(before.status, 'observed');
  assert.equal('extra' in before, false);
  assert.deepEqual(engine.compare(before, engine.sample('example')), {
    outcome: 'measurements changed', delta: { count: 1 }
  });
});

test('Invalid and duplicate registrations fail before collection', () => {
  assert.throws(() => createEngine([fixture, fixture]), /Duplicate/);
  for (const patch of [{ name: '../file' }, { fields: {} }, { fields: { count: 1 } }, { read: null }]) {
    assert.throws(() => createEngine([{ ...fixture, ...patch }]), /Invalid/);
  }
});

test('Failed or malformed readings never leak raw errors or unexpected evidence', () => {
  for (const read of [
    () => { throw Error('private'); },
    () => ({ ...fixture.read(), attention: 'false' }),
    () => ({ ...fixture.read(), evidence: { count: 3, path: 'private' } }),
    () => ({ ...fixture.read(), evidence: { count: Infinity } })
  ]) {
    const result = createEngine([{ ...fixture, read }]).sample('example');
    assert.equal(result.status, 'unavailable');
    assert.equal(result.evidence, null);
    assert.doesNotMatch(JSON.stringify(result), /private/);
  }
});

test('Incomplete or out-of-range evidence cannot produce a misleading delta', () => {
  const before = { name: 'disk', status: 'observed', evidence: { availableMiB: 5, availablePercent: 50 } };
  for (const evidence of [{ availableMiB: 6 }, { availableMiB: 6, availablePercent: 101 },
    { availableMiB: -1, availablePercent: 50 }, { availableMiB: 6, availablePercent: 1.23 }]) {
    assert.deepEqual(compare(before, { ...before, evidence }), { outcome: 'inconclusive', delta: null });
  }
});

test('The built-in checks still produce reports the existing viewer accepts', () => {
  assert.deepEqual(names, ['addresses', 'disk', 'memory']);
  for (const name of names) {
    const before = sample(name);
    readReport(JSON.stringify({ format: 'fixproof/1', before }));
  }
});
