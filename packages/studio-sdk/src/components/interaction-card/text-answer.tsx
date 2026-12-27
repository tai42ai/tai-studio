import type { ReactNode } from 'react';

import { isTextList } from '../../guards';
import type { AnswerRendererProps } from './answer-renderer-props';
import { nonBlankString, wordingOf } from './caller-words';
import { MalformedPayload } from './malformed-payload';
import { TextControl } from './text-control';

/** The question's suggested replies: none without a list, `null` for one that is not all text. */
function suggestedReplies(options: unknown): readonly string[] | null {
  if (options === undefined || options === null) return [];
  return isTextList(options) ? options : null;
}

export function TextAnswer({ interaction, onSubmit, pending }: AnswerRendererProps): ReactNode {
  // The reply input shows the caller's `wording.answer.reply_hint` as its placeholder;
  // absent, the control shows none (the "Your answer" label stands). The submit button
  // carries the caller's `wording.answer.submit`, else "Submit".
  const answer = wordingOf(interaction)?.answer;
  const replies = suggestedReplies(interaction.format_payload.options);
  return (
    <>
      {replies === null ? (
        <MalformedPayload message="This question's suggested replies are malformed and are not shown." />
      ) : null}
      <TextControl
        placeholder={nonBlankString(answer?.reply_hint)}
        submitLabel={nonBlankString(answer?.submit) ?? 'Submit'}
        suggestedReplies={replies ?? []}
        pending={pending}
        onSubmit={onSubmit}
      />
    </>
  );
}
