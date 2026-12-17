import { readFileSync } from 'node:fs';

export function memory(platform = process.platform, read = readFileSync) {
  if (platform !== 'linux') throw Error();
  const text = read('/proc/meminfo', 'utf8');
  function kib(field) {
    const match = text.match(new RegExp('^' + field + ':[ ]+([0-9]+) kB$', 'm'));
    if (!match || !Number.isSafeInteger(Number(match[1]))) throw Error();
    return Number(match[1]);
  }
  const total = kib('MemTotal');
  const available = kib('MemAvailable');
  if (!total || available > total) throw Error();
  return {
    evidence: { availableMiB: Math.floor(available / 1024),
      availablePercent: Math.floor(available / total * 1000) / 10 },
    attention: available / total < 0.1,
    explanation: 'Linux estimates available RAM including reclaimable memory. Below 10% prompts review. Container limits may differ.',
    action: 'Check memory use in your system monitor. Save work before closing unused applications. Retry the original task.'
  };
}
