import { healthReport } from './health-report.js';
import { analyze, delayText } from './quality.js';
import { parseNetwork } from './validate.js';
import { findings, advice, probeChange } from './findings.js';

import { add, icon, byId } from './header.js';
const readings = [];
const current = () => readings.at(-1);
const external = byId('external');
const button = byId('run');
const gateway = byId('gateway');
const quality = byId('quality');
let singlePing = false;
const https = byId('https');
let dnsOnly = false;
function checkPath() {
  const suffix = https.checked ? 'https' : external.checked ? 'dns' : '';
  return (
    '/check/' +
    ([quality.checked ? 'quality' : gateway.checked && 'gateway', suffix].filter(Boolean).join('-') ||
      'local')
  );
}
const time = (report) => new Date(report.time).toLocaleTimeString();

function showQuality(samples) {
  const panel = byId('quality-result');
  panel.replaceChildren();
  panel.hidden = !samples;
  if (!samples) return;
  const stats = analyze(samples);
  const heading = add(panel, 'div', '', 'line');
  add(heading, 'h2', 'Gateway quality');
  add(heading, 'span', stats.replies + ' of 5 replies');
  const metrics = add(panel, 'div', '', 'quality-metrics');
  for (const [title, value, caption] of [
    ['Mean latency', delayText(stats.latency, stats), 'Round-trip time'],
    ['Missed pings', stats.loss + '%', 5 - stats.replies + ' of 5 unanswered'],
    [
      'Jitter',
      delayText(stats.jitter, stats),
      stats.pairs === 1 ? '1 adjacent reply pair' : stats.pairs + ' adjacent reply pairs',
    ],
  ]) {
    const group = add(metrics, 'div');
    add(group, 'span', title);
    add(group, 'strong', value);
    add(group, 'small', caption);
  }
  const strip = add(panel, 'ol', '', 'sample-strip');
  strip.setAttribute('aria-label', 'Round-trip times in send order');
  samples.forEach((ms, index) => {
    const slot = add(strip, 'li', '', ms === null ? 'miss' : '');
    add(slot, 'small', 'Ping ' + (index + 1));
    add(slot, 'strong', ms === null ? 'Missed' : ms + ' ms');
  });
  add(
    panel,
    'p',
    'Local gateway only. One missed reply changes the result by 20 percentage points.' +
      (stats.below ? ' Values marked ≈ use 0.5 ms for readings below 1 ms.' : '') +
      (!stats.pairs ? ' Jitter needs consecutive replies.' : ''),
  );
}

// Static explanations stay separate from observations and imported report text.
const explanations = {
  screen:
    'A virtual adapter can have its own address. An adapter count alone cannot confirm a working connection.',
  layers:
    'Link-local addresses work on the local network. Check whether the intended adapter also has an address for wider access.',
  route:
    'The default route is used when no more specific route applies. A VPN can change which path is used. Lower metrics generally take priority among comparable routes.',
  signal:
    'A gateway may forward traffic without answering ping. Five samples describe a short interval. Repeat during a slowdown before drawing conclusions.',
  server:
    'A resolver can be a local proxy. A configured resolver does not guarantee that a lookup will succeed.',
  globe:
    'This optional check asks for an IPv4 address for example.com. A cached answer can succeed even when other services are unreachable.',
  lock: 'This optional check requests headers from example.com and validates its TLS certificate. It does not follow redirects or verify other sites.',
};

