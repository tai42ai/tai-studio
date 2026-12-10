/**
 * TanStack Query keys for the Storage screen. Centralising the keys keeps each
 * query definition and its later invalidation referring to the same tuple.
 */
import { storageInfoKey, templateNamesKey } from '@tai42/studio-sdk';

import type { StorageDoor } from './use-storage-doors';

/**
 * The storage-provider identity (`GET /api/storage`) and the template-id list
 * (`GET /api/templates`) are read by other features' templated-text pickers too, so
 * they are authoritative SDK constants, re-exported here so this feature's call sites
 * import them by the same local name.
 */
export { storageInfoKey, templateNamesKey };

/** Key for the resource-id list (`GET /api/storage/resources`). */
export const storageResourcesKey = ['storage', 'resources'] as const;

/** The list key of a door. */
export function listKey(door: StorageDoor): readonly string[] {
  return door === 'storage' ? storageResourcesKey : templateNamesKey;
}

/** Key prefix of every object's detail. */
export const storageEntryRoot = ['storage', 'entry'] as const;

/** Key for one object's detail, whichever door reads it. */
export const storageEntryKey = (id: string) => [...storageEntryRoot, id] as const;
