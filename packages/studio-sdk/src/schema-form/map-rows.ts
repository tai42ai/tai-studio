/**
 * The rows of a controlled string-keyed map. Each row has an id that stays with it while its key
 * is typed, and in a value another owner set, an entry keeps the id of the row that held its key.
 * The map takes the rows of a key of their own; a blank key and a later duplicate stay in the
 * rows alone, and are told by their ids.
 */
import { isRecord, ownValue } from '../guards';
import { type FocusAfterRemove, useFocusAfterRemove } from '../hooks/useFocusAfterRemove';
import { useNewestRows } from './newest-value';

export interface MapRow {
  readonly id: number;
  readonly key: string;
  readonly value: unknown;
}

/** The valid map plus the row ids the two structural key faults land on. */
interface Analysis {
  readonly value: Record<string, unknown>;
  readonly blankRowIds: ReadonlySet<number>;
  readonly duplicateRowIds: ReadonlySet<number>;
}

function analyzeRows(rows: readonly MapRow[]): Analysis {
  const entries: [string, unknown][] = [];
  const seen = new Set<string>();
  const blankRowIds = new Set<number>();
  const duplicateRowIds = new Set<number>();
  for (const row of rows) {
    if (row.key.trim() === '') {
      blankRowIds.add(row.id);
      continue;
    }
    if (seen.has(row.key)) {
      duplicateRowIds.add(row.id);
      continue;
    }
    seen.add(row.key);
    entries.push([row.key, row.value]);
  }
  // Built from entries so every typed key, `__proto__` included, lands as an own key.
  const value = Object.fromEntries(entries);
  return { value, blankRowIds, duplicateRowIds };
}

/** The rows in order, and the id the next new row takes: one no row had. */
interface HeldRows {
  readonly rows: readonly MapRow[];
  readonly nextId: number;
}

/** The rows of a map: an entry keeps the id of the held row of its key, and a new one takes its own. */
function rowsFromValue(source: unknown, held: HeldRows = { rows: [], nextId: 0 }): HeldRows {
  let { nextId } = held;
  const rows = Object.entries(isRecord(source) ? source : {}).map(([key, value]) => ({
    id: held.rows.find((row) => row.key === key)?.id ?? nextId++,
    key,
    value,
  }));
  return { rows, nextId };
}

export interface MapRows extends Pick<Analysis, 'blankRowIds' | 'duplicateRowIds'> {
  readonly rows: readonly MapRow[];
  /** Add an entry of `value` whose key is still blank. */
  readonly add: (value: unknown) => void;
  readonly setKey: (id: number, key: string) => void;
  readonly setValue: (id: number, value: unknown) => void;
  readonly remove: (id: number) => void;
  /** The refs of the add button and of each row's remove button. */
  readonly addRef: FocusAfterRemove['addRef'];
  readonly removeRef: FocusAfterRemove['removeRef'];
}

export function useMapRows(value: unknown, onChange: (value: unknown) => void): MapRows {
  const newest = useNewestRows(value, onChange, rowsFromValue);
  const { rows } = newest.rows;

  const commit = (nextRows: readonly MapRow[], nextId = newest.read().rows.nextId): void => {
    newest.commit({ rows: nextRows, nextId }, analyzeRows(nextRows).value);
  };
  const setKey = (id: number, key: string): void => {
    commit(newest.read().rows.rows.map((row) => (row.id === id ? { ...row, key } : row)));
  };
  const setValue = (id: number, next: unknown): void => {
    commit(newest.read().rows.rows.map((row) => (row.id === id ? { ...row, value: next } : row)));
  };
  const focus = useFocusAfterRemove(rows.map((row) => row.id));
  const remove = (id: number): void => {
    const current = newest.read().rows.rows;
    focus.removed(current.findIndex((row) => row.id === id));
    commit(current.filter((row) => row.id !== id));
  };

  const { blankRowIds, duplicateRowIds } = analyzeRows(rows);
  // A row the map holds draws the map's own entry; one it cannot hold has only the row's.
  const held = isRecord(value) ? value : undefined;
  const drawn = rows.map((row) =>
    blankRowIds.has(row.id) || duplicateRowIds.has(row.id)
      ? row
      : { ...row, value: ownValue(held, row.key) },
  );
  return {
    rows: drawn,
    blankRowIds,
    duplicateRowIds,
    add: (entry) => {
      const held = newest.read().rows;
      commit([...held.rows, { id: held.nextId, key: '', value: entry }], held.nextId + 1);
    },
    setKey,
    setValue,
    remove,
    addRef: focus.addRef,
    removeRef: focus.removeRef,
  };
}
