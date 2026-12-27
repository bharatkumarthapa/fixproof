import { analyze } from './quality.js';
const outcomes = {
  answered: ['Answered', 'The resolver returned an IPv4 address for example.com.', 'ok'],
  failed: ['Failed', 'The resolver could not complete this request.', 'warn'],
  timeout: ['Timed out', 'No answer arrived before the deadline.', 'warn'],
  empty: ['No address', 'The query returned no IPv4 address.', 'warn'],
  skipped: ['Skipped', 'No DNS request was sent.', ''],
};

function describe(route) {
  if (!route) return 'unavailable';
  const inactive = route.inactive ? ' · ' + route.inactive + ' inactive' : '';
  if (!route.defaults) return 'no active default' + inactive;
  const paths = [];
  if (route.gateways)
    paths.push(route.gateways + (route.gateways === 1 ? ' via gateway' : ' via gateways'));
  if (route.defaults > route.gateways) paths.push(route.defaults - route.gateways + ' on-link');
  return (
    paths.join(', ') +
    ' · lowest metric ' +
    route.lowest +
    (route.tied > 1 ? ' (tie)' : '') +
    inactive
  );
}

export function routingFinding(routes) {
  const families = [routes?.ipv4, routes?.ipv6];
  const detail = 'IPv4: ' + describe(families[0]) + '\nIPv6: ' + describe(families[1]);
  if (families.every((r) => !r)) return ['Unavailable', detail, 'warn'];
  if (families.some((r) => r?.defaults > 1)) return ['Multiple', detail, ''];
  if (families.some((r) => r?.defaults)) return ['Detected', detail, 'ok'];
  return [families.every(Boolean) ? 'No default' : 'Partial', detail, 'warn'];
}

export const gatewayStates = {
  skipped: ['Skipped', 'No echo request was sent.', ''],
  reply: ['Replied', 'The gateway answered one IPv4 echo request.', 'ok'],
  noReply: ['No reply', 'No echo reply confirmed. A router may filter ping.', 'warn'],
  noGateway: ['No gateway', 'No IPv4 default with a separate gateway was found.', ''],
  ambiguous: ['Multiple', 'More than one IPv4 default. No gateway was pinged.', ''],
  ineligible: [
    'Out of scope',
    'Requires a private IPv4 gateway on a directly connected subnet.',
    '',
  ],
  unavailable: ['Unavailable', 'Could not read or test the local gateway.', 'warn'],
};
export const webStates = {
  skipped: ['Skipped', 'No HTTPS request was sent.', ''],
  noDns: ['No address', 'The DNS check did not return a destination.', 'warn'],
  blocked: ['Blocked', 'The returned address was outside the permitted range.', 'warn'],
  ok: ['Verified', 'example.com returned a 2xx response over verified TLS.', 'ok'],
  response: [
    'Non-2xx',
    'TLS succeeded. The site returned a non-2xx status. No redirect was followed.',
    '',
  ],
  tls: ['TLS error', 'The secure handshake could not be verified.', 'warn'],
  timeout: ['Timed out', 'The HTTPS deadline expired.', 'warn'],
  failed: ['Failed', 'A secure request to example.com could not be completed.', 'warn'],
};

