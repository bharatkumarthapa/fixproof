import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { eligibleGateway } from './connectivity.js';
import { analyze, sampleCount } from '../network/quality.js';

function duration(line) {
  const match = line.match(/([=<])\s*(\d+(?:[.,]\d+)?)\s*ms\b/i);
  if (!match || (match[1] === '<' && match[2] !== '1')) throw Error('Unrecognized timing');
  return match[1] === '<' ? '<1' : Number(match[2].replace(',', '.'));
}

export function parseEcho(text, ip, windows) {
  const lines = text.split(/\r?\n/);
  if (windows) {
    const samples = [];
    for (const line of lines) {
      if (line.includes(' ' + ip + ':') && /\bTTL\s*=\s*\d+/i.test(line)) samples.push(duration(line));
      else if (/^\s*Request timed out\.\s*$/i.test(line)) samples.push(null);
    }
    // Unreachable messages, incomplete commands and unknown formats are not loss measurements.
    analyze(samples);
    return samples;
  }
  const summary = text.match(/(\d+) packets transmitted,\s*(\d+) (?:packets )?received/i);
  if (!summary || Number(summary[1]) !== sampleCount || /\+\d+ errors|unreachable/i.test(text)) throw Error();
  const samples = Array(sampleCount).fill(null);
  for (const line of lines) {
    if (!line.includes('bytes from ' + ip + ':') || line.includes('DUP!')) continue;
    const index = Number(line.match(/icmp_seq=(\d+)/)?.[1]) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= sampleCount || samples[index] !== null) throw Error();
    samples[index] = duration(line);
  }
  if (analyze(samples).replies !== Number(summary[2])) throw Error();
  return samples;
}

export async function sampleGateway(ip, interfaces, run = promisify(execFile), platform = process.platform, signal) {
  if (!eligibleGateway(ip, interfaces)) return { gateway: 'ineligible' };
  const unavailable = { gateway: 'unavailable' };
  const windows = platform === 'win32';
  if (!windows && platform !== 'linux') return unavailable;
  const args = windows ? ['-4', '-n', String(sampleCount), '-w', '1200', ip]
    : ['-4', '-n', '-c', String(sampleCount), '-W', '2', ip];
  const programs = windows ? [join(process.env.SystemRoot, 'System32', 'PING.EXE')] : ['/usr/bin/ping','/bin/ping'];
  for (const program of programs) {
    signal?.throwIfAborted();
    let output;
    try {
      const result = await run(program, args, {
        signal, shell: false, windowsHide: true, timeout: 12000, maxBuffer: 16384,
        env: windows ? process.env : { ...process.env, LC_ALL: 'C' }
      });
      output = result.stdout;
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      if (error.killed || error.code !== 1 || !error.stdout) return unavailable;
      output = error.stdout;
    }
    try {
      const samples = parseEcho(output, ip, windows);
      return { gateway: analyze(samples).replies ? 'reply' : 'noReply', samples };
    } catch {
      return unavailable;
    }
  }
  return unavailable;
}
