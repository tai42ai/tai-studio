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

const PERSON = {
  person: 'm-1',
  override: { max_agents: 30 },
  defaults: {
    max_open_sessions: 5,
    max_agents: 20,
    max_lifetime_seconds: 86400,
    idle_shutdown_seconds: 600,
    network_reach: 'open',
  },
  effective: {
    max_open_sessions: 5,
    max_agents: 30,
    max_lifetime_seconds: 86400,
    idle_shutdown_seconds: 600,
    network_reach: 'open',
  },
};

describe('person limits client transport', () => {
  it('getPersonLimits GETs the person path, reads an absent override member as null and the deployment defaults', async () => {
    const { client, fetchImpl } = clientAnswering({ data: PERSON });
    const out = await client.getPersonLimits('p/1');
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/limits/p%2F1');
    expect(out.override.max_agents).toBe(30);
    expect(out.override.max_open_sessions).toBeNull();
    expect(out.defaults.max_agents).toBe(20);
  });

  it('setPersonLimits PUTs the whole override, its nulls clearing a member', async () => {
    const { client, fetchImpl } = clientAnswering({ data: PERSON });
    const override = {
      max_open_sessions: null,
      max_agents: 30,
      max_lifetime_seconds: null,
      idle_shutdown_seconds: null,
      network_reach: 'tools-only' as const,
    };
    await client.setPersonLimits('m-1', override);
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/limits/m-1');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init?.body as string)).toEqual(override);
  });
});
