import { useInsertionEffect, useRef } from 'react';

/**
 * The value of the last committed render, for a callback that outlives the render it was made in.
 * It is set before any layout effect of that commit runs, a child's among them.
 */
export function useLatest<T>(value: T): { readonly current: T } {
  const latest = useRef(value);
  useInsertionEffect(() => {
    latest.current = value;
  });
  return latest;
}
