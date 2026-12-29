/** The Connectors screen's fixed words: the badge of a connection's state, a row's lines, and the lines under a dialog's title. */
import type { ConnectionView, ListedConnector } from '@tai42/api-client';
import { type ConnectorNoun, connectorNounOf, detailFactsOf } from '@tai42/studio-sdk';

export const STATE_VARIANT: Record<ConnectionView['state'], string> = {
  connected: 'success',
  expired: 'warning',
  revoked: 'neutral',
  error: 'danger',
};

/** The line a row adds where its grant was not revoked at the vendor. */
export const VENDOR_GRANT_LIVE = 'The grant is still live at the vendor; revoke it there.';

/** Whether a connection's row adds {@link VENDOR_GRANT_LIVE}. */
export function vendorGrantLive(connection: ConnectionView): boolean {
  return connection.vendor_revocation === 'failed';
}

/** The line of a part whose read the caller's rights do not reach. */
export const READ_REFUSED_LINE =
  'Reading them needs read access to connections; ask an administrator.';

/** The line of a connection unavailable to its reader, `reason` the server's text. */
export function notAvailableLine(reason: string): string {
  return `Not available: ${reason}`;
}

/** The connect dialog's line for a connection of the caller's own, `noun` its connector's. */
export function privateLine({ one }: ConnectorNoun): string {
  return `Your ${one}, used by your agents.`;
}

/** The reconnect dialog's line over a shared record, `noun` its connector's. */
export function sharedLine({ one }: ConnectorNoun): string {
  return `Shared: used by everyone without another ${one} and whoever names it.`;
}

/** Install and connect's Connect line where "Everyone" was chosen. */
export const BECOMES_SHARED_LINE =
  "This connection becomes the deployment's shared fallback: runs of people who have no connection of their own use it.";

/** The line of a share that replaces the shared connection `replaced`, `noun` its connector's. */
export function replaceSharedLine({ one }: ConnectorNoun, replaced: ConnectionView): string {
  const account = replaced.account_identity === null ? '' : ` ${replaced.account_identity}`;
  return `This replaces the shared ${one}${account}, owned by ${replaced.owner_display_name}: it is revoked, and its owner reads why on their Connectors screen. Everyone without their own ${one} switches to yours.`;
}

/**
 * What the disconnect of `connection` of `service` takes away, a line each: the facts of its
 * account, and, on one not revoked, who loses what. `connector` is `null` where it is not read.
 */
export function disconnectLines(
  connection: ConnectionView,
  service: string,
  connector: ListedConnector | null,
): string[] {
  const lines = detailFactsOf(connection, connector).map(
    ({ label, value }) => `${label}: ${value}`,
  );
  if (connection.state === 'revoked') return lines;
  const { one } = connectorNounOf(connector);
  if (connector !== null && connector.sub_services.length > 0) {
    lines.push(`Without another ${one}, your agents lose its tools.`);
  }
  if (connection.visibility === 'shared') {
    lines.push(`Everyone without another ${one}, and whoever names it, loses it.`);
  }
  if (connection.kind === 'oauth') {
    lines.push(`${service} is told to revoke the grant where it allows it.`);
  }
  return lines;
}
