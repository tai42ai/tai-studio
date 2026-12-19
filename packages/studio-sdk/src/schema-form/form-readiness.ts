/**
 * Whether a form's value is whole: a field holding work its value does not carry yet
 * (an upload in flight or failed, a typed text it refused) holds the form not ready
 * until that work settles or leaves, and the form reports each change of the whole.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef } from 'react';

/** Holds the form not ready; the returned function releases the hold. */
export type HoldFormReady = () => () => void;

const noHold: HoldFormReady = () => () => undefined;

export const FormReadinessContext = createContext<HoldFormReady>(noHold);

/** Holds the enclosing form not ready while `ready` is false. */
export function useFormReadyHold(ready: boolean): void {
  const hold = useContext(FormReadinessContext);
  useEffect(() => (ready ? undefined : hold()), [ready, hold]);
}

/**
 * The hold a form hands its fields: `onReadyChange` hears `false` as the first hold is
 * taken and `true` as the last is released.
 */
export function useFormReadiness(
  onReadyChange: ((ready: boolean) => void) | undefined,
): HoldFormReady {
  const holds = useRef(new Set<symbol>());
  const report = useRef(onReadyChange);
  useLayoutEffect(() => {
    report.current = onReadyChange;
  });
  return useCallback(() => {
    const hold = Symbol('hold');
    holds.current.add(hold);
    if (holds.current.size === 1) report.current?.(false);
    return () => {
      if (holds.current.delete(hold) && holds.current.size === 0) report.current?.(true);
    };
  }, []);
}
