/**
 * What each listed connection's row offers. A Your connections row: Reconnect, Disconnect and,
 * for an administrator, "Share with everyone" — which, for a `one` connector whose shared
 * connection the screen lists, opens the replacement's confirmation first. A Shared connections
 * row: its owner's Reconnect, Disconnect and Unshare, and nothing for anyone else. The vendor
 * line shows on the owner's rows alone. Reconnect, Share and Unshare are offered only where the
 * Services read says an installed service carries the record's connector; each act only where
 * the owner's access reaches it, sharing and unsharing being an administrator's. A row whose
 * connector the read answered without says so. While a share or unshare a row made at once is in
 * flight, that row's trigger reads "Sharing…" or "Unsharing…"; a row whose menu offers either
 * carries that word from its first render. Reconnect and Disconnect read in the words of the
 * record's connector.
 */
import { apiRoutes, type ConnectionView, type ConnectorView } from '@tai42/api-client';
import {
  type ActionMenuItem,
  coversOwnerAct,
  ownsRecord,
  useCapabilities,
} from '@tai42/studio-sdk';

import type { RowOffer } from './connection-rows';
import type { ConnectionWords } from './connection-words';
import type { ScreenDialog } from './screen-dialog';
import { type Carriage, replacedSharedOf } from './services';
import { type ShareAct, type useRowActs, useRowActsInFlight } from './use-connection-acts';

interface OfferInputs {
  readonly carriage: (connectorId: string) => Carriage;
  /** Each connector id's words. */
  readonly wordsOf: (connectorId: string) => ConnectionWords;
  readonly shared: readonly ConnectionView[];
  readonly acts: ReturnType<typeof useRowActs>;
  readonly openDialog: (dialog: ScreenDialog) => void;
}

function reconnectAct(
  connection: ConnectionView,
  connector: ConnectorView,
  { wordsOf, openDialog }: OfferInputs,
): ActionMenuItem {
  return {
    id: 'reconnect',
    label: wordsOf(connection.connector_id).reconnect.act,
    onSelect: () => {
      openDialog({
        kind: 'connect',
        subject: { mode: 'reconnect', connector, connection },
        settled: null,
      });
    },
  };
}

function disconnectAct(
  connection: ConnectionView,
  { wordsOf, openDialog }: OfferInputs,
): ActionMenuItem {
  return {
    id: 'disconnect',
    label: wordsOf(connection.connector_id).disconnect.act,
    danger: true,
    onSelect: () => {
      openDialog({ kind: 'disconnect', connection });
    },
  };
}

/**
 * "Share with everyone": at once, or, where it replaces the shared connection the
 * screen lists for a `one` connector, through the replacement's confirmation.
 */
function shareAct(
  connection: ConnectionView,
  connector: ConnectorView,
  { shared, acts, openDialog }: OfferInputs,
): ActionMenuItem {
  return {
    id: 'share',
    label: 'Share with everyone',
    onSelect: () => {
      const replaced = replacedSharedOf(connector, shared, connection.connection_id);
      if (replaced === null) acts.share.mutate(connection.connection_id);
      else openDialog({ kind: 'replace', connection, replaced });
    },
  };
}

function unshareAct(connection: ConnectionView, { acts }: OfferInputs): ActionMenuItem {
  return {
    id: 'unshare',
    label: 'Unshare',
    onSelect: () => {
      acts.unshare.mutate(connection.connection_id);
    },
  };
}

/** The word a row's trigger reads while the act it made at once is in flight. */
const IN_FLIGHT_WORD: Readonly<Record<ShareAct, string>> = {
  share: 'Sharing',
  unshare: 'Unsharing',
};

const SHARE_ROUTE = {
  share: apiRoutes.post_api_connections_connection_id_share,
  unshare: apiRoutes.post_api_connections_connection_id_unshare,
} as const satisfies Readonly<Record<ShareAct, unknown>>;

export function useRowOffers(inputs: OfferInputs): {
  readonly yours: (connection: ConnectionView) => RowOffer;
  readonly shared: (connection: ConnectionView) => RowOffer;
} {
  const { state } = useCapabilities();
  const { carriage } = inputs;
  const inFlight = useRowActsInFlight();

  /** An owner's row, offering `act` beside Reconnect and Disconnect where its connector is carried. */
  const ownerOffer = (connection: ConnectionView, act: ShareAct): RowOffer => {
    const mayAct = (route: Parameters<typeof coversOwnerAct>[2]): boolean =>
      coversOwnerAct(state, connection.owner, route);
    const carried = carriage(connection.connector_id);
    const disconnect = mayAct(apiRoutes.delete_api_connections_connection_id)
      ? [disconnectAct(connection, inputs)]
      : [];
    const write = mayAct(SHARE_ROUTE[act]) ? act : null;
    const flying = inFlight(connection.connection_id);
    if (carried.status !== 'carried') {
      return {
        items: disconnect,
        vendorLine: true,
        uncarried: carried.status === 'uncarried',
        pending: flying !== null,
        pendingLabel: flying === null ? null : IN_FLIGHT_WORD[flying],
      };
    }
    const reconnect = mayAct(apiRoutes.post_api_connections_connection_id_reconnect)
      ? [reconnectAct(connection, carried.connector, inputs)]
      : [];
    const items = [...reconnect, ...disconnect];
    if (write === 'share') items.push(shareAct(connection, carried.connector, inputs));
    if (write === 'unshare') items.push(unshareAct(connection, inputs));
    const word = flying ?? write;
    return {
      items,
      vendorLine: true,
      uncarried: false,
      pending: flying !== null,
      pendingLabel: word === null ? null : IN_FLIGHT_WORD[word],
    };
  };

  return {
    yours: (connection) => ownerOffer(connection, 'share'),
    shared: (connection) =>
      ownsRecord(state, connection.owner)
        ? ownerOffer(connection, 'unshare')
        : {
            items: [],
            vendorLine: false,
            uncarried: carriage(connection.connector_id).status === 'uncarried',
            pending: false,
            pendingLabel: null,
          },
  };
}
