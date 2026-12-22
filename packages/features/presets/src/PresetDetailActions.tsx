/**
 * The preset detail header actions. A conflicted (quarantined) record is DELETE-ONLY
 * (the server 409s every other action), so only Delete shows for it. Edit details
 * stays disabled until the overlay read lands (a merge-patch on unread tags would
 * clear them) and is withdrawn once the tool_meta store is known off — from the
 * kind-status table, or from any overlay write's not-configured refusal.
 *
 * Each control is drawn only when the caller's access projection admits the route it
 * calls. The preset's own record — its new version, rename, share and delete — is its
 * owner's alone. Without the version save a muted status line takes the place of "New
 * version"; the secondary controls hide without a line.
 */
import { apiRoutes } from '@tai42/api-client';
import { Button, coversOwnerAct, useCapabilities, useToolMetaWriteAccess } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function PresetDetailActions({
  presetName,
  conflicted,
  owner,
  metaReady,
  onNewVersion,
  onEditDetails,
  onRename,
  onShare,
  onDelete,
}: {
  readonly presetName: string;
  readonly conflicted: boolean;
  /** The preset's owner. */
  readonly owner: string;
  readonly metaReady: boolean;
  readonly onNewVersion: () => void;
  readonly onEditDetails: () => void;
  readonly onRename: () => void;
  readonly onShare: () => void;
  readonly onDelete: () => void;
}): ReactNode {
  const { state } = useCapabilities();
  const canSaveVersion = coversOwnerAct(state, owner, apiRoutes.post_api_presets_name_versions);
  const { editTool: canEditDetails } = useToolMetaWriteAccess();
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
        flexShrink: 0,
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
      {conflicted || !canRename ? null : (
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
