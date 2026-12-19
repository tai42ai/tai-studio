/** The line under the timeline: how the stream that feeds it stands. */
import { errorMessage } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** `error` is what failed the connection, `null` where the stream ended by itself. */
export type TimelineConnection =
  | { readonly state: 'opening' | 'live' | 'ended' | 'refused' }
  | { readonly state: 'reconnecting'; readonly error: Error | null };

/** `null` before the first connection, and where the refusal is the screen's own to show. */
function footWords(connection: TimelineConnection): string | null {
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

export function StreamFoot({ connection }: { readonly connection: TimelineConnection }): ReactNode {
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
