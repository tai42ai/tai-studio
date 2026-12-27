import type { schemas } from '@tai42/api-client';

/** The records kept that one map of an importer's counts states, where it states them. */
function keptIn(counts: unknown): number | undefined {
  if (typeof counts !== 'object' || counts === null || !('skipped_existing' in counts)) {
    return undefined;
  }
  return typeof counts.skipped_existing === 'number' ? counts.skipped_existing : undefined;
}

/**
 * The records a section's restore left out: those it refused and those already here that it
 * kept. An importer states the kept ones for the whole section, or else for each kind of
 * record on its own.
 */
export function skippedCount({ skipped, details }: schemas.BackupSectionReport): number {
  const kept =
    keptIn(details) ??
    Object.values(details).reduce<number>((sum, kind) => sum + (keptIn(kind) ?? 0), 0);
  return skipped + kept;
}
