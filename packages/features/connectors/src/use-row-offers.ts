/**
 * What a listed connection offers its owner, wherever it is shown: Reconnect, Disconnect,
 * Sub-services where its connector has several, and, for an administrator, "Share with
 * everyone" on a private one — which, for a `one` connector whose shared connection is listed,
 * opens the replacement's confirmation first, and is refused, saying why, where the session may
 * not share with everyone — or Unshare on a shared one. Nobody else is offered an act. All but
 * Disconnect are offered only where the connector is read and the connection is available to its
 * owner; each act only where the owner's access reaches it. While a share or unshare a row made
 * at once is in flight, that row's trigger reads "Sharing…" or "Unsharing…"; a row whose menu
 * offers either carries that word from its first render. Reconnect and Disconnect read in the
 * words of the record's connector, the generic ones where it is not read.
 */
import { apiRoutes, type ConnectionView, type ListedConnector } from '@tai42/api-client';
import {
  type ActionMenuItem,
  coversOwnerAct,
  ownsRecord,
  useCapabilities,
  useEveryoneRefusal,
} from '@tai42/studio-sdk';

import { picksSubServices } from './connection-sub-services';
import { type ConnectionWords, GENERIC_WORDS } from './connection-words';
import type { ScreenDialog } from './screen-dialog';
import { mayReconnect, replacedSharedOf } from './services';
import { type ShareAct, type useRowActs, useRowActsInFlight } from './use-connection-acts';

/**
 * What a connection offers: its owner's acts, or none, and whether an act made at once is in
 * flight, with the word its trigger reads then, or null where it offers no such act and none is
 * in flight.
 */
export interface RowOffer {
  readonly items: readonly ActionMenuItem[];
  readonly pending: boolean;
  readonly pendingLabel: string | null;
}

interface OfferInputs {
  /** The connector of an id; `null` where it is not read. */
  readonly connectorOf: (connectorId: string) => ListedConnector | null;
  /** Each connector id's words. */
  readonly wordsOf: (connectorId: string) => ConnectionWords;
  readonly shared: readonly ConnectionView[];
  readonly acts: ReturnType<typeof useRowActs>;
  readonly openDialog: (dialog: ScreenDialog) => void;
}

function reconnectAct(
  connection: ConnectionView,
  connector: ListedConnector,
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
  connector: ListedConnector | null,
  { wordsOf, openDialog }: OfferInputs,
): ActionMenuItem {
  const words = connector === null ? GENERIC_WORDS : wordsOf(connector.id);
  return {
    id: 'disconnect',
    label: words.disconnect.act,
    danger: true,
    onSelect: () => {
      openDialog({ kind: 'disconnect', connection });
    },
  };
}

function subServicesAct(
  connection: ConnectionView,
  connector: ListedConnector,
  { openDialog }: OfferInputs,
): ActionMenuItem {
  return {
    id: 'sub-services',
    label: 'Sub-services',
    onSelect: () => {
      openDialog({ kind: 'sub-services', connection, connector });
    },
  };
}

/**
 * "Share with everyone": at once, or, where it replaces the shared connection the
 * screen lists for a `one` connector, through the replacement's confirmation.
 */
function shareAct(
  connection: ConnectionView,
  connector: ListedConnector,
  { shared, acts, openDialog }: OfferInputs,
  refusal: string | undefined,
): ActionMenuItem {
  return {
    id: 'share',
    label: 'Share with everyone',
    refusal,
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

/** The word a share or an unshare made at once reads while it is in flight. */
export const IN_FLIGHT_WORD: Readonly<Record<ShareAct, string>> = {
  share: 'Sharing',
  unshare: 'Unsharing',
};

const SHARE_ROUTE = {
  share: apiRoutes.post_api_connections_connection_id_share,
  unshare: apiRoutes.post_api_connections_connection_id_unshare,
} as const satisfies Readonly<Record<ShareAct, unknown>>;

export function useRowOffers(inputs: OfferInputs): (connection: ConnectionView) => RowOffer {
  const { state } = useCapabilities();
  const { connectorOf } = inputs;
  const inFlight = useRowActsInFlight();
  const everyoneRefusal = useEveryoneRefusal();

  return (connection) => {
    if (!ownsRecord(state, connection.owner)) {
      return { items: [], pending: false, pendingLabel: null };
    }
    const mayAct = (route: Parameters<typeof coversOwnerAct>[2]): boolean =>
      coversOwnerAct(state, connection.owner, route);
    const connector = connectorOf(connection.connector_id);
    const disconnect = mayAct(apiRoutes.delete_api_connections_connection_id)
      ? [disconnectAct(connection, connector, inputs)]
      : [];
    const flying = inFlight(connection.connection_id);
    if (connector === null || connection.unavailable !== null) {
      return {
        items: disconnect,
        pending: flying !== null,
        pendingLabel: flying === null ? null : IN_FLIGHT_WORD[flying],
      };
    }
    const act: ShareAct = connection.visibility === 'private' ? 'share' : 'unshare';
    const offered = mayAct(SHARE_ROUTE[act]) ? act : null;
    const items = mayReconnect(state, connection)
      ? [reconnectAct(connection, connector, inputs)]
      : [];
    items.push(...disconnect);
    if (
      picksSubServices(connector) &&
      mayAct(apiRoutes.put_api_connections_connection_id_sub_services)
    ) {
      items.push(subServicesAct(connection, connector, inputs));
    }
    if (offered === 'share') items.push(shareAct(connection, connector, inputs, everyoneRefusal));
    if (offered === 'unshare') items.push(unshareAct(connection, inputs));
    const word = flying ?? offered;
    return {
      items,
      pending: flying !== null,
      pendingLabel: word === null ? null : IN_FLIGHT_WORD[word],
    };
  };
}
