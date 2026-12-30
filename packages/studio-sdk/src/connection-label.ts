/** What a connection reads as: its state, what its connector calls it, and its labelled facts. */
import type { ConnectionView, ListedConnector } from '@tai42/api-client';

export const CONNECTION_STATE_LABEL: Record<ConnectionView['state'], string> = {
  connected: 'Connected',
  expired: 'Expired',
  revoked: 'Revoked',
  error: 'Error',
};

/** What a connector's connections are called: one of them, and several. */
export type ConnectorNoun = ListedConnector['noun'];

/** What a connection is called where its connector is not read. */
const GENERIC_NOUN: ConnectorNoun = { one: 'connection', many: 'connections' };

/** What a connection of `connector` is called; the generic noun where it is not read. */
export function connectorNounOf(connector: ListedConnector | null): ConnectorNoun {
  return connector?.noun ?? GENERIC_NOUN;
}

export interface ConnectionFact {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

function factsOf(
  held: Readonly<Record<string, string>>,
  named: readonly { readonly key: string; readonly label: string }[],
): ConnectionFact[] {
  const labels = new Map(named.map(({ key, label }) => [key, label]));
  return Object.entries(held).map(([key, value]) => ({
    key,
    label: labels.get(key) ?? key,
    value,
  }));
}

/** The details of `connection` by the labels its connector declares, by key where none is read. */
export function detailFactsOf(
  { details }: ConnectionView,
  connector: ListedConnector | null,
): ConnectionFact[] {
  const named = connector !== null && 'details_labels' in connector ? connector.details_labels : [];
  return factsOf(details, named);
}

/** The plain field values `connection` was made with, by its way's field labels. */
export function valueFactsOf(
  { values, way }: ConnectionView,
  connector: ListedConnector,
): ConnectionFact[] {
  return factsOf(values ?? {}, connector.ways.find(({ id }) => id === way)?.fields ?? []);
}
