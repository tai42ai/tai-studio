/**
 * A stored file's ownership on its detail: its row from the caller's stored files
 * (owner, sharing, enabled), whether the caller owns it, and its owner's "Share…"
 * with the share dialog it opens, whose refusal goes to the page's `ends` once it is gone.
 */
import type { StoredFileRow } from '@tai42/api-client';
import {
  Button,
  ownsRecord,
  RecordShareDialog,
  type ShareRefusal,
  shareRefusalLine,
  storedFilesKey,
  storedFilesQuery,
  useApi,
  useCapabilities,
  useOpenDialog,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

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
  onFailed,
  onClose,
}: {
  readonly row: StoredFileRow;
  readonly onFailed: (refusal: ShareRefusal) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      name={row.id}
      sharedWith={row.shared_with}
      share={(audience) => api.shareFile(row.id, { with: audience })}
      unshare={() => api.unshareFile(row.id)}
      onLanded={() => queryClient.invalidateQueries({ queryKey: storedFilesKey })}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}

export function StoredFileShareAction({
  row,
  ends,
}: {
  readonly row: StoredFileRow;
  readonly ends: WriteLineEnds;
}): ReactNode {
  const dialogs = useOpenDialog<{ readonly kind: 'share' }>();
  const { dialog } = dialogs;
  return (
    <>
      <Button
        aria-label={`Share ${row.id}`}
        onClick={() => {
          ends.opened();
          dialogs.open({ kind: 'share' });
        }}
      >
        Share…
      </Button>
      {dialog !== null ? (
        <StoredFileShareDialog
          key={dialogs.key}
          row={row}
          onFailed={dialogs.failureOfDialogAct(dialog, (refusal: ShareRefusal) => {
            ends.failed(shareRefusalLine(refusal, `file ${row.id}`));
          })}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </>
  );
}
