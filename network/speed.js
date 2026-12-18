const origin = 'https://speed.cloudflare.com';
export const plan = [
  { direction: 'warmup', bytes: 100000 },
  ...Array.from({ length: 3 }, () => ({ direction: 'download', bytes: 2000000 })),
  ...Array.from({ length: 3 }, () => ({ direction: 'upload', bytes: 1300000 })),
];

export function mbps(bytes, ms) {
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || !Number.isFinite(ms) || ms <= 0)
    throw Error('Invalid timing');
  return (bytes * 8) / (ms * 1000);
}

export function median(values) {
  if (values.length !== 3 || !values.every((v) => Number.isFinite(v) && v > 0))
    throw Error('Incomplete');
  return [...values].sort((a, b) => a - b)[1];
}

function payload(size) {
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i += 65536) crypto.getRandomValues(bytes.subarray(i, i + 65536));
  return bytes;
}

async function consume(response, expected) {
  const reader = response.body?.getReader();
  let size = 0;
  const decoder = new TextDecoder();
  let reply = '';
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > (expected ?? 16384)) {
        await reader.cancel();
        throw Error('Unexpected size');
      }
      if (expected === null) reply += decoder.decode(value, { stream: true });
    }
  }
  if (expected === null) {
    reply = (reply + decoder.decode()).trim();
    if (reply && !/^ok$/i.test(reply)) {
      throw Error('Unexpected upload response');
    }
  }
  if (expected && size !== expected) throw Error('Incomplete transfer');
}

export async function measure(signal, progress, send = fetch, now = () => performance.now()) {
  const samples = { download: [], upload: [] };
  const overall = AbortSignal.timeout(75000);
  for (const [index, step] of plan.entries()) {
    const { direction, bytes } = step;
    const active = AbortSignal.any([signal, overall, AbortSignal.timeout(15000)]);
    active.throwIfAborted();
    progress(index, samples);
    const uploading = direction === 'upload';
    const url = origin + (uploading ? '/__up' : '/__down?bytes=' + bytes);
    const options = {
      signal: active,
      method: uploading ? 'POST' : 'GET',
      body: uploading ? payload(bytes) : undefined,
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    };
    const start = now();
    const response = await send(url, options);
    const type = response.headers.get('content-type') || '';
    if (/html|xml/i.test(type)) {
      await response.body?.cancel();
      throw Error('Unexpected content type');
    }
    if (response.status !== 200) {
      await response.body?.cancel();
      throw Error('Unexpected status');
    }
    await consume(response, uploading ? null : bytes);
    active.throwIfAborted();
    const ms = now() - start;
    if (ms < 1) throw Error('Timing resolution insufficient');
    if (direction !== 'warmup') samples[direction].push({ bytes, ms, mbps: mbps(bytes, ms) });
  }
  return samples;
}
