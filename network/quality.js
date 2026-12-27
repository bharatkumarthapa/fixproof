// Reports contain ordered samples only. Always compute the metrics again on import.
export const sampleCount = 5;

export function analyze(samples) {
  if (!Array.isArray(samples) || samples.length !== sampleCount) throw Error('Expected five samples');
  let replies = 0;
  let total = 0;
  let differences = 0;
  let pairs = 0;
  let previous = null;
  let below = 0;
  for (const sample of samples) {
    if (sample === null) {
      previous = null; // Never invent a delay or bridge a missing packet.
      continue;
    }
    if (sample === '<1') below++;
    else if (!Number.isFinite(sample) || sample < 0 || sample > 10000) throw Error('Invalid RTT');
    const ms = sample === '<1' ? 0.5 : sample;
    replies++;
    total += ms;
    if (previous !== null) {
      differences += Math.abs(ms - previous);
      pairs++;
    }
    previous = ms;
  }
  const average = (sum, n) => n ? Number((sum / n).toFixed(3)) : null;
  return {
    replies, pairs, below,
    latency: average(total, replies),
    loss: 100 * (sampleCount - replies) / sampleCount,
    jitter: average(differences, pairs)
  };
}

export function delayText(value, stats) {
  if (value === null) return 'N/A';
  if (stats.below === stats.replies) return '<1 ms';
  return (stats.below ? '≈' : '') + value + ' ms';
}
