/**
 * The line a finished act leaves on the Connections page: what it says and how it is shown.
 */
import { AlertTriangleIcon, InstallFailure, WriteFailure } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { VENDOR_GRANT_LIVE } from './connection-text';
import { ConnectorRefusalNotice, Notice, readConnectorRefusal } from './notice';
import { OAUTH_WRITE, type OAuthNotice } from './oauth';
import type { ViewAct } from './use-connection-acts';

/**
 * A finished act's line, standing on the view the person is on when it lands, or the one the
 * ending moves them to, and dropped once they leave that view. `not-connected` is a sign-in
 * that ended without a connection, its `notice` saying how; `consent-required` a sub-services
 * change that needs the vendor's consent and got no sign-in link; `write-failed` an act the
 * server refused, `error` its rejected value and `about` the act and its subject.
 */
export type ActLine =
  | { readonly kind: 'connected'; readonly text: string }
  | { readonly kind: 'vendor-grant-live' }
  | { readonly kind: 'not-connected'; readonly notice: OAuthNotice }
  | { readonly kind: 'consent-required' }
  | {
      readonly kind: 'write-failed';
      readonly scope: ViewAct;
      readonly about?: string;
      readonly error: unknown;
    };

export function ActLineNotice({
  line,
  onDismiss,
}: {
  readonly line: ActLine | null;
  readonly onDismiss: () => void;
}): ReactNode {
  if (line === null) return null;
  switch (line.kind) {
    case 'connected':
      return <Notice notice={{ kind: 'success', message: line.text }} onDismiss={onDismiss} />;
    case 'not-connected':
      return <Notice notice={line.notice} onDismiss={onDismiss} scope={OAUTH_WRITE} />;
    case 'write-failed': {
      if (line.scope === 'install') return <InstallFailure error={line.error} scope="install" />;
      const refusal = readConnectorRefusal(line.error);
      return refusal !== null ? (
        <ConnectorRefusalNotice refusal={refusal} />
      ) : (
        <WriteFailure
          error={line.error}
          scope={line.scope}
          {...(line.about === undefined ? {} : { about: line.about })}
        />
      );
    }
    case 'consent-required':
      return (
        <div role="alert" className="tai-warn-state tai-stack tai-stack-2">
          <strong className="tai-status tai-status-warn">
            <AlertTriangleIcon />
            Consent required
          </strong>
          <p>
            This change needs the vendor&rsquo;s consent, but no sign-in link was returned.
            Reconnect this connection to grant it.
          </p>
        </div>
      );
    case 'vendor-grant-live':
      return (
        <p role="status" className="tai-status tai-status-warn" style={{ margin: 0 }}>
          {VENDOR_GRANT_LIVE}
        </p>
      );
  }
}
