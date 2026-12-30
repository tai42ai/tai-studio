/** Transport-level tests for the sandbox client: each method's URL, HTTP method, body and parse. */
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

/** The requests a fake `fetch` was given. */
function sent(fetchImpl: ReturnType<typeof clientAnswering>['fetchImpl']) {
  return fetchImpl.mock.calls.map(([url, init]) => ({
    method: init?.method,
    url,
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
  }));
}

const SANDBOX = {
  present: true,
  provider: 'local',
  module: null,
  sessions: 0,
  policy: { egress: 'internal', isolation: 'container', scrub_transcript: true, durable: false },
  tiers_enforced: ['none', 'internal', 'egress'],
  egress_allow_list: false,
  prepared_environments: 0,
};

describe('sandbox client transport', () => {
  it('getSandbox GETs /api/sandbox and parses the policy ceiling', async () => {
    const { client, fetchImpl } = clientAnswering({ data: SANDBOX });
    const out = await client.getSandbox();
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/sandbox');
    expect(out.policy.egress).toBe('internal');
  });

  it('throws ApiSchemaError LOUDLY on a reply with no policy', async () => {
    const { client } = clientAnswering({ data: { ...SANDBOX, policy: undefined } });
    await expect(client.getSandbox()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

const PROFILE = {
  name: 'small',
  description: '',
  cpu: 1,
  memory_mb: null,
  disk_class: null,
  network: 'internal',
  idle_seconds: 900,
  owner: 'alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  transferred_at: null,
  transferred_by: null,
  created_at: '2026-07-11T00:00:00Z',
  updated_at: '2026-07-11T00:00:00Z',
};

describe('sandbox profiles client transport', () => {
  it("listSandboxProfiles GETs the profiles and keeps a limit left to the deployment's default null", async () => {
    const { client, fetchImpl } = clientAnswering({ data: { items: [PROFILE] } });
    const out = await client.listSandboxProfiles();
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/sandbox/profiles');
    expect(out.items).toEqual([PROFILE]);
  });

  it('getSandboxProfile GETs the profile by its encoded name', async () => {
    const { client, fetchImpl } = clientAnswering({ data: PROFILE });
    expect(await client.getSandboxProfile('a/b')).toEqual(PROFILE);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/sandbox/profiles/a%2Fb');
  });

  it('createSandboxProfile POSTs the body and answers the profile', async () => {
    const { client, fetchImpl } = clientAnswering({ data: PROFILE });
    const body = { name: 'small', cpu: 1, idle_seconds: 900, with: ['bob'] };
    expect(await client.createSandboxProfile(body)).toEqual(PROFILE);
    expect(sent(fetchImpl)).toEqual([{ method: 'POST', url: '/api/sandbox/profiles', body }]);
  });

  it('editSandboxProfile PUTs the fields given alone, a null among them', async () => {
    const { client, fetchImpl } = clientAnswering({ data: PROFILE });
    const body = { memory_mb: null, idle_seconds: 900 };
    expect(await client.editSandboxProfile('small', body)).toEqual(PROFILE);
    expect(sent(fetchImpl)).toEqual([{ method: 'PUT', url: '/api/sandbox/profiles/small', body }]);
  });

  it('deleteSandboxProfile DELETEs and answers the name deleted', async () => {
    const { client, fetchImpl } = clientAnswering({ data: { name: 'small' } });
    expect(await client.deleteSandboxProfile('small')).toEqual({ name: 'small' });
    expect(sent(fetchImpl)).toEqual([
      { method: 'DELETE', url: '/api/sandbox/profiles/small', body: undefined },
    ]);
  });

  it('shareSandboxProfile POSTs whom it names, unshareSandboxProfile no body', async () => {
    const shared = { name: 'small', visibility: 'shared', shared_with: ['bob'] };
    const { client, fetchImpl } = clientAnswering({ data: shared });
    expect(await client.shareSandboxProfile('small', { with: ['bob'] })).toEqual(shared);
    await client.unshareSandboxProfile('small');
    expect(sent(fetchImpl)).toEqual([
      { method: 'POST', url: '/api/sandbox/profiles/small/share', body: { with: ['bob'] } },
      { method: 'POST', url: '/api/sandbox/profiles/small/unshare', body: undefined },
    ]);
  });
});
