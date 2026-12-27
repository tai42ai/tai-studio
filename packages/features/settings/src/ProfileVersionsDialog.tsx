/**
 * The profile version-history dialog: the metadata list, each version's masked body
 * fetched on its own (secret route) and rendered read-only, and a fenced rollback
 * that re-points the stored profile at a version's body. A refused rollback is shown in its
 * confirm, above the history once the confirm is gone, and on the page once this dialog is.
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
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import {
  settingsProfileKey,
  settingsProfilesKey,
  settingsProfileVersionKey,
  settingsProfileVersionsKey,
} from './keys';
import { maskBodies, type ProfileVersion } from './profile-secrets';
import type { OwnedSecrets } from './settings-secrets';
import { useNestedWriteLine } from './use-nested-write-line';

export function ProfileVersionsDialog({
  name,
  ownedSecret,
  readOnly,
  onFailed,
  onClose,
}: {
  readonly name: string;
  readonly ownedSecret: OwnedSecrets;
  readonly readOnly: boolean;
  /** Told every refused rollback. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const { ends: lineEnds, line: refusalLine } = useNestedWriteLine(onFailed);

  const versionsQuery = useQuery({
    queryKey: settingsProfileVersionsKey(name),
    queryFn: ({ signal }) => api.listSettingsProfileVersions(name, signal),
  });

  // The list is metadata only; each version's BODY is fetched on its own (secret
  // route) and rendered masked — one query per version, cached by version key.
  const metadata = versionsQuery.data ?? [];
  const bodyQueries = useQueries({
    queries: metadata.map((version) => ({
      queryKey: settingsProfileVersionKey(name, version.version),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        api.getSettingsProfileVersion(name, version.version, signal),
    })),
  });

  const rollback = useMutation({
    mutationFn: (version: number) => api.rollbackSettingsProfile(name, version),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: settingsProfileVersionsKey(name) });
      void queryClient.invalidateQueries({ queryKey: settingsProfileKey(name) });
      void queryClient.invalidateQueries({ queryKey: settingsProfilesKey });
    },
  });

  const bodiesPending = bodyQueries.some((query) => query.isPending);
  const bodyError = bodyQueries.find((query) => query.isLoadingError)?.error;

  let body: ReactNode;
  if (
    versionsQuery.isPending ||
    (metadata.length > 0 && bodiesPending && bodyError === undefined)
  ) {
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
  } else if (bodyError !== undefined) {
    body = <ErrorState message={errorMessage(bodyError)} />;
  } else if (metadata.length === 0) {
    body = (
      <Card>
        <EmptyState
          title="No versions recorded"
          description="This profile has no version history yet."
        />
      </Card>
    );
  } else {
    const versions = bodyQueries
      .map((query) => query.data)
      .filter((data): data is ProfileVersion => data !== undefined)
      .sort((a, b) => a.version - b.version);
    const maskedBodies = maskBodies(
      versions.map((version) => version.body),
      ownedSecret,
    );
    const entries: VersionHistoryEntry[] = versions
      .map((version, index) => ({
        version: version.version,
        tags: version.tags,
        is_current: version.is_current,
        created_at: version.created_at,
        body: maskedBodies[index],
      }))
      .reverse();
    body = (
      <VersionHistoryPanel
        versions={entries}
        readOnly={readOnly}
        record={`profile ${name}`}
        onRollback={async (version) => {
          await rollback.mutateAsync(version);
        }}
        lineEnds={lineEnds}
        rollbackConfirmDescription="Rollback re-points the stored profile at the version's body; apply it to push the change to the fleet."
      />
    );
  }

  return (
    <Dialog
      title={`Profile versions — ${name}`}
      refreshReads={[versionsQuery, ...bodyQueries]}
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
