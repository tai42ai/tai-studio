/**
 * The Sign-in row: the state of the caller's own connection of the connector the session's kind
 * signs in through, with the link that mends it. A kind that names no such connector has no row.
 *
 * SAFETY: the account's name and the state's text are server-supplied strings, rendered as
 * ESCAPED text, never an HTML sink.
 */
import type { ConnectionView } from '@tai42/api-client';
import {
  AppLink,
  EMPTY_PLACEHOLDER,
  ownConnectionOf,
  Skeleton,
  useCapabilities,
  useFocusReturnOnLeave,
} from '@tai42/studio-sdk';
import { type ReactNode, useRef } from 'react';

import type { DetailReads } from '../reads/use-detail-reads';
import { OpeningFailure, PanelRow } from './PanelCard';
import { signInConnectorOf } from './sign-in';

function SignInLink({
  connector,
  children,
}: {
  readonly connector: string;
  readonly children: string;
}): ReactNode {
  const root = useRef<HTMLSpanElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <span ref={root}>
      <AppLink to="connectors" search={{ connector, connect: 1 }} className="tai-link">
        {children}
      </AppLink>
    </span>
  );
}

function stateText(connection: ConnectionView): string | null {
  switch (connection.state) {
    case 'connected':
      return connection.account_identity === null
        ? 'Signed in'
        : `Signed in as ${connection.account_identity}`;
    case 'expired':
      return 'Sign-in expired';
    case 'revoked':
      return 'Signed out';
    case 'error':
      return connection.state_text;
  }
}

function SignInState({
  connector,
  connections,
}: {
  readonly connector: string;
  readonly connections: readonly ConnectionView[];
}): ReactNode {
  const { state } = useCapabilities();
  const connection = ownConnectionOf(state, connections, connector);
  if (connection === null) {
    return (
      <>
        Not signed in <SignInLink connector={connector}>Sign in</SignInLink>
      </>
    );
  }
  if (connection.state === 'connected') return stateText(connection);
  return (
    <>
      {stateText(connection)} <SignInLink connector={connector}>Sign in again</SignInLink>
    </>
  );
}

export function SignInRow({
  kind,
  kinds,
  connections,
}: { readonly kind: string } & Pick<DetailReads, 'kinds' | 'connections'>): ReactNode {
  const row = (value: ReactNode): ReactNode => <PanelRow label="Sign-in">{value}</PanelRow>;
  if (kinds.isLoadingError) return row(EMPTY_PLACEHOLDER);
  if (kinds.data === undefined) return row(<Skeleton height="1.5em" />);
  const connector = signInConnectorOf(kinds.data, kind);
  if (connector === null) return null;
  if (connections.isLoadingError) return row(<OpeningFailure read={connections} />);
  if (connections.data === undefined) return row(<Skeleton height="1.5em" />);
  return row(<SignInState connector={connector} connections={connections.data.items} />);
}
