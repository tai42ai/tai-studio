/**
 * `usePrincipalsRead` — the deployment's principals (`GET /api/auth/principals`, an
 * administrator's read: a non-administrator's `403` is a refusal the reader shows).
 */
import { useCallback } from 'react';

import type { PrincipalListQuery } from '../components/principal-picker';
import { useApi } from './useApi';
import { useClientRead } from './useClientRead';

export function usePrincipalsRead(): PrincipalListQuery {
  const api = useApi();
  return useClientRead(useCallback((signal: AbortSignal) => api.listPrincipals(signal), [api]));
}
