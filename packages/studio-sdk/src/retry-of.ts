/**
 * The one Retry of a set of failed reads: a press reads each of them again. Absent where none
 * of them can be read again.
 */
export function retryOf(
  failed: readonly { readonly refetch?: () => Promise<unknown> }[],
): (() => void) | undefined {
  const refetches = failed.flatMap(({ refetch }) => (refetch === undefined ? [] : [refetch]));
  if (refetches.length === 0) return undefined;
  return () => void Promise.all(refetches.map((refetch) => refetch()));
}
