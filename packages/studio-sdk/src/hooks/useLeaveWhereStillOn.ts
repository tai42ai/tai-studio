/**
 * An ending that moves the person away from what the route names runs only where the route
 * still names it when the ending comes, and never once the page is gone.
 */
import { useCallback, useEffect, useRef } from 'react';

/**
 * Run `leave` for `named` only where the route's `now` still names it and the calling page is
 * still mounted; whether it left. `same` compares a composite identity; `Object.is` by default.
 */
export function useLeaveWhereStillOn<T>(
  now: T | null,
  leave: (named: T) => void,
  same: (now: T, named: T) => boolean = Object.is,
): (named: T | null) => boolean {
  const nowRef = useRef(now);
  useEffect(() => {
    nowRef.current = now;
    return () => {
      nowRef.current = null;
    };
  }, [now]);
  return useCallback(
    (named: T | null): boolean => {
      const current = nowRef.current;
      if (named === null || current === null || !same(current, named)) return false;
      leave(named);
      return true;
    },
    [leave, same],
  );
}
