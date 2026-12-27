import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { investigate } from './diagnostics/network.js';

const footer = await readFile(new URL('./footer.html', import.meta.url), 'utf8');
const files = new Map([
  ['/speed/', 'network/speed.html'],
  ['/header.js', 'network/header.js'],
  ['/speed.css', 'network/speed.css'],
  ['/speed.js', 'network/speed.js'],
  ['/speed-view.js', 'network/speed-view.js'],
  ['/footer.css', 'footer.css'],
  ['/', 'network/index.html'],
  ['/network.css', 'network/network.css'],
  ['/type-size.js', 'network/type-size.js'],
  ['/type-size.css', 'network/type-size.css'],
  ['/quality.js', 'network/quality.js'],
  ['/validate.js', 'network/validate.js'],
  ['/health-report.js', 'health-report.js'],
  ['/view.js', 'network/view.js'],
  ['/findings.js', 'network/findings.js'],
  ['/guides/', 'src/index.html'],
  ...['guide-views.js','guide-data.js','app.js', 'reports.js', 'styles.css', 'search.js', 'guides.js'].map(file => ['/guides/' + file, 'src/' + file])
]);
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css' };

const checks = new Map([
  ['/check/quality', { quality: true }],
  ['/check/quality-dns', { quality: true, dns: true }],
  ['/check/quality-https', { quality: true, https: true }],
  ['/check/local', false], ['/check/dns', true],
  ['/check/gateway', { gateway: true }],
  ['/check/gateway-dns', { gateway: true, dns: true }],
  ['/check/https', { https: true }],
  ['/check/gateway-https', { gateway: true, https: true }]
]);

export function createApp(run = (options, signal) => investigate(options, {}, signal)) {
  let busy = false;
  let next = 0;
  const server = createServer(async (req, res) => {
    const host = '127.0.0.1:' + req.socket.localPort;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const legacy = req.url === '/guides/';
    res.setHeader('Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; " +
      (req.url === '/speed/' ? "connect-src https://speed.cloudflare.com/__down https://speed.cloudflare.com/__up" :
       legacy ? "connect-src 'none'" : "connect-src 'self'"));
    const reject = code => res.writeHead(code).end();
    if (req.headers.host !== host) return reject(403);
    if (req.method === 'POST' && checks.has(req.url)) {
      if (req.headers.origin !== 'http://' + host || req.headers['x-fixproof'] !== 'run' ||
          req.headers['transfer-encoding'] || req.headers['content-length'] !== '0') return reject(403);
      if (busy || Date.now() < next) return reject(429);
      busy = true;
      next = Date.now() + 1000;
      const controller = new AbortController();
      const cancel = () => controller.abort();
      res.once('close', cancel);
      try {
        const report = await run(checks.get(req.url), controller.signal);
        if (res.destroyed) return;
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(report));
      } catch {
        if (!res.destroyed) reject(503);
      } finally {
        res.off('close', cancel);
        busy = false;
      }
      return;
    }
    const file = files.get(req.url);
    if (req.method !== 'GET' || !file) return reject(404);
    try {
      const source = await readFile(new URL('./' + file, import.meta.url), 'utf8');
      const content = file.endsWith('.html') ? source.replace('<!--project-footer-->', footer) : source;
      res.writeHead(200, { 'Content-Type': mime[file.split('.').pop()] + '; charset=utf-8' }).end(content);
    } catch {
      reject(500);
    }
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 5000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(4173, '127.0.0.1', () => {
    console.log('Open http://127.0.0.1:4173/ on this computer. Press Ctrl+C to stop.');
  });
}