export function findings(report, optedIn = false, gateway = false, https = false, quality = false) {
  const info = report?.interfaces;
  const count = report?.resolvers;
  const rows = [
    ['screen', 'Adapters', 'Network adapters', 'Interfaces with a non-loopback IP address'],
    ['layers', 'IP addresses', 'Address configuration', 'IPv4, IPv6 and link-local assignments'],
    ['route', 'Routing', 'Default routes', 'Default gateways and route metrics'],
    ['signal', 'Gateway', 'Gateway reachability', 'One IPv4 echo request'],
    ['server', 'Resolvers', 'DNS configuration', 'Resolvers available to the local runtime'],
    ['globe', 'DNS lookup', 'Name resolution', 'IPv4 lookup for example.com'],
    ['lock', 'HTTPS', 'HTTPS connectivity', 'One secure request to example.com'],
  ].map(([icon, name, title, detail]) => ({ icon, name, title, detail, label: 'Ready', tone: '' }));
  const set = (i, label, detail, tone = '') => Object.assign(rows[i], { label, detail, tone });
  if (!report) {
    if (quality) set(3, 'Ready', 'Five IPv4 echo requests to the local gateway.');
    else if (!gateway) set(3, 'Off', 'Optional IPv4 echo request');
    if (!https) set(6, 'Off', 'Optional secure connection to example.com');
    if (!optedIn) set(5, 'Off', 'Optional IPv4 lookup for example.com');
    return rows;
  }
  if (info) {
    const total = info.ipv4 + info.ipv6;
    const local = info.local4 + info.local6;
    set(
      0,
      info.adapters ? 'Detected' : 'Review',
      info.adapters + ' with assigned addresses, including virtual interfaces.',
      info.adapters ? 'ok' : 'warn',
    );
    set(
      1,
      total === 0 ? 'None' : local === total ? 'Link-local only' : 'Assigned',
      info.ipv4 + ' IPv4 · ' + info.ipv6 + ' IPv6 · ' + local + ' link-local in total',
      total > local ? 'ok' : 'warn',
    );
  } else {
    for (const i of [0, 1]) set(i, 'Unavailable', 'Interface data could not be read.', 'warn');
  }
  set(2, ...routingFinding(report.routing));
  if (report.gateway === undefined)
    set(3, 'Not recorded', 'This older report has no gateway result.');
  else set(3, ...gatewayStates[report.gateway]);
  if (report.samples) {
    const { replies } = analyze(report.samples);
    set(
      3,
      replies + '/5 replies',
      'Five IPv4 echo requests to the local gateway.',
      replies === 5 ? 'ok' : 'warn',
    );
  }
  set(
    4,
    count ? 'Configured' : count === 0 ? 'None' : 'Unavailable',
    count === null
      ? 'Could not read DNS settings.'
      : count + ' configured resolver' + (count === 1 ? '' : 's') + '. Local proxies count too.',
    count ? 'ok' : 'warn',
  );
  set(5, ...outcomes[report.dns]);
  if (report.https === undefined) set(6, 'Not recorded', 'This older report has no HTTPS result.');
  else set(6, ...webStates[report.https]);
  return rows;
}

function primaryAdvice(report) {
  if (!report)
    return [
      'How to verify a fix',
      'Run a baseline check. After you make a change, run it again to compare the two readings.',
    ];
  if (report.https === 'ok' && report.gateway === 'noReply')
    return [
      'HTTPS worked without a ping reply',
      'A router may forward traffic without answering ping. Try the affected site before changing network settings.',
    ];
  if (report.https === 'ok')
    return [
      report.samples?.includes(null)
        ? 'HTTPS worked, but some pings went unanswered'
        : 'HTTPS verified for one site',
      'DNS, TLS and HTTP succeeded for example.com. Retry the affected app. Other services may use different paths.',
    ];
  if (report.https === 'tls')
    return [
      'Review secure connection settings',
      'Check the clock and any managed proxy with your administrator. Keep certificate verification enabled.',
    ];
  if (report.https === 'blocked')
    return [
      'Destination excluded',
      'The resolver returned a restricted address. Review your network policy before investigating further.',
    ];
  if (report.https === 'response')
    return [
      'Secure connection established',
      'The site returned an unexpected status. The connection worked, but the response needs review.',
    ];
  if (['failed', 'timeout'].includes(report.https))
    return [
      'HTTPS did not complete',
      'DNS answered. Check whether this network requires a proxy or sign-in. A single destination cannot establish a general outage.',
    ];
  if (report.samples && report.dns === 'skipped') {
    const { replies } = analyze(report.samples);
    if (replies === 5)
      return [
        'All five replies arrived',
        'This brief sample covers your local gateway. Repeat during the slowdown and compare the timings.',
      ];
    return [
      'Some replies were missing',
      'Ping traffic may be filtered or delayed. Repeat the sample and check the affected app before concluding there is packet loss on other traffic.',
    ];
  }
  if (report.gateway === 'unavailable' && report.dns === 'skipped')
    return [
      'Gateway check unavailable',
      'The system could not complete the measurement. No packet loss can be inferred.',
    ];
  if (report.gateway === 'reply' && report.dns === 'skipped')
    return [
      'Gateway replied',
      'Your computer received a local reply. Try the affected service to check whether traffic can also travel beyond the gateway.',
    ];
  if (report.gateway === 'noReply' && report.dns === 'skipped')
    return [
      'No echo reply confirmed',
      'Some routers ignore ping. Check a service you normally use before assuming the gateway is down.',
    ];
  if (['failed', 'timeout', 'empty'].includes(report.dns))
    return [
      'Check DNS resolution',
      outcomes[report.dns][1] + ' Check your resolver and VPN settings.',
    ];
  const data = report.interfaces;
  if (!data)
    return [
      'Missing interface data',
      'Check your operating system’s network settings. This reading cannot tell us whether an adapter is connected.',
    ];
  if (!data.adapters)
    return [
      'Check your connection',
      'No non-loopback addresses were found. Check Wi-Fi or the cable, then confirm the intended adapter is enabled.',
    ];
  if (data.ipv4 + data.ipv6 === data.local4 + data.local6)
    return [
      'Only local links detected',
      'These addresses can reach nearby devices. Check whether the intended adapter received the network configuration you expected.',
    ];
  const routes = [report.routing?.ipv4, report.routing?.ipv6];
  if (routes.every((r) => !r))
    return ['Incomplete evidence', 'Route information is unavailable for both address families.'];
  if (routes.every((r) => r?.defaults === 0))
    return [
      'No default route found',
      'Check the gateway and VPN settings for the intended network. Specific routes may still work. Do not change routes without confirming the expected configuration.',
    ];
  if (routes.some((r) => r?.defaults > 1))
    return [
      'Multiple default routes',
      'VPNs and multiple adapters can create several defaults. Within the same family, a lower metric usually takes priority among comparable routes. A more specific route can override a default.',
    ];
  if (report.dns === 'answered')
    return [
      'DNS answered',
      'One name resolved. Try the site or app that was failing. This check does not measure speed or prove other destinations work.',
    ];

  if (!report.resolvers)
    return [
      'Review DNS settings',
      'The runtime could not confirm a configured resolver. Compare the network settings with those expected by your administrator.',
    ];
  return [
    'Configuration detected',
    'Addresses and DNS settings are present. To test name resolution, enable the optional lookup and run again. Internet access remains unverified.',
  ];
}

