/**
 * What a connect page may open, read off its connector, the caller's connections and the
 * session's access: the subject where the session may be offered it, or the subject refused
 * where it may not.
 */
import type { ConnectionView, ListedConnector } from '@tai42/api-client';
import type { CapabilityState } from '@tai42/studio-sdk';

import { connectSubjectOf, mayOffer } from './services';
import type { ConnectSubject } from './use-connect-flow';
import type { ReadState } from './use-connections-reads';

export type PageStanding =
  /** Nothing to open: the connections are not known. */
  | { readonly status: 'waiting' }
  | { readonly status: 'refused'; readonly subject: ConnectSubject }
  | { readonly status: 'offered'; readonly subject: ConnectSubject };

/**
 * The standing of the connect page of `connector`; none of the connections are the caller's
 * where their read failed. An offer waits for a list being read again, as every connection made
 * reads it; a refusal stands through that re-read.
 */
export function pageStandingOf(
  connector: ListedConnector,
  connections: ReadState<readonly ConnectionView[]>,
  access: CapabilityState,
): PageStanding {
  if (connections.status === 'loading') return { status: 'waiting' };
  const listed = connections.status === 'ready' ? connections.data : [];
  const subject = connectSubjectOf(access, connector, listed);
  if (!mayOffer(access, subject)) return { status: 'refused', subject };
  if (connections.status === 'ready' && connections.rereading) return { status: 'waiting' };
  return { status: 'offered', subject };
}
