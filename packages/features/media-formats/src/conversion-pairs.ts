/** The pairs of formats: how a pair reads, its default in a list, and the default that counts. */
import type { ConversionLine, MediaConversion, MediaFormat } from '@tai42/api-client';

import { formatLabel } from './formats';

/** The list for everyone, or the reader's own. */
export type ConversionList = 'everyone' | 'own';

/** A pair as a person reads it: `PDF to Text`. */
export function pairLabel(formats: readonly MediaFormat[], pair: ConversionLine): string {
  return `${formatLabel(formats, pair.from_format)} to ${formatLabel(formats, pair.to_format)}`;
}

export function samePair(a: ConversionLine, b: ConversionLine): boolean {
  return a.from_format === b.from_format && a.to_format === b.to_format;
}

/** The conversions of one list; those that name no owner are the ones for everyone. */
export function conversionsOf(
  conversions: readonly MediaConversion[],
  list: ConversionList,
): MediaConversion[] {
  return conversions.filter(({ owner }) => (owner === null) === (list === 'everyone'));
}

/** The default of `pair` in one list. */
export function defaultIn(
  conversions: readonly MediaConversion[],
  list: ConversionList,
  pair: ConversionLine,
): MediaConversion | undefined {
  return conversionsOf(conversions, list).find((row) => row.is_default && samePair(row, pair));
}

/**
 * The default of `pair` that counts on the reader's own places: the one of their own list, also
 * where its tool is not loaded, else the one for everyone.
 */
export function countingDefault(
  conversions: readonly MediaConversion[],
  pair: ConversionLine,
): MediaConversion | undefined {
  return defaultIn(conversions, 'own', pair) ?? defaultIn(conversions, 'everyone', pair);
}

/** The pairs a place's line may take, each once: those whose default that counts is loaded. */
export function offeredPairs(conversions: readonly MediaConversion[]): ConversionLine[] {
  return conversions
    .filter((row) => row.loaded && countingDefault(conversions, row) === row)
    .map(({ from_format, to_format }) => ({ from_format, to_format }));
}
