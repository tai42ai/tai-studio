/** Storage-provider info and resource CRUD response schemas. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** `GET /api/storage` — the storage-provider identity, or the absent sentinel
 * (`present: false`, a 200) when no storage-provider plugin is installed; `surfaces`
 * names the mounted doors (`storage`, `templates`) the caller's grants reach. */
export const storageInfo = openapi.storageInfo;
export type StorageInfo = z.infer<typeof storageInfo>;

/**
 * `GET /api/storage/entries/{id}` — one stored object as the server classifies it: a
 * `text` or `document` entry carries its (extracted) content, a `binary` entry only its
 * type and size. An unknown `kind` throws `ApiSchemaError`.
 */
export const storedEntry = openapi.storedEntry;
export type StoredEntry = z.infer<typeof storedEntry>;

/** `GET /api/storage/resources` — the caller's stored files, sorted by id, each with its owner and sharing. */
export const storageResourceList = openapi.resourceList;
export type StoredFileRow = z.infer<typeof storageResourceList>['resources'][number];

/** `GET /api/storage/resources/{id}/stat` — an object's inferred content type. */
export const storageResourceStat = openapi.resourceStat;
export type StorageResourceStat = z.infer<typeof storageResourceStat>;

/** `POST /api/storage/resources` — the stored object's id. */
export const storageResourceStored = openapi.resourceStored;

/** `DELETE /api/storage/resources/{id}` — the removed object's id. */
export const storageResourceDeleted = openapi.resourceDeleted;

/** `DELETE /api/storage/dirs/{path}` — the directory whose files the caller owns were removed. */
export const storageDirDeleted = openapi.dirDeleted;
