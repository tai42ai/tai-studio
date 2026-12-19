/**
 * The "Remove this server?" confirm of a server added by its address. A refusal keeps it
 * open with the server's text, and so does a removal whose reload did not reach every
 * worker: its report shows, with Remove held (the server is gone, there is nothing to
 * try again) and Cancel reading "Close".
 */
import type { ConnectorView } from '@tai42/api-client';
import { ConfirmDialog, FleetOutcomeReport, useApi } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { reloadOutcome } from './reload-outcome';
import { type ServerActEnds, type ServerChange, useServerChange } from './use-server-act';

const ACT: ServerChange = 'remove server';

export function RemoveServerDialog({
  connector,
  ends,
  onClose,
}: {
  /** The connector the server was added as; its `item` is the installed ref. */
  readonly connector: ConnectorView;
  /** How the removal's ends are told. */
  readonly ends: ServerActEnds;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const remove = useServerChange({
    act: ACT,
    service: connector.display_name,
    change: () => api.uninstallMarketplacePlugin({ ref: connector.item }),
    ends,
  });
  const reload = remove.data?.reload ?? null;
  const outcome = reload === null ? null : reloadOutcome(reload);
  const report =
    reload !== null && outcome?.settled === false ? (
      <FleetOutcomeReport summary={outcome.summary} recycle={reload.recycle} scope={ACT} />
    ) : null;
  return (
    <ConfirmDialog
      title="Remove this server?"
      confirmLabel="Remove"
      pendingLabel="Removing"
      cancelLabel={report === null ? 'Cancel' : 'Close'}
      cancelDisabled={remove.isPending}
      onConfirm={() => {
        remove.mutate(undefined, {
          onSuccess: (result) => {
            if (result.reload === null || reloadOutcome(result.reload).settled) onClose();
          },
        });
      }}
      onClose={() => {
        // The confirm shows the refusal and the report while it is open: it stays until the answer.
        if (!remove.isPending) onClose();
      }}
      isPending={remove.isPending}
      failure={{ error: remove.error, scope: ACT }}
      disabledNote={report}
    >
      <p style={{ margin: 0 }}>
        {`This removes “${connector.display_name}” from the list. Disconnect its accounts first.`}
      </p>
    </ConfirmDialog>
  );
}
