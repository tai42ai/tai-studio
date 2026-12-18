/**
 * A stable key per draft entry. A template holds one name once, and nothing else of an entry is
 * unique — two entries may take one source or one item, and entries added in an edit may share a
 * name — so an entry is keyed by its identity: the draft keeps an entry's object while it holds it.
 */
const keys = new WeakMap<object, string>();
let next = 0;

export function draftEntryKey(entry: object): string {
  let key = keys.get(entry);
  if (key === undefined) {
    key = String(next++);
    keys.set(entry, key);
  }
  return key;
}
