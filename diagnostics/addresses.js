import { networkInterfaces } from 'node:os';

export function addresses(read = networkInterfaces) {
  let ipv4 = 0;
  let ipv6 = 0;
  for (const record of Object.values(read()).flat()) {
    if (record.internal) continue;
    if (record.family === 'IPv4') ipv4++;
    if (record.family === 'IPv6') ipv6++;
  }
  return {
    evidence: { ipv4, ipv6 },
    attention: !ipv4 && !ipv6,
    explanation: ipv4 || ipv6
      ? 'Non-loopback addresses exist. Virtual and link-local addresses count. Internet access is untested.'
      : 'No non-loopback IP addresses were reported. This can explain an offline device.',
    action: 'Check the intended adapter in network settings. If disconnected, reconnect to your trusted network and retry the original task.'
  };
}
