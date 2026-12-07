/**
 * A stored file's ownership on its detail: its row from the caller's stored files
 * (owner, sharing, enabled), whether the caller owns it, and its owner's "Share…"
 * with the share dialog it opens.
 */
import type { StoredFileRow } from '@tai42/api-client';
import {
  Button,
  ownsRecord,
  principalsQuery,
  RecordShareDialog,
  storedFilesKey,
  storedFilesQuery,
  useApi,
  useCapabilities,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

/** The stored file's ownership; `null` while its row is unread or where the door holds no stored files. */
export interface StoredFileOwnership {
  readonly row: StoredFileRow;
  readonly owned: boolean;
}

export function useStoredFileOwnership(
  id: string,
  onStorageDoor: boolean,
): StoredFileOwnership | null {
  const api = useApi();
  const { state } = useCapabilities();
  const row = useQuery({
    ...storedFilesQuery(api),
    select: (rows: readonly StoredFileRow[]) =>
      rows.find((candidate) => candidate.id === id) ?? null,
    enabled: onStorageDoor,
  });
  if (!onStorageDoor || row.data === undefined || row.data === null) return null;
  return { row: row.data, owned: ownsRecord(state, row.data.owner) };
}

function StoredFileShareDialog({
  row,
  onClose,
}: {
  readonly row: StoredFileRow;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const principals = useQuery(principalsQuery(api));
  return (
    <RecordShareDialog
      name={row.id}
      sharedWith={row.shared_with}
      principals={principals}
      share={(audience) => api.shareRecord('file', row.id, audience)}
      unshare={() => api.unshareRecord('file', row.id)}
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
