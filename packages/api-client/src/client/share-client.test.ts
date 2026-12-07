/** Transport-level tests for the keyed share and unshare acts: each kind's path, body and parse. */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiSchemaError, type ShareableKind } from '../index';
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

const SHARED = { name: 'x', visibility: 'shared', shared_with: '*' };

const PATHS: readonly (readonly [ShareableKind, string, string])[] = [
  ['agent', 'writer', '/api/agents/writer'],
  ['preset', 'digest', '/api/presets/digest'],
  ['file', 'docs/a.md', '/api/storage/resources/docs/a.md'],
  ['schedule', 'nightly', '/api/schedules/nightly'],
  ['hook', 'on-alert', '/api/hooks/on-alert'],
  ['trigger_link', 'ping', '/api/hooks/trigger-links/ping'],
  ['route', 'line-1', '/api/conversations/line-1'],
];

describe('share client transport', () => {
  it.each(PATHS)(
    'shareRecord(%s) POSTs the audience to its share route',
    async (kind, name, base) => {
      const { client, fetchImpl } = clientAnswering({ data: SHARED });
      await client.shareRecord(kind, name, ['p-1']);
      expect(fetchImpl.mock.calls[0]?.[0]).toBe(`${base}/share`);
      expect(JSON.parse(fetchImpl.mock.calls[0]?.[1]?.body as string)).toEqual({ with: ['p-1'] });
    },
  );

  it.each(PATHS)('unshareRecord(%s) POSTs its unshare route', async (kind, name, base) => {
    const { client, fetchImpl } = clientAnswering({ data: SHARED });
    await client.unshareRecord(kind, name);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(`${base}/unshare`);
    expect(fetchImpl.mock.calls[0]?.[1]?.method).toBe('POST');
  });

  it('throws ApiSchemaError LOUDLY on a shared-record answer with no visibility', async () => {
    const { client } = clientAnswering({ data: { name: 'x', shared_with: '*' } });
    await expect(client.shareRecord('preset', 'x', '*')).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
