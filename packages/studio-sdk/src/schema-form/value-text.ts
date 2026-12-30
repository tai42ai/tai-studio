/**
 * The text a form shows for a value it does not edit: a review step's readback of an
 * entered value, and a display slot's current value.
 */

import type { servedConstants } from '@tai42/api-client';

import { jsonEqual } from '../json-equal';
import { clockOfInstant } from '../local-date-time';
import { choicesOf } from './resolve';
import type { JsonSchema } from './types';

/** The words a yes/no value reads in when its field has none of its own, true first. The type
 * is the platform's served value, so a copy that differs from it does not compile. */
export const BOOLEAN_WORDS: (typeof servedConstants)['BOOLEAN_WORDS'] = ['Yes', 'No'];

/** The word of a field that holds no value, where the field offers that as a choice. */
export const NOT_SET_WORD = 'Not set';

/** The words a readback draws for a yes/no value; an unset one reads "Yes" / "No". */
export interface ReadbackWords {
  readonly trueLabel?: string | null;
  readonly falseLabel?: string | null;
}

/** An arbitrary value as display text: primitives direct, objects/arrays as JSON. */
function toText(value: unknown): string {
  switch (typeof value) {
    case 'string':
      return value;
    case 'number':
    case 'boolean':
    case 'bigint':
      return String(value);
    default:
      return JSON.stringify(value);
  }
}

/** A yes/no value in the field's own words, else the platform's. */
function booleanText(value: boolean, words: ReadbackWords | undefined): string {
  return (value ? words?.trueLabel : words?.falseLabel) ?? BOOLEAN_WORDS[value ? 0 : 1];
}

/** An entered value as readback text: `—` when unfilled or an empty list, a value `field`
 * offers as a choice by the choice's name, a date and time on the browser's clock, a list's
 * entries joined by `, `, a yes/no value in the field's own words, anything else as {@link toText} draws it. */
export function formatReadbackValue(
  value: unknown,
  words: ReadbackWords | undefined,
  field: JsonSchema = {},
): string {
  if (value === undefined || value === null || value === '') return '—';
  const choices = choicesOf(field) ?? choicesOf(field.items ?? {}) ?? [];
  const textOf = (one: unknown): string =>
    choices.find((choice) => jsonEqual(choice.value, one))?.label ??
    (typeof one === 'boolean' ? booleanText(one, words) : toText(one));
  if (field.format === 'date-time' && typeof value === 'string') {
    return clockOfInstant(value).replace('T', ' ') || value;
  }
  if (!Array.isArray(value)) return textOf(value);
  return value.length === 0 ? '—' : value.map(textOf).join(', ');
}

/** A display slot's current value as text (a computed total is a number); absent or
 * `null` (the slot unfilled) → `undefined`. */
export function slotValueText(
  value: string | number | boolean | null | undefined,
): string | undefined {
  if (value === undefined || value === null) return undefined;
  return String(value);
}
