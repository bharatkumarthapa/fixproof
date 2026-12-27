import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { healthReport } from '../health-report.js';

function snapshot(minute, seconds, busyPercent = 45) {
  const time = new Date(Date.UTC(2026, 1, 1, 12, minute)).toISOString();
  return { format: 'fixproof/health/1', readings: [
    { name: 'cpu', evidence: { busyPercent } },
    { name: 'memory', evidence: { availableMiB: 200, availablePercent: 20 } },
    { name: 'disk', evidence: { availableMiB: 80, availablePercent: 8 }, status: 'review' },
    { name: 'uptime', evidence: { seconds } }
  ].map(r => ({ time, status: 'observed', ...r, explanation: 'untrusted' })) };
}

test('Paired and reverse-selected snapshots calculate the same signed changes', () => {
  const first = snapshot(0, 600, 70.1);
  const last = snapshot(1, 660, 45.2);
  last.readings[1].evidence = { availableMiB: 305, availablePercent: 30.5 };
  last.readings[2].evidence = { availableMiB: 60, availablePercent: 6 };
  const report = healthReport([last, first]);
  assert.deepEqual(report, healthReport([{ format: 'fixproof/health/2', before: first.readings,
    after: last.readings, comparison: 'untrusted' }]));
  assert.deepEqual(report.rows.map(r => r.cells[2]),
    ['-24.9 pp', '+105 MiB', '+10.5 pp', '-20 MiB', '-2 pp', 'No restart indicated']);
  assert.doesNotMatch(JSON.stringify(report), /untrusted/);
  assert.match(report.notes.join(' '), /disk space/);
});

test('A drop in uptime or uptime shorter than the elapsed gap suggests a restart', () => {
  for (const seconds of [10, 70]) {
    const result = healthReport([snapshot(0, 60), snapshot(3, seconds)]);
    assert.equal(result.rows.at(-1).cells[2], 'Possible restart');
    assert.match(result.notes.join(' '), /same system/);
  }
});

test('Missing evidence remains distinct from zero in snapshots and pairs', () => {
  const last = snapshot(1, 70, 0);
  Object.assign(last.readings[1], { status: 'unavailable', evidence: null });
  const report = healthReport([snapshot(0, 10), last]);
  assert.equal(report.rows[0].cells[1], '0%');
  assert.equal(report.rows[1].cells[2], 'Not comparable');
  assert.equal(healthReport([last]).rows[1].cells[0], 'Unavailable');
});

test('Reject inconsistent, malformed, overlapping or mixed reports', () => {
  const first = snapshot(0, 10);
  for (const patch of [{ time: 'invalid' }, { name: 'disk' }, { status: 'review' },
    { evidence: { busyPercent: 101 } }, { evidence: { busyPercent: '10' } },
    { status: 'unavailable', evidence: { busyPercent: 0 } }]) {
    const next = snapshot(1, 70);
    Object.assign(next.readings[0], patch);
    assert.throws(() => healthReport([first, next]));
  }
  assert.throws(() => healthReport([first, first]));
  assert.throws(() => healthReport([first, { format: 'fixproof/network/1' }]));
  assert.throws(() => healthReport([{ format: 'fixproof/health/2', before: snapshot(1, 70).readings, after: first.readings }]));
});

test('Interactive CLI keeps prompts out of paired JSON and produces a readable comparison', { timeout: 15000 }, async t => {
  const cli = fileURLToPath(new URL('../diagnostics/health.js', import.meta.url));
  const child = spawn(process.execPath, [cli, '--verify', '--json']);
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let output = '';
  let prompt = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => {
    prompt += chunk;
    if (prompt.includes('press Enter') && !child.stdin.writableEnded) child.stdin.end('\n');
  });
  const [code] = await once(child, 'close');
  assert.ok(code === 0 || code === 1);
  assert.match(prompt, /press Enter/);
  const report = JSON.parse(output);
  assert.equal(report.format, 'fixproof/health/2');
  assert.equal(healthReport([report]).times.length, 2);
});
