/**
 * `useClientRead` — one client read as a plain fetch state, made once per mount and again for
 * each new `read`, so an SDK surface reads without a query context. A refusal is a state the
 * reader shows; `refetch` reads again from the pending state, so the read has no re-read that
 * fails over data still shown.
 */
import { useCallback } from 'react';

import type { ListReadFlags } from '../components/named-list-picker';
import { type ReadCall, useSettledRead } from './useSettledRead';

export interface ClientRead<T> extends ListReadFlags {
  readonly data: T | undefined;
}

/** `read` keeps its identity while it reads the same thing. */
export function useClientRead<T>(read: ReadCall<T>): ClientRead<T> {
  const { outcome, readAgain } = useSettledRead(read);

  const refetch = useCallback(() => {
    readAgain();
    return Promise.resolve();
  }, [readAgain]);

  return {
    data: outcome.status === 'ready' ? outcome.data : undefined,
    isPending: outcome.status === 'loading',
    isError: outcome.status === 'failed',
    isLoadingError: outcome.status === 'failed',
    isRefetchError: false,
    error: outcome.status === 'failed' ? outcome.error : null,
    refetch,
  };
}
