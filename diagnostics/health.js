import { createInterface } from 'node:readline/promises';
import { runBatch } from './engine.js';
import { duration, healthReport } from '../health-report.js';

const names = ['cpu', 'memory', 'disk', 'uptime'];

function display(report, write) {
  if (!report.after) {
    for (const { name, status, evidence, explanation, action } of report.readings) {
      let text = 'No reading';
      if (evidence) {
        if (name === 'cpu') text = evidence.busyPercent + '% busy';
        else if (name === 'uptime') text = duration(evidence.seconds);
        else text = evidence.availableMiB + ' MiB available (' + evidence.availablePercent + '%)';
      }
      write([name.padEnd(8), status.padEnd(12), text].join(' '));
      if (status !== 'observed') write('  ' + explanation + ' ' + action);
    }
    return;
  }
  const { title, rows, notes } = healthReport([report]);
  write(title);
  const labels = ['Measure', 'Before', 'After', 'Change'];
  for (const cells of [labels, ...rows.map(row => [row.label, ...row.cells])]) {
    write(cells.map((v, i) => v.padEnd(i ? 20 : 23)).join(' ').trimEnd());
  }
  for (const note of notes) write(note);
  write('Change = after minus before. pp means percentage points. Retry the original task.');
}

async function main(args) {
  if (new Set(args).size !== args.length || args.some(arg => !['--json', '--verify'].includes(arg))) {
    console.error('Usage: node diagnostics/health.js [--verify] [--json]');
    process.exitCode = 2;
    return;
  }
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const { signal } = controller;
  const json = args.includes('--json');
  process.once('SIGINT', cancel);
  try {
    const readings = await runBatch(names, { signal });
    signal.throwIfAborted();
    let report = { format: 'fixproof/health/1', readings };
    if (args.includes('--verify')) {
      display(report, json ? console.error : console.log);
      const terminal = createInterface({ input: process.stdin, output: process.stderr });
      terminal.once('SIGINT', cancel);
      terminal.once('close', cancel);
      try {
        await terminal.question('After your manual step, press Enter to measure again or Ctrl+C to cancel. ', { signal });
      } finally {
        terminal.off('close', cancel);
        terminal.close();
      }
      signal.throwIfAborted();
      const after = await runBatch(names, { signal });
      signal.throwIfAborted();
      report = { format: 'fixproof/health/2', before: readings, after };
    }
    if (json) console.log(JSON.stringify(report, null, 2));
    else display(report, console.log);
    if ([...readings, ...(report.after ?? [])].some(r => !r.evidence)) process.exitCode = 1;
  } catch (error) {
    if (!signal.aborted) throw error;
    process.exitCode = 130;
  } finally {
    process.off('SIGINT', cancel);
  }
}

await main(process.argv.slice(2));
