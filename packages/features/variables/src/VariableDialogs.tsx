/**
 * The one dialog the Variables page holds open. A refusal of its write shows in it while it is
 * open, and on the page's line once it is gone.
 */
import type { Variable } from '@tai42/api-client';
import {
  readAgain,
  RecordShareDialog,
  shareRefusalLine,
  useApi,
  type useOpenDialog,
  variablesKey,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { CreateVariableDialog } from './CreateVariableDialog';
import { DeleteVariableDialog } from './DeleteVariableDialog';
import { EditVariableDialog } from './EditVariableDialog';

/** An owner's act on `variable`. */
export interface VariableAct {
  readonly act: 'edit' | 'share' | 'delete';
  readonly variable: Variable;
}

export type VariableDialog = { readonly act: 'create' } | VariableAct;

function ShareVariableDialog({
  variable: { name, shared_with: sharedWith },
  onFailed,
  onClose,
}: {
  readonly variable: Variable;
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      name={name}
      sharedWith={sharedWith}
      share={(audience) => api.shareVariable(name, { with: audience })}
      unshare={() => api.unshareVariable(name)}
      onLanded={() => readAgain(queryClient, variablesKey)}
      onFailed={(refusal) => {
        onFailed(shareRefusalLine(refusal, `variable ${name}`));
      }}
      onClose={onClose}
    />
  );
}

export function VariableDialogs({
  dialogs,
  lineEnds,
}: {
  readonly dialogs: ReturnType<typeof useOpenDialog<VariableDialog>>;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const { dialog, key } = dialogs;
  if (dialog === null) return null;
  const ends = {
    onFailed: dialogs.failureOfDialogAct(dialog, lineEnds.failed),
    onClose: () => {
      dialogs.close(dialog);
    },
  };
  switch (dialog.act) {
    case 'create':
      return <CreateVariableDialog key={key} {...ends} />;
    case 'edit':
      return (
        <EditVariableDialog
          key={key}
          variable={dialog.variable}
          onSaved={lineEnds.noted}
          {...ends}
        />
      );
    case 'share':
      return <ShareVariableDialog key={key} variable={dialog.variable} {...ends} />;
    case 'delete':
      return <DeleteVariableDialog key={key} name={dialog.variable.name} {...ends} />;
  }
}
