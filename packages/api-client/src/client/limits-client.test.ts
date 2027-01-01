/**
 * Transport-level tests for the limits sub-client: the caller's own limits and counts, and
 * the read and replacement of one person's override.
 */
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
  max_publications: { limit: 20, used: 3 },
  max_apps: { limit: 5, used: 1 },
  max_publication_version_bytes: 104857600,
  publish_not_live: false,
  max_lifetime_seconds: 86400,
  network_reach: 'open',
  environment_reach: 'base',
  share_with_everyone: true,
};

describe('limits client transport', () => {
  it('getMyLimits GETs /api/me/limits and parses the counted limits', async () => {
    const { client, fetchImpl } = clientAnswering({ data: LIMITS });
    const out = await client.getMyLimits();
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/me/limits');
    expect(out.max_agents).toEqual({ limit: 20, used: 12 });
    expect(out.max_publications).toEqual({ limit: 20, used: 3 });
    expect(out.max_apps).toEqual({ limit: 5, used: 1 });
    expect(out.max_publication_version_bytes).toBe(104857600);
    expect(out.publish_not_live).toBe(false);
    expect(out.environment_reach).toBe('base');
    expect(out.share_with_everyone).toBe(true);
  });

  it('throws ApiSchemaError LOUDLY on limits that do not say whether the caller shares with everyone', async () => {
    const { share_with_everyone: _omitted, ...withoutSwitch } = LIMITS;
    const { client } = clientAnswering({ data: withoutSwitch });
    await expect(client.getMyLimits()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('throws ApiSchemaError LOUDLY on limits with no environment reach', async () => {
    const { environment_reach: _omitted, ...withoutReach } = LIMITS;
    const { client } = clientAnswering({ data: withoutReach });
    await expect(client.getMyLimits()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('throws ApiSchemaError LOUDLY on a counted limit with no count', async () => {
    const { client } = clientAnswering({ data: { ...LIMITS, max_agents: 20 } });
    await expect(client.getMyLimits()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

const PERSON = {
  person: 'm-1',
  override: {
    max_agents: 30,
    max_publications: 40,
    publish_not_live: false,
    environment_reach: 'custom',
    share_with_everyone: false,
  },
  defaults: {
    max_publications: 20,
    max_apps: 5,
    max_publication_version_bytes: 104857600,
    publish_not_live: true,
    max_open_sessions: 5,
    max_agents: 20,
    max_lifetime_seconds: 86400,
    network_reach: 'open',
    environment_reach: 'base',
    share_with_everyone: true,
  },
  effective: {
    max_publications: 40,
    max_apps: 5,
    max_publication_version_bytes: 104857600,
    publish_not_live: false,
    max_open_sessions: 5,
    max_agents: 30,
    max_lifetime_seconds: 86400,
    network_reach: 'open',
    environment_reach: 'custom',
    share_with_everyone: false,
  },
};

describe('person limits client transport', () => {
  it('getLimits GETs the person path, reads an absent override member as null and the deployment defaults', async () => {
    const { client, fetchImpl } = clientAnswering({ data: PERSON });
    const out = await client.getLimits('p/1');
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/limits/p%2F1');
    expect(out.override.max_agents).toBe(30);
    expect(out.override.max_open_sessions).toBeNull();
    expect(out.defaults.max_agents).toBe(20);
    expect(out.override.environment_reach).toBe('custom');
    expect(out.override.network_reach).toBeNull();
    expect(out.override.max_publications).toBe(40);
    expect(out.override.max_apps).toBeNull();
    expect(out.override.publish_not_live).toBe(false);
    expect(out.defaults.publish_not_live).toBe(true);
    expect(out.effective.max_publications).toBe(40);
    expect(out.override.share_with_everyone).toBe(false);
    expect(out.defaults.share_with_everyone).toBe(true);
    expect(out.effective.share_with_everyone).toBe(false);
  });

  it('setLimits PUTs the whole override, its nulls clearing a member', async () => {
    const { client, fetchImpl } = clientAnswering({ data: PERSON });
    const override = {
      max_open_sessions: null,
      max_agents: 30,
      max_lifetime_seconds: null,
      max_publications: 40,
      max_apps: null,
      max_publication_version_bytes: 52428800,
      publish_not_live: false,
      network_reach: 'tools-only' as const,
      environment_reach: 'custom' as const,
      share_with_everyone: false,
    };
    await client.setLimits('m-1', override);
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/limits/m-1');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init?.body as string)).toEqual(override);
  });
});
