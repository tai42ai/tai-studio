/**
 * Transport-level tests for the auth client methods: scopes
 * (`listScopes`, `addUrlToScope`, `removeUrlFromScope`, `removeScope`), the
 * route catalog (`listAuthRoutes`, `listPublicRoutes`, `pinRoutePublic`,
 * `unpinPublicRoute`), and api keys (`listTokensPayload`, `createApiKey`,
 * `editApiKey`, `revokeApiKey`) — URL (+ id encoding), HTTP method, request-body
 * shaping (in particular the full policy-authoring body createApiKey/editApiKey
 * send), the `{ data }` envelope unwrap, and the loud 400 validation failure the
 * policy-authoring flow depends on. A fake `fetch` records each request.
 */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiError, type ApiKeyBody, ApiSchemaError } from '../index';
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

describe('auth scopes client transport', () => {
  it('listScopes GETs the scopes route and parses the url → scope_id map', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { 'https://api.test/a': 'scope_1' } }),
    );
    const out = await client.listScopes();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/auth/scopes');
    expect(out).toEqual({ 'https://api.test/a': 'scope_1' });
  });

  it('addUrlToScope POSTs the body and parses the scope the write emptied and its rewritten-keys count', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          scope_id: 'scope_1',
          url: 'https://api.test/a',
          emptied_scope: 'scope_2',
          rewritten_keys: 2,
        },
      }),
    );
    const out = await client.addUrlToScope({
      scope_id: 'scope_1',
      url: 'https://api.test/a',
      pattern: '.*',
    });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/auth/scopes');
    expect(captured[0]?.body).toEqual({
      scope_id: 'scope_1',
      url: 'https://api.test/a',
      pattern: '.*',
    });
    expect(out).toEqual({
      scope_id: 'scope_1',
      url: 'https://api.test/a',
      emptied_scope: 'scope_2',
      rewritten_keys: 2,
    });
  });

  it('removeUrlFromScope DELETEs the urls route with { url } and parses the emptied scope', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: { url: 'https://api.test/a', emptied_scope: 'scope_1', rewritten_keys: 1 },
      }),
    );
    const out = await client.removeUrlFromScope({ url: 'https://api.test/a' });
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe('/api/auth/scopes/urls');
    expect(captured[0]?.body).toEqual({ url: 'https://api.test/a' });
    expect(out).toEqual({
      url: 'https://api.test/a',
      emptied_scope: 'scope_1',
      rewritten_keys: 1,
    });
  });

  it('removeScope DELETEs the id-encoded scope route and parses the rewritten-keys count', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { scope_id: 'scope 1', rewritten_keys: 2 } }),
    );
    const out = await client.removeScope('scope 1');
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe('/api/auth/scopes/scope%201');
    expect(out.rewritten_keys).toBe(2);
  });

  // A `.`/`..`/absolute/empty scope id would be collapsed by the browser URL parser
  // and silently retarget the request, so the id→path encoder rejects it at the
  // client boundary before any request leaves.
  it('rejects an unsafe scope id before any request, still encodes a legit one', async () => {
    const rule = /path segment must not be/;
    const { client, captured } = harness(() =>
      jsonResponse({ data: { scope_id: 'scope 1', rewritten_keys: 0 } }),
    );
    expect(() => client.removeScope('..')).toThrow(rule);
    expect(() => client.removeScope('.')).toThrow(rule);
    expect(() => client.removeScope('')).toThrow(rule);
    expect(captured).toHaveLength(0);
    await client.removeScope('scope 1');
    expect(captured[0]?.url).toBe('/api/auth/scopes/scope%201');
  });
});

