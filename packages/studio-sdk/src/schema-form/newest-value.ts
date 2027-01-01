/**
 * A field's newest value: the prop, unless the field emitted since the last render.
 * A change folds into it, so two changes before one render both land. Rows the field
 * derives from the value (ids, entries) survive its own emissions, which the parent
 * hands back equal, and a value another owner set is matched against the rows held.
 */
import { useInsertionEffect, useRef, useState } from 'react';

import { useLatest } from '../hooks/useLatest';
import { jsonEqual } from '../json-equal';

export interface NewestValue {
  /**
   * True where the prop does not equal the newest value: another owner set it. React renders
   * the field again at once, no longer foreign, so what follows from it is a state set here.
   */
  readonly foreign: boolean;
  readonly read: () => unknown;
  readonly emit: (next: unknown) => void;
}

export function useNewestValue(value: unknown, onChange: (value: unknown) => void): NewestValue {
  // The value the field holds itself to: the last one it was given or emitted.
  const [held, setHeld] = useState({ value });
  const foreign = !jsonEqual(value, held.value);
  if (foreign) setHeld({ value });
  const newest = useRef(value);
  useInsertionEffect(() => {
    newest.current = value;
  });
  const latestOnChange = useLatest(onChange);
  return {
    foreign,
    read: () => newest.current,
    emit: (next) => {
      newest.current = next;
      setHeld({ value: next });
      latestOnChange.current(next);
    },
  };
}

export interface NewestRows<Rows> {
  readonly rows: Rows;
  readonly read: () => { readonly value: unknown; readonly rows: Rows };
  readonly commit: (rows: Rows, next: unknown) => void;
}

/** `rowsOf` derives the rows of a value; `held` is the current rows, `undefined` at mount. */
export function useNewestRows<Rows>(
  value: unknown,
  onChange: (value: unknown) => void,
  rowsOf: (value: unknown, held: Rows | undefined) => Rows,
): NewestRows<Rows> {
  const newest = useNewestValue(value, onChange);
  const [rows, setRows] = useState<Rows>(() => rowsOf(value, undefined));
  const shown = newest.foreign ? rowsOf(value, rows) : rows;
  if (newest.foreign) setRows(shown);
  const rowsRef = useRef(shown);
  useInsertionEffect(() => {
    rowsRef.current = shown;
  });
  return {
    rows: shown,
    read: () => ({ value: newest.read(), rows: rowsRef.current }),
    commit: (nextRows, next) => {
      rowsRef.current = nextRows;
      setRows(nextRows);
      newest.emit(next);
    },
  };
}
