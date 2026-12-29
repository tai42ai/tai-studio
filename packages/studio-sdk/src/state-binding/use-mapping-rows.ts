/**
 * The rows of one adapter mapping: the ones their owner holds, else the ones the stored jq
 * reads back to, fitted to the declared input. A row of a platform-set key is held but
 * neither shown nor compiled, so it is there again once the platform sets the key no more.
 */
import {
  type AdapterCompileResult,
  compileAdapter,
  defaultRowsForInput,
  type MappingRow,
  parseAdapter,
} from './adapter';

/** Rows a person wrote in the form, or `null` while the stored jq is what says the rows. */
export type HeldRows = readonly MappingRow[] | null;

/** Where the rows of a mapping are kept, for as long as their update has its program. */
export interface MappingRowsHolder {
  readonly held: HeldRows;
  readonly onHold: (rows: HeldRows) => void;
}

export interface MappingRows {
  /** The rows the form shows: every one but a platform-set key's. */
  readonly rows: readonly MappingRow[];
  readonly compiled: AdapterCompileResult;
  /** The stored jq says the rows, and the form cannot represent it. */
  readonly unreadable: boolean;
  /** Puts `next` in the place of a shown row, or takes the row out, and stores the result. */
  readonly change: (row: MappingRow, next: MappingRow | null) => void;
  /** Stores what the shown rows compile to, unless the stored jq already says the same. */
  readonly store: () => void;
}

/** The adapter the rows compile to, or `null` while one of them is unfinished. */
function adapterOf(rows: readonly MappingRow[]): string | null {
  const compiled = compileAdapter(rows);
  return compiled.ok ? compiled.jq : null;
}

export function useMappingRows({
  mapped,
  platformKeys,
  value,
  holder: { held, onHold },
  onChange,
}: {
  /** The declared input keys the form maps: every one but the platform-set ones. */
  readonly mapped: readonly string[];
  readonly platformKeys: ReadonlySet<string>;
  readonly value: string;
  readonly holder: MappingRowsHolder;
  readonly onChange: (adapterJq: string | null) => void;
}): MappingRows {
  const stored = value.trim() === '' ? null : parseAdapter(value);
  const kept = held ?? stored ?? [];
  const present = new Set(kept.map((row) => row.target.trim()));
  const all = [...kept, ...defaultRowsForInput(mapped.filter((key) => !present.has(key)))];
  const shownOf = (rows: readonly MappingRow[]): readonly MappingRow[] =>
    rows.filter((row) => !platformKeys.has(row.target.trim()));
  const rows = shownOf(all);

  return {
    rows,
    compiled: compileAdapter(rows),
    unreadable: held === null && value.trim() !== '' && stored === null,
    change: (row, next) => {
      const changed = all.flatMap((current) =>
        current !== row ? [current] : next === null ? [] : [next],
      );
      onHold(changed);
      onChange(adapterOf(shownOf(changed)));
    },
    store: () => {
      const adapter = adapterOf(rows);
      if (stored !== null && adapterOf(stored) === adapter) return;
      onHold(kept);
      onChange(adapter);
    },
  };
}
