import { cpus } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';

// Sum elapsed ticks before computing the percentage so each tick has equal weight.
export function busyPercent(before, after, platform = process.platform) {
  if (!before.length || before.length !== after.length) throw Error('CPU set changed');
  const fields = platform === 'win32' ? ['user', 'sys', 'idle'] : ['user', 'nice', 'sys', 'irq', 'idle'];
  let total = 0;
  let idle = 0;
  for (const [i, cpu] of after.entries()) {
    for (const key of fields) {
      const start = before[i].times[key];
      const end = cpu.times[key];
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) {
        throw Error('Invalid CPU counter');
      }
      total += end - start;
      if (key === 'idle') idle += end - start;
    }
  }
  if (!Number.isSafeInteger(total) || total === 0) throw Error('No CPU interval');
  return Math.round((total - idle) / total * 1000) / 10;
}

export async function cpuAsync({ signal }, read = cpus) {
  signal.throwIfAborted();
  const before = read();
  await wait(1000, undefined, { signal });
  signal.throwIfAborted();
  return {
    evidence: { busyPercent: busyPercent(before, read()) },
    attention: false,
    explanation: 'Estimated busy time across logical CPUs over about one second.',
    action: 'Repeat during the slowdown. A single busy interval cannot establish sustained load.'
  };
}
