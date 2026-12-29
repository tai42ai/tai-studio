/**
 * Whether a form's value is whole: a field holding work its value does not carry yet
 * (an upload in flight or failed, a typed text it refused) holds the form not ready
 * until that work settles or leaves. The host that submits opens the scope around its
 * forms and starts nothing while it reads not ready. Such a field is drawn only inside a
 * scope: outside every one it throws, since nothing would keep its form from being saved.
 */
import {
  createContext,
  type Provider,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

/** Holds the form not ready; the returned function releases the hold. */
export type HoldFormReady = () => () => void;

const FormReadinessContext = createContext<HoldFormReady | null>(null);

/**
 * The scope a submitting host opens around its forms, given its readiness's `hold`. A field
 * that can hold its form throws outside every scope.
 */
export const FormReadyScope: Provider<HoldFormReady> = FormReadinessContext.Provider;

/** Holds the enclosing scope not ready while `ready` is false; throws where there is none. */
export function useFormReadyHold(ready: boolean): void {
  const hold = useContext(FormReadinessContext);
  if (hold === null) {
    throw new Error(
      'A field that holds its form not ready is drawn outside every FormReadyScope: the host that saves the form opens one around its fields.',
    );
  }
  useEffect(() => (ready ? undefined : hold()), [ready, hold]);
}

/** A submitting host's readiness: `ready` while no field in its scope holds it. */
export interface FormReadiness {
  /** No field in its scope holds it. */
  readonly ready: boolean;
  /** The value its {@link FormReadyScope} carries. */
  readonly hold: HoldFormReady;
}

/** The readiness a submitting host holds its submit on, and opens a {@link FormReadyScope} with. */
export function useFormReadiness(): FormReadiness {
  const holds = useRef(new Set<symbol>());
  const [ready, setReady] = useState(true);
  const hold = useCallback<HoldFormReady>(() => {
    const token = Symbol('hold');
    holds.current.add(token);
    setReady(false);
    return () => {
      if (holds.current.delete(token) && holds.current.size === 0) setReady(true);
    };
  }, []);
  return { ready, hold };
}
