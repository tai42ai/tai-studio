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

import type { StorageDoor, StorageDoors } from './use-storage-doors';

/**
 * The stored file's ownership as the list door tells it: `none` on the templates door,
 * which serves the same stored files but names no owner; `unknown` while the file's row is
 * unread, where the read failed and where it holds no row of the file; otherwise its row
 * and whether the caller owns it.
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

/**
 * The row "Share…" acts on and the door Delete goes through, each `null` where the act is not
 * offered. A stored file is shared and deleted by its owner alone: neither while its ownership
 * is unknown; on the templates door, which names no owner, only the delete.
 */
export function storedFileActs(
  ownership: StoredFileOwnership,
  doors: StorageDoors,
): { readonly shareRow: StoredFileRow | null; readonly deleteDoor: StorageDoor | null } {
  if (ownership.kind === 'none') return { shareRow: null, deleteDoor: doors.deleteDoor };
  if (ownership.kind === 'unknown' || !ownership.owned) return { shareRow: null, deleteDoor: null };
  return { shareRow: doors.share ? ownership.row : null, deleteDoor: doors.deleteDoor };
}

function StoredFileShareDialog({
  row,
  onFailed,
  onClose,
}: {
  readonly row: StoredFileRow;
  /** Told every refused share and unshare. */
  readonly onFailed: WriteLineEnds['failed'];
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
      onFailed={(refusal) => {
        onFailed(shareRefusalLine(refusal, `file ${row.id}`));
      }}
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
          onFailed={dialogs.failureOfDialogAct(dialog, ends.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </>
  );
}
