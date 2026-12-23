/**
 * The page's end of what a component says itself while it is there: `tell` is called only once the
 * component that calls this hook has unmounted, so it is said in one place. Call the answer from
 * what still runs after an unmount: a mutation's own `onError`, or a promise.
 */
import { useCallback, useEffect, useRef } from 'react';

export function useToldOnceGone<T>(tell: (told: T) => void): (told: T) => void {
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  return useCallback(
    (told) => {
      if (gone.current) tell(told);
    },
    [tell],
  );
}
