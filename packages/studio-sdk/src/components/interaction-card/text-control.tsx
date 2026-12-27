import type { CSSProperties, ReactNode } from 'react';
import { useId, useState } from 'react';

import { Field } from '../field';
import { Textarea } from '../inputs';
import { AnswerButton } from './answer-button';
import { answerStackStyle, contextHeadingStyle, formContextStyle } from './renderer-styles';

const repliesStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 'var(--tai-space-2)',
};

/**
 * A person's reply typed in plain words, handed up as typed, or one of the suggested replies,
 * handed up by its press. A question takes one answer, so Submit stays disabled until the text
 * has non-whitespace content.
 */
export function TextControl({
  placeholder,
  submitLabel,
  suggestedReplies = [],
  error,
  pending,
  onSubmit,
}: {
  readonly placeholder?: string;
  readonly submitLabel: string;
  readonly suggestedReplies?: readonly string[];
  /** The refusal of the last send, shown under the control. */
  readonly error?: string;
  /** The text is being sent. */
  readonly pending: boolean;
  readonly onSubmit: (text: string) => void;
}): ReactNode {
  const [value, setValue] = useState('');
  // The place of the suggested reply last sent, `null` for the typed text: while it is in
  // flight, its button says so and the others hold.
  const [sentReply, setSentReply] = useState<number | null>(null);
  const send = (text: string, reply: number | null): void => {
    setSentReply(reply);
    onSubmit(text);
  };
  return (
    <div style={answerStackStyle}>
      <Field label="Your answer" error={error}>
        <Textarea
          value={value}
          placeholder={placeholder}
          disabled={pending}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
      </Field>
      {suggestedReplies.length > 0 ? (
        <SuggestedReplies
          replies={suggestedReplies}
          pending={pending}
          sent={sentReply}
          onPress={send}
        />
      ) : null}
      <div>
        <AnswerButton
          disabled={pending || value.trim() === ''}
          pending={pending && sentReply === null}
          onPress={() => {
            send(value, null);
          }}
        >
          {submitLabel}
        </AnswerButton>
      </div>
    </div>
  );
}

/** The replies offered beside the text box, each a button that sends its own text. */
function SuggestedReplies({
  replies,
  pending,
  sent,
  onPress,
}: {
  readonly replies: readonly string[];
  readonly pending: boolean;
  /** The place of the reply last sent. */
  readonly sent: number | null;
  readonly onPress: (text: string, reply: number) => void;
}): ReactNode {
  const headingId = useId();
  return (
    <div role="group" aria-labelledby={headingId} style={formContextStyle}>
      <p id={headingId} style={contextHeadingStyle}>
        Suggested replies
      </p>
      <div style={repliesStyle}>
        {replies.map((reply, index) => (
          <AnswerButton
            key={index}
            variant="secondary"
            disabled={pending}
            pending={pending && sent === index}
            onPress={() => {
              onPress(reply, index);
            }}
          >
            {reply}
          </AnswerButton>
        ))}
      </div>
    </div>
  );
}
