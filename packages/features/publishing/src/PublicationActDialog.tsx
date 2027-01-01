/** The dialog that carries out an owner's act on a publication. */
import type { Publication } from '@tai42/api-client';
import type { WriteLineEnds } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { DeletePublicationDialog } from './DeletePublicationDialog';
import { RenamePublicationDialog } from './RenamePublicationDialog';
import { SharePublicationDialog } from './SharePublicationDialog';

/** An owner's act on `publication`, made in a dialog of its own. */
export interface PublicationAct {
  readonly act: 'rename' | 'share' | 'delete';
  readonly publication: Pick<Publication, 'name' | 'shared_with'>;
}

export interface PublicationActDialogProps {
  readonly dialog: PublicationAct;
  /** Told the old and the new name once a rename landed, before the dialog closes. */
  readonly onRenamed?: (from: string, to: string) => void;
  /** Told the name once a delete landed, before the dialog closes. */
  readonly onDeleted?: (name: string) => void;
  /** Told each refusal, for the host's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function PublicationActDialog({
  dialog: { act, publication },
  onRenamed,
  onDeleted,
  onFailed,
  onClose,
}: PublicationActDialogProps): ReactNode {
  const { name, shared_with: sharedWith } = publication;
  const ends = { name, onFailed, onClose };
  switch (act) {
    case 'rename':
      return (
        <RenamePublicationDialog
          {...ends}
          onRenamed={(to) => {
            onRenamed?.(name, to);
          }}
        />
      );
    case 'share':
      return <SharePublicationDialog {...ends} sharedWith={sharedWith} />;
    case 'delete':
      return (
        <DeletePublicationDialog
          {...ends}
          onDeleted={() => {
            onDeleted?.(name);
          }}
        />
      );
  }
}
