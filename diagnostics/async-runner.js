import { addAbortListener } from 'node:events';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { buildRegistry, reading, unavailable } from './runner.js';

const reasons = {
  timeout: 'The check exceeded its time limit.',
  cancelled: 'The check was cancelled.',
  capacity: 'Previous work is still stopping. Retry after it finishes.'
};

function stopped(name, reason, time) {
  return { ...unavailable(name, time, reasons[reason]), reason };
}

/**
 * Each trusted read({ signal }) must stop its own I/O when aborted.
 * The timeout starts when the collector starts, excluding queue time.
 */
export function createAsyncEngine(definitions, options = {}) {
  const schedule = createScheduler(options);
  const checks = buildRegistry(definitions);

  async function runBatch(names, { signal } = {}) {
    if (!Array.isArray(names)) throw TypeError('Expected a list of checks');
    const queue = [...names];
    if (new Set(queue).size !== queue.length || queue.some(name => !checks.has(name))) {
      throw Error('Unknown or duplicate check');
    }
    const jobs = queue.map(name => {
      const check = checks.get(name);
      return { run: async ({ signal, time }) =>
        reading(name, time, check.fields, await check.read({ signal })) };
    });
    const results = await schedule(jobs, signal);
    return results.map(({ value, reason, time }, i) => {
      const name = queue[i];
      if (reason === 'failed') return unavailable(name, time, checks.get(name).unavailable);
      return reason ? stopped(name, reason, time) : value;
    });
  }
  return { runBatch };
}

// Internal jobs are constructed by trusted adapters, never from HTTP or report data.
const validLimit = ms => Number.isInteger(ms) && ms >= 1 && ms <= 2147483647;

export function createScheduler({ concurrency = 2, timeoutMs = 5000 } = {}) {
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
    throw new RangeError('Concurrency must be an integer from 1 to 8');
  }
  if (!validLimit(timeoutMs)) {
    throw new RangeError('Invalid timeout in milliseconds');
  }
  let running = false;
  let occupied = 0;

  async function execute({ run, limit }, signal) {
    const time = new Date().toISOString();
    const controller = new AbortController();
    const stop = Promise.withResolvers();
    function interrupt(reason) {
      if (controller.signal.aborted) return;
      stop.resolve({ reason, time });
      controller.abort();
    }
    const timer = setTimeout(() => interrupt('timeout'), limit);
    const listener = signal && addAbortListener(signal, () => interrupt('cancelled'));
    occupied++;
    async function collect() {
      try {
        const value = await run({ signal: controller.signal, time });
        return { value, time };
      } catch {
        return { reason: 'failed', time };
      } finally {
        // Only actual settlement returns capacity, even after the caller gets a timeout.
        occupied--;
      }
    }
    try {
      return await Promise.race([collect(), stop.promise]);
    } finally {
      clearTimeout(timer);
      listener?.[Symbol.dispose]();
    }
  }

  return async function schedule(jobs, signal) {
    if (running) throw Error('A diagnostic batch is already in progress');
    if (signal !== undefined && !(signal instanceof AbortSignal)) throw TypeError('Invalid signal');
    const queue = jobs.map(({ run, limit = timeoutMs }) => {
      if (typeof run !== 'function' || !validLimit(limit)) throw TypeError('Invalid job');
      return { run, limit };
    });
    const results = new Array(queue.length);
    let cursor = 0;
    async function worker() {
      while (cursor < queue.length && !signal?.aborted && occupied < concurrency) {
        const index = cursor++;
        results[index] = await execute(queue[index], signal);
        // Let abort-aware readers finish cleanup before deciding whether to start more.
        if (results[index].reason === 'timeout') await nextTurn();
      }
    }
    running = true;
    try {
      await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
      for (; cursor < queue.length; cursor++) {
        results[cursor] = { reason: signal?.aborted ? 'cancelled' : 'capacity', time: new Date().toISOString() };
      }
      return results;
    } finally {
      running = false;
    }
  };
}
