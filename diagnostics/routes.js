import { execFile } from 'node:child_process';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const limits = { shell: false, windowsHide: true, timeout: 1800, maxBuffer: 512 * 1024 };

function summarize(routes) {
  let lowest = null;
  let gateways = 0;
  let tied = 0;
  for (const { next, metric } of routes) {
    if (!Number.isSafeInteger(metric) || metric < 0) throw Error('Invalid metric');
    if (next) gateways++;
    if (lowest === null || metric < lowest) {
      lowest = metric;
      tied = 1;
    } else if (metric === lowest) tied++;
  }
  return { defaults: routes.length, gateways, lowest, tied };
}

export function windowsRoutes(text, version, capture) {
  // Only inspect the active section. Persistent entries can duplicate an active route.
  const sections = text.split(/^={10,}\s*$/m);
  const table = sections[3];
  if (!table || sections.length < 5) throw Error('Unknown route table');
  const routes = [];
  let recognized = false;
  for (const line of table.trim().split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/);
    if (version === 4) {
      if (isIP(fields[0]) !== 4 || isIP(fields[1]) !== 4) continue;
      recognized = true;
      if (fields[0] !== '0.0.0.0' || fields[1] !== '0.0.0.0') continue;
      if (fields.length < 5 || isIP(fields.at(-2)) !== 4) throw Error();
      const hop = fields.slice(2, -2).join(' ');
      if (isIP(hop) !== 4 && !/^on-link$/i.test(hop)) throw Error();
      capture?.(hop);
      routes.push({ next: hop !== '0.0.0.0' && isIP(hop) === 4, metric: Number(fields.at(-1)) });
    } else {
      if (!/^\d+$/.test(fields[0]) || !fields[2]?.includes(':')) continue;
      recognized = true;
      if (fields[2] !== '::/0') continue;
      const hop = fields.slice(3).join(' ');
      if (isIP(hop) !== 6 && !/^on-link$/i.test(hop)) throw Error();
      routes.push({ next: hop !== '::' && isIP(hop) === 6, metric: Number(fields[1]) });
    }
  }
  if (!recognized) throw Error('Cannot identify active rows');
  return summarize(routes);
}

export function linuxRoutes(text, version, capture) {
  const entries = JSON.parse(text);
  if (!Array.isArray(entries)) throw Error();
  const routes = [];
  let inactive = 0;
  for (const item of entries) {
    if (!['default', version === 4 ? '0.0.0.0/0' : '::/0'].includes(item.dst)) continue;
    if (item.type && item.type !== 'unicast') continue;
    if (item.flags?.some(flag => ['dead', 'linkdown'].includes(flag))) {
      inactive++;
      continue;
    }
    if (item.nhid || item.via || item.nexthops) throw Error('Indirect or multipath route');
    if (item.gateway && isIP(item.gateway) !== version) throw Error();
    if (!item.gateway && !item.dev) throw Error();
    if (version === 4) capture?.(item.gateway);
    routes.push({ next: Boolean(item.gateway), metric: item.metric ?? 0 });
  }
  const result = summarize(routes);
  result.inactive = inactive;
  return result;
}

async function family(version, platform, run, capture, signal) {
  try {
    if (platform === 'win32') {
      const program = join(process.env.SystemRoot, 'System32', 'route.exe');
      const { stdout } = await run(program, ['print', '-' + version], { ...limits, signal });
      return windowsRoutes(stdout, version, capture);
    }
    if (platform === 'linux') {
      for (const program of ['/usr/sbin/ip', '/usr/bin/ip', '/sbin/ip', '/bin/ip']) {
        try {
          signal?.throwIfAborted();
          const { stdout } = await run(program, ['-j', '-' + version, 'route', 'show', 'table', 'main'], { ...limits, signal });
          return linuxRoutes(stdout, version, capture);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
    }
  } catch {
    // Never include command output, paths or native errors in a report.
  }
  return null;
}

export async function readRoutes(platform = process.platform, run = execute, capture, signal) {
  const [ipv4, ipv6] = await Promise.all([4, 6].map(v => family(v, platform, run, capture, signal)));
  return { ipv4, ipv6 };
}
