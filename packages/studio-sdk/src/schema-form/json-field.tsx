/**
 * The free-form JSON field: the honest editor for a schema node the form has no
 * STRUCTURED control for — a property-less object, a bare `additionalProperties`-
 * open object, an items-less array, an empty/multi-type/`allOf` shape. Rather than
 * dead-end on an "Unsupported" badge (a value the user can see but not set), it
 * offers a mono textarea seeded with the current value pretty-printed and commits
 * the PARSED value through the same `onChange` a structured field uses.
 *
 * Validation is LOUD and local: the buffer must parse as JSON, and — when the
 * schema commits to a container (`jsonType` `'object'`/`'array'`) — the parsed
 * value must be that container; a number in it that cannot be held exactly is
 * refused by name. An invalid buffer shows an inline error and does
 * NOT commit, so a half-typed edit never writes a broken value through; the last
 * committed value stands until the buffer is valid again, and the form is held not
 * ready meanwhile, so that older value is not sent in place of the text shown.
 *
 * The buffer is LOCAL state (an invalid buffer has no committed value to derive
 * from), resynced only when a value this field did not emit arrives from the
 * parent, so a parent echoing our own commit back does not clobber what is being
 * typed.
 */
import type { ReactNode } from 'react';
import { useContext, useState } from 'react';

import { Field } from '../components/field';
import { Textarea } from '../components/inputs';
import { errorMessage } from '../errors';
import { inexactNumbers } from '../exact-json';
import { isRecord } from '../guards';
import { FormErrorWordsContext } from './context';
import { errorSentence, type FormError } from './error-words';
import { useFormReadyHold } from './form-readiness';
import { useNewestValue } from './newest-value';

/** The JSON container a `json` field commits to (see `classify`). */
type JsonType = 'object' | 'array' | 'any';

/** The current value as textarea text: pretty-printed JSON, or empty for absent. */
function serialize(value: unknown): string {
  return value === undefined ? '' : JSON.stringify(value, null, 2);
}

/**
 * The container constraint on a PARSED buffer, or `undefined` when it satisfies the
 * schema. `null` (the JSON literal) is rejected only when the schema is not
 * nullable — matching `validateAgainstSchema`, so the inline check and the
 * pre-submit check agree.
 */
function containerError(
  value: unknown,
  jsonType: JsonType,
  nullable: boolean,
): FormError | undefined {
  if (value === null) {
    return nullable ? undefined : { kind: 'json_type', values: { expected: 'not_null' } };
  }
  if (jsonType === 'object' && !isRecord(value)) {
    return { kind: 'json_type', values: { expected: jsonType } };
  }
  if (jsonType === 'array' && !Array.isArray(value)) {
    return { kind: 'json_type', values: { expected: jsonType } };
  }
  return undefined;
}

/** The first number of a valid JSON text that cannot be held exactly, or `undefined`. */
function numberError(text: string): FormError | undefined {
  const [number] = inexactNumbers(text);
  return number === undefined ? undefined : { kind: 'json_number', values: { number } };
}

/** The muted hint's leading noun, so the user knows what a valid buffer must be. */
function hintNoun(jsonType: JsonType): string {
  if (jsonType === 'object') return 'JSON object';
  if (jsonType === 'array') return 'JSON array';
  return 'JSON';
}

export function JsonField({
  heading,
  description,
  error,
  jsonType,
  nullable,
  value,
  onChange,
}: {
  heading: string;
  description: string | undefined;
  error: string | undefined;
  jsonType: JsonType;
  nullable: boolean;
  value: unknown;
  onChange: (value: unknown) => void;
}): ReactNode {
  const errorWords = useContext(FormErrorWordsContext);
  const newest = useNewestValue(value, onChange);
  const [buffer, setBuffer] = useState<string>(() => serialize(value));
  const [parseError, setParseError] = useState<FormError | null>(null);
  if (newest.foreign) {
    setBuffer(serialize(value));
    setParseError(null);
  }
  useFormReadyHold(parseError === null);

  const handleChange = (text: string): void => {
    setBuffer(text);
    // An empty buffer drops the value (emits `undefined`) — the same "absent
    // optional" affordance a cleared text field gives; a required field's
    // absence is then flagged by the pre-submit validator, not invented here.
    if (text.trim() === '') {
      setParseError(null);
      newest.emit(undefined);
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (thrown) {
      // Invalid JSON: surface it, and DO NOT commit — the last valid value stands.
      setParseError({ kind: 'json_syntax', values: { reason: errorMessage(thrown) } });
      return;
    }
    const refused = containerError(parsed, jsonType, nullable) ?? numberError(text);
    if (refused !== undefined) {
      setParseError(refused);
      return;
    }
    setParseError(null);
    newest.emit(parsed);
  };

  return (
    <Field
      label={heading}
      description={description}
      error={parseError === null ? error : errorSentence(errorWords, parseError)}
    >
      <Textarea
        value={buffer}
        onChange={(event) => {
          handleChange(event.target.value);
        }}
        rows={6}
        aria-label={`${heading} JSON`}
        className="tai-textarea-mono"
        spellCheck={false}
      />
      {/* A muted hint, never an error: the field is USABLE, it just has no
          structured schema to build a richer control from. */}
      <p className="tai-field-hint" style={{ margin: 0 }}>
        {`free-form ${hintNoun(jsonType)} — this field has no structured schema`}
      </p>
    </Field>
  );
}
