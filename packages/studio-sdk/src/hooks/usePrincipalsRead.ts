/**
 * `usePrincipalsRead` — the deployment's principals (`GET /api/auth/principals`, an
 * administrator's read), fetched once per mount as a plain fetch state, so an SDK
 * surface reads them without a query context. A refusal is a state the reader shows
 * (a non-administrator's `403` among them); `refetch` reads again from the pending state, so
 * the read has no re-read that fails over a list still shown.
 */
import { useCallback, useEffect, useState } from 'react';

import type { PrincipalListQuery, PrincipalOption } from '../components/principal-picker';
import { useApi } from './useApi';
import { useRouteUnauthorized } from './useUnauthorized';

type ReadState =
  | { readonly status: 'pending' }
  | { readonly status: 'ready'; readonly data: readonly PrincipalOption[] }
  | { readonly status: 'failed'; readonly error: unknown };

export function usePrincipalsRead(): PrincipalListQuery {
  const api = useApi();
  const routeUnauthorized = useRouteUnauthorized();
  const [state, setState] = useState<ReadState>({ status: 'pending' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'pending' });
    routeUnauthorized(() => api.listPrincipals(controller.signal)).then(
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
  }, [api, attempt, routeUnauthorized]);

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
