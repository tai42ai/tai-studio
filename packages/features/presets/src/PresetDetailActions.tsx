/**
 * The preset detail header actions. A conflicted (quarantined) record shows Delete
 * alone (the server 409s every other action), and Rename before it where the record lost
 * its name to another tool or preset, which a rename ends. Edit details
 * stays disabled until the overlay read lands (a merge-patch on unread tags would
 * clear them) and is withdrawn once the tool_meta store is known off — from the
 * kind-status table, or from any overlay write's not-configured refusal.
 *
 * Each control is drawn only when the caller's access projection admits the route it
 * calls. The preset's own record — its new version, details, rename, share and delete — is
 * its owner's alone. Without the version save a muted status line takes the place of "New
 * version"; the secondary controls hide without a line.
 */
import { apiRoutes } from '@tai42/api-client';
import { Button, coversOwnerAct, useCapabilities, useToolEditAccess } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** What a preset's lifecycle controls do, and whether the overlay read an edit needs has landed. */
export interface PresetActs {
  readonly metaReady: boolean;
  readonly onNewVersion: () => void;
  readonly onEditDetails: () => void;
  readonly onRename: () => void;
  readonly onShare: () => void;
  readonly onDelete: () => void;
}

export function PresetDetailActions({
  presetName,
  conflicted,
  displaced,
  owner,
  metaReady,
  onNewVersion,
  onEditDetails,
  onRename,
  onShare,
  onDelete,
}: PresetActs & {
  readonly presetName: string;
  readonly conflicted: boolean;
  /** Whether the conflict is a name another tool or preset took. */
  readonly displaced: boolean;
  /** The preset's owner. */
  readonly owner: string;
}): ReactNode {
  const { state } = useCapabilities();
  const canSaveVersion = coversOwnerAct(state, owner, apiRoutes.post_api_presets_name_versions);
  const canEditDetails = useToolEditAccess()(owner);
  const canRename = coversOwnerAct(state, owner, apiRoutes.post_api_presets_name_rename);
  const canShare = coversOwnerAct(state, owner, apiRoutes.post_api_presets_name_share);
  const canDelete = coversOwnerAct(state, owner, apiRoutes.delete_api_presets_name);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 'var(--tai-space-2)',
      }}
    >
      {conflicted ? null : canSaveVersion ? (
        <Button type="button" variant="primary" onClick={onNewVersion}>
          New version
        </Button>
      ) : (
        <p
          role="status"
          style={{
            margin: 0,
            color: 'var(--tai-color-text-muted)',
            fontSize: 'var(--tai-text-sm)',
          }}
        >
          Saving a new version is outside your access — this preset is shown read-only.
        </p>
      )}
      {conflicted || !canEditDetails ? null : (
        <Button
          type="button"
          aria-label={`Edit details for ${presetName}`}
          // Disabled until the overlay read lands: the editor seeds from the current
          // tags, and a merge-patch built on an unread set would clear them.
          disabled={!metaReady}
          onClick={onEditDetails}
        >
          Edit details
        </Button>
      )}
      {(conflicted && !displaced) || !canRename ? null : (
        <Button type="button" aria-label={`Rename preset ${presetName}`} onClick={onRename}>
          Rename
        </Button>
      )}
      {conflicted || !canShare ? null : (
        <Button type="button" aria-label={`Share preset ${presetName}`} onClick={onShare}>
          Share…
        </Button>
      )}
      {canDelete ? (
        <Button
          type="button"
          variant="danger"
          aria-label={`Delete preset ${presetName}`}
          onClick={onDelete}
        >
          Delete
        </Button>
      ) : null}
    </div>
  );
}
