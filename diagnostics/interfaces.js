import { BlockList, isIP } from 'node:net';

const local = new BlockList();
local.addSubnet('169.254.0.0', 16, 'ipv4');
local.addSubnet('fe80::', 10, 'ipv6');
const excluded = new BlockList();
excluded.addSubnet('127.0.0.0', 8, 'ipv4');
excluded.addAddress('0.0.0.0', 'ipv4');
excluded.addAddress('::', 'ipv6');
excluded.addAddress('::1', 'ipv6');

export function summarize(interfaces) {
  const counts = { adapters: 0, ipv4: 0, ipv6: 0, local4: 0, local6: 0 };
  for (const entries of Object.values(interfaces)) {
    let assigned = false;
    for (const { internal, address } of entries) {
      const version = isIP(address);
      if (internal || !version) continue;
      const family = 'ipv' + version;
      if (excluded.check(address, family)) continue;
      assigned = true;
      counts[family]++;
      if (local.check(address, family)) counts['local' + version]++;
    }
    if (assigned) counts.adapters++;
  }
  return counts;
}
