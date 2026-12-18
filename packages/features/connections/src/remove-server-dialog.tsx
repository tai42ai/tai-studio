/**
 * The "Remove this server?" confirm of a server added by its address. A refusal keeps it
 * open with the server's text, and so does a removal whose reload did not reach every
 * worker: its report shows, with Remove held (the server is gone, there is nothing to
 * try again) and Cancel reading "Close".
 */
import type { ConnectorView } from '@tai42/api-client';
import {
  ConfirmDialog,
  FleetOutcomeReport,
  installedMarketplacePluginsKey,
  readAgain,
  useApi,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { CONNECTIONS_KEY, CONNECTORS_KEY } from './keys';
import { reloadOutcome } from './reload-outcome';

const SCOPE = 'remove server';

export function RemoveServerDialog({
  connector,
  onClose,
}: {
  /** The connector the server was added as; its `item` is the installed ref. */
  readonly connector: ConnectorView;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.uninstallMarketplacePlugin({ ref: connector.item }),
    onSuccess: () => {
      void readAgain(queryClient, CONNECTORS_KEY);
      void readAgain(queryClient, CONNECTIONS_KEY);
      void readAgain(queryClient, installedMarketplacePluginsKey);
    },
  });
  const reload = remove.data?.reload ?? null;
  const outcome = reload === null ? null : reloadOutcome(reload);
  const report =
    reload !== null && outcome?.settled === false ? (
      <FleetOutcomeReport summary={outcome.summary} recycle={reload.recycle} scope={SCOPE} />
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
        // The refusal and the report have no other seat, so the confirm stays until the answer.
        if (!remove.isPending) onClose();
      }}
      isPending={remove.isPending}
      failure={{ error: remove.error, scope: SCOPE }}
      disabledNote={report}
    >
      <p style={{ margin: 0 }}>
        {`This removes “${connector.display_name}” from the list. Disconnect its accounts first.`}
      </p>
    </ConfirmDialog>
  );
}
