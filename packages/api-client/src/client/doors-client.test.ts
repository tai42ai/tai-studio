/** Transport-level tests for `listDoors`: URL, method, the envelope unwrap, a drifting body. */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiSchemaError } from '../index';
import { createApiClient } from './index';

function harness(body: unknown) {
  const urls: string[] = [];
  const fetchImpl = vi.fn((url: RequestInfo | URL) => {
    urls.push(url instanceof Request ? url.url : url.toString());
    return Promise.resolve(
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }),
    );
  });
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  return { client: createApiClient(config), urls };
}

const sessions = {
  name: 'api:sessions',
  identity: 'caller',
  thread: 'session',
  may_start: [],
  studio_page: 'sessions',
  owner: 'the sessions operation',
};

describe('doors client transport', () => {
  it('listDoors GETs /api/doors and parses the registry', async () => {
    const { client, urls } = harness({ data: { doors: [sessions] } });
    const out = await client.listDoors();
    expect(urls).toEqual(['/api/doors']);
    expect(out.doors).toEqual([sessions]);
  });

  it('throws ApiSchemaError LOUDLY on a door of an unknown identity', async () => {
    const { client } = harness({ data: { doors: [{ ...sessions, identity: 'anyone' }] } });
    await expect(client.listDoors()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
