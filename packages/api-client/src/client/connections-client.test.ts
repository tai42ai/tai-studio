/**
 * Transport-level tests for the connections client methods: `listConnectors`,
 * `listConnections`, `getConnection`, `startConnect`, `deleteConnection`,
 * `reconnectConnection`, `setSubServices`, `shareConnection`, `unshareConnection`,
 * `completeOAuth` and `reencryptTokens` — URL (+ id encoding), HTTP method, request-body
 * shaping, the `{ data }` envelope unwrap (including the connect-start and oauth-complete
 * unions), and a LOUD error on a 4xx `{error}` plus an `ApiSchemaError` on a drifting
 * response. A fake `fetch` records each request and returns a canned body.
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
  body: unknown;
}

function urlString(url: RequestInfo | URL): string {
  if (typeof url === 'string') return url;
  if (url instanceof URL) return url.href;
  return url.url;
}

function harness(responder: () => Response) {
  const captured: Captured[] = [];
  const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    captured.push({
      url: urlString(url),
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    return responder();
  });
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  return { client: createApiClient(config), captured };
}

const connector = {
  id: 'github',
  item: 'tai42/mcp-github',
  display_name: 'GitHub',
  description: 'Source control',
  icon_url: 'https://example.test/gh.svg',
  category: 'dev',
  cardinality: 'one',
  ways: [
    { id: 'oauth', label: 'Sign in with GitHub', kind: 'oauth', fields: [] },
    {
      id: 'token',
      label: 'Access token',
      kind: 'form',
      fields: [{ key: 'TOKEN', label: 'Token', target: 'env', required: true, secret: true }],
    },
  ],
  sub_services: [
    { id: 'repo', display_name: 'Repositories', description: 'Repo access', scopes: ['repo'] },
  ],
};

const connection = {
  connection_id: 'conn_1',
  connector_id: 'github',
  way: 'oauth',
  kind: 'oauth',
  owner: 'alice',
  visibility: 'private',
  state: 'connected',
  holds_slot: true,
  account_identity: 'octocat',
  enabled_sub_services: ['repo'],
  granted_scopes: ['repo'],
  created_at: '2026-07-11T00:00:00Z',
};

const authorize = { flow_id: 'f1', authorize_url: 'https://idp.example.test/authorize?f=f1' };

describe('connections client transport', () => {
  it('listConnectors GETs the connectors route and parses the catalog + category groupings', async () => {
    const categories = [{ id: 'dev', display_name: 'Developer tools', sort_order: 1 }];
    const { client, captured } = harness(() =>
      jsonResponse({ data: { connectors: [connector], categories } }),
    );
    const out = await client.listConnectors();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/connections/connectors');
    expect(out.connectors[0]?.ways.map((way) => way.id)).toEqual(['oauth', 'token']);
    expect(out.categories).toEqual(categories);
  });

  it('throws ApiSchemaError LOUDLY on a connector with no ways', async () => {
    const { ways: _dropped, ...wayless } = connector;
    const { client } = harness(() =>
      jsonResponse({ data: { connectors: [wayless], categories: [] } }),
    );
    await expect(client.listConnectors()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('listConnections GETs the collection and parses { items, total, unhealthy }', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { items: [connection], total: 1, unhealthy: 0 } }),
    );
    const out = await client.listConnections();
    expect(captured[0]?.url).toBe('/api/connections');
    expect(out.total).toBe(1);
    expect(out.items[0]?.state).toBe('connected');
    expect(out.items[0]?.scopes_wanted).toEqual([]);
  });

  it('refuses a connections listing without its unhealthy count', async () => {
    const { client } = harness(() => jsonResponse({ data: { items: [connection], total: 1 } }));
    await expect(client.listConnections()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('getConnection GETs the id-encoded route and parses the probed unreachable sub-services', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { ...connection, unreachable_sub_services: ['repo'] } }),
    );
    const out = await client.getConnection('conn_1');
    expect(captured[0]?.url).toBe('/api/connections/conn_1');
    expect(out.unreachable_sub_services).toEqual(['repo']);
  });

  it('startConnect POSTs the chosen way and parses the oauth authorize variant', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: authorize }));
    const out = await client.startConnect({
      connector_id: 'github',
      way: 'oauth',
      return_url: '/r',
    });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/connections/start');
    expect(captured[0]?.body).toEqual({ connector_id: 'github', way: 'oauth', return_url: '/r' });
    expect(out).toEqual(authorize);
  });

  it("startConnect parses a form way's record with what the flow says of its ask", async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { ...connection, way: 'token', kind: 'form', ask_held: 'ask_1' } }),
    );
    const out = await client.startConnect({
      connector_id: 'github',
      way: 'token',
      fields: { TOKEN: 'x' },
      ask: 'ask_1',
    });
    expect(captured[0]?.body).toEqual({
      connector_id: 'github',
      way: 'token',
      fields: { TOKEN: 'x' },
      ask: 'ask_1',
    });
    expect(out).toMatchObject({ connection_id: 'conn_1', ask_held: 'ask_1', ask_closed: null });
  });

  it('deleteConnection DELETEs the id-encoded route and parses the revoke outcome', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          connection_id: 'conn_1',
          upstream_revoke_outcome: 'success',
          upstream_revoke_status: 200,
        },
      }),
    );
    const out = await client.deleteConnection('conn_1');
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe('/api/connections/conn_1');
    expect(out.upstream_revoke_outcome).toBe('success');
  });

  it('shareConnection POSTs the whole deployment to the share route', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { name: 'conn_1', shared_with: '*', visibility: 'shared' } }),
    );
    const out = await client.shareConnection('conn_1');
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/connections/conn_1/share');
    expect(captured[0]?.body).toEqual({ with: '*' });
    expect(out.visibility).toBe('shared');
  });

  it('unshareConnection POSTs no body to the unshare route', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { name: 'conn_1', shared_with: null, visibility: 'private' } }),
    );
    const out = await client.unshareConnection('conn_1');
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/connections/conn_1/unshare');
    expect(captured[0]?.body).toBeUndefined();
    expect(out.visibility).toBe('private');
  });

  it('reconnectConnection POSTs the way args to the reconnect route', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: authorize }));
    await client.reconnectConnection('conn_1', { way: 'oauth', return_url: '/r' });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/connections/conn_1/reconnect');
    expect(captured[0]?.body).toEqual({ way: 'oauth', return_url: '/r' });
  });

  it('setSubServices PUTs the new selection to the sub-services route', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          connection_id: 'conn_1',
          enabled_sub_services: ['repo'],
          consent_required: false,
          flow_id: null,
          authorize_url: null,
        },
      }),
    );
    const out = await client.setSubServices('conn_1', {
      enabled_sub_services: ['repo'],
      return_url: '/r',
    });
    expect(captured[0]?.method).toBe('PUT');
    expect(captured[0]?.url).toBe('/api/connections/conn_1/sub-services');
    expect(captured[0]?.body).toEqual({ enabled_sub_services: ['repo'], return_url: '/r' });
    expect(out.consent_required).toBe(false);
  });

  it('completeOAuth POSTs { state, code } and parses the success variant of the union', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { kind: 'success', connection_id: 'conn_1', return_url: '/done' } }),
    );
    const out = await client.completeOAuth('st', 'cd');
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/connections/oauth/complete');
    // `error` is omitted, so JSON.stringify drops it — the body carries state + code only.
    expect(captured[0]?.body).toEqual({ state: 'st', code: 'cd' });
    expect(out.kind).toBe('success');
  });

  it("completeOAuth sends the redirect's iss when it has one", async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { kind: 'failed', reason: 'IssuerMismatch' } }),
    );
    await client.completeOAuth('st', 'cd', undefined, 'https://login.example.com');
    expect(captured[0]?.body).toEqual({
      state: 'st',
      code: 'cd',
      iss: 'https://login.example.com',
    });
  });

  it('completeOAuth parses the cancelled variant and carries the error through the body', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { kind: 'cancelled', message: 'user cancelled' } }),
    );
    const out = await client.completeOAuth('st', 'cd', 'access_denied');
    expect(captured[0]?.body).toEqual({ state: 'st', code: 'cd', error: 'access_denied' });
    expect(out.kind).toBe('cancelled');
  });

  it('reencryptTokens POSTs no body and parses the counts with the failed rows named', async () => {
    const report = {
      scanned: 3,
      reencrypted: 1,
      skipped: 1,
      failed: 1,
      failed_connection_ids: ['conn_1'],
      clients_scanned: 1,
      clients_reencrypted: 1,
      clients_skipped: 0,
      clients_failed: 0,
      failed_client_row_ids: [],
      cas_retries: 0,
    };
    const { client, captured } = harness(() => jsonResponse({ data: report }));
    expect(await client.reencryptTokens()).toEqual(report);
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/connections/tokens/reencrypt');
    expect(captured[0]?.body).toBeUndefined();
  });

  it('surfaces a 4xx { error } from a failed connect as a LOUD ApiError', async () => {
    const { client } = harness(() => jsonResponse({ error: "connector 'ghost' unknown" }, 404));
    await expect(client.startConnect({ connector_id: 'ghost' })).rejects.toBeInstanceOf(ApiError);
  });

  // A `.`/`..`/absolute/empty connection id would be collapsed by the browser URL
  // parser and silently retarget the request, so the id→path encoder rejects it at
  // the client boundary before any request leaves.
  it('rejects an unsafe connection id before any request, still encodes a legit one', async () => {
    const rule = /path segment must not be/;
    const { client, captured } = harness(() => jsonResponse({ data: connection }));
    expect(() => client.getConnection('..')).toThrow(rule);
    expect(() => client.getConnection('.')).toThrow(rule);
    expect(() => client.getConnection('')).toThrow(rule);
    expect(() => client.deleteConnection('..')).toThrow(rule);
    expect(() => client.reconnectConnection('..', {})).toThrow(rule);
    expect(() => client.setSubServices('..', { enabled_sub_services: ['repo'] })).toThrow(rule);
    expect(captured).toHaveLength(0);
    await client.getConnection('conn 1');
    expect(captured[0]?.url).toBe('/api/connections/conn%201');
  });
});
