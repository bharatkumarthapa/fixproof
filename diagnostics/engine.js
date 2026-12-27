import { cpuAsync } from './cpu.js';
import { systemUptime } from './uptime.js';
import { createAsyncEngine } from './async-runner.js';
import { createEngine } from './runner.js';
import { addresses } from './addresses.js';
import { disk, diskAsync } from './disk.js';
import { memory, memoryAsync } from './memory.js';

const count = value => Number.isSafeInteger(value) && value >= 0;
const percent = value => Number.isFinite(value) && value >= 0 && value <= 100 && Number.isInteger(value * 10);
const capacity = { availableMiB: count, availablePercent: percent };

const memoryLimit = 'Requires Linux with readable MemAvailable and MemTotal.';

// Only these statically imported modules can run from the terminal.
export const { names, parse, sample, compare } = createEngine([
  { name: 'addresses', read: addresses, fields: { ipv4: count, ipv6: count } },
  { name: 'disk', read: disk, fields: capacity },
  { name: 'memory', read: memory, fields: capacity,
    unavailable: memoryLimit }
]);

export const { runBatch } = createAsyncEngine([
  { name: 'disk', read: diskAsync, fields: capacity },
  { name: 'memory', read: memoryAsync, fields: capacity },
  { name: 'cpu', read: cpuAsync, fields: { busyPercent: percent } },
  { name: 'uptime', read: systemUptime, fields: { seconds: count } }
]);
