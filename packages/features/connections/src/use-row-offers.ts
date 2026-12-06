/**
 * What each listed connection's row offers. A Your connections row: Reconnect,
 * Disconnect and, for an administrator, "Share with everyone" — which, for a `one`
 * connector whose shared connection the screen lists, opens the replacement's
 * confirmation first. A Shared connections row: its owner's Reconnect, Disconnect and
 * Unshare, and nothing for anyone else. The vendor line shows on the owner's rows
 * alone. Reconnect is offered where the record's connector is installed.
 */
import type { ConnectionView, ConnectorView } from '@tai42/api-client';
import type { ActionMenuItem } from '@tai42/studio-sdk';

import type { RowOffer } from './connection-rows';
import type { ScreenDialog } from './screen-dialog';
import { ownsConnection, replacedSharedOf } from './services';
import { useActing, type useConnectionActs, useIsConnectionsAdmin } from './use-connection-acts';

interface OfferInputs {
  readonly connectors: ReadonlyMap<string, ConnectorView>;
  readonly shared: readonly ConnectionView[];
  readonly acts: ReturnType<typeof useConnectionActs>;
  readonly openDialog: (dialog: ScreenDialog) => void;
}

/**
 * "Share with everyone": at once, or, where it replaces the shared connection the
 * screen lists for a `one` connector, through the replacement's confirmation.
 */
function shareWithEveryone({
  connectors,
  shared,
  acts,
  openDialog,
}: OfferInputs): (connection: ConnectionView) => void {
  return (connection) => {
    acts.share.reset();
    const replaced = replacedSharedOf(
      connectors.get(connection.connector_id),
      connection.connector_id,
      shared,
      connection.connection_id,
    );
    if (replaced === null) acts.share.mutate(connection.connection_id);
    else openDialog({ kind: 'replace', connection, replaced });
  };
}

export function useRowOffers({ connectors, shared, acts, openDialog }: OfferInputs): {
  readonly yours: (connection: ConnectionView) => RowOffer;
  readonly shared: (connection: ConnectionView) => RowOffer;
} {
  const isAdmin = useIsConnectionsAdmin();
  const acting = useActing();

  const ownerItems = (connection: ConnectionView): ActionMenuItem[] => {
    const connector = connectors.get(connection.connector_id);
    const items: ActionMenuItem[] = [];
    if (connector !== undefined) {
      items.push({
        id: 'reconnect',
        label: 'Reconnect',
        onSelect: () => {
          openDialog({
            kind: 'connect',
            subject: { mode: 'reconnect', connector, connection },
            ask: null,
            settled: null,
          });
        },
      });
    }
    items.push({
      id: 'disconnect',
      label: 'Disconnect',
      danger: true,
      onSelect: () => {
        acts.disconnect.reset();
        openDialog({ kind: 'disconnect', connection });
      },
    });
    return items;
  };

  const share = shareWithEveryone({ connectors, shared, acts, openDialog });

  return {
    yours: (connection) => ({
      items: isAdmin
        ? [
            ...ownerItems(connection),
            {
              id: 'share',
              label: 'Share with everyone',
              onSelect: () => {
                share(connection);
              },
            },
          ]
        : ownerItems(connection),
      vendorLine: true,
    }),
    shared: (connection) =>
      ownsConnection(connection, acting)
        ? {
            items: [
              ...ownerItems(connection),
              {
                id: 'unshare',
                label: 'Unshare',
                onSelect: () => {
                  acts.unshare.mutate(connection.connection_id);
                },
              },
            ],
            vendorLine: true,
          }
        : { items: [], vendorLine: false },
  };
}
