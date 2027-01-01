/**
 * The profile version-history dialog: the metadata list, each version's masked body
 * fetched on its own (secret route) and rendered read-only, and a fenced rollback
 * that re-points the stored profile at a version's body.
 */
import { errorMessage, useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useQueries, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import {
  settingsProfileKey,
  settingsProfilesKey,
  settingsProfileVersionKey,
  settingsProfileVersionsKey,
} from './keys';
import { maskBodies, type ProfileVersion } from './profile-secrets';
import type { OwnedSecrets } from './settings-secrets';
import type { VersionHistory } from './version-history';
import { VersionsDialog } from './VersionsDialog';

/** The profile's versions, newest first, every body masked against the others'. */
function maskedEntries(
  versions: readonly ProfileVersion[],
  ownedSecret: OwnedSecrets,
): Extract<VersionHistory, { status: 'read' }>['entries'] {
  const oldestFirst = [...versions].sort((a, b) => a.version - b.version);
  const maskedBodies = maskBodies(
    oldestFirst.map((version) => version.body),
    ownedSecret,
  );
  return oldestFirst
    .map((version, index) => ({
      version: version.version,
      tags: version.tags,
      is_current: version.is_current,
      created_at: version.created_at,
      body: maskedBodies[index],
    }))
    .reverse();
}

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
  const bodiesPending = bodyQueries.some((query) => query.isPending);
  const bodyError = bodyQueries.find((query) => query.isLoadingError)?.error;

  let history: VersionHistory;
  if (versionsQuery.isPending || (bodiesPending && bodyError === undefined)) {
    history = { status: 'pending' };
  } else if (versionsQuery.isLoadingError) {
    history = {
      status: 'failed',
      message: errorMessage(versionsQuery.error),
      onRetry: () => void versionsQuery.refetch(),
    };
  } else if (bodyError !== undefined) {
    history = { status: 'failed', message: errorMessage(bodyError) };
  } else {
    const versions = bodyQueries
      .map((query) => query.data)
      .filter((data): data is ProfileVersion => data !== undefined);
    history = { status: 'read', entries: maskedEntries(versions, ownedSecret) };
  }

  return (
    <VersionsDialog
      title={`Profile versions — ${name}`}
      record={`profile ${name}`}
      history={history}
      refreshReads={[versionsQuery, ...bodyQueries]}
      emptyTitle="No versions recorded"
      emptyDescription="This profile has no version history yet."
      readOnly={readOnly}
      rollback={(version) => api.rollbackSettingsProfile(name, version)}
      rollbackStales={[
        settingsProfileVersionsKey(name),
        settingsProfileKey(name),
        settingsProfilesKey,
      ]}
      rollbackConfirmDescription="Rollback re-points the stored profile at the version's body; apply it to push the change to the fleet."
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}
