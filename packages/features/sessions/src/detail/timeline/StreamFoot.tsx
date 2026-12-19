/** The line under the timeline: how the stream that feeds it stands. */
import { errorMessage } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { SessionConnection } from '../stream';

/** `null` before the first connection, and where the refusal is the screen's own to show. */
function footWords(connection: SessionConnection): string | null {
  switch (connection.state) {
    case 'live':
      return 'Live';
    case 'reconnecting':
      return connection.error === null
        ? 'Reconnecting…'
        : `Reconnecting… ${errorMessage(connection.error)}`;
    case 'ended':
      return 'Ended: the session is closed.';
    case 'opening':
    case 'refused':
      return null;
  }
}

export function StreamFoot({ connection }: { readonly connection: SessionConnection }): ReactNode {
  const words = footWords(connection);
  if (words === null) return null;
  return (
    <p
      className="tai-muted"
      style={{ margin: 0, fontSize: 'var(--tai-text-xs)', overflowWrap: 'anywhere' }}
    >
      {words}
    </p>
  );
}
