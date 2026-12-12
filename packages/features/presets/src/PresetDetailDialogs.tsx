/**
 * The preset detail's lifecycle dialogs (rename / edit overlay details / delete /
 * save version / share), mounted only while open. Grouped so the detail panel composes
 * one host rather than five inline conditional mounts.
 */
import type { PresetDetail } from '@tai42/api-client';
import type { ShareRefusal } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { DeletePresetDialog } from './DeletePresetDialog';
import { EditOverlayDialog } from './EditOverlayDialog';
import type { PresetOverlay } from './preset-overlay';
import { PresetShareDialog } from './PresetShareDialog';
import { RenamePresetDialog } from './RenamePresetDialog';
import { SaveVersionDialog } from './SaveVersionDialog';

export function PresetDetailDialogs({
  preset,
  overlay,
  saveOpen,
  renameOpen,
  editOpen,
  deleteOpen,
  share,
  onCloseSave,
  onCloseRename,
  onCloseEdit,
  onCloseDelete,
  onRenamed,
  onDeleted,
}: {
  readonly preset: PresetDetail;
  /** The preset's overlay row and the FULL folder tree its folder picker offers. */
  readonly overlay: PresetOverlay;
  readonly saveOpen: boolean;
  readonly renameOpen: boolean;
  readonly editOpen: boolean;
  readonly deleteOpen: boolean;
  /** The open share dialog's identity and ends, or `null` while it is closed. */
  readonly share: {
    readonly key: number;
    readonly onFailed: (refusal: ShareRefusal) => void;
    readonly onClose: () => void;
  } | null;
  readonly onCloseSave: () => void;
  readonly onCloseRename: () => void;
  readonly onCloseEdit: () => void;
  readonly onCloseDelete: () => void;
  readonly onRenamed: (newName: string) => void;
  readonly onDeleted: () => void;
}): ReactNode {
  return (
    <>
      {renameOpen ? (
        <RenamePresetDialog name={preset.name} onClose={onCloseRename} onRenamed={onRenamed} />
      ) : null}

      {editOpen ? (
        <EditOverlayDialog
          toolName={preset.name}
          initial={{ displayName: overlay.displayName ?? '', tags: overlay.tags }}
          initialFolderId={overlay.folderId}
          folders={overlay.folders}
          onClose={onCloseEdit}
        />
      ) : null}

      {deleteOpen ? (
        <DeletePresetDialog
          name={preset.name}
          conflicted={preset.conflicted}
          onClose={onCloseDelete}
          onDeleted={onDeleted}
        />
      ) : null}

      {saveOpen ? <SaveVersionDialog detail={preset} onClose={onCloseSave} /> : null}

      {share !== null ? (
        <PresetShareDialog
          key={share.key}
          preset={preset}
          onFailed={share.onFailed}
          onClose={share.onClose}
        />
      ) : null}
    </>
  );
}
