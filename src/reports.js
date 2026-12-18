const checks = new Map([
  [
    'addresses',
    {
      title: 'Network addresses',
      fields: ['IPv4 addresses', 'IPv6 addresses'],
      note: 'Counts include virtual and link-local addresses. They cannot confirm internet access.',
      action:
        'Check the intended adapter in network settings. If disconnected, reconnect to a trusted network and retry the original task.',
    },
  ],
  [
    'disk',
    {
      title: 'Disk space',
      fields: ['Available space', 'Filesystem available'],
      note: 'Under 10% available is a prompt to review capacity. The current folder determines which filesystem is measured.',
      action:
        'Compare free space with the task requirements. Review storage settings and back up files before moving anything.',
    },
  ],
  [
    'memory',
    {
      title: 'Linux memory',
      fields: ['Available RAM', 'Memory available'],
      note: 'Under 10% available prompts review. Linux includes reclaimable memory. Container limits may differ.',
      action:
        'Review the system monitor. Save work before closing unused apps, then retry the task.',
    },
  ],
]);

function requireValid(condition) {
  if (!condition) throw Error('Invalid measurement');
}

// Rebuild the view from numeric evidence. Never trust imported labels, advice or verdicts.
function measurement(record, name) {
  requireValid(record?.name === name && typeof record.time === 'string');
  const time = new Date(record.time);
  requireValid(time.toISOString() === record.time);
  const data = record.evidence;
  if (record.status === 'unavailable') {
    requireValid(data === null);
    return { time, unavailable: true };
  }
  const network = name === 'addresses';
  const values = network ? [data.ipv4, data.ipv6] : [data.availableMiB, data.availablePercent];
  const [a, b] = values;
  requireValid(Number.isSafeInteger(a) && a >= 0 && Number.isFinite(b) && b >= 0);
  requireValid(network ? Number.isSafeInteger(b) : b <= 100 && Number.isInteger(b * 10));
  const review = network ? a + b === 0 : b < 10;
  requireValid(record.status === (review ? 'review' : 'observed'));
  return { values, time, review };
}

export function readReport(text) {
  requireValid(text.length <= 16384);
  const data = JSON.parse(text.replace(/^\uFEFF/, ''));
  requireValid(data.format === 'fixproof/1');
  const name = data.before.name;
  const check = checks.get(name);
  requireValid(check);
  const before = measurement(data.before, name);
  const after = 'after' in data ? measurement(data.after, name) : null;
  if (after) requireValid(!before.unavailable && after.time >= before.time);
  return { ...check, before, after, units: name === 'addresses' ? ['', ''] : [' MiB', '%'] };
}

export function reportPanel() {
  return `<section class="panel reader" aria-labelledby="report-title">
    <h2 id="report-title">Open a diagnostic report</h2>
    <p>Select a FixProof JSON file. Your browser reads it locally. No upload or account required.</p>
    <input id="local-file" type="file" accept=".json" aria-label="Choose a FixProof JSON report">
    <details><summary>How to create a report</summary>
    <p>In the FixProof folder, open a terminal on a computer you manage. Choose one command. Each writes a JSON file in this folder. Use a fresh filename to keep earlier reports.</p>
    <code data-id="addresses">node diagnostics/cli.js addresses --json &gt; network.json</code>
    <code data-id="disk">node diagnostics/cli.js disk --json &gt; disk.json</code>
    <code data-id="memory">node diagnostics/cli.js memory --json &gt; memory.json</code>
    <p>Memory requires Linux. For a comparison, add <strong>--verify</strong> before <strong>--json</strong>. Press Enter when ready for the second reading.</p></details>
    <div id="reading" role="status"></div></section>`;
}

function show(root, report) {
  const { title, fields, before, after, units, note, action } = report;
  function add(parent, tag, text) {
    const child = document.createElement(tag);
    child.textContent = text;
    parent.append(child);
    return child;
  }
  const current = after || before;
  add(root, 'h3', title);
  add(
    root,
    'p',
    [before, after]
      .filter(Boolean)
      .map((r) => r.time.toLocaleString())
      .join(' → '),
  );
  if (before.unavailable || after?.unavailable) {
    add(root, 'h3', 'Measurement unavailable');
    add(
      root,
      'p',
      title === 'Linux memory'
        ? 'This measurement requires Linux with readable memory statistics. No comparison is possible.'
        : 'The operating system could not provide this reading. No comparison is possible.',
    );
  } else {
    const table = add(root, 'table', '');
    const header = table.insertRow();
    for (const label of after ? ['Measure', 'Before', 'After', 'Change'] : ['Measure', 'Reading']) {
      add(header, 'th', label).scope = 'col';
    }
    fields.forEach((label, i) => {
      const row = table.insertRow();
      add(row, 'th', label).scope = 'row';
      add(row, 'td', before.values[i] + units[i]);
      if (after) {
        add(row, 'td', after.values[i] + units[i]);
        const diff = Number((after.values[i] - before.values[i]).toFixed(1));
        add(row, 'td', (diff > 0 ? '+' : '') + diff + (units[i] === '%' ? ' pp' : units[i]));
      }
    });
    if (after && units[1]) add(root, 'small', 'pp = percentage points');
    const verdict = current.review
      ? 'Review recommended'
      : after && before.review
        ? 'Review condition cleared'
        : 'No review threshold triggered';
    add(root, 'h3', verdict);
    add(root, 'p', note);
    add(root, 'h3', 'What to try next');
    add(root, 'p', action);
  }
  add(
    root,
    'p',
    'Imported evidence is unsigned. Confirm the source and repeat the original task before calling it fixed.',
  );
  const clear = add(root, 'button', 'Clear report');
  clear.className = 'secondary';
  clear.onclick = () => {
    root.replaceChildren();
    document.getElementById('local-file').focus();
  };
}

export function wireReport() {
  const input = document.getElementById('local-file');
  if (!input) return;
  const root = document.getElementById('reading');
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    root.replaceChildren();
    try {
      requireValid(file.size <= 16384);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : 'utf-8';
      show(root, readReport(new TextDecoder(encoding, { fatal: true }).decode(bytes)));
    } catch {
      root.textContent = 'Cannot display this report. Choose a FixProof JSON file up to 16 KiB.';
    } finally {
      input.value = '';
      input.disabled = false;
    }
  };
}
