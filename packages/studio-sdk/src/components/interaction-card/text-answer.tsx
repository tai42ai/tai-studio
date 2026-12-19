import type { ReactNode } from 'react';

import type { AnswerRendererProps } from './answer-renderer-props';
import { nonBlankString, wordingOf } from './caller-words';
import { TextControl } from './text-control';

export function TextAnswer({ interaction, onSubmit, pending }: AnswerRendererProps): ReactNode {
  // The reply input shows the caller's `wording.answer.reply_hint` as its placeholder;
  // absent, the control shows none (the "Your answer" label stands). The submit button
  // carries the caller's `wording.answer.submit`, else "Submit".
  const answer = wordingOf(interaction)?.answer;
  return (
    <TextControl
      placeholder={nonBlankString(answer?.reply_hint)}
      submitLabel={nonBlankString(answer?.submit) ?? 'Submit'}
      pending={pending}
      onSubmit={onSubmit}
    />
  );
}
