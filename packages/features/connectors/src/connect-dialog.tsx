/**
 * The connect and reconnect dialog, in its connector's words: "Connect <service>" for a
 * new connection, or "Reconnect <service>" over one record, with the record's state badge and its text
 * under the title. The line under the title says whose the connection is: the caller's own, or,
 * over a shared record, everyone's.
 */
import { Dialog, type RefreshableRead } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ConnectBody } from './connect-body';
import type { FlowAnswer } from './connect-outcome';
import { privateLine, sharedLine } from './connection-text';
import type { ConnectionWords } from './connection-words';
import type { OAuthNotice } from './oauth';
import { StateBadge } from './state-badge';
import type { ConnectRefusal, ConnectSubject } from './use-connect-flow';

/** The line under a subject's title. */
export function subjectLine(subject: ConnectSubject): string {
  const { noun } = subject.connector;
  return subject.mode === 'reconnect' && subject.connection.visibility === 'shared'
    ? sharedLine(noun)
    : privateLine(noun);
}

/** A reconnect subject's record state, shown under the title; a new connection has none. */
export function SubjectState({
  subject,
  words,
}: {
  readonly subject: ConnectSubject;
  readonly words: ConnectionWords;
}): ReactNode {
  return subject.mode === 'reconnect' ? (
    <StateBadge connection={subject.connection} words={words} />
  ) : null;
}

export function ConnectDialog({
  subject,
  words,
  connectLine,
  servicesRead,
  ask,
  settled,
  onConnected,
  onConnectFailed,
  onNotConnected,
  onClose,
}: {
  readonly subject: ConnectSubject;
  /** The words of the subject's connector. */
  readonly words: ConnectionWords;
  /** What the connector's own declaration says to a person connecting it; `null` for none. */
  readonly connectLine: string | null;
  /** The services read the dialog's ways come from; its failed re-read is the dialog's line. */
  readonly servicesRead: RefreshableRead;
  readonly ask: string | null;
  /** The outcome of the subject's sign-in that settled before the dialog opened. */
  readonly settled: OAuthNotice | null;
  readonly onConnected: (answer: FlowAnswer) => void;
  /** The server refused the connect or the reconnect, whatever became of this dialog. */
  readonly onConnectFailed: (refusal: ConnectRefusal) => void;
  /** A sign-in that ended without a connection, whatever became of this dialog. */
  readonly onNotConnected: (notice: OAuthNotice) => void;
  readonly onClose: () => void;
}): ReactNode {
  const service = subject.connector.display_name;
  return (
    <Dialog
      title={words[subject.mode].title(service)}
      refreshNoun={service}
      refreshReads={[servicesRead]}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SubjectState subject={subject} words={words} />
      <p style={{ margin: 0 }}>{subjectLine(subject)}</p>
      <ConnectBody
        subject={subject}
        words={words}
        connectLine={connectLine}
        ask={ask}
        settled={settled}
        ends={{ onConnected, onConnectFailed, onNotConnected }}
        onCancel={onClose}
      />
    </Dialog>
  );
}
