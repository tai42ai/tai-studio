/**
 * The leave for the list of the view the route names: an ending that moves the person
 * runs only where they are still on what it leaves, and never once the page is gone.
 */
import { useAppNavigate } from '@tai42/studio-sdk';
import { useCallback, useEffect, useRef } from 'react';

/**
 * Leave the view the route names by `now` for the list, where the route still names
 * `named` when the leave comes and the page is still there.
 */
export function useLeaveForList(
  now: string | null,
  { replace }: { readonly replace: boolean },
): (named: string | null) => void {
  const navigate = useAppNavigate();
  const nowRef = useRef(now);
  useEffect(() => {
    nowRef.current = now;
    return () => {
      nowRef.current = null;
    };
  }, [now]);
  return useCallback(
    (named: string | null): void => {
      if (named === null || nowRef.current !== named) return;
      if (replace) navigate('connections', {}, { replace: true });
      else navigate('connections', {});
    },
    [navigate, replace],
  );
}
