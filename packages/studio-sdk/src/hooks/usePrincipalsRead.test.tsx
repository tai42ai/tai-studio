import type { ApiClient } from '@tai42/api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { deadCredential } from './test-dead-credential';
import { ApiProvider } from './useApi';
import { usePrincipalsRead } from './usePrincipalsRead';
import { UnauthorizedProvider } from './useUnauthorized';

function renderRead(listPrincipals: ApiClient['listPrincipals']) {
  const client = { listPrincipals } as unknown as ApiClient;
  const onUnauthorized = vi.fn();
  const { result } = renderHook(() => usePrincipalsRead(), {
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <ApiProvider value={client}>
        <UnauthorizedProvider value={onUnauthorized}>{children}</UnauthorizedProvider>
      </ApiProvider>
    ),
  });
  return { result, onUnauthorized };
}

describe('usePrincipalsRead', () => {
  it('ends the sign-in on a 401, and holds it as the refusal', async () => {
    const dead = deadCredential();
    const { result, onUnauthorized } = renderRead(vi.fn().mockRejectedValue(dead));
    await waitFor(() => {
      expect(result.current.error).toBe(dead);
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('holds any other refusal alone, and reads again on refetch', async () => {
    const refusal = Object.assign(new Error('forbidden'), { name: 'ApiError', status: 403 });
    const listPrincipals = vi.fn().mockRejectedValueOnce(refusal).mockResolvedValueOnce([]);
    const { result, onUnauthorized } = renderRead(listPrincipals);
    await waitFor(() => {
      expect(result.current.error).toBe(refusal);
    });
    await act(() => result.current.refetch());
    await waitFor(() => {
      expect(result.current.data).toEqual([]);
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
