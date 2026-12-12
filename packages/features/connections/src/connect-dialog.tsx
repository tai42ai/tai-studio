/**
 * The connect and reconnect dialog: "Connect <service>" for a new connection, or
 * "Reconnect <service>" over one record, with the record's state badge and its text
 * under the title. The line under the title says whose the connection is: the
 * caller's own, or, over a record of Shared connections, the deployment's shared
 * fallback.
 */
import { Dialog, type RefreshableRead } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ConnectBody } from './connect-body';
import type { FlowAnswer } from './connect-outcome';
import { PRIVATE_LINE, SHARED_LINE } from './connection-text';
import type { OAuthNotice } from './oauth';
import { StateBadge } from './state-badge';
import type { ConnectSubject } from './use-connect-flow';

/** The line under a subject's title. */
export function subjectLine(subject: ConnectSubject): string {
  return subject.mode === 'reconnect' && subject.connection.visibility === 'shared'
    ? SHARED_LINE
    : PRIVATE_LINE;
}

/** A reconnect subject's record state, shown under the title; a new connection has none. */
export function SubjectState({ subject }: { readonly subject: ConnectSubject }): ReactNode {
  return subject.mode === 'reconnect' ? <StateBadge connection={subject.connection} /> : null;
}

export function ConnectDialog({
  subject,
  servicesRead,
  ask,
  settled,
  onConnected,
  onNotConnected,
  onClose,
}: {
  readonly subject: ConnectSubject;
  /** The services read the dialog's ways come from; its failed re-read is the dialog's line. */
  readonly servicesRead: RefreshableRead;
  readonly ask: string | null;
  /** The outcome of the subject's sign-in that settled before the dialog opened. */
  readonly settled: OAuthNotice | null;
  readonly onConnected: (answer: FlowAnswer) => void;
  /** A sign-in that ended without a connection, whatever became of this dialog. */
  readonly onNotConnected: (notice: OAuthNotice) => void;
  readonly onClose: () => void;
}): ReactNode {
  const service = subject.connector.display_name;
  const title = subject.mode === 'reconnect' ? `Reconnect ${service}` : `Connect ${service}`;
  return (
    <Dialog
      title={title}
      refreshNoun={service}
      refreshReads={[servicesRead]}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SubjectState subject={subject} />
      <p style={{ margin: 0 }}>{subjectLine(subject)}</p>
      <ConnectBody
        subject={subject}
        ask={ask}
        settled={settled}
        onConnected={onConnected}
        onNotConnected={onNotConnected}
        onCancel={onClose}
      />
    </Dialog>
  );
}
