/**
 * The rows of a controlled list whose items hold field state of their own. Each row has an id
 * that stays with it, so its fields stay with it when an earlier row leaves, and each change is
 * made from the one before it, so rows that change before the list renders again all land. A
 * list another owner set keeps the ids by position.
 */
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

/** The rows' ids in order, and the id the next new row takes: one no row had. */
interface RowIds {
  readonly ids: readonly number[];
  readonly nextId: number;
}

/** The ids of `count` rows: those held, by position, then new ones. */
function rowIdsOf(count: number, held: RowIds = { ids: [], nextId: 0 }): RowIds {
  const added = Math.max(0, count - held.ids.length);
  return {
    ids: [
      ...held.ids.slice(0, count),
      ...Array.from({ length: added }, (_, place) => held.nextId + place),
    ],
    nextId: held.nextId + added,
  };
}

export function useListRows<T>(
  items: readonly T[],
  onChange: (items: readonly T[]) => void,
): ListRows<T> {
  const newest = useNewestRows<RowIds>(
    items,
    (next) => {
      onChange(next as readonly T[]);
    },
    (source, held) => rowIdsOf((source as readonly T[]).length, held),
  );
  const focus = useFocusAfterRemove(newest.rows.ids);
  const read = (): RowIds & { readonly items: readonly T[] } => {
    const { rows, value } = newest.read();
    return { ...rows, items: value as readonly T[] };
  };
  return {
    // A render's ids are as many as its items: another list than the newest one rebuilds them.
    rows: newest.rows.ids.map((id, position) => ({ id, item: items[position] as T })),
    add: (item) => {
      const current = read();
      newest.commit({ ids: [...current.ids, current.nextId], nextId: current.nextId + 1 }, [
        ...current.items,
        item,
      ]);
    },
    set: (id, item) => {
      const current = read();
      const at = current.ids.indexOf(id);
      newest.commit(
        { ids: current.ids, nextId: current.nextId },
        current.items.map((held, position) => (position === at ? item : held)),
      );
    },
    remove: (id) => {
      const current = read();
      const at = current.ids.indexOf(id);
      focus.removed(at);
      newest.commit(
        { ids: current.ids.filter((held) => held !== id), nextId: current.nextId },
        current.items.filter((_, position) => position !== at),
      );
    },
    addRef: focus.addRef,
    removeRef: focus.removeRef,
  };
}