function render(announceCompletion = false) {
  const report = current();
  showQuality(report?.samples);
  const rows = findings(report, external.checked, gateway.checked, https.checked, quality.checked);

  const evidence = byId('rows');
  const expanded = new Set(Array.from(evidence.querySelectorAll('details[open]'), (el) => el.id));

  evidence.replaceChildren();
  for (const item of rows) {
    const detail = add(evidence, 'details', '', 'finding');
    detail.id = 'evidence-' + item.icon;
    detail.open = expanded.has(detail.id);
    const row = add(detail, 'summary', '', 'row');
    icon(add(row, 'i'), item.icon);
    const body = add(row, 'span', '', 'description');
    add(body, 'strong', item.title);
    add(detail, 'p', item.detail);
    add(row, 'span', item.label, 'badge ' + (item.tone || (item.label === 'Ready' ? 'ready' : 'idle')));
    icon(add(row, 'i', '', 'expand'), 'chevron');
    add(detail, 'p', explanations[item.icon]);
  }
  byId('reading-count').hidden = !readings.length;
  byId('reading-count').textContent = String(readings.length);
  byId('edit-options').disabled = byId('return-run').disabled = button.disabled;
  byId('reset-options').disabled = button.disabled || checkPath() === '/check/local';
  byId('stamp').textContent = report ? 'Last run · ' + time(report) : 'No readings yet';
  byId('scope').textContent =
    checkPath() === '/check/local'
      ? report
        ? 'Next run · local only'
        : 'Local checks only'
      : 'Next run includes ' +
        [
          quality.checked ? '5 pings' : gateway.checked && 'ping',
          external.checked && 'DNS',
          https.checked && 'HTTPS',
        ]
          .filter(Boolean)
          .join(' + ');
  byId('run-scope').textContent = byId('scope').textContent;
  const [title, text] = advice(report);
  const advicePanel = byId('advice-title').closest('section');
  advicePanel.classList.toggle('attention', Boolean(report) && rows.some((r) => r.tone === 'warn'));
  advicePanel.hidden = !report;
  byId('advice-title').textContent = title;
  if (announceCompletion) {
    byId('status').classList.add('completed');
    byId('status').textContent = 'Check complete. ' + title + '.';
  }
  byId('next').textContent = text;
  byId('compare').hidden = !report;
  byId('compare').textContent = readings.length === 2 ? 'Compare readings →' : 'View report →';
  if (!button.disabled) button.querySelector('span').textContent = report ? 'Run again' : 'Run checks';
  renderReport();
}

function renderReport() {
  const target = byId('report');
  target.replaceChildren();
  byId('clear').hidden = byId('save').hidden = !current();
  if (!current()) {
    add(target, 'h2', 'Start with a network check.');
    add(target, 'p', 'Run once before a change, then repeat the same checks afterward.');
    return;
  }
  showEvidence(target, readings);
}

function mobileRows(target, table, labels, imported) {
  // Derive narrow-screen groups from the same formatted values as the table.
  const groups = add(target, 'div', '', 'mobile-metrics');
  table.after(groups);
  for (const row of Array.from(table.rows).slice(1)) {
    const group = add(groups, 'section', '', row.className);
    add(group, imported ? 'h4' : 'h3', row.cells[0].textContent);
    const list = add(group, 'dl');
    for (let i = 1; i < row.cells.length; i++) {
      add(list, 'dt', labels[i]);
      add(list, 'dd', row.cells[i].textContent);
    }
  }
}

function showHealth(target, report) {
  const { times, title, rows, notes } = report;
  const paired = times.length === 2;
  target.classList.remove('changes-only');
  add(target, 'h3', 'System health · Imported · source unverified');
  const summary = add(add(target, 'div', '', 'comparison-summary'), 'div');
  add(summary, 'strong', title);
  for (const note of notes) add(summary, 'p', note);
  const dates = add(target, 'p', '', 'report-times');
  times.forEach((time, i) => {
    const when = add(dates, 'time', new Date(time).toLocaleString());
    when.dateTime = time;
    if (paired) when.prepend(i ? 'After · ' : 'Before · ');
  });
  const table = add(target, 'table');
  table.setAttribute('aria-label', paired ? 'System health before and after' : 'System health measurements');
  const header = table.createTHead().insertRow();
  const labels = paired ? ['Measure', 'Before', 'After', 'Change'] : ['Measure', 'Reading'];
  for (const label of labels) add(header, 'th', label).scope = 'col';
  const body = table.createTBody();
  for (const { label, cells, state } of rows) {
    const row = body.insertRow();
    if (paired) row.className = state;
    add(row, 'th', label).scope = 'row';
    for (const value of cells) add(row, 'td', value);
  }
  mobileRows(target, table, labels, true);
  add(target, 'p', paired
    ? 'Change is after minus before. pp means percentage points. CPU is a brief sample. Retry the original task to verify recovery.'
    : 'Select two snapshots together to compare them. Use the same system and folder.');
}

