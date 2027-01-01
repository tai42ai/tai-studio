/** The act that opens a session: its button, for a caller who may open one, and its dialog. */
import { apiRoutes } from '@tai42/api-client';
import { Button, type HandedTabProps, type RouteSearch, useCanWrite } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { OpenSessionDialog } from './OpenSessionDialog';
import { useOpenSessionDialog } from './use-open-session-dialog';

/** `asked` is the agent whose dialog opens without the button, for as long as it is given. */
export function useOpenSession(
  { search, ends }: HandedTabProps,
  asked?: RouteSearch<'agents'>['open'],
): { readonly button: ReactNode; readonly dialog: ReactNode } {
  const canOpen = useCanWrite(apiRoutes.post_api_sessions.path);
  const opening = useOpenSessionDialog(asked, ends);
  const { dialog } = opening;
  return {
    button: canOpen ? (
      <Button type="button" variant="primary" onClick={opening.openDialog}>
        Open a session
      </Button>
    ) : null,
    dialog:
      dialog === null ? null : (
        <OpenSessionDialog
          key={opening.key}
          search={search}
          onClose={() => {
            opening.close(dialog);
          }}
          onFailed={opening.failureOfDialogAct(dialog, ends.failed)}
        />
      ),
  };
}
