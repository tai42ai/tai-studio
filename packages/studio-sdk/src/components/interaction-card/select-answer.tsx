import type { ReactNode } from 'react';
import { useState } from 'react';

import { Field } from '../field';
import { RadioGroup } from '../radio-group';
import { Select } from '../select';
import { AnswerButton } from './answer-button';
import type { AnswerRendererProps } from './answer-renderer-props';
import { nonBlankString, wordingOf } from './caller-words';
import { MalformedPayload } from './malformed-payload';
import { answerStackStyle } from './renderer-styles';

/** At most this many `select` options render as radios; more fall back to a Select. */
const RADIO_MAX_OPTIONS = 3;

/** `value` as a `string[]`, or `null` when it is not an array of only strings. */
function asStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const strings = value.filter((item): item is string => typeof item === 'string');
  return strings.length === value.length ? strings : null;
}

export function SelectAnswer({ interaction, onSubmit, pending }: AnswerRendererProps): ReactNode {
  // `''` = nothing chosen yet; the control stays CONTROLLED from first render.
  const [choice, setChoice] = useState('');
  const options = asStringArray(interaction.format_payload.options);
  if (options === null) {
    return (
      <MalformedPayload message="This select question is malformed: its options must be a list of text choices." />
    );
  }

  // The choice prompt: the caller's `wording.choice.label`, else the generic word. One
  // text labels the field; the Select's placeholder echoes it with the trailing ellipsis.
  // The submit button carries the caller's `wording.answer.submit`, else "Submit".
  const wording = wordingOf(interaction);
  const choiceLabel = nonBlankString(wording?.choice?.label);
  const submitLabel = nonBlankString(wording?.answer?.submit);
  const fieldLabel = choiceLabel ?? 'Choose an option';
  const placeholder = choiceLabel === undefined ? 'Choose an option…' : `${choiceLabel}…`;

  const items = options.map((option) => ({ value: option, label: option }));
  const control =
    options.length <= RADIO_MAX_OPTIONS ? (
      <RadioGroup options={items} value={choice} onValueChange={setChoice} disabled={pending} />
    ) : (
      <Select
        options={items}
        value={choice}
        onValueChange={setChoice}
        disabled={pending}
        placeholder={placeholder}
      />
    );

  return (
    <div style={answerStackStyle}>
      {/* A RadioGroup is a group, so the Field label carries no `for`; a Select
          renders a labelable trigger, so there it still does. */}
      <Field label={fieldLabel} group={options.length <= RADIO_MAX_OPTIONS}>
        {control}
      </Field>
      <div>
        <AnswerButton
          disabled={choice === ''}
          pending={pending}
          onPress={() => {
            onSubmit(choice);
          }}
        >
          {submitLabel ?? 'Submit'}
        </AnswerButton>
      </div>
    </div>
  );
}
