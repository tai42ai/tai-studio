/**
 * A stable per-key callback factory. A container (object, array, record) renders
 * one child per key and folds that child's edits back into the container value.
 * Written inline, each child's `onChange` is a fresh closure every render, which
 * defeats {@link FieldNode}'s `memo`: an untouched sibling re-renders whenever any
 * field changes. This returns the SAME function identity for a given key across
 * renders — so a memoized child keyed on that identity is skipped when a sibling
 * changes — while each call runs the fold of the container's latest render through
 * a ref, never the one the handler was minted with.
 *
 * The handlers are bounded by `liveKeys`, the container's current key set: each
 * commit evicts every handler whose key is not live, so a mounted form that adds
 * and drops entries holds at most one handler per live key (the record field keys
 * by a monotonic row id, so without eviction it would leak one dead handler per
 * id ever created). Eviction never touches a live key's handler, so identity
 * stays stable for every key that survives.
 */
import { useEffect, useState } from 'react';

import { useLatest } from '../hooks/useLatest';

/** One handler per key, made when it is first asked for. */
class KeyedHandlers<K, A> {
  private readonly handlers = new Map<K, (arg: A) => void>();

  constructor(private readonly run: (key: K, arg: A) => void) {}

  of(key: K): (arg: A) => void {
    const held = this.handlers.get(key);
    if (held !== undefined) return held;
    const handler = (arg: A): void => {
      this.run(key, arg);
    };
    this.handlers.set(key, handler);
    return handler;
  }

  keepOnly(live: ReadonlySet<K>): void {
    for (const key of this.handlers.keys()) {
      if (!live.has(key)) this.handlers.delete(key);
    }
  }
}

export function useKeyedCallbacks<K, A>(
  fold: (key: K, arg: A) => void,
  liveKeys: Iterable<K>,
): (key: K) => (arg: A) => void {
  const latestFold = useLatest(fold);
  // State, not `useMemo`: a memo is a hint React may discard, which would drop every handler
  // and render every sibling again.
  const [handlers] = useState(
    () =>
      new KeyedHandlers<K, A>((key, arg) => {
        latestFold.current(key, arg);
      }),
  );
  useEffect(() => {
    handlers.keepOnly(new Set(liveKeys));
  });
  return (key) => handlers.of(key);
}