describe('auth route-catalog client transport', () => {
  it('listAuthRoutes GETs the routes catalog and parses each mapping + its feature-tag join', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: [
          {
            path: '/api/tools',
            methods: ['GET'],
            mapped: 'scope_1',
            tags: ['tools'],
            summary: 'List the registered tools.',
            action: 'read',
            declared_public: false,
            role_reach: 'level',
          },
          {
            path: '/api/backup/export',
            methods: ['POST'],
            mapped: null,
            tags: ['backup'],
            summary: 'Export a backup.',
            action: 'fenced',
            declared_public: false,
            role_reach: 'admin_only',
          },
        ],
      }),
    );
    const out = await client.listAuthRoutes();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/auth/routes');
    expect(out[1]?.mapped).toBeNull();
    // The join fields the Roles grant editor groups by: the feature tags + the role reach.
    expect(out[0]?.tags).toEqual(['tools']);
    expect(out[0]?.action).toBe('read');
    expect(out[1]?.action).toBe('fenced');
    expect(out[0]?.role_reach).toBe('level');
    expect(out[1]?.role_reach).toBe('admin_only');
  });

  it('listPublicRoutes GETs the public-routes route and parses the pinned url list', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: ['/api/health', '/metrics'] }));
    const out = await client.listPublicRoutes();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/auth/public-routes');
    expect(out).toEqual(['/api/health', '/metrics']);
  });

  it('pinRoutePublic POSTs { url, pattern } and parses an answer that emptied no scope', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { url: '/api/health', emptied_scope: null, rewritten_keys: 0 } }),
    );
    const out = await client.pinRoutePublic({ url: '/api/health', pattern: '/api/health.*' });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/auth/public-routes');
    expect(captured[0]?.body).toEqual({ url: '/api/health', pattern: '/api/health.*' });
    expect(out).toEqual({ url: '/api/health', emptied_scope: null, rewritten_keys: 0 });
  });

  it('unpinPublicRoute DELETEs the public-routes route with the { url } body', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: { url: '/api/health' } }));
    const out = await client.unpinPublicRoute('/api/health');
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe('/api/auth/public-routes');
    expect(captured[0]?.body).toEqual({ url: '/api/health' });
    expect(out.url).toBe('/api/health');
  });

  it('maps an unpin of an absent/scope-mapped url to a LOUD 404 ApiError', async () => {
    const { client } = harness(() => jsonResponse({ error: 'url is not pinned public' }, 404));
    await expect(client.unpinPublicRoute('/api/x')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('auth api-key client transport', () => {
  it('listTokensPayload GETs the tokens route and parses the key rows', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: [
          {
            user_id: 'u1',
            description: 'deploy key',
            scopes: ['deploy'],
            policy_data: { limit: 5 },
            condition: { content: '.context.used < .policy.limit' },
          },
        ],
      }),
    );
    const out = await client.listTokensPayload();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/auth/tokens-payload');
    expect(out[0]?.user_id).toBe('u1');
    // `policy_data` rides through opaque (the picker reads the mint fingerprint from it).
    expect(out[0]?.policy_data).toEqual({ limit: 5 });
  });

  it('passes policy_data through opaque, including a nested key_fingerprint', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: [
          {
            user_id: 'u1',
            description: 'deploy key',
            scopes: ['deploy'],
            policy_data: { key_fingerprint: 'kf-9f2c1d' },
          },
        ],
      }),
    );
    const out = await client.listTokensPayload();
    expect(out[0]?.policy_data).toEqual({ key_fingerprint: 'kf-9f2c1d' });
  });

  it('throws ApiSchemaError LOUDLY on a key row without its user_id', async () => {
    const { client } = harness(() =>
      jsonResponse({ data: [{ description: 'x', scopes: [], policy_data: {} }] }),
    );
    await expect(client.listTokensPayload()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('createApiKey POSTs the FULL policy-authoring body and returns the raw key string', async () => {
    const body: ApiKeyBody = {
      user_id: 'u1',
      description: 'deploy key',
      scopes: ['deploy', 'read'],
      policy_data: { limit: 5 },
      condition: { content: '.context.used < .policy.limit', kwargs: { tier: 'pro' } },
    };
    // The mint reply carries the raw key AND its per-mint fingerprint; createApiKey
    // returns just the raw key string (the fingerprint is read from the tokens payload).
    const { client, captured } = harness(() =>
      jsonResponse({ data: { api_key: 'sk-abc123', key_fingerprint: 'kf-abc123' } }),
    );
    const out = await client.createApiKey(body);
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/auth/api-keys');
    // The whole policy body must reach the wire — the policy-authoring flow is
    // blind to any dropped field.
    expect(captured[0]?.body).toEqual(body);
    expect(out).toBe('sk-abc123');
  });

  it('createApiKey surfaces a 400 policy-validation failure as a LOUD ApiError', async () => {
    const { client } = harness(() =>
      jsonResponse({ error: 'condition failed to compile: unexpected token' }, 400),
    );
    await expect(
      client.createApiKey({
        user_id: 'u1',
        description: 'x',
        scopes: [],
        condition: { content: '.broken (' },
      }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('editApiKey PUTs the full body (minus user_id) to the id-encoded route', async () => {
    const body: Omit<ApiKeyBody, 'user_id'> = {
      description: 'rotated',
      scopes: ['deploy'],
      policy_data: null,
      condition: { id: 'tmpl_1', kwargs: { tier: 'free' } },
    };
    const { client, captured } = harness(() =>
      jsonResponse({ data: { user_id: 'u 1', updated: true } }),
    );
    const out = await client.editApiKey('u 1', body);
    expect(captured[0]?.method).toBe('PUT');
    expect(captured[0]?.url).toBe('/api/auth/api-keys/u%201');
    expect(captured[0]?.body).toEqual(body);
    expect(out.updated).toBe(true);
  });

  it('editApiKey surfaces a 400 policy-validation failure as a LOUD ApiError', async () => {
    const { client } = harness(() => jsonResponse({ error: 'invalid condition template id' }, 400));
    await expect(
      client.editApiKey('u1', { description: 'x', scopes: [], condition: { id: 'ghost' } }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('revokeApiKey DELETEs the id-encoded route and parses the revoked flag', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { user_id: 'u1', revoked: true } }),
    );
    const out = await client.revokeApiKey('u1');
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe('/api/auth/api-keys/u1');
    expect(out.revoked).toBe(true);
  });

  it('throws ApiSchemaError LOUDLY on a drifting edit result (updated missing)', async () => {
    const { client } = harness(() => jsonResponse({ data: { user_id: 'u1' } }));
    await expect(client.editApiKey('u1', { description: 'x', scopes: [] })).rejects.toBeInstanceOf(
      ApiSchemaError,
    );
  });

  // A `.`/`..`/absolute/empty user id would be collapsed by the browser URL parser
  // and silently retarget the request, so the id→path encoder rejects it at the
  // client boundary before any request leaves.
  it('rejects an unsafe user id before any request, still encodes a legit one', async () => {
    const rule = /path segment must not be/;
    const { client, captured } = harness(() =>
      jsonResponse({ data: { user_id: 'u 1', updated: true } }),
    );
    expect(() => client.revokeApiKey('..')).toThrow(rule);
    expect(() => client.revokeApiKey('.')).toThrow(rule);
    expect(() => client.revokeApiKey('')).toThrow(rule);
    expect(() => client.editApiKey('..', { description: 'x', scopes: [] })).toThrow(rule);
    expect(captured).toHaveLength(0);
    await client.editApiKey('u 1', { description: 'x', scopes: [] });
    expect(captured[0]?.url).toBe('/api/auth/api-keys/u%201');
  });
});

describe('auth roles client transport', () => {
  // A full role body as the roles routes echo it (the base-tier ceiling fields are
  // READ-ONLY here; only `grants` + `description` are editable).
  const editorBody = {
    name: 'editor',
    description: 'read + write on granted feature groups',
    scopes: ['*'],
    condition: { content: '.foo' },
    base_tier: 'editor',
    allow_all: false,
    grants: { tools: 'write', config: 'read' },
  };

  it('listRoles GETs the roles route and parses each full role body + grant map', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: [
          editorBody,
          {
            name: 'admin',
            description: 'full access',
            scopes: ['*'],
            condition: null,
            base_tier: null,
            allow_all: true,
            grants: {},
          },
        ],
      }),
    );
    const out = await client.listRoles();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/auth/roles');
    expect(out[0]?.grants).toEqual({ tools: 'write', config: 'read' });
    expect(out[1]?.allow_all).toBe(true);
  });

  it('rejects (loudly) a role whose grant level is outside none/read/write', async () => {
    const { client } = harness(() =>
      jsonResponse({ data: [{ ...editorBody, grants: { tools: 'admin' } }] }),
    );
    await expect(client.listRoles()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('createRole POSTs the create body (name + base tier + grant map)', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: editorBody }));
    const out = await client.createRole({
      name: 'releaser',
      description: 'ships',
      base_tier: 'editor',
      grants: { tools: 'write' },
    });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/auth/roles');
    expect(captured[0]?.body).toEqual({
      name: 'releaser',
      description: 'ships',
      base_tier: 'editor',
      grants: { tools: 'write' },
    });
    expect(out.name).toBe('editor');
  });

  it('updateRole PUTs the (omit-means-keep) grant map to the name-encoded route', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: editorBody }));
    const out = await client.updateRole('ci runner', { grants: { tools: 'read' } });
    expect(captured[0]?.method).toBe('PUT');
    expect(captured[0]?.url).toBe('/api/auth/roles/ci%20runner');
    expect(captured[0]?.body).toEqual({ grants: { tools: 'read' } });
    expect(out.grants).toEqual({ tools: 'write', config: 'read' });
  });

  it('deleteRole DELETEs the name-encoded route and parses the deleted flag', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { name: 'releaser', deleted: true } }),
    );
    const out = await client.deleteRole('releaser');
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe('/api/auth/roles/releaser');
    expect(out.deleted).toBe(true);
  });

  it('surfaces a 409 delete-of-assigned-role as a LOUD ApiError', async () => {
    const { client } = harness(() =>
      jsonResponse({ error: 'role is still assigned to 2 principals' }, 409),
    );
    await expect(client.deleteRole('editor')).rejects.toBeInstanceOf(ApiError);
  });

  it('listRoleVersions GETs the versions route and parses the history + audit', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          versions: [
            {
              version: 2,
              body: editorBody,
              tags: [],
              created_at: '2026-07-21T00:00:00Z',
              is_current: true,
            },
          ],
          audit: [
            {
              version: 2,
              body: { action: 'update', actor: 'admin', before: null, after: editorBody },
              tags: [],
              created_at: '2026-07-21T00:00:00Z',
              is_current: true,
            },
          ],
        },
      }),
    );
    const out = await client.listRoleVersions('editor');
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/auth/roles/editor/versions');
    expect(out.versions[0]?.is_current).toBe(true);
    expect(out.audit[0]?.body.action).toBe('update');
  });

  it('rollbackRole POSTs { version } to the rollback route and parses the re-pointed body', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: editorBody }));
    const out = await client.rollbackRole('ci runner', 1);
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/auth/roles/ci%20runner/rollback');
    expect(captured[0]?.body).toEqual({ version: 1 });
    expect(out.name).toBe('editor');
  });

  // A `.`/`..`/absolute/empty role name would be collapsed by the browser URL parser
  // and silently retarget the request, so the name→path encoder rejects it first.
  it('rejects an unsafe role name before any request leaves', async () => {
    const rule = /path segment must not be/;
    const { client, captured } = harness(() => jsonResponse({ data: editorBody }));
    expect(() => client.updateRole('..', { grants: {} })).toThrow(rule);
    expect(() => client.deleteRole('.')).toThrow(rule);
    expect(() => client.rollbackRole('', 1)).toThrow(rule);
    expect(captured).toHaveLength(0);
  });
});

