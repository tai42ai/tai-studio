import type { ReactNode } from 'react';
import { useState } from 'react';

import { AnswerButton } from './answer-button';
import type { AnswerRendererProps } from './answer-renderer-props';
import { nonBlankString, wordingOf } from './caller-words';
import { buttonRowStyle } from './renderer-styles';

export function ConfirmAnswer({ interaction, onSubmit, pending }: AnswerRendererProps): ReactNode {
  // The answer last sent: while it is in flight, its button says so and the other holds.
  const [sent, setSent] = useState<boolean | null>(null);
  const send = (value: boolean): void => {
    setSent(value);
    onSubmit(value);
  };
  // The affirmative control carries the caller's `wording.answer.confirm`, else "Yes"; the
  // negative carries `wording.answer.decline`, else "No".
  const answer = wordingOf(interaction)?.answer;
  const confirmLabel = nonBlankString(answer?.confirm);
  const declineLabel = nonBlankString(answer?.decline);
  return (
    <div style={buttonRowStyle}>
      <AnswerButton
        disabled={pending}
        pending={pending && sent === true}
        onPress={() => {
          send(true);
        }}
      >
        {confirmLabel ?? 'Yes'}
      </AnswerButton>
      <AnswerButton
        variant="secondary"
        disabled={pending}
        pending={pending && sent === false}
        onPress={() => {
          send(false);
        }}
      >
        {declineLabel ?? 'No'}
      </AnswerButton>
    </div>
  );
}
