/** The files the caller's list door serves, read once for the page. */
import type { StoredFileRow } from '@tai42/api-client';
import { type RefreshableRead, storedFilesQuery, useApi } from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';

import { templateNamesKey } from './keys';
import type { StoredNames } from './upload-data';
import type { StorageDoor } from './use-storage-doors';

export interface StoredList {
  readonly read: RefreshableRead & { readonly isLoadingError: boolean };
  /** Absent until the list is read. */
  readonly ids: readonly string[] | undefined;
  /** The stored files' rows by id, on the storage door; the templates door has none. */
  readonly fileRows: ReadonlyMap<string, StoredFileRow> | undefined;
  /** The ids as last read: while they are read again, or after that failed, none is known. */
  readonly names: StoredNames;
}

function storedNames(
  read: Pick<UseQueryResult, 'fetchStatus' | 'isError'>,
  ids: readonly string[] | undefined,
): StoredNames {
  if (read.fetchStatus !== 'idle') return 'pending';
  return read.isError ? 'unread' : (ids ?? 'pending');
}

export function useStoredList(door: StorageDoor | null): StoredList {
  const api = useApi();
  const files = useQuery({ ...storedFilesQuery(api), enabled: door === 'storage' });
  const templates = useQuery({
    queryKey: templateNamesKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listTemplates(signal),
    enabled: door === 'templates',
  });
  const read = door === 'storage' ? files : templates;
  const fileRows = useMemo(
    () =>
      door !== 'storage' || files.data === undefined
        ? undefined
        : new Map(files.data.map((row) => [row.id, row])),
    [door, files.data],
  );
  const ids = useMemo(() => {
    if (door === null) return undefined;
    return door === 'storage' ? fileRows && [...fileRows.keys()] : templates.data;
  }, [door, fileRows, templates.data]);
  return { read, ids, fileRows, names: door === null ? 'unread' : storedNames(read, ids) };
}
