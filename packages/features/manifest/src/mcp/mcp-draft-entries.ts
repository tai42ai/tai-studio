/**
 * The MCP config draft's entries, each under an id that stays with its server: what a card
 * holds and its entry does not carry yet (a typed secret, half-typed JSON) leaves with the
 * server and never passes to another one. The manifest carries no id, so an entry read
 * again from the server is told by its title.
 */
import { useRef, useState } from 'react';

import { asRecord } from './mcp-config-parse';

export interface DraftEntry {
  readonly id: number;
  readonly entry: unknown;
}

export interface DraftEntries {
  readonly items: readonly DraftEntry[];
  readonly add: (entry: unknown) => void;
  readonly change: (id: number, entry: unknown) => void;
  readonly remove: (id: number) => void;
  /** Take other entries: every id is new, so every card starts afresh. */
  readonly replace: (entries: readonly unknown[]) => void;
  /**
   * Take the entries the server holds now: each keeps the id of the held entry of the same
   * title, a held id going to one entry only; any other gets a new id.
   */
  readonly follow: (entries: readonly unknown[]) => void;
}

export function useDraftEntries(initial: readonly unknown[]): DraftEntries {
  const nextId = useRef(0);
  const withNewId = (entry: unknown): DraftEntry => ({ id: nextId.current++, entry });
  const [items, setItems] = useState<readonly DraftEntry[]>(() => initial.map(withNewId));
  return {
    items,
    add: (entry) => {
      const added = withNewId(entry);
      setItems((current) => [...current, added]);
    },
    change: (id, entry) => {
      setItems((current) => current.map((item) => (item.id === id ? { id, entry } : item)));
    },
    remove: (id) => {
      setItems((current) => current.filter((item) => item.id !== id));
    },
    replace: (entries) => {
      setItems(entries.map(withNewId));
    },
    follow: (entries) => {
      const unclaimed = [...items];
      setItems(
        entries.map((entry) => {
          const { title } = asRecord(entry);
          const at = unclaimed.findIndex((item) => asRecord(item.entry).title === title);
          const [held] = at === -1 ? [] : unclaimed.splice(at, 1);
          return held === undefined ? withNewId(entry) : { id: held.id, entry };
        }),
      );
    },
  };
}
