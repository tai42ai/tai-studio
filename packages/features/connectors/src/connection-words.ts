/**
 * The words a connection is spoken of in, one set per connector: the sign-in words for a
 * connector some agent kind names as its sign-in connector, the generic words for every
 * other, and for all of them while the kinds are not read. The words alone differ: the
 * flow, the routes and the states are the same.
 */
import type { AgentKind, ConnectionView, ListedConnector } from '@tai42/api-client';

import type { ReadState } from './use-connections-reads';

/** The words of a connect or a reconnect, from the act that opens its dialog to its failure. */
interface ConnectActWords {
  /** The act as a card, a row or a detail offers it. */
  readonly act: string;
  readonly title: (service: string) => string;
  readonly submit: string;
  /** The submit while its request is in flight. */
  readonly submitting: string;
  /** The act as its failure names it in its own dialog. */
  readonly failed: string;
  /** The act and its service, as its failure names them on a view's line. */
  readonly failedOn: (service: string) => string;
}

export interface ConnectionWords {
  /** The line under the service's name on its card; empty where there is none. */
  readonly serviceLine: (connector: ListedConnector) => string;
  readonly chooser: string;
  readonly connect: ConnectActWords;
  readonly reconnect: ConnectActWords;
  readonly disconnect: {
    readonly act: string;
    /** The confirm's title; `account` is the connection's, `null` where it is not known. */
    readonly title: (service: string, account: string | null) => string;
    /** The confirm's one line; `null` where the connection's own facts say what is lost. */
    readonly line: string | null;
    /** The confirm while its request is in flight. */
    readonly confirming: string;
    /** The act as its failure names it, beside its own dialog and on a view's line. */
    readonly failed: string;
    readonly failedOn: (service: string) => string;
  };
  /** The text beside a connection's state badge; `null` where there is none. */
  readonly stateText: (connection: ConnectionView) => string | null;
  /** A finished flow's headline, which opens its line too. */
  readonly connected: string;
  /** The line of a change that needs the vendor's consent and got no sign-in link. */
  readonly consentRequired: string;
}

export const GENERIC_WORDS: ConnectionWords = {
  serviceLine: (connector) => connector.description,
  chooser: 'How do you want to connect?',
  connect: {
    act: 'Connect',
    title: (service) => `Connect ${service}`,
    submit: 'Connect',
    submitting: 'Connecting',
    failed: 'connect',
    failedOn: (service) => `connect ${service}`,
  },
  reconnect: {
    act: 'Reconnect',
    title: (service) => `Reconnect ${service}`,
    submit: 'Reconnect',
    submitting: 'Reconnecting',
    failed: 'reconnect',
    failedOn: (service) => `reconnect ${service}`,
  },
  disconnect: {
    act: 'Disconnect',
    title: (service, account) => `Disconnect ${account ?? service}?`,
    line: null,
    confirming: 'Disconnecting',
    failed: 'disconnect',
    failedOn: (service) => `disconnect ${service}`,
  },
  stateText: (connection) => connection.state_text,
  connected: 'Connected',
  consentRequired:
    'This change needs the vendor’s consent, but no sign-in link was returned. Reconnect this connection to grant it.',
};

function signInStateText(connection: ConnectionView): string | null {
  switch (connection.state) {
    case 'connected':
      return connection.account_identity === null
        ? 'Signed in'
        : `Signed in as ${connection.account_identity}`;
    case 'expired':
      return 'Sign-in expired. Sign in again to keep your sessions running.';
    case 'revoked':
      return connection.state_text ?? 'Signed out at the vendor.';
    case 'error':
      return connection.state_text;
  }
}

/** The words of a connector the agent kinds `kinds` name as their sign-in connector. */
export function signInWords(kinds: readonly string[]): ConnectionWords {
  return {
    serviceLine: () =>
      `Your sign-in for sessions of ${kinds.join(' and ')}. Each session runs the agent as you.`,
    chooser: 'How do you want to sign in?',
    connect: {
      act: 'Sign in',
      title: (service) => `Sign in to ${service}`,
      submit: 'Sign in',
      submitting: 'Signing in',
      failed: 'sign in',
      failedOn: (service) => `sign in to ${service}`,
    },
    reconnect: {
      act: 'Sign in again',
      title: (service) => `Sign in again to ${service}`,
      submit: 'Sign in',
      submitting: 'Signing in',
      failed: 'sign in again',
      failedOn: (service) => `sign in again to ${service}`,
    },
    disconnect: {
      act: 'Sign out',
      title: (service) => `Sign out of ${service}?`,
      line: 'This removes your sign-in and revokes its grant at the vendor where the vendor allows it.',
      confirming: 'Signing out',
      failed: 'sign out',
      failedOn: (service) => `sign out of ${service}`,
    },
    stateText: signInStateText,
    connected: 'Signed in',
    consentRequired:
      'This change needs the vendor’s consent, but no sign-in link was returned. Sign in again to grant it.',
  };
}

/** The names of the kinds that name each connector as their sign-in connector, by its id, in read order. */
export type SignInKinds = ReadonlyMap<string, readonly string[]>;

export function signInKindsOf(kinds: readonly AgentKind[]): SignInKinds {
  const named = new Map<string, readonly string[]>();
  for (const { name, signin_connector: connector } of kinds) {
    if (connector !== null) named.set(connector, [...(named.get(connector) ?? []), name]);
  }
  return named;
}

/** Each connector id's words, read from the kinds read. */
export function connectionWordsOf(
  signInKinds: ReadState<SignInKinds>,
): (connectorId: string) => ConnectionWords {
  if (signInKinds.status !== 'ready') return () => GENERIC_WORDS;
  return (connectorId) => {
    const kinds = signInKinds.data.get(connectorId);
    return kinds === undefined ? GENERIC_WORDS : signInWords(kinds);
  };
}
