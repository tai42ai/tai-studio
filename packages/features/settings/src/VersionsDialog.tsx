/**
 * The version-history dialog of one record: the shared `VersionHistoryPanel` over its versions,
 * its loading, failed and empty states, and the rollback. A refused rollback is shown in the
 * panel's confirm, above the panel once the confirm is gone, and on the page once this dialog is.
 */
import {
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  SkeletonRows,
  VersionHistoryPanel,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';
import type { ComponentProps, ReactNode } from 'react';

import { DialogCloseRow } from './DialogCloseRow';
import { useNestedWriteLine } from './use-nested-write-line';
import type { VersionHistory } from './version-history';

export interface VersionsDialogProps {
  readonly title: string;
  /** The record in the words of a refused rollback, such as `role ops`. */
  readonly record: string;
  readonly history: VersionHistory;
  /** The reads the dialog says a failed refresh of. */
  readonly refreshReads: ComponentProps<typeof Dialog>['refreshReads'];
  readonly emptyTitle: string;
  readonly emptyDescription: string;
  /** Hides the per-row Rollback. */
  readonly readOnly: boolean;
  readonly rollback: (version: number) => Promise<unknown>;
  /** The reads a rollback makes stale. */
  readonly rollbackStales: readonly QueryKey[];
  readonly rollbackConfirmDescription: string;
  /** Told every refused rollback. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function VersionsDialog({
  title,
  record,
  history,
  refreshReads,
  emptyTitle,
  emptyDescription,
  readOnly,
  rollback,
  rollbackStales,
  rollbackConfirmDescription,
  onFailed,
  onClose,
}: VersionsDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const { ends: lineEnds, line: refusalLine } = useNestedWriteLine(onFailed);
  const rollbackWrite = useMutation({
    mutationFn: rollback,
    onSuccess: () => {
      for (const queryKey of rollbackStales) void queryClient.invalidateQueries({ queryKey });
    },
  });

  let body: ReactNode;
  if (history.status === 'pending') {
    body = <SkeletonRows count={2} height={32} />;
  } else if (history.status === 'failed') {
    body = <ErrorState message={history.message} onRetry={history.onRetry} />;
  } else if (history.entries.length === 0) {
    body = (
      <Card>
        <EmptyState title={emptyTitle} description={emptyDescription} />
      </Card>
    );
  } else {
    body = (
      <VersionHistoryPanel
        versions={history.entries}
        readOnly={readOnly}
        record={record}
        onRollback={async (version) => {
          await rollbackWrite.mutateAsync(version);
        }}
        lineEnds={lineEnds}
        rollbackConfirmDescription={rollbackConfirmDescription}
      />
    );
  }

  return (
    <Dialog
      title={title}
      refreshReads={refreshReads}
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-5)' }}>
        {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
        {body}
        <DialogCloseRow onClose={onClose} />
      </div>
    </Dialog>
  );
}
