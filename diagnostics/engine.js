import { addresses } from './addresses.js';
import { disk } from './disk.js';
import { memory } from './memory.js';

const checks = new Map([['addresses', addresses], ['disk', disk], ['memory', memory]]);

export function parse(args) {
  const [name, ...flags] = args;
  if (!checks.has(name) || new Set(flags).size !== flags.length ||
      flags.some(flag => !['--verify', '--json'].includes(flag))) return null;
  return { name, verify: flags.includes('--verify'), json: flags.includes('--json') };
}

export function sample(name) {
  const read = checks.get(name);
  if (!read) throw Error('Unknown check');
  const time = new Date().toISOString();
  try {
    const { attention, ...result } = read();
    return { name, time, status: attention ? 'review' : 'observed', ...result };
  } catch {
    return { name, time, status: 'unavailable', evidence: null,
      explanation: name === 'memory' ? 'Requires Linux with readable MemAvailable and MemTotal.' : 'The OS could not provide a reliable measurement.',
      action: 'Check platform support and local access. Do not elevate privileges.' };
  }
}

export function compare(before, after) {
  if (before.name !== after.name || !before.evidence || !after.evidence) {
    return { outcome: 'inconclusive', delta: null };
  }
  const delta = {};
  for (const key of Object.keys(before.evidence)) {
    delta[key] = Number((after.evidence[key] - before.evidence[key]).toFixed(1));
  }
  const outcome = before.status !== after.status
    ? (after.status === 'review' ? 'review needed' : 'review condition cleared')
    : (Object.values(delta).some(Boolean) ? 'measurements changed' : 'no measured change');
  return { outcome, delta };
}
