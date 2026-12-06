/**
 * Transport-level tests for `listAgents`: URL, HTTP method, the `{ data }` envelope unwrap
 * onto the template entry, a LOUD error on a 4xx `{error}` and an `ApiSchemaError` on a
 * drifting response. A fake `fetch` records each request and returns a canned body.
 */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiError, ApiSchemaError } from '../index';
import { createApiClient } from './index';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface Captured {
  url: string;
  method: string;
}

function urlString(url: RequestInfo | URL): string {
  if (typeof url === 'string') return url;
  if (url instanceof URL) return url.href;
  return url.url;
}

function harness(responder: () => Response) {
  const captured: Captured[] = [];
  const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    captured.push({ url: urlString(url), method: init?.method ?? 'GET' });
    return Promise.resolve(responder());
  });
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  return { client: createApiClient(config), captured };
}

describe('agents list client transport', () => {
  it('listAgents GETs /api/agents and parses { items, total } of template entries', async () => {
    const entry = {
      name: 'planner',
      kind: 'claude-code',
      version: 3,
      owner: 'alice',
      visibility: 'shared',
      shared_with: '*',
      enabled: true,
    };
    const { client, captured } = harness(() =>
      jsonResponse({ data: { items: [entry], total: 1 } }),
    );
    const out = await client.listAgents();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/agents');
    expect(out).toEqual({ items: [entry], total: 1 });
  });

  it('throws ApiSchemaError LOUDLY on an entry missing its owner', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          items: [
            {
              name: 'planner',
              kind: 'claude-code',
              version: 1,
              visibility: 'private',
              shared_with: null,
              enabled: true,
            },
          ],
          total: 1,
        },
      }),
    );
    await expect(client.listAgents()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('surfaces a 4xx { error } from the agents route as a LOUD ApiError', async () => {
    const { client } = harness(() => jsonResponse({ error: 'agent registry unavailable' }, 503));
    await expect(client.listAgents()).rejects.toBeInstanceOf(ApiError);
  });

  it('throws ApiSchemaError LOUDLY on a drifting list (total missing)', async () => {
    const { client } = harness(() => jsonResponse({ data: { items: [] } }));
    await expect(client.listAgents()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
