/**
 * What a connect page may open, read off the screen's reads and the session's access: the
 * subject of its connector where the session may be offered it, the subject refused where it may
 * not, or that no installed service carries the connector.
 */
import type { ConnectorView } from '@tai42/api-client';
import type { CapabilityState } from '@tai42/studio-sdk';

import { carriageOf, connectSubjectOf, mayOffer, partitionConnections } from './services';
import type { ConnectSubject } from './use-connect-flow';
import type { ConnectionsReads } from './use-connections-reads';

export type PageStanding =
  /** Nothing to open: no connect page, or a read it stands on is not known. */
  | { readonly status: 'waiting' }
  | { readonly status: 'uncarried' }
  | { readonly status: 'refused'; readonly subject: ConnectSubject }
  | { readonly status: 'offered'; readonly subject: ConnectSubject };

const WAITING: PageStanding = { status: 'waiting' };

/** The subject over the caller's connections as last read; none are theirs where that read failed. */
function subjectOf(
  connector: ConnectorView,
  { connections }: Pick<ConnectionsReads, 'connections'>,
): ConnectSubject {
  const listed = connections.status === 'ready' ? connections.data : [];
  return connectSubjectOf(connector, partitionConnections(listed).yours);
}

/**
 * The standing of the page naming `connectorId`. An offer waits for a list being read again, as
 * every connection made reads it; a refusal stands through that re-read.
 */
export function pageStandingOf(
  connectorId: string | null,
  reads: Pick<ConnectionsReads, 'connectors' | 'connections'>,
  access: CapabilityState,
): PageStanding {
  if (connectorId === null) return WAITING;
  const carriage = carriageOf(reads.connectors)(connectorId);
  if (carriage.status === 'uncarried') return { status: 'uncarried' };
  if (carriage.status === 'unknown' || reads.connections.status === 'loading') return WAITING;
  const subject = subjectOf(carriage.connector, reads);
  if (!mayOffer(access, subject)) return { status: 'refused', subject };
  if (reads.connections.status === 'ready' && reads.connections.rereading) return WAITING;
  return { status: 'offered', subject };
}
