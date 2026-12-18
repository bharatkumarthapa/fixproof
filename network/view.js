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
    ([quality.checked ? 'quality' : gateway.checked && 'gateway', suffix]
      .filter(Boolean)
      .join('-') || 'local')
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
    ['Average latency', delayText(stats.latency, stats), 'Round-trip time'],
    ['Packet loss', stats.loss + '%', 'Unanswered pings'],
    ['Jitter', delayText(stats.jitter, stats), stats.pairs + ' adjacent reply pairs'],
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

function render() {
  const report = current();
  showQuality(report?.samples);
  const rows = findings(report, external.checked, gateway.checked, https.checked, quality.checked);
  const nodes = byId('nodes');
  const evidence = byId('rows');
  nodes.replaceChildren();
  evidence.replaceChildren();
  for (const item of rows) {
    const node = add(nodes, 'div', '', 'node ' + item.tone);
    icon(add(node, 'i'), item.icon);
    add(node, 'strong', item.name);
    add(node, 'small', item.label);
    const row = add(evidence, 'div', '', 'row');
    icon(add(row, 'i'), item.icon);
    const body = add(row, 'div');
    add(body, 'strong', item.title);
    add(body, 'p', item.detail);
    add(row, 'span', item.label, 'badge ' + item.tone);
  }
  byId('stamp').textContent = report ? 'Last run · ' + time(report) : 'No readings yet';
  byId('count').textContent = report
    ? 'Latest reading'
    : rows.filter((r) => r.label === 'Ready').length + ' checks';
  byId('scope').textContent =
    checkPath() === '/check/local'
      ? 'Local checks only'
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
  byId('advice-title').textContent = title;
  byId('next').textContent = text;
  byId('compare').hidden = !report;
  byId('compare').textContent = readings.length === 2 ? 'Compare readings →' : 'View report →';
  if (!button.disabled)
    button.querySelector('span').textContent = report ? 'Run again' : 'Run checks';
  renderReport();
}

function renderReport() {
  const target = byId('report');
  target.replaceChildren();
  byId('clear').hidden = byId('save').hidden = !current();
  if (!current()) {
    add(target, 'h2', 'No readings yet');
    add(
      target,
      'p',
      'Run a network check to see your results here. A second run adds a comparison.',
    );
    return;
  }
  showEvidence(target, readings);
}

function showEvidence(target, readings, imported = false) {
  const paired = readings.length === 2;
  add(
    target,
    imported ? 'h3' : 'h2',
    imported ? 'Imported · source unverified' : paired ? 'Before and after' : 'First reading',
  );
  const times = add(target, 'p', '', 'report-times');
  readings.forEach((reading, index) => {
    const when = add(times, 'time', new Date(reading.time).toLocaleString());
    when.dateTime = reading.time;
    if (paired) when.prepend(index ? 'After · ' : 'Before · ');
  });
  const table = add(target, 'table');
  const header = table.insertRow();
  const labels = paired ? ['Measure', 'Before', 'After', 'Change'] : ['Measure', 'Reading'];
  labels.forEach((label) => {
    add(header, 'th', label).scope = 'col';
  });
  function metric(label, get, probe) {
    const row = table.insertRow();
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
      add(row, 'td', delta);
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
  }
  metric('DNS resolvers', (r) => r.resolvers);
  metric('Gateway ping', (r) => findings(r)[3].label, 'gateway');
  if (readings.some((r) => r.samples)) {
    const stats = readings.map((r) => (r.samples ? analyze(r.samples) : null));
    for (const [key, label] of [
      ['latency', 'Mean latency'],
      ['loss', 'Packet loss'],
      ['jitter', 'Jitter'],
    ]) {
      const row = table.insertRow();
      add(row, 'th', label).scope = 'row';
      for (const item of stats) {
        add(
          row,
          'td',
          item ? (key === 'loss' ? item.loss + '%' : delayText(item[key], item)) : '—',
        );
      }
      if (paired) {
        const comparable = stats.every(
          (item) => item && item[key] !== null && (key === 'loss' || !item.below),
        );
        const change = comparable ? Number((stats[1][key] - stats[0][key]).toFixed(3)) : null;
        add(
          row,
          'td',
          comparable ? (change > 0 ? '+' : '') + change + (key === 'loss' ? ' pp' : ' ms') : '—',
        );
      }
    }
    add(
      target,
      'p',
      'Gateway samples in milliseconds, in send order. A dash in a sample means no reply. Loss changes use percentage points (pp).',
    );
    stats.forEach((item, i) => {
      if (!item) return;
      const prefix = paired ? (i === 0 ? 'Before' : 'After') : 'Reading';
      add(target, 'p', prefix + ' · ' + readings[i].samples.map((v) => v ?? '—').join(' / '));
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
    add(
      target,
      'p',
      'Different tests: one ping and a five-ping sample cannot be compared. Repeat the same check.',
    );
  }
  // Derive narrow-screen groups from the same formatted values as the table.
  const groups = add(target, 'div', '', 'mobile-metrics');
  table.after(groups);
  for (const row of Array.from(table.rows).slice(1)) {
    const group = add(groups, 'section');
    add(group, imported ? 'h4' : 'h3', row.cells[0].textContent);
    const list = add(group, 'dl');
    for (let i = 1; i < row.cells.length; i++) {
      add(list, 'dt', labels[i]);
      add(list, 'dd', row.cells[i].textContent);
    }
  }
  add(
    target,
    'p',
    paired
      ? 'Changes in counts do not prove recovery. Retry the original task. A dash means the readings cannot be compared.'
      : 'Run the check again to compare readings.',
  );
}

button.onclick = async () => {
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
    : '';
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
    byId('status').textContent = 'Check complete. ' + advice(current())[0] + '.';
  } catch {
    byId('status').textContent =
      'No new reading. Check that the local FixProof server is running and retry.';
  } finally {
    quality.disabled = https.disabled = button.disabled = byId('clear').disabled = false;
    resetConsent();
    render();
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
  byId('workspace').hidden = history;
  byId('reports').hidden = !history;
  byId(history ? 'diagnose' : 'history').removeAttribute('aria-current');
  byId(history ? 'history' : 'diagnose').setAttribute('aria-current', 'page');
  document.title = history ? 'Network reports · FixProof' : 'Network diagnostics · FixProof';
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
  const selection = file.files[0];
  if (!selection) return;
  const version = ++importVersion;
  file.disabled = true;
  saved.replaceChildren();
  byId('dismiss').hidden = true;
  try {
    if (selection.size > 16384) throw Error();
    const text = await selection.text();
    if (version !== importVersion) return;
    showEvidence(saved, parseNetwork(text), true);
    byId('dismiss').hidden = false;
  } catch {
    if (version !== importVersion) return;
    saved.textContent = 'Cannot read this file. Select a valid network report up to 16 KiB.';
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
