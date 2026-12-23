import type { ApiClient } from '@tai42/api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ApiProvider } from './useApi';
import { usePrincipalsRead } from './usePrincipalsRead';

function renderRead(listPrincipals: ApiClient['listPrincipals']) {
  const client = { listPrincipals } as unknown as ApiClient;
  const { result } = renderHook(() => usePrincipalsRead(), {
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <ApiProvider value={client}>{children}</ApiProvider>
    ),
  });
  return { result };
}

describe('usePrincipalsRead', () => {
  it('holds a refusal, and reads again on refetch', async () => {
    const refusal = Object.assign(new Error('forbidden'), { name: 'ApiError', status: 403 });
    const listPrincipals = vi.fn().mockRejectedValueOnce(refusal).mockResolvedValueOnce([]);
    const { result } = renderRead(listPrincipals);
    await waitFor(() => {
      expect(result.current.error).toBe(refusal);
    });
    await act(() => result.current.refetch());
    await waitFor(() => {
      expect(result.current.data).toEqual([]);
    });
  });
});
