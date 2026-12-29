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
  /** The title the server holds this entry under, whatever is typed since; none for an
   *  entry the server does not hold. */
  readonly savedTitle: string | undefined;
}

export interface DraftEntries {
  readonly items: readonly DraftEntry[];
  readonly add: (entry: unknown) => void;
  readonly change: (id: number, entry: unknown) => void;
  readonly remove: (id: number) => void;
  /**
   * Take other entries: every id is new, so every card starts afresh. Each title of
   * `saved`, the entries the server holds, goes to the first entry that carries it.
   */
  readonly replace: (entries: readonly unknown[], saved: readonly unknown[]) => void;
  /**
   * Take the entries the server holds now: each keeps the id of the held entry of the same
   * title, a held id going to one entry only; any other gets a new id.
   */
  readonly follow: (entries: readonly unknown[]) => void;
}

function titleOf(entry: unknown): string | undefined {
  const { title } = asRecord(entry);
  return typeof title === 'string' ? title : undefined;
}

export function useDraftEntries(initial: readonly unknown[]): DraftEntries {
  const nextId = useRef(0);
  const withNewId = (entry: unknown, savedTitle: string | undefined): DraftEntry => ({
    id: nextId.current++,
    entry,
    savedTitle,
  });
  const [items, setItems] = useState<readonly DraftEntry[]>(() =>
    initial.map((entry) => withNewId(entry, titleOf(entry))),
  );
  return {
    items,
    add: (entry) => {
      const added = withNewId(entry, undefined);
      setItems((current) => [...current, added]);
    },
    change: (id, entry) => {
      setItems((current) => current.map((item) => (item.id === id ? { ...item, entry } : item)));
    },
    remove: (id) => {
      setItems((current) => current.filter((item) => item.id !== id));
    },
    replace: (entries, saved) => {
      const unclaimed = new Set(saved.map(titleOf));
      setItems(
        entries.map((entry) => {
          const title = titleOf(entry);
          return withNewId(entry, unclaimed.delete(title) ? title : undefined);
        }),
      );
    },
    follow: (entries) => {
      const unclaimed = [...items];
      setItems(
        entries.map((entry) => {
          const savedTitle = titleOf(entry);
          const at = unclaimed.findIndex((item) => titleOf(item.entry) === savedTitle);
          const [held] = at === -1 ? [] : unclaimed.splice(at, 1);
          return held === undefined
            ? withNewId(entry, savedTitle)
            : { id: held.id, entry, savedTitle };
        }),
      );
    },
  };
}
