/** Transport-level tests for `getSandbox`: its URL and its parse of the resolved policy. */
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
