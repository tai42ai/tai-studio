/**
 * What each listed connection's row offers. A Your connections row: Reconnect,
 * Disconnect and, for an administrator, "Share with everyone" — which, for a `one`
 * connector whose shared connection the screen lists, opens the replacement's
 * confirmation first. A Shared connections row: its owner's Reconnect, Disconnect and
 * Unshare, and nothing for anyone else. The vendor line shows on the owner's rows
 * alone. Reconnect is offered where the record's connector is installed. A row whose
 * connector no installed service carries says so, and its owner's menu is Disconnect
 * alone; that is known only once the Services read has answered.
 */
import type { ConnectionView, ConnectorView } from '@tai42/api-client';
import { type ActionMenuItem, ownsRecord, useCapabilities } from '@tai42/studio-sdk';

import type { RowOffer } from './connection-rows';
import type { ScreenDialog } from './screen-dialog';
import { replacedSharedOf } from './services';
import { useIsConnectionsAdmin, type useRowActs } from './use-connection-acts';

interface OfferInputs {
  readonly connectors: ReadonlyMap<string, ConnectorView>;
  /** Whether the Services read answered, so a connector missing from `connectors` is carried by no installed service. */
  readonly servicesRead: boolean;
  readonly shared: readonly ConnectionView[];
  readonly acts: ReturnType<typeof useRowActs>;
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
}: Omit<OfferInputs, 'servicesRead'>): (connection: ConnectionView) => void {
  return (connection) => {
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

/** The owner's Reconnect, where the record's connector is installed, and Disconnect. */
function ownerActs({
  connectors,
  openDialog,
}: Pick<OfferInputs, 'connectors' | 'openDialog'>): (
  connection: ConnectionView,
) => ActionMenuItem[] {
  return (connection) => {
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
        openDialog({ kind: 'disconnect', connection });
      },
    });
    return items;
  };
}

export function useRowOffers({ connectors, servicesRead, shared, acts, openDialog }: OfferInputs): {
  readonly yours: (connection: ConnectionView) => RowOffer;
  readonly shared: (connection: ConnectionView) => RowOffer;
} {
  const isAdmin = useIsConnectionsAdmin();
  const { state } = useCapabilities();

  const ownerItems = ownerActs({ connectors, openDialog });

  const uncarried = (connection: ConnectionView): boolean =>
    servicesRead && !connectors.has(connection.connector_id);

  const share = shareWithEveryone({ connectors, shared, acts, openDialog });

  return {
    yours: (connection) => ({
      items:
        isAdmin && !uncarried(connection)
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
      uncarried: uncarried(connection),
    }),
    shared: (connection) => {
      if (!ownsRecord(state, connection.owner)) {
        return { items: [], vendorLine: false, uncarried: uncarried(connection) };
      }
      const unshare: ActionMenuItem = {
        id: 'unshare',
        label: 'Unshare',
        onSelect: () => {
          acts.unshare.mutate(connection.connection_id);
        },
      };
      return {
        items: uncarried(connection)
          ? ownerItems(connection)
          : [...ownerItems(connection), unshare],
        vendorLine: true,
        uncarried: uncarried(connection),
      };
    },
  };
}
