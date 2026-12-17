import { statfsSync } from 'node:fs';

export function disk(read = statfsSync) {
  const { blocks, bavail, bsize } = read('.', { bigint: true });
  if (blocks <= 0n || bavail < 0n || bavail > blocks || bsize <= 0n) throw Error();
  const availableMiB = Number(bavail * bsize / 1048576n);
  if (!Number.isSafeInteger(availableMiB)) throw Error();
  return {
    evidence: { availableMiB, availablePercent: Number(bavail * 1000n / blocks) / 10 },
    attention: bavail * 10n < blocks,
    explanation: 'Space available to ordinary users on the current filesystem. Below 10% prompts review. Required space varies by task.',
    action: 'Compare available space with the task requirements. Review storage settings and back up files before deciding what to move. Retry the task.'
  };
}
