import { createScheduler } from './async-runner.js';
import { sampleGateway } from './quality.js';
import { pingGateway, checkWeb } from './connectivity.js';
import { readRoutes } from './routes.js';
import { networkInterfaces } from 'node:os';
import { getServers } from 'node:dns';
import { Resolver } from 'node:dns/promises';
import { summarize } from './interfaces.js';
export { summarize };

export async function lookup(create = () => new Resolver({ timeout: 2200, tries: 1 }), deadline = 3000, capture, signal) {
  if (signal?.aborted) return 'failed';
  let timer;
  let abort;
  try {
    const resolver = create();
    const timeout = new Promise(resolve => {
      function stop(status) {
        resolve(status);
        resolver.cancel();
      }
      abort = () => stop('failed');
      signal?.addEventListener('abort', abort, { once: true });
      timer = setTimeout(() => stop('timeout'), deadline);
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
    if (abort) signal?.removeEventListener('abort', abort);
  }
}

function observe(read) {
  try { return read(); } catch { return null; }
}

// Separate capacity from terminal checks. A disconnected request cannot restart
// a late gateway or HTTPS operation in the next investigation.
const scheduleNetwork = createScheduler({ concurrency: 2, timeoutMs: 7500 });

export async function investigate(options, dependencies = {}, signal) {
  signal?.throwIfAborted();
  const { interfaces = networkInterfaces, servers = getServers, resolve = lookup,
    routes = readRoutes, ping = pingGateway, web = checkWeb, measure = sampleGateway,
    schedule = scheduleNetwork } = dependencies;
  const time = new Date().toISOString();
  const adapters = observe(interfaces);
  const quality = options?.quality === true;
  const gateway = quality || options?.gateway === true;
  const https = options?.https === true;
  const dns = https || options?.dns === true || options === true;

  // Keep completed evidence if a later step fails. Addresses never leave their job.
  let routing = { ipv4: null, ipv6: null };
  async function routeJob({ signal }) {
    let hop;
    const summary = await routes(undefined, undefined, value => { hop = value; }, signal);
    signal.throwIfAborted();
    routing = summary;
    if (!gateway) return { gateway: 'skipped' };
    const v4 = routing.ipv4;
    if (!v4 || !adapters) return { gateway: 'unavailable' };
    if (v4.defaults > 1) return { gateway: 'ambiguous' };
    if (!v4.gateways) return { gateway: 'noGateway' };
    if (quality) {
      const { gateway, samples } = await measure(hop, adapters, undefined, undefined, signal);
      return samples === undefined ? { gateway } : { gateway, samples };
    }
    return { gateway: await ping(hop, adapters, undefined, undefined, signal) };
  }

  let dnsStatus;
  async function connectionJob({ signal }) {
    let answer;
    const status = await resolve(undefined, undefined, value => { answer = value; }, signal);
    signal.throwIfAborted();
    dnsStatus = status;
    if (!https) return 'skipped';
    if (status !== 'answered') return 'noDns';
    return web(answer, undefined, undefined, signal);
  }

  // Allow for route discovery plus the existing 12-second five-ping limit.
  const jobs = [{ run: routeJob, limit: quality ? 14500 : 7500 }];
  if (dns) jobs.push({ run: connectionJob });
  const [local, connection] = await schedule(jobs, signal);
  signal?.throwIfAborted();

  const failure = connection?.reason === 'timeout' ? 'timeout' : 'failed';
  const webStatus = dnsStatus === 'answered' ? failure : 'noDns';
  return { time, routing,
    ...(local.value ?? { gateway: gateway ? 'unavailable' : 'skipped' }),
    dns: dns ? dnsStatus ?? failure : 'skipped',
    https: https ? connection.value ?? webStatus : 'skipped',
    interfaces: adapters ? observe(() => summarize(adapters)) : null,
    resolvers: observe(() => servers().length)
  };
}
