// Shared by the terminal and the browser. Never render text supplied by a report.
const metrics = ['cpu', 'memory', 'disk', 'uptime'];

function expect(valid) {
  if (!valid) throw Error('Invalid health report');
}

function count(value) {
  expect(Number.isSafeInteger(value) && value >= 0);
  return value;
}

function percentage(value) {
  expect(Number.isFinite(value) && value >= 0 && value <= 100 && Number.isInteger(value * 10));
  return value;
}

function snapshot(readings) {
  expect(Array.isArray(readings) && readings.length === metrics.length);
  const data = {};
  const times = [];
  for (const { name, status, evidence, time } of readings) {
    expect(metrics.includes(name) && !Object.hasOwn(data, name));
    expect(typeof time === 'string' && Number.isFinite(Date.parse(time)) &&
      new Date(time).toISOString() === time);
    times.push(time);
    if (status === 'unavailable') {
      expect(evidence === null);
      data[name] = null;
      continue;
    }
    if (name === 'cpu') data.cpu = { busyPercent: percentage(evidence.busyPercent) };
    else if (name === 'uptime') {
      data.uptime = { seconds: count(evidence.seconds), time };
    } else {
      data[name] = {
        availableMiB: count(evidence.availableMiB),
        availablePercent: percentage(evidence.availablePercent)
      };
    }
    const low = (name === 'memory' || name === 'disk') && data[name].availablePercent < 10;
    expect(status === (low ? 'review' : 'observed'));
  }
  times.sort();
  return { ...data, time: times[0], last: times.at(-1) };
}

export function duration(s) {
  return [Math.floor(s / 86400) + 'd', Math.floor(s / 3600) % 24 + 'h',
    Math.floor(s / 60) % 60 + 'm', s % 60 + 's'].join(' ');
}

export function healthReport(files) {
  expect(files.length === 1 || files.length === 2);
  const [first] = files;
  let snapshots;
  if (first.format === 'fixproof/health/2') {
    expect(files.length === 1);
    snapshots = [snapshot(first.before), snapshot(first.after)];
  } else {
    snapshots = files.map(file => {
      expect(file.format === 'fixproof/health/1');
      return snapshot(file.readings);
    }).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  }
  const [before, after] = snapshots;
  if (after) expect(Date.parse(before.last) < Date.parse(after.time));
  const rows = [];
  function metric(label, get, unit) {
    const values = snapshots.map(get);
    const cells = values.map(v => v === undefined ? 'Unavailable' : v + unit);
    let state = 'unknown';
    if (after) {
      if (values.includes(undefined)) cells.push('Not comparable');
      else {
        const delta = Number((values[1] - values[0]).toFixed(1));
        state = delta ? 'changed' : 'same';
        cells.push(delta ? (delta > 0 ? '+' : '') + delta + (unit === '%' ? ' pp' : unit) : 'Unchanged');
      }
    }
    rows.push({ label, cells, state });
  }
  metric('CPU busy', s => s.cpu?.busyPercent, '%');
  for (const [key, label] of [['memory', 'Memory'], ['disk', 'Disk']]) {
    metric(label + ' available', s => s[key]?.availableMiB, ' MiB');
    metric(label + ' available (%)', s => s[key]?.availablePercent, '%');
  }
  const cells = snapshots.map(s => s.uptime ? duration(s.uptime.seconds) : 'Unavailable');
  let restart = false;
  let state = 'unknown';
  if (after) {
    if (before.uptime && after.uptime) {
      const elapsed = (Date.parse(after.uptime.time) - Date.parse(before.uptime.time)) / 1000;
      // A reboot can leave a higher uptime if the two snapshots are far apart.
      restart = after.uptime.seconds < before.uptime.seconds || after.uptime.seconds + 2 < elapsed;
      state = restart ? 'changed' : 'same';
      cells.push(restart ? 'Possible restart' : 'No restart indicated');
    } else cells.push('Not comparable');
  }
  rows.push({ label: 'System uptime', cells, state });
  const latest = snapshots.at(-1);
  const notes = [];
  if (restart) notes.push('Uptime suggests a restart. Confirm both readings came from the same system and check its clock.');
  if (latest.memory?.availablePercent < 10) notes.push('Less than 10% of memory is available.');
  if (latest.disk?.availablePercent < 10) notes.push('Less than 10% of disk space is available.');
  if (snapshots.some(s => metrics.some(key => !s[key]))) notes.push('Some readings are unavailable.');
  const changed = rows.slice(0, -1).filter(row => row.state === 'changed').length;
  const comparable = rows.slice(0, -1).some(row => row.state !== 'unknown');
  const title = !after ? 'System health snapshot' : !comparable ? 'No comparable resource readings'
    : changed ? changed + (changed === 1 ? ' resource measurement changed' : ' resource measurements changed')
    : 'No change in comparable resource measurements';
  return { times: snapshots.map(s => s.time), rows, title, notes };
}
