/**
 * The preset detail's lifecycle dialogs (rename / edit overlay details / delete /
 * save version / share), mounted only while open. Grouped so the detail panel composes
 * one host rather than five inline conditional mounts.
 */
import type { PresetDetail } from '@tai42/api-client';
import type { OwedEnd, useOpenDialog, WriteLineEnds } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { DeletePresetDialog } from './DeletePresetDialog';
import { EditOverlayDialog } from './EditOverlayDialog';
import type { PresetOverlay } from './preset-overlay';
import { PresetShareDialog } from './PresetShareDialog';
import { RenamePresetDialog } from './RenamePresetDialog';
import { SaveVersionDialog } from './SaveVersionDialog';

/** The dialog the detail holds open. */
export interface PresetDialog {
  readonly kind: 'rename' | 'edit' | 'delete' | 'save' | 'share';
}

/** The dialog the detail holds open, and where a refusal of its write lands: in the dialog
 *  while it is open, on the page's line once it is gone. */
export function OpenPresetDialog({
  dialogs,
  preset,
  overlay,
  lineEnds,
  onOwed,
  onRenamed,
  onDeleted,
}: {
  readonly dialogs: ReturnType<typeof useOpenDialog<PresetDialog>>;
  readonly preset: PresetDetail;
  /** The preset's overlay row and the FULL folder tree its folder picker offers. */
  readonly overlay: PresetOverlay;
  readonly lineEnds: WriteLineEnds;
  /** Told the server's text of a saved version that landed with its cascades owed. */
  readonly onOwed: OwedEnd;
  readonly onRenamed: (newName: string) => void;
  readonly onDeleted: () => void;
}): ReactNode {
  const { dialog, key } = dialogs;
  if (dialog === null) return null;
  const { name } = preset;
  const close = (): void => {
    dialogs.close(dialog);
  };
  const onFailed = dialogs.failureOfDialogAct(dialog, lineEnds.failed);
  switch (dialog.kind) {
    case 'rename':
      return (
        <RenamePresetDialog
          key={key}
          name={name}
          onClose={close}
          onFailed={onFailed}
          onRenamed={(newName) => {
            close();
            onRenamed(newName);
          }}
        />
      );
    case 'edit':
      return (
        <EditOverlayDialog
          key={key}
          toolName={name}
          initial={{ displayName: overlay.displayName ?? '', tags: overlay.tags }}
          initialFolderId={overlay.folderId}
          folders={overlay.folders}
          onClose={close}
          onFailed={onFailed}
        />
      );
    case 'delete':
      return (
        <DeletePresetDialog
          key={key}
          name={name}
          conflicted={preset.conflicted}
          onClose={close}
          onFailed={onFailed}
          onDeleted={() => {
            close();
            onDeleted();
          }}
        />
      );
    case 'save':
      return (
        <SaveVersionDialog
          key={key}
          detail={preset}
          onClose={close}
          onFailed={onFailed}
          onNoted={lineEnds.noted}
          onOwed={onOwed}
        />
      );
    case 'share':
      return <PresetShareDialog key={key} preset={preset} onFailed={onFailed} onClose={close} />;
  }
}
