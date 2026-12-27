import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.js';

test('All app entry points share a project footer with five GitHub links', async t => {
  const app = createApp();
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => app.close());
  const base = 'http://127.0.0.1:' + app.address().port;
  const footers = [];
  for (const path of ['/', '/guides/', '/speed/']) {
    const response = await fetch(base + path);
    assert.doesNotMatch(response.headers.get('content-security-policy'), /unsafe-inline/);
    const html = await response.text();
    assert.doesNotMatch(html, /unsafe-inline/);
    const matches = html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/g);
    assert.equal(matches?.length, 1);
    const footer = matches[0];
    footers.push(footer);
    assert.match(footer, /FixProof · Open source/);
    assert.doesNotMatch(footer, /Local workspace|Appearance settings|<button|<input/);
    const links = [...footer.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
    assert.deepEqual(links.map(link => link[2]), ['GitHub','Docs','Contribute','Security','License']);
    const project = 'https://github.com/bharatkumarthapa/fixproof';
    assert.deepEqual(links.map(link => link[1]), [
      project,
      project + '/tree/main/docs',
      project + '/blob/main/CONTRIBUTING.md',
      project + '/blob/main/SECURITY.md',
      project + '/blob/main/LICENSE',
    ]);
  }
  assert.equal(new Set(footers).size, 1);
  assert.equal((await fetch(base + '/footer.css')).status, 200);
});
