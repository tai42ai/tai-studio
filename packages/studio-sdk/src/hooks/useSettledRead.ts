import { useCallback, useEffect, useState } from 'react';

export type ReadOutcome<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly data: T }
  | { readonly status: 'failed'; readonly error: unknown };

/** What a read fetches, given the signal that ends it. */
export type ReadCall<T> = (signal: AbortSignal) => Promise<T>;

const LOADING = { status: 'loading' } as const;

interface Settled<T> {
  readonly read: ReadCall<T>;
  readonly round: number;
  readonly attempt: number;
  readonly outcome: ReadOutcome<T>;
}

/**
 * One read held as plain state, made again for each new `read`, each new `round` and each
 * `readAgain`. `null` reads nothing and stays `loading`.
 */
export function useSettledRead<T>(
  read: ReadCall<T> | null,
  round = 0,
): { readonly outcome: ReadOutcome<T>; readonly readAgain: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  useEffect(() => {
    if (read === null) return;
    const controller = new AbortController();
    const settle = (outcome: ReadOutcome<T>): void => {
      if (!controller.signal.aborted) setSettled({ read, round, attempt, outcome });
    };
    read(controller.signal).then(
      (data) => {
        settle({ status: 'ready', data });
      },
      (error: unknown) => {
        settle({ status: 'failed', error });
      },
    );
    return () => {
      controller.abort();
    };
  }, [read, round, attempt]);

  const readAgain = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  const answersNow =
    settled?.read === read && settled.round === round && settled.attempt === attempt;
  return { outcome: answersNow ? settled.outcome : LOADING, readAgain };
}
