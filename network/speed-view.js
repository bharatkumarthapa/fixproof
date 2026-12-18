import { measure, median, plan } from './speed.js';
const el = (id) => document.getElementById(id);
const directions = ['download', 'upload'];
const format = (rate) => (rate < 0.01 ? '<0.01' : rate.toFixed(2));
const runs = [];
let controller;

function render(index, samples) {
  el('progress').value = index;
  if (index < plan.length) {
    const step = plan[index].direction;
    el('phase').textContent =
      index === 0
        ? 'Warming up…'
        : (step === 'download' ? 'Downloading' : 'Uploading') +
          ' · sample ' +
          (samples[step].length + 1) +
          ' of 3';
  }
  for (const dir of directions) {
    const list = samples[dir];
    el(dir).textContent = list.length === 3 ? format(median(list.map((s) => s.mbps))) : '—';
    el(dir + '-samples').textContent = list.length
      ? list.map((s) => format(s.mbps)).join('  /  ') + ' Mbps'
      : 'Waiting for samples';
  }
}

function record(samples) {
  const run = { method: 'estimated-http-throughput', time: new Date().toISOString(), samples };
  for (const dir of directions) run[dir] = median(samples[dir].map((s) => s.mbps));
  runs.unshift(run);
  if (runs.length > 2) runs.pop();
  el('results').hidden = false;
  const body = el('history-body');
  body.replaceChildren();
  for (const item of runs) {
    const row = body.insertRow();
    row.insertCell().textContent = new Date(item.time).toLocaleTimeString();
    for (const dir of directions) row.insertCell().textContent = format(item[dir]) + ' Mbps';
  }
}

el('consent').checked = false;
el('consent').onchange = () => {
  el('start').disabled = !el('consent').checked;
};
el('start').onclick = async () => {
  if (controller || !el('consent').checked) return;
  controller = new AbortController();
  el('clear-speed').disabled = el('start').disabled = el('consent').disabled = true;
  el('stop').hidden = false;
  el('stop').focus();
  try {
    const samples = await measure(controller.signal, render);
    render(plan.length, samples);
    record(samples);
    el('phase').textContent = 'Complete · three samples per direction';
  } catch (error) {
    render(0, { download: [], upload: [] });
    el('phase').textContent = controller.signal.aborted
      ? 'Stopped. Partial results discarded.'
      : error.name === 'TimeoutError'
        ? 'Timed out. No result saved.'
        : 'Transfer failed. Check your connection or access to Cloudflare. No result saved.';
  } finally {
    controller = null;
    el('clear-speed').disabled = false;
    el('stop').hidden = true;
    el('consent').disabled = el('consent').checked = false;
    el('start').textContent = 'Run again';
  }
};
el('stop').onclick = () => controller?.abort();
window.addEventListener('pagehide', () => {
  controller?.abort();
  el('consent').checked = false;
  el('start').disabled = true;
});
el('export').onclick = () => {
  const file = new Blob(
    [JSON.stringify({ format: 'fixproof/speed/1', provider: 'Cloudflare', runs }, null, 2)],
    { type: 'application/json' },
  );
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = 'speed.fixproof.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

el('clear-speed').onclick = () => {
  runs.length = 0;
  el('history-body').replaceChildren();
  el('results').hidden = true;
  el('consent').checked = false;
  el('start').disabled = true;
  el('start').textContent = 'Start speed test';
  render(0, { download: [], upload: [] });
  el('phase').textContent = 'Results cleared';
  el('consent').focus();
};
