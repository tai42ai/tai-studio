/** The calls a publish dialog is handed: the reads it shares and the writes it makes. */
import type { ApiClient } from '@tai42/api-client';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ApiProvider } from '../../hooks/useApi';
import { publicationKey, publicationsListKey, publishingKey } from '../../query-keys';
import { usePublishCalls } from './use-publish-calls';

function renderCalls() {
  const client = {
    getPublishing: vi.fn(() => Promise.resolve({ domain: 'example.com' })),
    listPublications: vi.fn(() => Promise.resolve({ items: [] })),
    getMyLimits: vi.fn(() => Promise.resolve({ publish_not_live: true })),
    getPublication: vi.fn((name: string) => Promise.resolve({ name })),
    publishVersion: vi.fn(() => Promise.resolve({ version: 3 })),
    goLive: vi.fn(() => Promise.resolve({})),
  };
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiProvider value={client as unknown as ApiClient}>{children}</ApiProvider>
    </QueryClientProvider>
  );
  const view = renderHook(
    () => {
      const calls = usePublishCalls(useQuery, useQueryClient());
      return { calls, publication: calls.usePublication('notes') };
    },
    { wrapper },
  );
  return { ...view, client, queryClient };
}

describe('usePublishCalls', () => {
  it("makes the dialog's reads under the keys the screens share", async () => {
    const { result, queryClient } = renderCalls();
    await waitFor(() => {
      expect(result.current.calls.limits.data).toEqual({ publish_not_live: true });
      expect(result.current.publication.data).toEqual({ name: 'notes' });
    });
    expect(queryClient.getQueryData(publishingKey)).toEqual({ domain: 'example.com' });
    expect(queryClient.getQueryData(publicationsListKey)).toEqual({ items: [] });
    expect(queryClient.getQueryData(publicationKey('notes'))).toEqual({ name: 'notes' });
  });

  it('publishes, goes live and reads again what a landed write changes', async () => {
    const { result, client } = renderCalls();
    await waitFor(() => {
      expect(result.current.calls.publications.isPending).toBe(false);
    });
    const { publish, goLive, onLanded } = result.current.calls;
    const body = { stored: 'reports/' } as Parameters<typeof publish>[1];
    await expect(publish('notes', body)).resolves.toEqual({ version: 3 });
    expect(client.publishVersion).toHaveBeenCalledExactlyOnceWith('notes', body);
    await goLive('notes', 3);
    expect(client.goLive).toHaveBeenCalledExactlyOnceWith('notes', { version: 3 });
    await onLanded('notes');
    expect(client.listPublications).toHaveBeenCalledTimes(2);
    expect(client.getPublication).toHaveBeenCalledTimes(2);
    expect(client.getPublishing).toHaveBeenCalledTimes(1);
  });
});
