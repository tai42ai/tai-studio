/**
 * The detail panel for the selected preset. Reads `getPreset` (the record plus the
 * active version's baked `fixed_kwargs`, rendered via `JsonTree`) and exposes the
 * lifecycle actions: New version, Edit details (the tool_meta overlay's display name,
 * tags and folder), Rename, Version history, and Delete. A conflicted (quarantined)
 * preset is not registered: it offers Delete, and Rename where its name was taken (the
 * server 409s every other action).
 *
 * The record does not carry categorization tags; the Tags row and the display name
 * both read the tool_meta overlay (`listToolMeta`), keyed by the preset's tool name.
 *
 * `fixed_kwargs` can carry credentials: it is rendered on this authed surface but
 * NEVER logged or toasted.
 */
import {
  Card,
  errorMessage,
  ErrorState,
  type OwedEnd,
  Skeleton,
  toolMetaKey,
  useApi,
  useAppNavigate,
  useLeaveWhereStillOn,
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, type Ref, useMemo } from 'react';

import { presetDetailKey } from './keys';
import { presetOverlay } from './preset-overlay';
import { PresetBodyCards } from './PresetBodyCards';
import { OpenPresetDialog, type PresetDialog } from './PresetDetailDialogs';
import { PresetDetailHeader } from './PresetDetailHeader';
import { PresetRecordFields } from './PresetRecordFields';
import { PresetVersions } from './PresetVersions';
import { StoredPresetFault } from './StoredPresetFault';

/** A preset's record moved off the name the page shows: to a new name, or gone. */
interface PresetMove {
  readonly from: string;
  readonly to: string | undefined;
}

const movedFromSame = (a: PresetMove, b: PresetMove): boolean => a.from === b.from;

export function PresetDetail({
  name,
  version,
  headingRef,
  lineEnds,
  onOwed,
}: {
  readonly name: string;
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
  /** Told the server's text of a version change that landed with its cascades owed. */
  readonly onOwed: OwedEnd;
  /** The version a deep link points at, marked in the version history. */
  readonly version?: number;
  // Focus target for the page's master/detail focus management: the parent moves
  // focus here on a client-side selection (WCAG 2.4.3). Optional so the detail stays
  // usable standalone.
  readonly headingRef?: Ref<HTMLHeadingElement>;
}): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();
  const query = useQuery({
    queryKey: presetDetailKey(name),
    queryFn: ({ signal }) => api.getPreset(name, signal),
  });
  // The overlay row (display name, tags, folder) for this preset's live tool. Enrichment, not
  // load-bearing for the record — but the Edit affordance stays disabled until it
  // lands, since a merge-patch built on unread tags would clear them.
  const metaQuery = useQuery({ queryKey: toolMetaKey, queryFn: () => api.listToolMeta() });
  // A stored row the server cannot read fails every presets read until it is gone.
  const faulted = query.isError ? api.storedPresetFaultFromError(query.error) : null;
  useRegisterRefreshableRead({
    isRefetchError: query.isRefetchError && faulted === null,
    error: query.error,
    refetch: query.refetch,
  });
  useRegisterRefreshableRead(metaQuery);
  const dialogs = useOpenDialog<PresetDialog>();
  const open = (kind: PresetDialog['kind']): void => {
    lineEnds.opened();
    dialogs.open({ kind });
  };
  const here = useMemo<PresetMove>(() => ({ from: name, to: undefined }), [name]);
  // A renamed preset is selected under its new name, so the pane stays on its record rather
  // than a now-404 old name.
  const follow = useLeaveWhereStillOn(
    here,
    ({ to }) => {
      navigate('presets', to === undefined ? {} : { preset: to });
    },
    movedFromSame,
  );

  if (query.isPending) {
    return (
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
          <Skeleton height={32} />
          <Skeleton height={120} />
        </div>
      </Card>
    );
  }
  if (query.isLoadingError || faulted !== null) {
    return (
      <Card>
        {faulted !== null ? (
          <StoredPresetFault
            error={query.error}
            name={faulted}
            selected={name}
            lineEnds={lineEnds}
          />
        ) : (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        )}
      </Card>
    );
  }

  const preset = query.data;
  const conflicted = preset.conflicted;
  const overlay = presetOverlay(metaQuery.data, preset.name);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-6)' }}>
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
          <PresetDetailHeader
            preset={preset}
            headingRef={headingRef}
            metaReady={metaQuery.data !== undefined}
            onNewVersion={() => {
              open('save');
            }}
            onEditDetails={() => {
              open('edit');
            }}
            onRename={() => {
              open('rename');
            }}
            onShare={() => {
              open('share');
            }}
            onDelete={() => {
              open('delete');
            }}
          />

          {conflicted ? (
            <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
              {preset.conflicted_reason ??
                "This preset's name collided with an existing tool at startup — it is not registered. Delete to resolve."}
            </p>
          ) : null}

          <PresetRecordFields
            preset={preset}
            overlayDisplayName={overlay.displayName}
            overlayTags={overlay.tags}
          />

          {metaQuery.isLoadingError ? (
            // The display name + overlay tags come from a SECONDARY read; its failure
            // degrades those two rows to their empty state rather than walling the
            // detail, but it is stated (never a silent "no tags") and it is why Edit
            // details stays disabled.
            <p role="alert" style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>
              Overlay details unavailable: {errorMessage(metaQuery.error)}
            </p>
          ) : null}

          <PresetBodyCards preset={preset} />
        </div>
      </Card>

      {conflicted ? null : (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
          <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Version history</h3>
          <PresetVersions
            name={preset.name}
            owner={preset.owner}
            version={version}
            lineEnds={lineEnds}
            onOwed={onOwed}
          />
        </section>
      )}

      <OpenPresetDialog
        dialogs={dialogs}
        preset={preset}
        overlay={overlay}
        lineEnds={lineEnds}
        onOwed={onOwed}
        onRenamed={(to) => {
          follow({ from: preset.name, to });
        }}
        onDeleted={() => {
          follow({ from: preset.name, to: undefined });
        }}
      />
    </div>
  );
}
