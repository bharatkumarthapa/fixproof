import { uptime } from 'node:os';

export function systemUptime({ signal }, read = uptime) {
  signal.throwIfAborted();
  const seconds = Math.floor(read());
  if (!Number.isSafeInteger(seconds) || seconds < 0) throw Error('Invalid uptime');
  return {
    evidence: { seconds },
    attention: false,
    explanation: 'Time since the running operating system started. In WSL this describes the Linux environment.',
    action: 'Compare with the last expected restart. Uptime alone does not establish reliability.'
  };
}
