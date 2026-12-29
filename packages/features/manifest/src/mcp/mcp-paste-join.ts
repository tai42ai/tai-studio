/**
 * A secret pasted into the form is stored on the server while the form may be edited on.
 * This hook holds the leaf the paste replaces and puts the reference that lands there into
 * the draft, so a save of the edits carries it.
 */
import { parseEnvMarker } from '@tai42/studio-sdk';
import { useState } from 'react';

import type { DraftEntries } from './mcp-draft-entries';
import { leafAt, withLeafAt } from './mcp-env-markers';

/** The leaf a paste replaces: its server's draft id, its place there and what it held. */
interface PasteTarget {
  readonly id: number;
  /** The entry's index in the config array. */
  readonly index: number;
  /** The leaf's path in the entry. */
  readonly path: readonly string[];
  readonly held: unknown;
}

export interface PasteJoin {
  /** Hold the leaf the paste sent to this manifest pointer replaces. */
  readonly aim: (manifestPointer: string) => void;
  /**
   * On a move of the server's entries `from` → `to`: where `to` carries the paste's
   * reference and the draft still holds the leaf it replaced, put it there and answer
   * `from` with that reference; `null` where nothing was put.
   */
  readonly join: (from: readonly unknown[], to: readonly unknown[]) => unknown[] | null;
}

export function usePasteJoin(servers: DraftEntries): PasteJoin {
  const [target, setTarget] = useState<PasteTarget | null>(null);
  return {
    aim: (manifestPointer) => {
      const [, position, ...path] = manifestPointer.split('/');
      const index = Number(position);
      const item = servers.items[index];
      if (item === undefined) throw new Error(`no server entry at ${manifestPointer}`);
      setTarget({ id: item.id, index, path, held: leafAt(item.entry, path) });
    },
    join: (from, to) => {
      if (target === null) return null;
      const { id, index, path, held } = target;
      const stored = leafAt(to[index], path);
      if (stored === held || parseEnvMarker(stored) === null) return null;
      setTarget(null);
      const item = servers.items.find((candidate) => candidate.id === id);
      if (item === undefined || leafAt(item.entry, path) !== held) return null;
      servers.change(id, withLeafAt(item.entry, path, stored));
      return from.map((entry, at) => (at === index ? withLeafAt(entry, path, stored) : entry));
    },
  };
}
