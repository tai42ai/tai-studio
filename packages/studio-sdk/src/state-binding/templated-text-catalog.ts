/**
 * Builds the {@link TemplatedTextCatalog} a door form feeds its templated-text
 * fields, from the two queries every such form already runs: the storage-presence
 * signal (`GET /api/storage`) and the stored-template name list (`GET /api/templates`).
 *
 * Storage is dead by default — a deployment with no storage backend is supported —
 * and the template list door cannot answer without one. So {@link templatedTextReads}
 * gates the template-names read on presence, and this helper maps the two query
 * states onto the catalog the field reads: when storage is absent it exposes no
 * templates and marks the field absent (the field then offers no stored source); when
 * present it exposes the fetched names. A presence-fetch failure surfaces ahead of a
 * template-fetch failure, since presence is the prerequisite. A failed re-read of
 * either keeps what it read; its host says it.
 *
 * The reads are plain {@link Read} descriptors the consumer's query stack runs, and
 * the helper takes the query RESULTS structurally (the fields it reads), so this
 * module adds no data-layer dependency to the SDK.
 */
import type { ApiClient, StorageInfo } from '@tai42/api-client';

import { errorMessage } from '../errors';
import { storageInfoKey, templateNamesKey } from '../query-keys';
import type { Read, TemplatedTextCatalog } from './types';

/** The storage-presence query result (`GET /api/storage`) fields this helper reads. */
export interface StoragePresenceQueryLike {
  readonly data?: { readonly present: boolean };
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly error: unknown;
  readonly refetch: () => unknown;
}

/** The stored-template-names query result (`GET /api/templates`) fields this helper reads. */
export interface TemplateNamesQueryLike {
  readonly data?: readonly string[];
  readonly isPending: boolean;
  readonly isError: boolean;
  /** The opening read failed: no names are known. */
  readonly isLoadingError: boolean;
  readonly error: unknown;
  readonly refetch: () => unknown;
}

/** The two reads a templated-text catalog is built from. */
export interface TemplatedTextReads {
  /** The storage presence signal. */
  readonly storage: Read<StorageInfo>;
  /** The stored-template names, gated on presence: the list door cannot answer without a
   *  storage backend. Takes the storage read's data. */
  readonly templateNames: (
    storage: StoragePresenceQueryLike['data'],
  ) => Read<Awaited<ReturnType<ApiClient['listTemplates']>>>;
}

export function templatedTextReads(api: ApiClient): TemplatedTextReads {
  return {
    storage: {
      queryKey: storageInfoKey,
      queryFn: ({ signal }) => api.getStorageInfo(signal),
      enabled: true,
    },
    templateNames: (storage) => ({
      queryKey: templateNamesKey,
      queryFn: ({ signal }) => api.listTemplates(signal),
      enabled: storage?.present === true,
    }),
  };
}

export function templatedTextCatalog(
  storage: StoragePresenceQueryLike,
  templates: TemplateNamesQueryLike,
): TemplatedTextCatalog {
  const presenceKnown = storage.data !== undefined;
  const present = storage.data?.present === true;
  // A presence failure matters only until presence is first known: once it is in
  // hand, a later background-refetch failure must not blow away a field already
  // working from it. Presence is the prerequisite of the catalog, so its failure
  // surfaces ahead of a catalog-fetch failure.
  const presenceFailed = storage.isError && !presenceKnown;
  return {
    // Never expose template names while storage is absent or unknown — the caller's
    // gate keeps the list query from firing there, and its pending/stale data must
    // not leak into a picker the field will not show.
    templates: present ? (templates.data ?? []).map((id) => ({ id })) : [],
    loading: present && templates.isPending,
    error: presenceFailed
      ? errorMessage(storage.error)
      : templates.isLoadingError
        ? errorMessage(templates.error)
        : undefined,
    onRetry: () => {
      if (presenceFailed) void storage.refetch();
      else void templates.refetch();
    },
    storageAbsent: storage.data?.present === false,
    storagePresenceLoading: !presenceKnown && storage.isPending,
  };
}
