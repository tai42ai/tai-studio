/** The Connections screen's fixed words: a connection's state, a row's and a part's lines, and the lines under a dialog's title. */
import type { ConnectionView } from '@tai42/api-client';

export const STATE_LABEL: Record<ConnectionView['state'], string> = {
  connected: 'Connected',
  expired: 'Expired',
  revoked: 'Revoked',
  error: 'Error',
};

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

/** The line a row adds where no installed service carries its connector. */
export const NO_SERVICE_CARRIES = 'No installed service carries this connector.';

/** The line of a part whose read the caller's rights do not reach. */
export const READ_REFUSED_LINE =
  'Reading them needs read access to connections; ask an administrator.';

/** The connect dialog's line for a connection of the caller's own. */
export const PRIVATE_LINE = 'This connection is yours: only what runs as you uses it.';

/** The reconnect dialog's line over a record of Shared connections. */
export const SHARED_LINE =
  "This connection is the deployment's shared fallback: runs of people who have no connection of their own use it.";

/** Install and connect's Connect line where "Everyone" was chosen. */
export const BECOMES_SHARED_LINE =
  "This connection becomes the deployment's shared fallback: runs of people who have no connection of their own use it.";

/** The line of a share that replaces the listed shared connection `replaced` of `service`. */
export function replaceSharedLine(service: string, replaced: ConnectionView): string {
  const account = replaced.account_identity === null ? '' : `, as ${replaced.account_identity}`;
  return `${service} is already shared with everyone${account}. Sharing yours replaces that connection: it is revoked, and its owner reads why on their Connections screen.`;
}
