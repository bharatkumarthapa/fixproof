// Run separately from node --test. External requests are intercepted before dispatch.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');

async function main() {
  const { createApp } = await import('../server.js');
  const calls = [];
  const app = createApp(async (flags) => {
    calls.push(flags);
    return {
      time: new Date().toISOString(),
      interfaces: null,
      routing: { ipv4: null, ipv6: null },
      gateway: 'skipped',
      dns: 'skipped',
      https: 'skipped',
      resolvers: null,
    };
  });
  const browser = await chromium.launch({
    channel: process.env.CI ? 'chrome' : undefined,
    args: [
      '--disable-background-networking',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  });
  try {
    app.listen(0, '127.0.0.1');
    await once(app, 'listening');
    const base = 'http://127.0.0.1:' + app.address().port;
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let speedRequests = 0;
    const transfers = [];
    let mockMode = 'success';
    let signalStart;
    const started = new Promise((resolve) => {
      signalStart = resolve;
    });
    let releaseTransfer;
    const held = new Promise((resolve) => {
      releaseTransfer = resolve;
    });
    await page.context().route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      if (url.origin === 'https://speed.cloudflare.com') {
        speedRequests++;
        transfers.push([
          route.request().method(),
          url.pathname,
          route.request().postDataBuffer()?.length || 0,
        ]);
        if (mockMode === 'hold') {
          signalStart();
          await held;
          return route.abort();
        }
        if (mockMode === 'error' && url.pathname === '/__up') {
          return route.fulfill({
            status: 200,
            headers: { 'Access-Control-Allow-Origin': '*' },
            contentType: 'text/html',
            body: '<p>Service offline</p>',
          });
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
        return route.fulfill({
          status: 200,
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: Buffer.alloc(Number(url.searchParams.get('bytes'))),
        });
      }
      errors.push('Unexpected external request');
      return route.abort();
    });
    await page.goto(base);
    await page.check('#https');
    await page.reload();
    assert.equal(await page.isChecked('#https'), false);
    await page.check('#https');
    await page.click('#history');
    await page.click('#diagnose');
    assert.equal(await page.isChecked('#https'), false, 'navigation must clear consent');
    await page.check('#https');
    await page.click('#run');
    await page.waitForSelector('#compare:visible');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].https, true);
    assert.equal(await page.locator('.settings input:checked').count(), 0);
    await page.click('#history');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
    const report = JSON.parse(fs.readFileSync(await file.path()));
    assert.equal(report.readings.length, 1);
    delete report.readings[0].https;
    delete report.readings[0].gateway;
    await page.setInputFiles('#import', {
      name: 'legacy.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(report)),
    });
    await page.locator('#saved').getByText('Not recorded', { exact: true }).first().waitFor();
    await page.click('#diagnose');
    await page.waitForSelector('#run:visible');
    await page.click('#history');
    await page.waitForSelector('#import:visible');
    assert.equal(await page.locator('#saved').textContent(), '', 'discard imported report on exit');
    assert.equal(await page.isVisible('#save'), true);
    const sampleFile = {
      name: 'sample.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(report)),
    };
    await page.setInputFiles('#import', sampleFile);
    await page.waitForSelector('#dismiss:visible');
    await page.press('#dismiss', 'Enter');
    assert.equal(await page.locator('#saved').textContent(), '');
    // Hold the File.text promise until the user has left Reports.
    await page.evaluate(() => {
      const read = File.prototype.text;
      File.prototype.text = function () {
        File.prototype.text = read;
        return new Promise((resolve) => {
          window.finishImport = async () => resolve(await read.call(this));
        });
      };
    });
    await page.setInputFiles('#import', sampleFile);
    await page.waitForFunction(() => Boolean(window.finishImport));
    await page.click('#diagnose');
    await page.waitForSelector('#run:visible');
    await page.evaluate(() => window.finishImport());
    await page.click('#history');
    await page.waitForSelector('#import:visible');
    assert.equal(await page.textContent('#saved'), '');
    assert.ok(await page.isEnabled('#import'));
    const first = {
      ...report.readings[0],
      interfaces: { adapters: 1, ipv4: 1, ipv6: 0, local4: 0, local6: 0 },
      routing: { ipv4: { defaults: 1, gateways: 1, lowest: 10, tied: 1, inactive: 0 }, ipv6: null },
      gateway: 'reply',
      https: 'ok',
      dns: 'answered',
      samples: [1, null, null, null, null],
    };
    const pair = {
      format: report.format,
      readings: [
        { ...first, routing: { ...first.routing, ipv4: { ...first.routing.ipv4, inactive: 1 } } },
        { ...first, samples: [1, 2, 3, 4, 5] },
      ],
    };
    await page.setInputFiles('#import', {
      ...sampleFile,
      buffer: Buffer.from(JSON.stringify(pair)),
    });
    await page.waitForSelector('#dismiss:visible');
    for (const width of [320, 375, 768]) {
      await page.setViewportSize({ width, height: 850 });
      for (const size of [14, 16, 22]) {
        await page.click('.text-menu summary');
        if (size === 16) await page.click('.text-menu .size-reset');
        else await page.press('#size-slider', size === 14 ? 'Home' : 'End');
        assert.equal(await page.inputValue('#size-slider'), String(size));
        await page.keyboard.press('Escape');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const representation = width < 701 ? '.mobile-metrics' : 'table';
        assert.ok(await page.isVisible('#saved ' + representation));
        const text = await page.innerText('#saved ' + representation);
        assert.match(text, /[+]4 replies/);
        assert.match(text, /-80 pp/);
        const inactive = page
          .locator('#saved ' + (width < 701 ? '.mobile-metrics section' : 'table tr'))
          .filter({ hasText: 'IPv4 inactive defaults' });
        const values = await inactive.locator('dd,td').allTextContents();
        assert.deepEqual(values, ['1', '0', '-1']);
      }
    }
    await page.setViewportSize({ width: 1280, height: 850 });
    await page.click('#clear');
    await page.click('#diagnose');
    await page.waitForSelector('#compare', { state: 'hidden' });
    // Respect the server's one-second cooldown between checks.
    await new Promise((resolve) => setTimeout(resolve, 1050));
    await page.press('#run', 'Enter');
    await page.waitForSelector('#compare:visible');
    assert.equal(calls.length, 2);
    assert.equal(calls[1], false, 'the next request must use /check/local');
    const [guides] = await Promise.all([
      page.context().waitForEvent('page'),
      page.click('a[href="/guides/"]'),
    ]);
    await guides.waitForSelector('#query');
    assert.equal(
      await guides.evaluate(() => getComputedStyle(document.documentElement).fontSize),
      '22px',
    );
    await guides.click('.text-menu summary');
    await guides.press('#size-slider', 'Escape');
    assert.ok(
      await guides.locator('.text-menu summary').evaluate((el) => el === document.activeElement),
    );
    await guides.click('[data-nav=reports]');
    await guides.click('[data-nav=settings]');
    await guides.reload();
    await guides.waitForSelector('#theme-settings');
    await guides.goBack();
    await guides.waitForSelector('#local-file');
    await guides.close();
    assert.ok(await page.isVisible('#compare'));
    await page.goto(base + '/speed/');
    assert.equal(speedRequests, 0);
    assert.ok(await page.isDisabled('#start'));
    await page.check('#consent');
    await page.click('#start');
    await page.waitForSelector('#results:visible');
    assert.equal(speedRequests, 7);
    assert.ok(await page.isDisabled('#start'));
    await page.click('#clear-speed');
    assert.equal(await page.locator('#history-body tr').count(), 0);
    assert.deepEqual(transfers, [
      ...Array(4).fill(['GET', '/__down', 0]),
      ...Array(3).fill(['POST', '/__up', 1300000]),
    ]);
    mockMode = 'error';
    await page.check('#consent');
    await page.click('#start');
    await page.getByText(/Transfer failed/).waitFor();
    assert.equal(await page.locator('#history-body tr').count(), 0);
    mockMode = 'hold';
    await page.check('#consent');
    await page.click('#start');
    const deadline = AbortSignal.timeout(5000);
    await Promise.race([
      started,
      new Promise((_, reject) =>
        deadline.addEventListener('abort', () => reject(Error('Transfer did not start')), {
          once: true,
        }),
      ),
    ]);
    await page.click('#stop');
    releaseTransfer();
    await page.getByText('Stopped. Partial results discarded.', { exact: true }).waitFor();
    assert.ok(await page.isDisabled('#start'));
    assert.equal(await page.locator('#history-body tr').count(), 0);
    await page.goto(base + '/guides/#reports');
    await page.click('.text-menu summary');
    await page.click('.text-menu .size-reset');
    await page.keyboard.press('Escape');
    const before = {
      name: 'memory',
      time: new Date().toISOString(),
      status: 'unavailable',
      evidence: null,
    };
    await page.setInputFiles('#local-file', {
      name: 'sample.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'fixproof/1', before })),
    });
    await page.locator('#reading').getByText('Measurement unavailable', { exact: true }).waitFor();
    await page.goto(base + '/guides/');
    const safe = await page.evaluate(async () => {
      const { textSlots } = await import('/guides/guide-data.js');
      const { slot, fill } = textSlots();
      const node = document.createElement('div');
      node.innerHTML = slot('<b>Sample</b>');
      fill(node);
      return node.textContent === '<b>Sample</b>' && !node.querySelector('b');
    });
    assert.ok(safe);
    await page.setViewportSize({ width: 375, height: 850 });
    await page.fill('#query', 'disk');
    await page.press('#query', 'Enter');
    await page.click('[data-recipe=disk]');
    await page.click('#next');
    await page.click('#run');
    await page.click('#next');
    await page.check('#understood');
    await page.click('#next');
    await page.click('#yes');
    await page.click('#save');
    await page.waitForSelector('[data-report]');
    assert.deepEqual(errors, []);
    console.log(
      'PASS consent, report lifetime, responsive comparisons, guide history, speed transfers, cancellation, CLI import and sample guide',
    );
  } finally {
    app.close();
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
