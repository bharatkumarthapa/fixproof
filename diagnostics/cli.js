import { createInterface } from 'node:readline/promises';
import { names, parse, sample, compare } from './engine.js';

function display(result, write) {
  write([result.name, result.time, result.status].join(' | '));
  if (result.evidence) write(JSON.stringify(result.evidence));
  write(result.explanation);
  write(result.action);
}

async function run(options) {
  if (!options || (options.verify && !process.stdin.isTTY)) {
    console.error('Usage: node diagnostics/cli.js ' + names.join('|') + ' [--verify] [--json]');
    console.error('Verification requires an interactive terminal. Run from a local folder.');
    process.exitCode = 2;
    return;
  }
  const { name, verify, json } = options;
  const before = sample(name);
  const report = { format: 'fixproof/1', before };
  if (!json || verify) display(before, json ? console.error : console.log);
  if (verify && before.evidence) {
    const terminal = createInterface({ input: process.stdin, output: process.stderr });
    try {
      await terminal.question('Press Enter to measure again after your manual step, or Ctrl+C to cancel. ');
    } finally {
      terminal.close();
    }
    report.after = sample(name);
    report.comparison = compare(before, report.after);
    report.limit = 'Deltas are after minus before. Percent changes use percentage points. Retry your task to verify recovery.';
    if (!json) {
      display(report.after, console.log);
      console.log(report.comparison.outcome, report.comparison.delta);
      console.log(report.limit);
    }
  }
  if (json) console.log(JSON.stringify(report, null, 2));
  if (!(report.after ?? before).evidence) process.exitCode = 1;
}

await run(parse(process.argv.slice(2)));
