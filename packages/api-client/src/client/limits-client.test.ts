/** Transport-level tests for `getMyLimits`: its URL and its parse of the caller's limits and counts. */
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

const LIMITS = {
  max_open_sessions: { limit: 5, used: 1 },
  max_agents: { limit: 20, used: 12 },
  max_lifetime_seconds: 86400,
  idle_shutdown_seconds: 600,
  network_reach: 'open',
};

describe('limits client transport', () => {
  it('getMyLimits GETs /api/me/limits and parses the counted limits', async () => {
    const { client, fetchImpl } = clientAnswering({ data: LIMITS });
    const out = await client.getMyLimits();
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/me/limits');
    expect(out.max_agents).toEqual({ limit: 20, used: 12 });
  });

  it('throws ApiSchemaError LOUDLY on a counted limit with no count', async () => {
    const { client } = clientAnswering({ data: { ...LIMITS, max_agents: 20 } });
    await expect(client.getMyLimits()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
