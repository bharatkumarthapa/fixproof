import { summarize } from './interfaces.js';
import { networkInterfaces } from 'node:os';

export function addresses(read = networkInterfaces) {
  const { ipv4, ipv6 } = summarize(read());
  return {
    evidence: { ipv4, ipv6 },
    attention: !ipv4 && !ipv6,
    explanation: ipv4 || ipv6
      ? 'Non-loopback addresses exist. Virtual and link-local addresses count. Internet access is untested.'
      : 'No non-loopback IP addresses were reported. This can explain an offline device.',
    action: 'Check the intended adapter in network settings. If disconnected, reconnect to your trusted network and retry the original task.'
  };
}
