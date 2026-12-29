/**
 * What a finished connect says on the view it ends on: one line that goes by itself, or, where
 * the session's question waits on the person's word, a notice kept until they give it, whose
 * answer takes its place.
 */
import { AlertTriangleIcon, Button, useApi, WriteFailure } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import {
  type AskToConfirm,
  connectionMadeOf,
  type FlowAnswer,
  outcomeLine,
} from './connect-outcome';
import type { ConnectionWords } from './connection-words';
import { PassingNotice } from './notice';
import { refreshConnection } from './refresh-connection';

/** The kept notice of `answer`, whose Confirm sends the person's word on `askConfirm`. */
function ConfirmNotice({
  answer,
  askConfirm,
  words,
  onConfirmed,
  onDismiss,
}: {
  readonly answer: FlowAnswer;
  readonly askConfirm: AskToConfirm;
  readonly words: ConnectionWords;
  readonly onConfirmed: (answer: FlowAnswer) => void;
  readonly onDismiss: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const confirm = useMutation({
    mutationFn: () => api.confirmConnectionAsk(answer.connectionId, askConfirm.ask),
    onSuccess: (view) => {
      refreshConnection(queryClient, answer.connectionId);
      onConfirmed(connectionMadeOf(view));
    },
  });
  return (
    <div role="alert" className="tai-warn-state tai-stack tai-stack-2">
      <p className="tai-status tai-status-warn" style={{ margin: 0 }}>
        <AlertTriangleIcon />
        {outcomeLine(answer, words)}
      </p>
      <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
        <Button
          variant="primary"
          pending={confirm.isPending}
          pendingLabel="Confirming"
          onClick={() => {
            confirm.mutate();
          }}
        >
          Confirm
        </Button>
        <Button onClick={onDismiss} aria-label="Dismiss notice">
          Dismiss
        </Button>
      </div>
      {confirm.error !== null ? <WriteFailure error={confirm.error} scope="confirm" /> : null}
    </div>
  );
}

export function ConnectedNotice({
  answer,
  words,
  onDismiss,
}: {
  readonly answer: FlowAnswer;
  /** The words of the connection's connector. */
  readonly words: ConnectionWords;
  readonly onDismiss: () => void;
}): ReactNode {
  const [confirmed, setConfirmed] = useState<{
    readonly of: FlowAnswer;
    readonly answer: FlowAnswer;
  } | null>(null);
  const shown = confirmed?.of === answer ? confirmed.answer : answer;
  return shown.askConfirm === null ? (
    <PassingNotice of={shown} message={outcomeLine(shown, words)} onDismiss={onDismiss} />
  ) : (
    <ConfirmNotice
      answer={shown}
      askConfirm={shown.askConfirm}
      words={words}
      onConfirmed={(next) => {
        setConfirmed({ of: answer, answer: next });
      }}
      onDismiss={onDismiss}
    />
  );
}
