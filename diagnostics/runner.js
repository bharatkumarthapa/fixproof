function validEvidence(fields, evidence) {
  return evidence !== null && typeof evidence === 'object' && !Array.isArray(evidence) &&
    Object.keys(evidence).length === fields.length &&
    fields.every(([key, accepts]) => Object.hasOwn(evidence, key) && accepts(evidence[key]));
}

export function buildRegistry(definitions) {
  const checks = new Map();
  for (const { name, read, fields, unavailable } of definitions) {
    const entries = Object.entries(fields ?? {});
    if (typeof name !== 'string' || !/^[a-z][a-z0-9-]*$/.test(name) ||
        typeof read !== 'function' || !entries.length ||
        entries.some(([, accepts]) => typeof accepts !== 'function') ||
        (unavailable !== undefined && typeof unavailable !== 'string')) {
      throw Error('Invalid check definition');
    }
    if (checks.has(name)) throw Error('Duplicate check name');
    checks.set(name, { read, fields: entries, unavailable });
  }

  return checks;
}

export function reading(name, time, fields, { attention, evidence, explanation, action }) {
  if (typeof attention !== 'boolean' || typeof explanation !== 'string' ||
      typeof action !== 'string' || !validEvidence(fields, evidence)) {
    throw Error('Invalid measurement');
  }
  return { name, time, status: attention ? 'review' : 'observed', evidence, explanation, action };
}

export function unavailable(name, time, explanation = 'The OS could not provide a reliable measurement.') {
  return { name, time, status: 'unavailable', evidence: null, explanation,
    action: 'Check platform support and local access. Do not elevate privileges.' };
}

/**
 * Build an isolated registry of trusted, synchronous local checks.
 * @param {Array<{name: string, read: () => {attention: boolean, evidence: Record<string, number>,
 * explanation: string, action: string}, fields: Record<string, (value: number) => boolean>,
 * unavailable?: string}>} definitions
 */
export function createEngine(definitions) {
  const checks = buildRegistry(definitions);

  function parse(args) {
    const [name, ...flags] = args;
    if (!checks.has(name) || new Set(flags).size !== flags.length ||
        flags.some(flag => !['--verify', '--json'].includes(flag))) return null;
    return { name, verify: flags.includes('--verify'), json: flags.includes('--json') };
  }

  function sample(name) {
    const check = checks.get(name);
    if (!check) throw Error('Unknown check');
    const time = new Date().toISOString();
    try {
      return reading(name, time, check.fields, check.read());
    } catch {
      return unavailable(name, time, check.unavailable);
    }
  }

  function compare(before, after) {
    const check = checks.get(before.name);
    if (!check || before.name !== after.name ||
        !validEvidence(check.fields, before.evidence) || !validEvidence(check.fields, after.evidence)) {
      return { outcome: 'inconclusive', delta: null };
    }
    const delta = Object.fromEntries(check.fields.map(([key]) =>
      [key, Number((after.evidence[key] - before.evidence[key]).toFixed(1))]));
    const outcome = before.status !== after.status
      ? (after.status === 'review' ? 'review needed' : 'review condition cleared')
      : (Object.values(delta).some(Boolean) ? 'measurements changed' : 'no measured change');
    return { outcome, delta };
  }

  return { names: Object.freeze([...checks.keys()]), parse, sample, compare };
}
