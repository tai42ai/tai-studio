/**
 * The one dialog the Published tab holds open. A refusal of its write shows in it while it is
 * open, and on the page's line once it is gone.
 */
import { useAppNavigate, type useOpenDialog, type WriteLineEnds } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { NewPublicationDialog } from './NewPublicationDialog';
import { type PublicationAct, PublicationActDialog } from './PublicationActDialog';
import { PublishHere } from './PublishHere';

export type PublishedDialog = { readonly act: 'publish' | 'create' } | PublicationAct;

export function PublishedDialogs({
  dialogs,
  writeEnds,
}: {
  readonly dialogs: ReturnType<typeof useOpenDialog<PublishedDialog>>;
  readonly writeEnds: WriteLineEnds;
}): ReactNode {
  const navigate = useAppNavigate();
  const { dialog, key } = dialogs;
  if (dialog === null) return null;
  const onClose = (): void => {
    dialogs.close(dialog);
  };
  const ends = { onFailed: dialogs.failureOfDialogAct(dialog, writeEnds.failed), onClose };
  switch (dialog.act) {
    case 'publish':
      return <PublishHere key={key} {...ends} />;
    case 'create':
      return (
        <NewPublicationDialog
          key={key}
          onCreated={(name) => {
            // A person who left the dialog before the answer stays where they are.
            if (dialogs.close(dialog)) navigate('publishing', { publication: name });
          }}
          {...ends}
        />
      );
    default:
      return <PublicationActDialog key={key} dialog={dialog} {...ends} />;
  }
}
