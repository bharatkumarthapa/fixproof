import { analyze } from './quality.js';
import { gatewayStates, webStates } from './findings.js';
// Imported reports are untrusted. Rebuild the known fields instead of copying the file.
function expect(condition) {
  if (!condition) throw Error('Invalid report');
}

function count(value) {
  expect(Number.isSafeInteger(value) && value >= 0 && value <= 1000000);
  return value;
}

function interfaces(value) {
  if (value === null) return null;
  const { adapters, ipv4, ipv6, local4, local6 } = value;
  [adapters, ipv4, ipv6, local4, local6].forEach(count);
  expect(adapters <= ipv4 + ipv6 && Boolean(adapters) === Boolean(ipv4 + ipv6));
  expect(local4 <= ipv4 && local6 <= ipv6);
  return { adapters, ipv4, ipv6, local4, local6 };
}

function family(route) {
  if (route === null) return null;
  const { defaults, gateways, lowest, tied } = route;
  [defaults, gateways, tied].forEach(count);
  expect(gateways <= defaults && tied <= defaults);
  if (defaults === 0) expect(lowest === null && tied === 0);
  else expect(Number.isSafeInteger(lowest) && lowest >= 0 && tied > 0);
  const summary = { defaults, gateways, lowest, tied };
  if (route.inactive !== undefined) summary.inactive = count(route.inactive);
  return summary;
}

export function parseNetwork(text) {
  expect(text.length <= 16384);
  const report = JSON.parse(text);
  expect(report.format === 'fixproof/network/1');
  expect(Array.isArray(report.readings) && [1, 2].includes(report.readings.length));
  const readings = report.readings.map(
    ({ time, interfaces: data, resolvers, dns, routing, gateway, https, samples }) => {
      expect(typeof time === 'string' && new Date(time).toISOString() === time);
      expect(['answered', 'timeout', 'failed', 'empty', 'skipped'].includes(dns));
      const routes =
        routing === undefined
          ? {}
          : {
              routing: { ipv4: family(routing.ipv4), ipv6: family(routing.ipv6) },
            };
      const probes = {};
      const adapters = interfaces(data);
      if (gateway !== undefined || https !== undefined) {
        expect(typeof gateway === 'string' && Object.hasOwn(gatewayStates, gateway));
        expect(typeof https === 'string' && Object.hasOwn(webStates, https));
        if (https !== 'skipped')
          expect(
            https === 'noDns' ? ['timeout', 'failed', 'empty'].includes(dns) : dns === 'answered',
          );
        const v4 = routes.routing?.ipv4;
        if (['ambiguous', 'noGateway', 'ineligible'].includes(gateway)) expect(adapters !== null);
        if (gateway === 'ambiguous') expect(v4?.defaults > 1);
        if (gateway === 'noGateway') expect(v4?.defaults <= 1 && v4.gateways === 0);
        if (['reply', 'noReply', 'ineligible'].includes(gateway)) {
          expect(v4?.defaults === 1 && v4.gateways === 1);
          if (gateway !== 'ineligible') expect(adapters?.ipv4 > 0);
        }
        Object.assign(probes, { gateway, https });
      }
      if (samples !== undefined) {
        const stats = analyze(samples);
        expect(gateway === (stats.replies ? 'reply' : 'noReply'));
        probes.samples = samples.slice();
      }
      return {
        time,
        ...routes,
        ...probes,
        interfaces: adapters,
        resolvers: resolvers === null ? null : count(resolvers),
        dns,
      };
    },
  );
  if (readings.length === 2) expect(Date.parse(readings[0].time) <= Date.parse(readings[1].time));
  return readings;
}
