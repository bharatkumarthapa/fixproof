import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { measure, median, mbps, plan } from '../network/speed.js';
import { createApp } from '../server.js';

test('Decimal megabits per second and median are calculated independently', () => {
  assert.equal(mbps(2000000,250),64);
  assert.equal(mbps(1300000,400),26);
  assert.equal(median([20,1000,10]),20);
  assert.throws(()=>mbps(5,0));
  assert.throws(()=>median([1,2]));
});
test('Loopback integration transfers exactly 10 MB with three samples each way', async t => {
  const received = [];
  const app = createServer(async (req,res)=>{
    let size = 0;
    for await (const chunk of req) size += chunk.length;
    received.push(size);
    const bytes = Number(new URL(req.url,'http://localhost').searchParams.get('bytes'));
    res.end(Buffer.alloc(bytes));
  });
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>app.close());
  const paths = [];
  const send = (url, options)=>{
    const target = new URL(url);
    assert.equal(target.origin,'https://speed.cloudflare.com');
    assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.redirect,'error');
    assert.equal(options.cache,'no-store');
    paths.push(target.pathname);
    return fetch('http://127.0.0.1:'+app.address().port+target.pathname+target.search, options);
  };
  let clock = 0;
  const result = await measure(new AbortController().signal,()=>{},send,()=>clock+=250);
  assert.deepEqual(paths,['/__down','/__down','/__down','/__down','/__up','/__up','/__up']);
  assert.deepEqual(received,[0,0,0,0,1300000,1300000,1300000]);
  assert.equal(plan.reduce((sum,p)=>sum+p.bytes,0),10000000);
  assert.deepEqual(result.download.map(s=>s.mbps),[64,64,64]);
  assert.deepEqual(result.upload.map(s=>s.mbps),[41.6,41.6,41.6]);
});
test('Reject truncated, oversized and unsuccessful downloads',async()=>{
  for (const response of [new Response('short'),new Response(new Uint8Array(100001)),new Response('',{status:503})]) {
    await assert.rejects(measure(new AbortController().signal,()=>{},async()=>response));
  }
});
test('Stop and deadlines prevent additional requests',async()=>{
  for(const reason of ['TimeoutError','AbortError']){
    const controller=new AbortController();
    let calls=0;
    await assert.rejects(measure(controller.signal,()=>{},async()=>{
      calls++;
      controller.abort(new DOMException(reason,reason));
      return new Response(new Uint8Array(100000));
    }),{name:reason});
    assert.equal(calls,1);
  }
});
test('Only the speed page can connect to the two external measurement paths',async t=>{
  const app=createApp();
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>app.close());
  for (const path of ['/','/guides/','/speed/']) {
    const res=await fetch('http://127.0.0.1:'+app.address().port+path);
    const csp=res.headers.get('content-security-policy');
    if(path==='/speed/') {
      assert.ok(csp.endsWith('connect-src https://speed.cloudflare.com/__down https://speed.cloudflare.com/__up'));
      assert.match(await res.text(),/id="start" class="primary" disabled/);
    } else assert.ok(!csp.includes('cloudflare'));
  }
});
