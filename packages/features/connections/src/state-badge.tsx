/**
 * A connection's state as a row and a dialog show it: the state `Badge`, the state's
 * text where the record carries one (an `error` record's error text, a replaced
 * record's reason), and, where asked for, the line that the grant is still live at
 * the vendor.
 */
import type { ConnectionView } from '@tai42/api-client';
import { Badge } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { STATE_LABEL, STATE_VARIANT, VENDOR_GRANT_LIVE, vendorGrantLive } from './connection-text';

export function StateBadge({
  connection,
  showVendorLine = false,
}: {
  readonly connection: ConnectionView;
  /** Add the vendor line where the grant was not revoked at the vendor (the owner's rows). */
  readonly showVendorLine?: boolean;
}): ReactNode {
  return (
    <div className="tai-stack tai-stack-1">
      <span>
        <Badge variant={STATE_VARIANT[connection.state]}>{STATE_LABEL[connection.state]}</Badge>
      </span>
      {connection.state_text !== null ? (
        <span style={{ color: 'var(--tai-color-text-muted)' }}>{connection.state_text}</span>
      ) : null}
      {showVendorLine && vendorGrantLive(connection) ? (
        <span role="status" className="tai-status tai-status-warn">
          {VENDOR_GRANT_LIVE}
        </span>
      ) : null}
    </div>
  );
}
