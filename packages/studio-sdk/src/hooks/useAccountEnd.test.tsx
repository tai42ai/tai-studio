import type { ApiClient, PrincipalEnd } from '@tai42/api-client';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useAccountEnd } from './useAccountEnd';
import { ApiProvider } from './useApi';

const used = (name: string) => ({ kind: 'presets', noun: 'preset', name, holders: [] });

const ENDS: Record<string, PrincipalEnd> = {
  'p-1': {
    owns: [{ kind: 'presets', noun: 'presets', names: ['daily'] }],
    used_by_others: [used('daily')],
  },
  'p-2': {
    owns: [
      { kind: 'presets', noun: 'presets', names: ['weekly'] },
      { kind: 'agents', noun: 'agents', names: ['writer'] },
    ],
    used_by_others: [used('weekly')],
  },
};

const endOf = (id: string): Promise<PrincipalEnd> => {
  const end = ENDS[id];
  return end === undefined ? Promise.reject(new Error(`no principal ${id}`)) : Promise.resolve(end);
};

function renderEnd(principals: readonly string[]) {
  const getPrincipalEnd = vi.fn(endOf);
  const client = { getPrincipalEnd } as unknown as ApiClient;
  const view = renderHook(({ of }) => useAccountEnd(of), {
    initialProps: { of: principals },
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <ApiProvider value={client}>{children}</ApiProvider>
    ),
  });
  return { ...view, getPrincipalEnd };
}

describe('useAccountEnd', () => {
  it('joins the ends of every principal of the account, its things gathered per kind', async () => {
    const { result } = renderEnd(['p-1', 'p-2']);
    expect(result.current.isPending).toBe(true);
    await waitFor(() => {
      expect(result.current.data).toEqual({
        owns: [
          { kind: 'presets', noun: 'presets', names: ['daily', 'weekly'] },
          { kind: 'agents', noun: 'agents', names: ['writer'] },
        ],
        used_by_others: [used('daily'), used('weekly')],
      });
    });
  });

  it('fails whole where one principal cannot be read', async () => {
    const { result } = renderEnd(['p-1', 'p-gone']);
    await waitFor(() => {
      expect(result.current.error).toEqual(new Error('no principal p-gone'));
    });
    expect(result.current.data).toBeUndefined();
  });

  it('reads again for another account', async () => {
    const { result, rerender, getPrincipalEnd } = renderEnd(['p-1']);
    await waitFor(() => {
      expect(result.current.data).toEqual(ENDS['p-1']);
    });
    rerender({ of: ['p-2'] });
    expect(result.current.data).toBeUndefined();
    await waitFor(() => {
      expect(result.current.data).toEqual(ENDS['p-2']);
    });
    expect(getPrincipalEnd).toHaveBeenCalledTimes(2);
  });
});
