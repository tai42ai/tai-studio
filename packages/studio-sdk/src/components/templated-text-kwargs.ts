/**
 * The value model behind `TemplatedTextField`: its source mode and the normalized
 * `TemplatedText` value it emits, with its render kwargs. Pure — no React.
 */
import type { TemplatedText } from '@tai42/api-client';

import { type KeyValueRow, keyValueRowsToObject } from './key-value-rows';

/** Whether the value's source is inline authored text or a stored template id. */
export type Mode = 'inline' | 'stored';

/**
 * Whether every named parameter is left out for want of a source: an unset field (a `null`
 * value) holds no parameters either.
 */
export function parametersLackSource(
  value: TemplatedText | null,
  rows: readonly KeyValueRow[],
): boolean {
  return value === null && Object.keys(keyValueRowsToObject(rows)).length > 0;
}

/** The initial mode: stored when the seed carries an `id`, inline otherwise. */
export function initialMode(value: TemplatedText | null): Mode {
  return value?.id !== undefined ? 'stored' : 'inline';
}

/**
 * The normalized value for a given source/mode and kwargs. The two sources are
 * mutually exclusive by construction (`content` XOR `id`); an empty source emits
 * `null`, its kwargs left out ({@link parametersLackSource} says so), unless `required`,
 * in which case an empty source is emitted so the schema guard refuses the save.
 */
export function templatedValueFrom(
  mode: Mode,
  inline: string,
  stored: string,
  rows: readonly KeyValueRow[],
  required: boolean,
): TemplatedText | null {
  const kwargs = keyValueRowsToObject(rows);
  const kw = Object.keys(kwargs).length > 0 ? { kwargs } : {};
  if (mode === 'stored') {
    const id = stored.trim();
    if (id === '') return required ? { id: '', ...kw } : null;
    return { id, ...kw };
  }
  if (inline.trim() === '') return required ? { content: '', ...kw } : null;
  return { content: inline, ...kw };
}
