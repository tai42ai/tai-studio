/**
 * Transport-level tests for the connectors client methods: each one's URL (with its id
 * encoded), HTTP method and body, the parse of its answer, and an `ApiSchemaError` on a
 * drifting one. A fake `fetch` records each request and returns a canned body.
 */
import { describe, expect, it, vi } from 'vitest';

import catalog from '../../fixtures/redacted/connectors.json';
import { type ApiConfig, ApiSchemaError } from '../index';
import { createApiClient } from './index';

interface Captured {
  readonly url: string;
  readonly method: string;
  readonly body: unknown;
}

function harness(data: unknown, status = 200) {
  const captured: Captured[] = [];
  const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    captured.push({
      url: url as string,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    return Promise.resolve(
      new Response(JSON.stringify({ data }), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  return { client: createApiClient(config), captured };
}

const [marketplace, connectable, custom] = catalog.connectors;

const detailOf = (facts: Record<string, unknown>) => ({
  ...custom,
  tools: [
    {
      sub_service: 'default',
      name: 'search',
      served_name: 'team_notes__search',
      offered: true,
      skipped: null,
    },
  ],
  lines: { about: null, connect: null },
  ...facts,
});

describe('connectors client: reads', () => {
  it('listConnectors GETs the list with its categories, types and redirect URLs', async () => {
    const { client, captured } = harness(catalog);
    const out = await client.listConnectors();
    expect(captured[0]).toEqual({ method: 'GET', url: '/api/connectors', body: undefined });
    expect(out).toEqual(catalog);
  });

  it('listConnectors tells a connector the caller may only connect from one in their reach', async () => {
    const { client } = harness(catalog);
    const { connectors } = await client.listConnectors();
    expect(connectors.map((connector) => 'connectable' in connector)).toEqual([false, true, false]);
  });

  it('listConnectors refuses a connector with no ways', async () => {
    const { ways: _dropped, ...wayless } = marketplace ?? {};
    const { client } = harness({ ...catalog, connectors: [wayless] });
    await expect(client.listConnectors()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('getConnector refuses a tool that does not say whether it is offered', async () => {
    const [tool] = detailOf({}).tools;
    const { client } = harness(detailOf({ tools: [{ ...tool, offered: null }] }));
    await expect(client.getConnector('team_notes')).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it("getConnector carries a custom connector's tools, definition and credential", async () => {
    const detail = detailOf({
      definition: {
        url: 'https://mcp.example.com/mcp',
        headers: { 'X-Org': 'acme' },
        packages: ['one'],
        accounts: [{ id: 'github', display_name: null, owner_display_name: null }],
        values: [{ name: 'region', secret: false, owner_display_name: 'Alice' }],
      },
      credential: {
        kind: 'oauth',
        issuer: 'https://login.example.com',
        resource: 'https://mcp.example.com',
        scopes: ['read'],
        registration_published: false,
        client_document_accepted: false,
        client: { client_id: 'app-1', token_endpoint_auth_method: 'none' },
      },
    });
    const { client, captured } = harness(detail);
    expect(await client.getConnector('team notes')).toEqual(detail);
    expect(captured[0]).toMatchObject({ method: 'GET', url: '/api/connectors/team%20notes' });
  });

  it("getConnector answers a marketplace connector's custom facts as null", async () => {
    const { client } = harness({ ...marketplace, tools: [] });
    expect(await client.getConnector('github')).toMatchObject({
      definition: null,
      credential: null,
      lines: null,
    });
  });

  it('getConnector keeps the view of a connector the caller may only connect', async () => {
    const { client } = harness(connectable);
    expect(await client.getConnector('shared_docs_1b2c3d4e')).toEqual(connectable);
  });

  it('discoverConnector POSTs the URL and answers a server with no sign-in', async () => {
    const found = { sign_in: null, name_hint: 'Notes' };
    const { client, captured } = harness(found);
    expect(await client.discoverConnector('https://mcp.example.com/mcp')).toEqual(found);
    expect(captured[0]).toEqual({
      method: 'POST',
      url: '/api/connectors/discover',
      body: { url: 'https://mcp.example.com/mcp' },
    });
  });
});

describe('connectors client: the acts of a maker', () => {
  it('createConnector POSTs the body and answers the connector', async () => {
    const { client, captured } = harness(custom, 201);
    const body = {
      name: 'team_notes',
      display_name: 'Team notes',
      type: 'mcp-url',
      definition: { url: 'https://mcp.example.com/mcp' },
      credential: { kind: 'form' as const, fields: [{ name: 'X-Key', label: 'Key' }] },
      with: '*' as const,
    };
    expect(await client.createConnector(body)).toEqual(custom);
    expect(captured[0]).toEqual({ method: 'POST', url: '/api/connectors', body });
  });

  it('editConnector PUTs the fields given alone and answers how many connections it ended', async () => {
    const edited = { connector: custom, revoked_connections: 2 };
    const { client, captured } = harness(edited);
    expect(await client.editConnector('team_notes', { exclude_tools: [] })).toEqual(edited);
    expect(captured[0]).toEqual({
      method: 'PUT',
      url: '/api/connectors/team_notes',
      body: { exclude_tools: [] },
    });
  });

  it('deleteConnector DELETEs and answers how many connections it ended', async () => {
    const { client, captured } = harness({ revoked_connections: 1 });
    expect(await client.deleteConnector('team_notes')).toEqual({ revoked_connections: 1 });
    expect(captured[0]).toMatchObject({ method: 'DELETE', url: '/api/connectors/team_notes' });
  });

  it('shareConnector POSTs whom it names, unshareConnector no body', async () => {
    const { client, captured } = harness(custom);
    await client.shareConnector('team_notes', { with: ['bob'] });
    await client.unshareConnector('team_notes');
    expect(captured).toEqual([
      { method: 'POST', url: '/api/connectors/team_notes/share', body: { with: ['bob'] } },
      { method: 'POST', url: '/api/connectors/team_notes/unshare', body: undefined },
    ]);
  });
});

describe('connectors client: client credentials', () => {
  const VENDOR_APP = {
    client_id: 'app-1',
    issuer: 'https://auth.example.com',
    secret_set: true,
    token_endpoint_auth_method: 'client_secret_post',
  };
  const VENDOR_APP_URL = '/api/connectors/acme%2Fnotes/vendor-app';

  it('getVendorApp GETs the vendor app by its encoded connector', async () => {
    const { client, captured } = harness(VENDOR_APP);
    expect(await client.getVendorApp('acme/notes')).toEqual(VENDOR_APP);
    expect(captured[0]).toMatchObject({ method: 'GET', url: VENDOR_APP_URL });
  });

  it('setVendorApp PUTs the credentials and answers whether a secret is set', async () => {
    const { client, captured } = harness(VENDOR_APP);
    const body = { client_id: 'app-1', client_secret: 'hush', issuer: 'https://auth.example.com' };
    expect(await client.setVendorApp('acme/notes', body)).toEqual(VENDOR_APP);
    expect(captured[0]).toEqual({ method: 'PUT', url: VENDOR_APP_URL, body });
  });

  it('deleteVendorApp answers the one removed, one whose secret no key opened too', async () => {
    const unread = { ...VENDOR_APP, secret_set: null, token_endpoint_auth_method: null };
    const { client, captured } = harness(unread);
    expect(await client.deleteVendorApp('acme/notes')).toEqual(unread);
    expect(captured[0]).toMatchObject({ method: 'DELETE', url: VENDOR_APP_URL });
  });

  it('getVendorAppDiscovery GETs the sign-in services and the redirect URIs', async () => {
    const discovery = {
      authorization_servers: ['https://auth.example.com'],
      automatic_client: 'none',
      client_set: false,
      redirect_uris: ['https://studio.example.com/oauth-callback.html'],
    };
    const { client, captured } = harness(discovery);
    expect(await client.getVendorAppDiscovery('acme/notes')).toEqual(discovery);
    expect(captured[0]).toMatchObject({ method: 'GET', url: `${VENDOR_APP_URL}/discovery` });
  });
});