describe('auth members client transport', () => {
  it('listMembers GETs the directory and parses members + invites with their platform joins', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          members: [
            {
              id: 'p-1',
              email: 'alice@example.test',
              role: 'editor',
              created_at: '2026-07-21T00:00:00Z',
              principals: [
                { user_id: 'u-alice', display_name: 'Name', disabled: false, role: 'editor' },
              ],
              disabled: false,
              handle: 'prov:alice',
              provider_name: 'Alpha',
              action_keys: ['act-1'],
            },
          ],
          invites: [
            {
              id: 'i-1',
              email: 'bob@example.test',
              role: 'viewer',
              created_at: '2026-07-21T00:00:00Z',
              expires_at: '2026-07-28T00:00:00Z',
              handle: 'prov:bob',
              provider_name: 'Alpha',
              action_keys: ['act-2'],
            },
          ],
        },
      }),
    );
    const out = await client.listMembers();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/auth/members');
    // The per-principal state and the opaque routing tokens ride through the join.
    expect(out.members[0]?.principals[0]?.disabled).toBe(false);
    expect(out.members[0]?.principals[0]?.role).toBe('editor');
    expect(out.members[0]?.action_keys).toEqual(['act-1']);
    expect(out.members[0]?.provider_name).toBe('Alpha');
    expect(out.invites[0]?.provider_name).toBe('Alpha');
    expect(out.invites[0]?.handle).toBe('prov:bob');
  });

  it('throws ApiSchemaError LOUDLY on a member row missing its handle join', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          members: [
            {
              id: 'p-1',
              email: 'alice@example.test',
              role: 'editor',
              created_at: '2026-07-21T00:00:00Z',
              principals: [],
              disabled: true,
              provider_name: 'Alpha',
              action_keys: [],
            },
          ],
          invites: [],
        },
      }),
    );
    await expect(client.listMembers()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('listMemberActions GETs the catalog and parses each descriptor + its JSON schemas', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          actions: [
            {
              key: 'act-1',
              label: 'Disable',
              provider_name: 'Alpha',
              scope: 'member_row',
              destructive: true,
              ends_account: null,
              input_schema: { type: 'object', properties: {} },
              result_schema: { type: 'object' },
            },
          ],
        },
      }),
    );
    const out = await client.listMemberActions();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/auth/member-actions');
    expect(out.actions[0]?.scope).toBe('member_row');
    expect(out.actions[0]?.provider_name).toBe('Alpha');
    // The input/result JSON Schemas ride through opaque — Studio renders from them.
    expect(out.actions[0]?.input_schema).toEqual({ type: 'object', properties: {} });
  });

  it('rejects (loudly) a descriptor whose scope is outside the declared placements', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          actions: [
            {
              key: 'act-1',
              label: 'x',
              scope: 'sidebar',
              destructive: false,
              ends_account: null,
              input_schema: {},
              result_schema: {},
            },
          ],
        },
      }),
    );
    await expect(client.listMemberActions()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('invokeMemberAction POSTs the opaque { action_key, target_handle, input } body and parses the carried result', async () => {
    const body = { action_key: 'act-1', target_handle: 'prov:alice', input: { note: 'n' } };
    const { client, captured } = harness(() =>
      jsonResponse({ data: { result: { status: 'ok' } } }),
    );
    const out = await client.invokeMemberAction(body);
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/auth/member-actions/invoke');
    expect(captured[0]?.body).toEqual(body);
    // The result rides through opaque — rendered through the action's result_schema.
    expect(out.result).toEqual({ status: 'ok' });
  });

  it('invokeMemberAction carries a page-scoped action (null target) and surfaces a 400 LOUDLY', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ error: 'input failed validation' }, 400),
    );
    await expect(
      client.invokeMemberAction({ action_key: 'act-1', target_handle: null, input: {} }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(captured[0]?.body).toEqual({ action_key: 'act-1', target_handle: null, input: {} });
  });
});
