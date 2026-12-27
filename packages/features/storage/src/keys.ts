/**
 * TanStack Query keys for the Storage screen. Centralising the keys keeps each
 * query definition and its later invalidation referring to the same tuple.
 */
import { storageInfoKey, storedFilesKey, templateNamesKey } from '@tai42/studio-sdk';
import type { QueryClient } from '@tanstack/react-query';

import { liesUnder } from './folders';

/**
 * The storage-provider identity (`GET /api/storage`) and the template-id list
 * (`GET /api/templates`) are read by other features' templated-text pickers too, so
 * they are authoritative SDK constants, re-exported here so this feature's call sites
 * import them by the same local name.
 */
export { storageInfoKey, templateNamesKey };

/** Read the stored files again after a write: both doors list the same ones. */
export function rereadLists(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: storedFilesKey });
  void queryClient.invalidateQueries({ queryKey: templateNamesKey });
}

/** Key prefix of every object's detail. */
export const storageEntryRoot = ['storage', 'entry'] as const;

/** Key for one object's detail, whichever door reads it. */
export const storageEntryKey = (id: string) => [...storageEntryRoot, id] as const;

/** The details of the objects under a directory, whichever door read them. */
export const storageEntriesUnder = (dir: string) => ({
  queryKey: storageEntryRoot,
  predicate: ({ queryKey: [, , id] }: { readonly queryKey: readonly unknown[] }) =>
    typeof id === 'string' && liesUnder(id, dir),
});
