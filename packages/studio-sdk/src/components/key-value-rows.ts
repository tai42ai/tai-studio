/**
 * The rows of an add/remove key/value editor: the row shape, the round-trip between a stored
 * object and its rows, and why a row is left out of it. Pure — no React.
 */
import { parseExactJson } from '../exact-json';

/** One name and its value, as the two texts a person edits. */
export interface KeyValueRow {
  readonly key: string;
  readonly value: string;
  /** The stored name this row was seeded from; `undefined` for a row the author added. */
  readonly originalKey?: string;
}

/** What a typed value is read as, and how one is kept as text, for the editor of the rows to say. */
export const KEY_VALUE_HINT =
  'A value such as 8, true or [1, 2] is read as that; quotes keep it as text: "8". ' +
  String.raw`Inside the quotes, write \" for a quote, \\ for a backslash and \n for a line break.`;

/**
 * The name the row goes by in the object: a stored name nobody edited as it is stored, a typed
 * one trimmed, and `undefined` for a typed one that is blank.
 */
function rowName(row: KeyValueRow): string | undefined {
  if (row.key === row.originalKey) return row.key;
  const typed = row.key.trim();
  return typed === '' ? undefined : typed;
}

/**
 * Parse a cell as JSON when it can be (numbers/bools/objects), else keep the string. A number
 * that would be rounded is kept as the text of its digits, inside an object or a list too.
 */
function parseCellValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return '';
  try {
    return parseExactJson(trimmed);
  } catch {
    return raw;
  }
}

/**
 * The cell text that {@link parseCellValue} reads back as `stored`: text stands as it is, and in
 * JSON quotes where it would be read as another value or holds a line break, which a one-line
 * input drops.
 */
function cellText(stored: unknown): string {
  return typeof stored === 'string' && parseCellValue(stored) === stored && !/[\r\n]/.test(stored)
    ? stored
    : JSON.stringify(stored);
}

/**
 * Collapse the rows into an object: a typed key is trimmed and dropped when blank, a stored one
 * nobody edited stays as stored, and the last of a repeated key stands.
 * {@link keyValueRowOmission} says on its row why one is left out.
 */
export function keyValueRowsToObject(rows: readonly KeyValueRow[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const row of rows) {
    const key = rowName(row);
    if (key === undefined) continue;
    out[key] = parseCellValue(row.value);
  }
  return out;
}

/** Why a row is left out of the object. */
export interface KeyValueRowFault {
  /** The row's place, from 1. */
  readonly position: number;
  /** The name a later row has too; `undefined` where this row has no name. */
  readonly repeated: string | undefined;
}

/**
 * Why the row at `index` is left out of the object, or `undefined` for a row that is in it and
 * for a blank one, which holds nothing to lose.
 */
export function keyValueRowFault(
  rows: readonly KeyValueRow[],
  index: number,
): KeyValueRowFault | undefined {
  const row = rows[index];
  if (row === undefined) return undefined;
  const key = rowName(row);
  const left =
    key === undefined
      ? row.value.trim() !== ''
      : rows.slice(index + 1).some((later) => rowName(later) === key);
  return left ? { position: index + 1, repeated: key } : undefined;
}

/** The sentence for a row's `fault`, naming the row by `noun` (what one row holds) and its place. */
export function keyValueRowFaultSentence(
  { position, repeated }: KeyValueRowFault,
  noun: string,
): string {
  const named = `${noun} ${String(position)}`;
  return repeated === undefined
    ? `${named} has no name, so it is not used. Name it or remove it.`
    : `${named} is not used: a later one is also named "${repeated}". Rename or remove it.`;
}

/** The sentence saying why the row at `index` is left out, or `undefined` where it is not. */
export function keyValueRowOmission(
  rows: readonly KeyValueRow[],
  index: number,
  noun: string,
): string | undefined {
  const fault = keyValueRowFault(rows, index);
  return fault === undefined ? undefined : keyValueRowFaultSentence(fault, noun);
}

/** Seed rows from a stored object, each value as the text that is read back as that value. */
export function objectToKeyValueRows(stored: Record<string, unknown> | undefined): KeyValueRow[] {
  if (stored === undefined) return [];
  return Object.entries(stored).map(([key, raw]) => ({
    key,
    value: cellText(raw),
    originalKey: key,
  }));
}
