/**
 * The role VERSION-HISTORY dialog (keyed by role `name`). It wires the shared,
 * kind-agnostic `VersionHistoryPanel` to the role versioning routes:
 *  - `GET /api/auth/roles/{name}/versions` feeds the panel (each row's `is_current`
 *    drives the "Current" badge; the body is the role's grant map + base tier);
 *  - the panel's Rollback confirm calls `POST /api/auth/roles/{name}/rollback`.
 *
 * Rollback invalidates BOTH this role's versions key AND the role list, so the
 * active version and the grant editor stay in sync. A refused rollback is shown in the
 * panel's confirm, above the panel once the confirm is gone, and on the page once this
 * dialog is.
 *
 * History is a READ surface; `readOnly` hides the per-row Rollback (the reserved
 * admin role has no editable history, so it is opened read-only).
 */
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  errorMessage,
  ErrorState,
  Skeleton,
  useApi,
  type VersionHistoryEntry,
  VersionHistoryPanel,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode } from 'react';

import { rolesKey, roleVersionsKey } from './keys';
import { useNestedWriteLine } from './use-nested-write-line';

export function RoleVersionsDialog({
  name,
  readOnly = false,
  onFailed,
  onClose,
}: {
  readonly name: string;
  readonly readOnly?: boolean;
  /** Told every refused rollback. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const { ends: lineEnds, line: refusalLine } = useNestedWriteLine(onFailed);

  const versionsQuery = useQuery({
    queryKey: roleVersionsKey(name),
    queryFn: ({ signal }) => api.listRoleVersions(name, signal),
  });

  const rollback = useMutation({
    mutationFn: (version: number) => api.rollbackRole(name, version),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: roleVersionsKey(name) });
      void queryClient.invalidateQueries({ queryKey: rolesKey });
    },
  });

  // Newest version first — the row shape the operator reads top-down.
  const entries: VersionHistoryEntry[] = (versionsQuery.data?.versions ?? [])
    .map((version) => ({
      version: version.version,
      body: version.body,
      is_current: version.is_current,
      created_at: version.created_at,
    }))
    .sort((a, b) => b.version - a.version);

  let body: ReactNode;
  if (versionsQuery.isPending) {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <Skeleton height={32} />
        <Skeleton height={32} />
      </div>
    );
  } else if (versionsQuery.isLoadingError) {
    body = (
      <ErrorState
        message={errorMessage(versionsQuery.error)}
        onRetry={() => void versionsQuery.refetch()}
      />
    );
  } else if (entries.length === 0) {
    body = (
      <Card>
        <EmptyState
          title="No role versions recorded"
          description="This role has no version history yet."
        />
      </Card>
    );
  } else {
    body = (
      <VersionHistoryPanel
        versions={entries}
        readOnly={readOnly}
        record={`role ${name}`}
        onRollback={async (version) => {
          await rollback.mutateAsync(version);
        }}
        lineEnds={lineEnds}
        rollbackConfirmDescription="Rollback re-points this role immediately — every holder follows on their very next request."
      />
    );
  }

  return (
    <Dialog
      title={`Role versions — ${name}`}
      refreshReads={[versionsQuery]}
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-5)' }}>
        {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
        {body}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button type="button" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
