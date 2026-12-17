import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

// Only serve the preview files. Never expose the project root.
const files = new Map([
  ['/', 'text/html'],
  ['/styles.css', 'text/css'],
  ['/guides.js', 'text/javascript'],
  ['/search.js', 'text/javascript'],
  ['/reports.js', 'text/javascript'],
  ['/app.js', 'text/javascript']
]);

createServer(async (req, res) => {
  const type = files.get(req.url);
  if (req.method !== 'GET' || !type) {
    res.writeHead(404).end();
    return;
  }
  const path = req.url === '/' ? '/index.html' : req.url;
  try {
    const content = await readFile(new URL('./src' + path, import.meta.url));
    res.writeHead(200, {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }).end(content);
  } catch {
    res.writeHead(500).end('Preview file unavailable');
  }
}).listen(4173, '127.0.0.1', () => {
  console.log('Open http://127.0.0.1:4173/ in your browser. Press Ctrl+C to stop.');
});
