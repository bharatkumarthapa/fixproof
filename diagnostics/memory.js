import { freemem, totalmem } from 'node:os';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';

export function memory(platform = process.platform, read = readFileSync) {
  if (platform !== 'linux') throw Error();
  return evaluate(read('/proc/meminfo', 'utf8'));
}

export async function memoryAsync({ signal }, platform = process.platform, os = { freemem, totalmem }) {
  signal.throwIfAborted();
  if (platform === 'win32') {
    return capacity(os.freemem(), os.totalmem(), 1048576, 'Windows reports available physical RAM.');
  }
  if (platform !== 'linux') throw Error();
  return evaluate(await readFile('/proc/meminfo', { encoding: 'utf8', signal }));
}

function evaluate(text) {
  function kib(field) {
    const match = text.match(new RegExp('^' + field + ':[ ]+([0-9]+) kB$', 'm'));
    if (!match || !Number.isSafeInteger(Number(match[1]))) throw Error();
    return Number(match[1]);
  }
  const total = kib('MemTotal');
  const available = kib('MemAvailable');
  return capacity(available, total, 1024, 'Linux includes reclaimable memory. Container limits may differ.');
}

function capacity(available, total, unitsPerMiB, explanation) {
  if (!Number.isSafeInteger(total) || total <= 0 || !Number.isSafeInteger(available) ||
      available < 0 || available > total) throw Error();
  return {
    evidence: { availableMiB: Math.floor(available / unitsPerMiB),
      availablePercent: Number(BigInt(available) * 1000n / BigInt(total)) / 10 },
    attention: available / total < 0.1,
    explanation: explanation + ' Below 10% prompts review.',
    action: 'Check memory use in your system monitor. Save work before closing unused applications. Retry the original task.'
  };
}
