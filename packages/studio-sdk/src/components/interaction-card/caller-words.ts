/** The caller's own words for a question: its `wording` as the answer controls read it. */
import type { FormWording, Interaction, Wording } from '@tai42/api-client';

import type { FieldWords } from '../../schema-form/types';

/** A non-blank string of the caller's words, else `undefined` (shows the default). */
export function nonBlankString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : value;
}

/**
 * The caller's one `wording` catalogue, or `undefined` when absent or malformed: the control
 * falls back to the default words (the labels are chrome, never an answer), and the card shows
 * the notice of a malformed one.
 */
export function wordingOf({ wording }: Interaction): Wording | undefined {
  return wording === null || wording.malformed ? undefined : wording.value;
}

/** The camel-cased word each `wording.form.fields` entry member maps to. */
const FIELD_WORD_MEMBERS = [
  ['choice_label', 'choiceLabel'],
  ['invalid', 'invalid'],
  ['required', 'required'],
  ['add_item', 'addItem'],
  ['remove_item', 'removeItem'],
  ['item_label', 'itemLabel'],
  ['no_items', 'noItems'],
  ['true_label', 'trueLabel'],
  ['false_label', 'falseLabel'],
] as const;

/**
 * The per-field words of `wording.form.fields`, keyed by property name, as the `FieldWords` a
 * form draws. Only non-blank words are carried, and only a field with at least one is listed;
 * `undefined` when none apply, so the form draws its own default words. `length_hint` has no
 * control here and is not carried.
 */
export function formFieldWording(
  fields: FormWording['fields'],
): Readonly<Record<string, FieldWords>> | undefined {
  if (fields == null) return undefined;
  const entries = Object.entries(fields).flatMap(([name, entry]) => {
    const words = Object.fromEntries(
      FIELD_WORD_MEMBERS.flatMap(([member, word]) => {
        const text = nonBlankString(entry[member]);
        return text === undefined ? [] : [[word, text] as const];
      }),
    ) as FieldWords;
    return Object.keys(words).length > 0 ? [[name, words] as const] : [];
  });
  // Built from entries so every field name, `__proto__` included, lands as an own key.
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}
