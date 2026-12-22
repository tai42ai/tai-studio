/**
 * The rows of a controlled list whose items hold field state of their own. Each row has an id
 * that stays with it, so its fields stay with it when an earlier row leaves, and each change is
 * made from the one before it, so rows that change before the list renders again all land. A
 * list another owner set keeps the ids by position.
 */
import { useRef } from 'react';

import { type FocusAfterRemove, useFocusAfterRemove } from '../hooks/useFocusAfterRemove';
import { useNewestRows } from './newest-value';

export interface ListRow<T> {
  readonly id: number;
  readonly item: T;
}

export interface ListRows<T> {
  readonly rows: readonly ListRow<T>[];
  readonly add: (item: T) => void;
  readonly set: (id: number, item: T) => void;
  readonly remove: (id: number) => void;
  /** The refs of the add button and of each row's remove button. */
  readonly addRef: FocusAfterRemove['addRef'];
  readonly removeRef: FocusAfterRemove['removeRef'];
}

export function useListRows<T>(
  items: readonly T[],
  onChange: (items: readonly T[]) => void,
): ListRows<T> {
  const nextId = useRef(0);
  const newest = useNewestRows<readonly number[]>(
    items,
    (next) => {
      onChange(next as readonly T[]);
    },
    (source, held) =>
      (source as readonly T[]).map((_, position) => held?.[position] ?? nextId.current++),
  );
  const focus = useFocusAfterRemove(newest.rows);
  const read = (): { readonly ids: readonly number[]; readonly items: readonly T[] } => {
    const { rows, value } = newest.read();
    return { ids: rows, items: value as readonly T[] };
  };
  return {
    // A render's ids are as many as its items: another list than the newest one rebuilds them.
    rows: newest.rows.map((id, position) => ({ id, item: items[position] as T })),
    add: (item) => {
      const current = read();
      newest.commit([...current.ids, nextId.current++], [...current.items, item]);
    },
    set: (id, item) => {
      const current = read();
      const at = current.ids.indexOf(id);
      newest.commit(
        current.ids,
        current.items.map((held, position) => (position === at ? item : held)),
      );
    },
    remove: (id) => {
      const current = read();
      const at = current.ids.indexOf(id);
      focus.removed(at);
      newest.commit(
        current.ids.filter((held) => held !== id),
        current.items.filter((_, position) => position !== at),
      );
    },
    addRef: focus.addRef,
    removeRef: focus.removeRef,
  };
}