function showEvidence(target, readings, imported = false) {
  target.classList.remove('changes-only');
  const paired = readings.length === 2;
  add(
    target,
    imported ? 'h3' : 'h2',
    imported ? 'Imported · source unverified' : paired ? 'Before and after' : 'First reading',
  );
  const overview = paired ? add(target, 'div', '', 'comparison-summary') : null;
  const times = add(target, 'p', '', 'report-times');
  readings.forEach((reading, index) => {
    const when = add(times, 'time', new Date(reading.time).toLocaleString());
    when.dateTime = reading.time;
    if (paired) when.prepend(index ? 'After · ' : 'Before · ');
  });
  const table = add(target, 'table');
  table.setAttribute('aria-label', paired ? 'Before and after measurements' : 'Network measurements');
  const header = table.createTHead().insertRow();
  const body = table.createTBody();
  const labels = paired ? ['Measure', 'Before', 'After', 'Change'] : ['Measure', 'Reading'];
  labels.forEach((label) => {
    add(header, 'th', label).scope = 'col';
  });
  const totals = { changed: 0, same: 0, unknown: 0 };
  function difference(row, delta, same) {
    const state = delta === '—' || delta === 'Different tests' ? 'unknown' : same ? 'same' : 'changed';
    totals[state]++;
    row.className = state;
    add(row, 'td', delta === '—' ? 'Not comparable' : delta);
  }
  function metric(label, get, probe) {
    const row = body.insertRow();
    add(row, 'th', label).scope = 'row';
    const values = readings.map(get);
    values.forEach((value) => add(row, 'td', value ?? 'Unavailable'));
    if (paired) {
      let delta = '—';
      if (values.every(Number.isFinite)) {
        const change = values[1] - values[0];
        delta = change > 0 ? '+' + change : String(change);
      } else if (probe) {
        delta = probeChange(probe, ...readings);
      }
      difference(row, delta, delta === '0' || delta === 'Same');
    }
  }
  metric('Adapters', (r) => r.interfaces?.adapters);
  metric('IPv4', (r) => r.interfaces?.ipv4);
  metric('IPv6', (r) => r.interfaces?.ipv6);
  metric('Link-local IPv4', (r) => r.interfaces?.local4);
  metric('Link-local IPv6', (r) => r.interfaces?.local6);
  for (const family of ['ipv4', 'ipv6']) {
    const label = family === 'ipv4' ? 'IPv4 ' : 'IPv6 ';
    metric(label + 'defaults', (r) => r.routing?.[family]?.defaults);
    if (readings.some((r) => r.routing?.[family]?.inactive))
      metric(label + 'inactive defaults', (r) => r.routing?.[family]?.inactive);
    metric(label + 'via gateway', (r) => r.routing?.[family]?.gateways);
    metric(label + 'lowest metric', (r) => {
      const item = r.routing?.[family];
      return item && !item.defaults ? 'N/A' : item?.lowest;
    });
    // A tie can appear or disappear while both the count and lowest metric stay constant.
    if (readings.some((r) => r.routing?.[family]?.defaults > 1)) {
      metric(label + 'routes at lowest metric', (r) => r.routing?.[family]?.tied);
    }
  }
  metric('DNS resolvers', (r) => r.resolvers);
  metric('Gateway ping', (r) => findings(r)[3].label, 'gateway');
  if (readings.some((r) => r.samples)) {
    const stats = readings.map((r) => (r.samples ? analyze(r.samples) : null));
    for (const [key, label] of [
      ['latency', 'Mean latency'],
      ['loss', 'Missed pings'],
      ['jitter', 'Jitter'],
    ]) {
      const row = body.insertRow();
      add(row, 'th', label).scope = 'row';
      for (const item of stats) {
        add(row, 'td', item ? (key === 'loss' ? item.loss + '%' : delayText(item[key], item)) : '—');
      }
      if (paired) {
        const comparable = stats.every(
          (item) => item && item[key] !== null && (key === 'loss' || !item.below),
        );
        const change = comparable ? Number((stats[1][key] - stats[0][key]).toFixed(3)) : null;
        difference(
          row,
          comparable ? (change > 0 ? '+' : '') + change + (key === 'loss' ? ' pp' : ' ms') : '—',
          change === 0,
        );
      }
    }
    const samples = add(target, 'details', '', 'sample-notes');
    add(samples, 'summary', 'View individual gateway pings');
    add(
      samples,
      'p',
      'Gateway samples in milliseconds, in send order. A dash in a sample means no reply. ',
    );
    stats.forEach((item, i) => {
      if (!item) return;
      const prefix = paired ? (i === 0 ? 'Before' : 'After') : 'Reading';
      add(samples, 'p', prefix + ' · ' + readings[i].samples.map((v) => v ?? '—').join(' / '));
    });
    if (stats.some((item) => item?.below))
      add(
        target,
        'p',
        'Sub-millisecond samples are estimated at 0.5 ms for averages marked ≈. Timing changes are omitted when precision is limited.',
      );
  }
  metric('DNS lookup', (r) => findings(r)[5].label, 'dns');
  metric('HTTPS', (r) => findings(r)[6].label, 'https');
  if (
    paired &&
    Boolean(readings[0].samples) !== Boolean(readings[1].samples) &&
    readings.every((r) => ['reply', 'noReply'].includes(r.gateway))
  ) {
    add(target, 'p', 'One ping and a five-ping sample cannot be compared. Repeat the same check.');
  }
  if (paired) {
    const { changed, same, unknown } = totals;
    const count = body.rows.length;
    const title = changed
      ? changed + (changed === 1 ? ' measurement changed' : ' measurements changed')
      : same
        ? 'No changes in comparable measurements'
        : 'No comparable measurements';
    const summary = add(overview, 'div');
    add(summary, 'strong', title);
    add(summary, 'p', same + ' unchanged · ' + unknown + ' not comparable');
    if (changed && changed < count) {
      const toggle = add(overview, 'button');
      function filter(onlyChanges) {
        target.classList.toggle('changes-only', onlyChanges);
        toggle.textContent = onlyChanges ? 'Show all ' + count : 'Show changes only';
        toggle.setAttribute('aria-expanded', String(!onlyChanges));
      }
      filter(true);
      toggle.onclick = () => filter(!target.classList.contains('changes-only'));
    }
  }
  mobileRows(target, table, labels, imported);
  add(
    target,
    'p',
    paired
      ? 'Change is after minus before. ' +
          (readings.some((r) => r.samples) ? 'pp means percentage points. ' : '') +
          'Retry the original task to verify your fix.'
      : 'Run the check again to compare readings.',
  );
}