export function advice(report) {
  const [title, text] = primaryAdvice(report);
  if (!report) return [title, text];
  const notes = [text];
  if (report.samples && report.dns !== 'skipped') {
    const { replies } = analyze(report.samples);
    notes.push('The gateway answered ' + replies + ' of 5 pings.');
    if (replies < 5)
      notes.push(
        'Routers can limit ping replies. Repeat the sample during the slowdown before inferring packet loss.',
      );
  } else if (report.gateway === 'noReply' && report.dns !== 'skipped' && report.https !== 'ok') {
    notes.push('No gateway echo reply was confirmed. Some routers filter ping.');
  }
  const families = [report.routing?.ipv4, report.routing?.ipv6];
  if (!report.interfaces && title !== 'Missing interface data')
    notes.push('Interface data is unavailable.');
  if (families.some((r) => !r) && title !== 'Incomplete evidence')
    notes.push('Route evidence is incomplete.');
  if (families.some((r) => r?.inactive)) notes.push('Inactive routes were excluded.');
  if (families.some((r) => r?.defaults > 1) && title !== 'Multiple default routes')
    notes.push('Multiple default routes are configured.');
  if (report.gateway === 'unavailable' && title !== 'Gateway check unavailable')
    notes.push('Gateway measurement unavailable.');
  if (report.resolvers === null) notes.push('DNS configuration could not be read.');
  const heading =
    notes.length > 1 && title === 'Configuration detected' ? 'Incomplete evidence' : title;
  return [heading, notes.join(' ')];
}

// Compare recorded operations, independent of the wording used to display them.
export function probeChange(probe, before, after) {
  const unmeasured = [
    undefined,
    'skipped',
    'unavailable',
    'noGateway',
    'ineligible',
    'ambiguous',
    'blocked',
    'noDns',
  ];
  if ([before, after].some((reading) => unmeasured.includes(reading[probe]))) return '—';
  if (probe === 'gateway') {
    if (Boolean(before.samples) !== Boolean(after.samples)) return 'Different tests';
    if (before.samples) {
      const delta = analyze(after.samples).replies - analyze(before.samples).replies;
      return delta
        ? (delta > 0 ? '+' : '') + delta + (Math.abs(delta) === 1 ? ' reply' : ' replies')
        : 'Same';
    }
  }
  return before[probe] === after[probe] ? 'Same' : 'Changed';
}
