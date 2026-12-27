import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { isIPv4, BlockList } from 'node:net';
import { request } from 'node:https';

const privateRanges = new BlockList();
for (const [base, prefix] of [['10.0.0.0',8], ['172.16.0.0',12], ['192.168.0.0',16]]) {
  privateRanges.addSubnet(base, prefix);
}
const special = new BlockList();
for (const [base, prefix] of [
  ['0.0.0.0',8], ['100.64.0.0',10], ['127.0.0.0',8], ['169.254.0.0',16],
  ['192.0.0.0',24], ['192.0.2.0',24], ['192.88.99.0',24], ['198.18.0.0',15],
  ['198.51.100.0',24], ['203.0.113.0',24], ['224.0.0.0',3]
]) special.addSubnet(base, prefix);

const numeric = ip => ip.split('.').reduce((result, part) => result * 256 + Number(part), 0);

export function eligibleGateway(ip, interfaces) {
  if (!isIPv4(ip) || !privateRanges.check(ip)) return false;
  const entries = Object.values(interfaces || {}).flat();
  if (entries.some(entry => entry.address === ip)) return false;
  return entries.some(({ address, internal, cidr }) => {
    if (internal || !isIPv4(address) || !cidr) return false;
    const prefix = Number(cidr.split('/')[1]);
    if (!Number.isInteger(prefix) || prefix < 8 || prefix > 30) return false;
    const size = 2 ** (32 - prefix);
    const offset = numeric(ip) - Math.floor(numeric(address) / size) * size;
    return offset > 0 && offset < size - 1;
  });
}

export async function pingGateway(ip, interfaces, run = promisify(execFile), platform = process.platform, signal) {
  if (!eligibleGateway(ip, interfaces)) return 'ineligible';
  const windows = platform === 'win32';
  if (!windows && platform !== 'linux') return 'unavailable';
  const args = windows ? ['-4', '-n', '1', '-w', '1500', ip] : ['-4', '-n', '-c', '1', '-W', '2', ip];
  const programs = windows ? [join(process.env.SystemRoot, 'System32', 'PING.EXE')] : ['/usr/bin/ping', '/bin/ping'];
  for (const program of programs) {
    signal?.throwIfAborted();
    try {
      const { stdout } = await run(program, args, {
        signal, shell: false, windowsHide: true, timeout: 2700, maxBuffer: 16384
      });
      // Windows can exit successfully for an ICMP destination-unreachable response.
      if (windows && !stdout.split(/\r?\n/).some(line => line.includes(ip + ':') && /\bTTL\s*=\s*\d+/i.test(line))) {
        return /unreachable|request timed out/i.test(stdout) ? 'noReply' : 'unavailable';
      }
      return 'reply';
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      if (error.killed || error.code !== 1) return 'unavailable';
      const output = String(error.stdout || '');
      const missed = windows
        ? /request timed out|destination .*unreachable/i.test(output)
        : /1 packets? transmitted,\s*0 (?:packets )?received/i.test(output);
      return missed ? 'noReply' : 'unavailable';
    }
  }
  return 'unavailable';
}

export function checkWeb(address, send = request, deadline = 3500, signal) {
  if (signal?.aborted) return Promise.resolve('failed');
  if (!isIPv4(address) || privateRanges.check(address) || special.check(address)) return Promise.resolve('blocked');
  return new Promise(resolve => {
    let req;
    function finish(status) {
      clearTimeout(timer);
      resolve(status);
      req?.destroy();
    }
    const timer = setTimeout(() => finish('timeout'), deadline);
    try {
      // Pin the vetted address while verifying the certificate for the fixed DNS name.
      req = send({
        signal, hostname: address, family: 4, servername: 'example.com', port: 443,
        method: 'HEAD', path: '/', headers: { Host: 'example.com' },
        agent: false, rejectUnauthorized: true, maxHeaderSize: 16384
      }, response => {
        response.resume();
        const status = response.statusCode;
        finish(status >= 200 && status < 300 ? 'ok' : 'response');
      });
      req.on('error', error => {
        if (/CERT|TLS|SSL|SELF_SIGNED|ISSUER/.test(error.code || '')) finish('tls');
        else finish(error.code === 'ETIMEDOUT' ? 'timeout' : 'failed');
      });
      req.end();
    } catch { finish('failed'); }
  });
}