function showOptions(open) {
  byId('options').hidden = !open;
  byId('edit-options').setAttribute('aria-expanded', String(open));
}
byId('edit-options').onclick = () => {
  showOptions(byId('options').hidden);
  if (!byId('options').hidden) (gateway.disabled ? quality : gateway).focus();
};
byId('return-run').onclick = () => {
  showOptions(false);
  button.focus();
};

byId('reset-options').onclick = () => {
  resetConsent();
  render();
  gateway.focus();
};

button.onclick = async () => {
  let completed = false;
  showOptions(false);
  byId('edit-options').disabled = byId('return-run').disabled = byId('reset-options').disabled = true;
  byId('workspace').setAttribute('aria-busy', 'true');
  byId('status').classList.remove('completed');
  quality.disabled =
    external.disabled =
    gateway.disabled =
    https.disabled =
    button.disabled =
    byId('clear').disabled =
      true;
  button.querySelector('span').textContent = quality.checked ? 'Sampling…' : 'Checking…';
  byId('status').textContent = quality.checked
    ? 'Measuring five gateway pings. Allow up to 12 seconds.'
    : 'Collecting evidence…';
  try {
    const response = await fetch(checkPath(), {
      method: 'POST',
      headers: { 'X-FixProof': 'run' },
      signal: AbortSignal.timeout(quality.checked ? 16000 : 9000),
    });
    if (response.status === 429) {
      byId('status').textContent = 'Please wait a second before running another check.';
      return;
    }
    if (!response.ok) throw Error();
    readings.push(await response.json());
    if (readings.length > 2) readings.shift();
    completed = true;
  } catch {
    byId('status').textContent =
      'No new reading. Check that the local FixProof server is running and retry.';
  } finally {
    byId('workspace').removeAttribute('aria-busy');
    quality.disabled = https.disabled = button.disabled = byId('clear').disabled = false;
    resetConsent();
    render(completed);
  }
};
external.onchange = () => {
  dnsOnly = external.checked;
  render();
};
gateway.onchange = () => {
  singlePing = gateway.checked;
  render();
};
quality.onchange = () => {
  gateway.disabled = quality.checked;
  gateway.checked = quality.checked || singlePing;
  render();
};
https.onchange = () => {
  external.checked = https.checked || dnsOnly;
  external.disabled = https.checked;
  render();
};
byId('clear').onclick = () => {
  readings.length = 0;
  resetConsent();
  byId('status').classList.remove('completed');
  byId('status').textContent = 'Readings cleared.';
  render();
};
byId('save').onclick = () => {
  const file = new Blob([JSON.stringify({ format: 'fixproof/network/1', readings }, null, 2)], {
    type: 'application/json',
  });
  const link = document.createElement('a');
  link.download = 'network.fixproof.json';
  link.href = URL.createObjectURL(file);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
function resetConsent() {
  singlePing = dnsOnly = false;
  for (const control of [quality, gateway, external, https]) {
    control.checked = false;
    control.disabled = button.disabled;
  }
}
const file = byId('import');
const saved = byId('saved');
let importVersion = 0;

function discardImport() {
  // A pending File.text() may resolve after navigation or a later selection.
  importVersion++;
  saved.replaceChildren();
  byId('dismiss').hidden = true;
  file.value = '';
  file.disabled = false;
}

function navigate() {
  resetConsent();
  render();
  const history = location.hash === '#reports';
  if (!history) discardImport();
  byId('location').textContent = history ? 'Reports' : 'Network';
  byId('workspace').hidden = history;
  byId('reports').hidden = !history;
  byId(history ? 'diagnose' : 'history').removeAttribute('aria-current');
  byId(history ? 'history' : 'diagnose').setAttribute('aria-current', 'page');
  document.title = history ? 'Reports · FixProof' : 'Network diagnostics · FixProof';
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', navigate);
window.addEventListener('pageshow', navigate);
window.addEventListener('pagehide', () => {
  resetConsent();
  discardImport();
});
render();
navigate();

file.onchange = async () => {
  const selection = Array.from(file.files);
  if (!selection.length) return;
  const version = ++importVersion;
  file.disabled = true;
  saved.replaceChildren();
  byId('dismiss').hidden = true;
  try {
    if (selection.length > 2 || selection.some(item => item.size > 16384)) throw Error();
    const texts = await Promise.all(selection.map(async item => {
      const text = await item.text();
      // Windows PowerShell 5 can redirect Node output to UTF-16LE with a BOM.
      if (!text.includes('\0')) return text;
      const bytes = new Uint8Array(await item.arrayBuffer());
      if (bytes[0] !== 255 || bytes[1] !== 254) throw Error();
      return new TextDecoder('utf-16le', { fatal: true }).decode(bytes);
    }));
    if (version !== importVersion) return;
    const reports = texts.map(text => JSON.parse(text));
    if (reports.length === 1 && reports[0].format === 'fixproof/network/1') {
      showEvidence(saved, parseNetwork(texts[0]), true);
    } else {
      showHealth(saved, healthReport(reports));
    }
    byId('dismiss').hidden = false;
  } catch {
    if (version !== importVersion) return;
    saved.textContent = 'Cannot open selection. Choose one valid report or two health snapshots from distinct times, up to 16 KiB each.';
  } finally {
    if (version === importVersion) {
      file.value = '';
      file.disabled = false;
    }
  }
};
byId('dismiss').onclick = () => {
  discardImport();
  file.focus();
};

// The fragment identifies a tab, never a reading. It is not sent to the server.
if (window.BroadcastChannel && crypto.randomUUID) {
  const speedLink = document.querySelector('a[href="/speed/"]');
  let channel;
  speedLink.addEventListener('click', (event) => {
    if (event.button !== 0 || event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return;
    if (!channel) {
      channel = new BroadcastChannel('fixproof-' + crypto.randomUUID());
      channel.onmessage = ({ data }) => {
        if (data !== 'reports') return;
        location.hash = 'reports';
        window.focus();
        channel.postMessage('opened');
      };
    }
    event.preventDefault();
    window.open(speedLink.href + '#' + channel.name, '_blank', 'noopener,noreferrer');
  });
  window.addEventListener('pagehide', () => {
    channel?.close();
    channel = null;
  });
}
