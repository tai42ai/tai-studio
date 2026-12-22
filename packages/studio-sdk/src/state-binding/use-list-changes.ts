import { useNewestValue } from '../schema-form/newest-value';

/**
 * Report changes to a controlled list, each folded into the one before it: rows that report
 * in the same commit, before the list renders again, all stay in the last report.
 */
export function useListChanges<T>(
  items: readonly T[],
  onChange: (items: readonly T[]) => void,
): (change: (items: readonly T[]) => readonly T[]) => void {
  const newest = useNewestValue(items, (next) => {
    onChange(next as readonly T[]);
  });
  return (change) => {
    newest.emit(change(newest.read() as readonly T[]));
  };
}
