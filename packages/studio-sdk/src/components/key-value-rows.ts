/**
 * The rows of an add/remove key/value editor: the row shape, the round-trip between a stored
 * object and its rows, and why a row is left out of it. Pure — no React.
 */

/** One name and its value, as the two texts a person edits. */
export interface KeyValueRow {
  readonly key: string;
  readonly value: string;
  /**
   * The stored value this row was seeded from, kept so an UNTOUCHED row re-emits it
   * BYTE-FOR-BYTE: the row form cannot tell a stored string `"7"` from the number `7`,
   * so re-parsing an untouched row would silently coerce the stored type. `undefined`
   * for a row the author added.
   */
  readonly original?: unknown;
}

/** The row's canonical string form, matched against `value` to detect an untouched row. */
function stringifyRowValue(raw: unknown): string {
  return typeof raw === 'string' ? raw : JSON.stringify(raw);
}

/** Parse a cell as JSON when it can be (numbers/bools/objects), else keep the string. */
function parseCellValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return '';
  try {
    return JSON.parse(trimmed);
  } catch {
    return raw;
  }
}

/**
 * Collapse the rows into an object, the last of a repeated key standing and a blank key
 * dropped; {@link keyValueRowOmission} says so on the row.
 */
export function keyValueRowsToObject(rows: readonly KeyValueRow[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const row of rows) {
    const key = row.key.trim();
    if (key.length === 0) continue;
    // An untouched seeded row re-emits its stored value verbatim (no JSON-type coerce);
    // an edited or added row is parsed from the cell text.
    out[key] =
      row.original !== undefined && stringifyRowValue(row.original) === row.value
        ? row.original
        : parseCellValue(row.value);
  }
  return out;
}

/**
 * Why the row at `index` is left out of the object, naming it by `noun` (what one row holds) and
 * its place, or `undefined` for a row that is in it and for a blank one, which holds nothing to
 * lose.
 */
export function keyValueRowOmission(
  rows: readonly KeyValueRow[],
  index: number,
  noun: string,
): string | undefined {
  const row = rows[index];
  if (row === undefined) return undefined;
  const key = row.key.trim();
  const named = `${noun} ${String(index + 1)}`;
  if (key === '') {
    return row.value.trim() === ''
      ? undefined
      : `${named} has no name, so it is not used. Name it or remove it.`;
  }
  return rows.slice(index + 1).some((later) => later.key.trim() === key)
    ? `${named} is not used: a later one is also named "${key}". Rename or remove it.`
    : undefined;
}

/** Seed rows from a stored object (stringifying non-string values). */
export function objectToKeyValueRows(stored: Record<string, unknown> | undefined): KeyValueRow[] {
  if (stored === undefined) return [];
  return Object.entries(stored).map(([key, raw]) => ({
    key,
    value: stringifyRowValue(raw),
    original: raw,
  }));
}
