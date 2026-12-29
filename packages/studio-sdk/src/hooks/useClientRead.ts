/**
 * `useClientRead` — one client read as a plain fetch state, made once per mount and again for
 * each new `read`, so an SDK surface reads without a query context. A refusal is a state the
 * reader shows; `refetch` reads again from the pending state, so the read has no re-read that
 * fails over data still shown.
 */
import { useCallback, useEffect, useState } from 'react';

import type { ListReadFlags } from '../components/named-list-picker';

export interface ClientRead<T> extends ListReadFlags {
  readonly data: T | undefined;
}

type ReadState<T> =
  | { readonly status: 'pending' }
  | { readonly status: 'ready'; readonly data: T }
  | { readonly status: 'failed'; readonly error: unknown };

/** `read` keeps its identity while it reads the same thing. */
export function useClientRead<T>(read: (signal: AbortSignal) => Promise<T>): ClientRead<T> {
  const [state, setState] = useState<ReadState<T>>({ status: 'pending' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'pending' });
    read(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ status: 'ready', data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'failed', error });
      },
    );
    return () => {
      controller.abort();
    };
  }, [read, attempt]);

  const refetch = useCallback(() => {
    setAttempt((n) => n + 1);
    return Promise.resolve();
  }, []);

  return {
    data: state.status === 'ready' ? state.data : undefined,
    isPending: state.status === 'pending',
    isError: state.status === 'failed',
    isLoadingError: state.status === 'failed',
    isRefetchError: false,
    error: state.status === 'failed' ? state.error : null,
    refetch,
  };
}
