/**
 * A field's newest value: the prop, unless the field emitted since the last render.
 * A change folds into it, so two changes before one render both land. Rows the field
 * derives from the value (ids, entries) survive its own emissions, which the parent
 * echoes back identity-equal, and are rebuilt from a value another owner set.
 */
import { useRef, useState } from 'react';

export interface NewestValue {
  /** True in a render whose prop is not what this field last emitted. */
  readonly foreign: boolean;
  readonly read: () => unknown;
  readonly emit: (next: unknown) => void;
}

export function useNewestValue(value: unknown, onChange: (value: unknown) => void): NewestValue {
  const newest = useRef({ value, onChange });
  newest.current.onChange = onChange;
  const foreign = value !== newest.current.value;
  if (foreign) newest.current.value = value;
  return {
    foreign,
    read: () => newest.current.value,
    emit: (next) => {
      newest.current.value = next;
      newest.current.onChange(next);
    },
  };
}

export interface NewestRows<Rows> {
  readonly rows: Rows;
  readonly read: () => { readonly value: unknown; readonly rows: Rows };
  readonly commit: (rows: Rows, next: unknown) => void;
}

export function useNewestRows<Rows>(
  value: unknown,
  onChange: (value: unknown) => void,
  rowsOf: (value: unknown) => Rows,
): NewestRows<Rows> {
  const newest = useNewestValue(value, onChange);
  const [rows, setRows] = useState<Rows>(() => rowsOf(value));
  const rowsRef = useRef(rows);
  let shown = rows;
  if (newest.foreign) {
    shown = rowsOf(value);
    rowsRef.current = shown;
    setRows(shown);
  }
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
