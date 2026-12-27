/**
 * A preset's version history. Feeds the shared, kind-agnostic
 * `VersionHistoryPanel` (`GET /api/presets/{name}/versions`, newest-first, an
 * `is_current` badge, a `JsonTree` of the selected version's body) and wires its
 * per-row Rollback to `POST /api/presets/{name}/rollback` behind a confirm.
 *
 * A successful rollback invalidates the list, this preset's detail + versions, and
 * the tools master list (rollback rebinds the live tool). The confirm copy states
 * the live tool rebinds immediately; a rollback refused once the confirm is gone is said on
 * the page's line, as are the notes a rollback's answer carries. A rollback that landed with
 * its activation cascades owed closes the confirm, and its text is the page's.
 *
 * Per-version tags are threaded into the panel (a Tags column) and editable: the
 * panel's `onEditTags` callback runs `setPresetVersionTags` and invalidates this
 * preset's versions. Editing a tag annotation rebinds nothing (labels on an
 * immutable body), so only the versions query is invalidated — not the tool list.
 *
 * Rollback and Edit tags are the preset owner's alone, each offered only when the
 * caller's access projection admits its route too; anyone else who reads the preset reads
 * its history. A deep link's `version` marks that row; a version the history does not
 * hold is said above the table.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Card,
  coversOwnerAct,
  EmptyState,
  errorMessage,
  ErrorState,
  type OwedEnd,
  Skeleton,
  useApi,
  useCapabilities,
  useRegisterRefreshableRead,
  type VersionHistoryEntry,
  VersionHistoryPanel,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { invalidateActiveVersionReads } from './active-version-reads';
import { presetVersionsKey } from './keys';

export function PresetVersions({
  name,
  owner,
  version,
  lineEnds,
  onOwed,
}: {
  readonly name: string;
  /** The preset's owner. */
  readonly owner: string;
  /** The version a deep link points at, if any. */
  readonly version?: number;
  /** The page's line of a write refused once its dialog is gone, and of a rollback's notes. */
  readonly lineEnds: WriteLineEnds;
  /** Told the server's text of a rollback that landed with its cascades owed. */
  readonly onOwed: OwedEnd;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const { state } = useCapabilities();
  const canRollback = coversOwnerAct(state, owner, apiRoutes.post_api_presets_name_rollback);
  const canEditTags = coversOwnerAct(
    state,
    owner,
    apiRoutes.put_api_presets_name_versions_version_tags,
  );

  const versionsQuery = useQuery({
    queryKey: presetVersionsKey(name),
    queryFn: ({ signal }) => api.listPresetVersions(name, signal),
  });

  const rollback = useMutation({
    mutationFn: (version: number) => api.rollbackPreset(name, version),
    onSuccess: ({ notes }) => {
      if (notes.length > 0) lineEnds.noted({ lines: notes, scope: 'rollback' });
    },
    // A rollback can land with its cascades owed, so the reads go stale on every answer; the
    // page is told the owed text with the reads it follows. A returned promise would hold a
    // refusal until then.
    onSettled: (_answer, error) => {
      const reread = invalidateActiveVersionReads(queryClient, name);
      if (error !== null && api.isCompletionOwedError(error)) {
        onOwed(errorMessage(error), reread);
      }
    },
  });

  // No proactive versioning-OFF guard here (unlike the create/tags-input paths): a clean OFF
  // deploy has an empty `listPresets`, so this panel never mounts — only a mid-session store-disable with it already open reaches the 501.
  const editTags = useMutation({
    mutationFn: ({ version, tags }: { version: number; tags: string[] }) =>
      api.setPresetVersionTags(name, version, tags),
    onSuccess: () => {
      // Tags are an annotation on an immutable body — no rebind — so only this
      // preset's version history goes stale.
      void queryClient.invalidateQueries({ queryKey: presetVersionsKey(name) });
    },
  });

  useRegisterRefreshableRead(versionsQuery);
  if (versionsQuery.isPending) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <Skeleton height={32} />
        <Skeleton height={32} />
      </div>
    );
  }
  if (versionsQuery.isLoadingError) {
    return (
      <ErrorState
        message={errorMessage(versionsQuery.error)}
        onRetry={() => void versionsQuery.refetch()}
      />
    );
  }
  if (versionsQuery.data.length === 0) {
    return (
      <Card>
        <EmptyState title="No versions" description="This preset has no version history." />
      </Card>
    );
  }

  // Newest-first, regardless of the server's list order.
  const entries: VersionHistoryEntry[] = [...versionsQuery.data]
    .sort((a, b) => b.version - a.version)
    .map((version) => ({
      version: version.version,
      body: version.body,
      is_current: version.is_current,
      created_at: version.created_at,
      tags: version.tags,
    }));

  const versionMissing =
    version !== undefined && !entries.some((entry) => entry.version === version);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
      {versionMissing ? (
        <p role="status" style={{ margin: 0 }}>
          {`Version ${String(version)} is not in this preset's history.`}
        </p>
      ) : null}
      <VersionHistoryPanel
        versions={entries}
        record={`preset ${name}`}
        onRollback={async (target) => {
          try {
            await rollback.mutateAsync(target);
          } catch (error) {
            if (!api.isCompletionOwedError(error)) throw error;
          }
        }}
        lineEnds={lineEnds}
        // The panel's read-only mode withholds every row mutation; Edit tags is
        // additionally offered only with its own grant.
        readOnly={!canRollback}
        rollbackConfirmDescription="The live preset tool rebinds to this version immediately."
        onEditTags={
          canEditTags
            ? async (target, tags) => {
                await editTags.mutateAsync({ version: target, tags });
              }
            : undefined
        }
        highlightVersion={version}
      />
    </div>
  );
}
