import { useCallback, useEffect, useRef } from 'react';

/** Whether the component that calls this hook has unmounted, asked from what still runs after it. */
export function useGone(): () => boolean {
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  return useCallback(() => gone.current, []);
}
