import { sampleGateway } from './quality.js';
import { pingGateway, checkWeb } from './connectivity.js';
import { readRoutes } from './routes.js';
import { networkInterfaces } from 'node:os';
import { getServers } from 'node:dns';
import { Resolver } from 'node:dns/promises';
import { summarize } from './interfaces.js';
export { summarize };

export async function lookup(create = () => new Resolver({ timeout: 2200, tries: 1 }), deadline = 3000, capture) {
  let timer;
  try {
    const resolver = create();
    const timeout = new Promise(resolve => {
      timer = setTimeout(() => {
        resolve('timeout');
        resolver.cancel();
      }, deadline);
    });
    const query = resolver.resolve4('example.com').then(records => {
      if (!records.length) return 'empty';
      capture?.(records[0]);
      return 'answered';
    });
    return await Promise.race([query, timeout]);
  } catch (error) {
    if (error?.code === 'ETIMEOUT') return 'timeout';
    if (['ENOTFOUND', 'ENODATA'].includes(error?.code)) return 'empty';
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}

function observe(read) {
  try { return read(); } catch { return null; }
}

export async function investigate(options, dependencies = {}) {
  const { interfaces = networkInterfaces, servers = getServers, resolve = lookup,
    routes = readRoutes, ping = pingGateway, web = checkWeb, measure = sampleGateway } = dependencies;
  const time = new Date().toISOString();
  const adapters = observe(interfaces);
  // Capture destinations inside this invocation only. Never put them in reports.
  let hop;
  let answer;
  const routeTask = routes(undefined, undefined, value => { hop = value; }).then(async routing => {
    let gateway = 'skipped';
    if (options?.gateway === true || options?.quality === true) {
      const v4 = routing.ipv4;
      if (!v4 || !adapters) gateway = 'unavailable';
      else if (v4.defaults > 1) gateway = 'ambiguous';
      else if (!v4.gateways) gateway = 'noGateway';
      else if (options.quality === true) return { routing, ...await measure(hop, adapters) };
      else gateway = await ping(hop, adapters);
    }
    return { routing, gateway };
  });
  const dnsTask = async () => {
    const https = options?.https === true;
    if (!https && options?.dns !== true && options !== true) return { dns:'skipped', https:'skipped' };
    const dns = await resolve(undefined, undefined, value => { answer = value; });
    const result = !https ? 'skipped' : dns !== 'answered' ? 'noDns' : await web(answer);
    return { dns, https: result };
  };
  const [routeResult, connection] = await Promise.all([routeTask, dnsTask()]);
  return { time, ...routeResult, ...connection,
    interfaces: adapters ? observe(() => summarize(adapters)) : null,
    resolvers: observe(() => servers().length)
  };
}
