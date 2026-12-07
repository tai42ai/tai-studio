/**
 * A stored file's ownership on its detail: its row from the caller's stored files
 * (owner, sharing, enabled), whether the caller owns it, and its owner's "Share…"
 * with the share dialog it opens.
 */
import type { StoredFileRow } from '@tai42/api-client';
import {
  Button,
  ownsRecord,
  RecordShareDialog,
  storedFilesKey,
  storedFilesQuery,
  useApi,
  useCapabilities,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

/**
 * The stored file's ownership: none on a door that holds no stored files; unknown while
 * its row is unread, where the read failed and where it holds no row of the file;
 * otherwise its row and whether the caller owns it.
 */
export type StoredFileOwnership =
  | { readonly kind: 'none' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'known'; readonly row: StoredFileRow; readonly owned: boolean };

export function useStoredFileOwnership(id: string, onStorageDoor: boolean): StoredFileOwnership {
  const api = useApi();
  const { state } = useCapabilities();
  const row = useQuery({
    ...storedFilesQuery(api),
    select: (rows: readonly StoredFileRow[]) =>
      rows.find((candidate) => candidate.id === id) ?? null,
    enabled: onStorageDoor,
  });
  if (!onStorageDoor) return { kind: 'none' };
  if (row.data === undefined || row.data === null) return { kind: 'unknown' };
  return { kind: 'known', row: row.data, owned: ownsRecord(state, row.data.owner) };
}

function StoredFileShareDialog({
  row,
  onClose,
}: {
  readonly row: StoredFileRow;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      kind="file"
      name={row.id}
      sharedWith={row.shared_with}
      onLanded={() => queryClient.invalidateQueries({ queryKey: storedFilesKey })}
      onClose={onClose}
    />
  );
}

export function StoredFileShareAction({ row }: { readonly row: StoredFileRow }): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        aria-label={`Share ${row.id}`}
        onClick={() => {
          setOpen(true);
        }}
      >
        Share…
      </Button>
      {open ? (
        <StoredFileShareDialog
          row={row}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
