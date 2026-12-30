/**
 * The line a finished act leaves on the Connectors page: what it says and how it is shown.
 */
import {
  AlertTriangleIcon,
  FleetOutcomeReport,
  InstallFailure,
  WriteFailure,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { FlowAnswer } from './connect-outcome';
import { ConnectedNotice } from './connected-notice';
import type { ConnectionNames } from './connection-names';
import { VENDOR_GRANT_LIVE } from './connection-text';
import { CREDENTIALS_WRITE, type CredentialsRefusal } from './credentials-save';
import { ConnectorRefusalNotice, Notice, PassingNotice, readConnectorRefusal } from './notice';
import { OAUTH_WRITE, type OAuthNotice } from './oauth';
import { reloadOutcome, type ReloadShort } from './reload-outcome';
import type { ViewAct } from './use-connection-acts';

/**
 * A finished act's line, standing on the view the person is on when it lands, or the one the
 * ending moves them to, and dropped once they leave that view. `not-connected` is a sign-in
 * that ended without a connection, its `notice` saying how and its `connector` the one whose
 * connect page's dialog may still open with that notice, `null` for none; `consent-required` a
 * sub-services change that needs the vendor's consent and got no sign-in link; `write-failed`
 * an act the server refused, `error` its rejected value and `about` the act and its subject;
 * `credentials-refused` a refused save of a connector's client credentials; `done` an act
 * that went through and says so in `message`; `reload-short` an
 * install whose reload did not reach every worker. `connected` and
 * `consent-required` hold what their connector's words are found by, not the words: the reads
 * that decide them may land after the line. Every other line holds its text, or what it is
 * made of, as it was when it landed.
 */
export type ActLine =
  | {
      readonly kind: 'connected';
      readonly answer: FlowAnswer;
      /** The connector the flow was started on, where the view that lands the line knows it. */
      readonly connectorId: string | null;
    }
  | { readonly kind: 'vendor-grant-live' }
  | {
      readonly kind: 'not-connected';
      readonly notice: OAuthNotice;
      readonly connector: string | null;
    }
  | { readonly kind: 'consent-required'; readonly connectionId: string }
  | {
      readonly kind: 'write-failed';
      readonly scope: ViewAct;
      readonly about: string;
      readonly error: unknown;
    }
  | { readonly kind: 'done'; readonly message: string }
  | CredentialsRefusal
  | ReloadShort;

/** The notice `line` holds for the connect page of `connector`; `null` where it holds none for it. */
export function returnedNoticeOf(
  line: ActLine | null,
  connector: string | null,
): OAuthNotice | null {
  return line?.kind === 'not-connected' && connector !== null && line.connector === connector
    ? line.notice
    : null;
}

function ReloadShortLine({ short }: { readonly short: ReloadShort }): ReactNode {
  const { service, reload } = short;
  return (
    <div className="tai-stack tai-stack-3">
      <p style={{ margin: 0 }}>{`${service} was installed.`}</p>
      <FleetOutcomeReport
        summary={reloadOutcome(reload).summary}
        recycle={reload.recycle}
        scope="install"
      />
    </div>
  );
}

export function ActLineNotice({
  line,
  names,
  onDismiss,
}: {
  readonly line: ActLine | null;
  readonly names: ConnectionNames;
  readonly onDismiss: () => void;
}): ReactNode {
  if (line === null) return null;
  switch (line.kind) {
    case 'connected':
      return (
        <ConnectedNotice
          answer={line.answer}
          words={names.wordsOf(line.answer.connectionId, line.connectorId)}
          onDismiss={onDismiss}
        />
      );
    case 'done':
      return <PassingNotice of={line} message={line.message} onDismiss={onDismiss} />;
    case 'not-connected':
      return <Notice notice={line.notice} onDismiss={onDismiss} scope={OAUTH_WRITE} />;
    case 'write-failed': {
      if (line.scope === 'install') {
        return <InstallFailure error={line.error} scope="install" about={line.about} />;
      }
      const refusal = readConnectorRefusal(line.error);
      return refusal !== null ? (
        <ConnectorRefusalNotice refusal={refusal} />
      ) : (
        <WriteFailure error={line.error} scope={line.scope} about={line.about} />
      );
    }
    case 'credentials-refused':
      return (
        <WriteFailure
          error={line.error}
          scope={CREDENTIALS_WRITE}
          about={`save the client credentials of ${line.service}`}
        />
      );
    case 'reload-short':
      return <ReloadShortLine short={line} />;
    case 'consent-required':
      return (
        <div role="alert" className="tai-warn-state tai-stack tai-stack-2">
          <strong className="tai-status tai-status-warn">
            <AlertTriangleIcon />
            Consent required
          </strong>
          <p>{names.wordsOf(line.connectionId).consentRequired}</p>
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
