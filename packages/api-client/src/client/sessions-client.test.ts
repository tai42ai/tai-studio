/** Transport-level tests for `listSessions`: its URL and its parse of the listing. */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiSchemaError } from '../index';
import { createApiClient } from './index';

function clientAnswering(body: unknown) {
  const fetchImpl = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  return { client: createApiClient(config), fetchImpl };
}

describe('sessions client transport', () => {
  it('listSessions GETs /api/sessions and parses the listing', async () => {
    const { client, fetchImpl } = clientAnswering({ data: { items: [], total: 0 } });
    const out = await client.listSessions();
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/sessions');
    expect(out.total).toBe(0);
  });

  it('throws ApiSchemaError LOUDLY on a listing with no total', async () => {
    const { client } = clientAnswering({ data: { items: [] } });
    await expect(client.listSessions()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
