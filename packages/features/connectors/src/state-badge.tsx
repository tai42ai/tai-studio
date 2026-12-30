/**
 * A connection's state as a row and a dialog show it: the state `Badge`, the text its
 * connector's words give the state, where they give one (a generic connector's is the
 * record's own: an `error` record's error text, a replaced record's reason), and, where
 * asked for, the line that the grant is still live at the vendor.
 */
import type { ConnectionView } from '@tai42/api-client';
import { Badge, CONNECTION_STATE_LABEL } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { STATE_VARIANT, VENDOR_GRANT_LIVE, vendorGrantLive } from './connection-text';
import type { ConnectionWords } from './connection-words';

export function StateBadge({
  connection,
  words,
  showVendorLine = false,
}: {
  readonly connection: ConnectionView;
  /** The words of the connection's connector. */
  readonly words: ConnectionWords;
  /** Add the vendor line where the grant was not revoked at the vendor (the owner's rows). */
  readonly showVendorLine?: boolean;
}): ReactNode {
  const text = words.stateText(connection);
  return (
    <div className="tai-stack tai-stack-1">
      <span>
        <Badge variant={STATE_VARIANT[connection.state]}>
          {CONNECTION_STATE_LABEL[connection.state]}
        </Badge>
      </span>
      {text !== null ? <span style={{ color: 'var(--tai-color-text-muted)' }}>{text}</span> : null}
      {showVendorLine && vendorGrantLive(connection) ? (
        <span role="status" className="tai-status tai-status-warn">
          {VENDOR_GRANT_LIVE}
        </span>
      ) : null}
    </div>
  );
}
