/**
 * The line a finished act leaves on the Connections page: the view it lands on and
 * what it says, how long it stands, and how it is shown.
 */
import { WriteFailure } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';

import { VENDOR_GRANT_LIVE } from './connection-text';
import { Notice } from './notice';
import { OAUTH_WRITE, type OAuthNotice } from './oauth';
import type { ConnectionAct } from './use-connection-acts';

/**
 * A finished act's line. `at` is the view it lands on: a connection's id for its
 * detail, `null` for the list. `not-connected` is a sign-in that ended without a
 * connection, its `notice` saying how; `write-failed` an act the server refused, `error`
 * its rejected value.
 */
export type ActLine =
  | { readonly at: string | null; readonly kind: 'connected'; readonly text: string }
  | { readonly at: string | null; readonly kind: 'vendor-grant-live' }
  | { readonly at: string | null; readonly kind: 'not-connected'; readonly notice: OAuthNotice }
  | {
      readonly at: string | null;
      readonly kind: 'write-failed';
      readonly scope: ConnectionAct;
      readonly error: unknown;
    };

/**
 * The last finished act's line, shown while `view` is the view it landed on. Leaving
 * that view drops it; the next act's `leave` replaces it, `null` included.
 */
export function useActLine(view: string | null) {
  const [stored, setStored] = useState<ActLine | null>(null);
  useEffect(() => {
    setStored((line) => (line !== null && line.at !== view ? null : line));
  }, [view]);
  const leave = useCallback((line: ActLine | null): void => {
    setStored(line);
  }, []);
  const dismiss = useCallback((): void => {
    setStored(null);
  }, []);
  return { line: stored !== null && stored.at === view ? stored : null, leave, dismiss };
}

export function ActLineNotice({
  line,
  onDismiss,
}: {
  readonly line: ActLine | null;
  readonly onDismiss: () => void;
}): ReactNode {
  if (line === null) return null;
  if (line.kind === 'connected') {
    return <Notice notice={{ kind: 'success', message: line.text }} onDismiss={onDismiss} />;
  }
  if (line.kind === 'not-connected') {
    return <Notice notice={line.notice} onDismiss={onDismiss} scope={OAUTH_WRITE} />;
  }
  if (line.kind === 'write-failed') {
    return <WriteFailure error={line.error} scope={line.scope} />;
  }
  return (
    <p role="status" className="tai-status tai-status-warn" style={{ margin: 0 }}>
      {VENDOR_GRANT_LIVE}
    </p>
  );
}
