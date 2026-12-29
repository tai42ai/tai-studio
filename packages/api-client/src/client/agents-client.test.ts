/**
 * Transport-level tests for the agents family's sub-client: each method's URL, HTTP method
 * and body, the `{ data }` envelope unwrap onto its wire type, a LOUD error on a 4xx `{error}`
 * and an `ApiSchemaError` on a drifting response. A fake `fetch` records each request and
 * returns a canned body.
 */
import { describe, expect, it, vi } from 'vitest';

import { type AgentTemplateBody, type ApiConfig, ApiError, ApiSchemaError } from '../index';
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
  const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const raw = init?.body;
    captured.push({
      url: urlString(url),
      method: init?.method ?? 'GET',
      body: typeof raw === 'string' ? JSON.parse(raw) : undefined,
    });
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

/** A template's active version as `GET /api/agents/{name}` answers it. */
const TEMPLATE = {
  name: 'planner',
  kind: 'claude-code',
  version: 2,
  instructions: 'Plan the work.',
  environment: { image: null, packages: { apt: [], pip: ['httpx'], npm: [] } },
  skills: [{ name: 'notes.md', source: 'skills/notes.md' }],
  tools: ['docs_*'],
  sandbox_profile: null,
  keep_running: false,
  kind_settings: {},
  owner: 'alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  transferred_at: null,
  transferred_by: null,
};

const BODY: AgentTemplateBody = {
  kind: 'claude-code',
  instructions: 'Plan the work.',
  tools: ['docs_*'],
};

describe('agent template client transport', () => {
  it('getAgent GETs the template by its encoded name', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: TEMPLATE }));
    const out = await client.getAgent('team notes/v2');
    expect(captured[0]).toMatchObject({ method: 'GET', url: '/api/agents/team%20notes%2Fv2' });
    expect(out.version).toBe(2);
    expect(out.tools).toEqual(['docs_*']);
  });

  it('createAgent POSTs its body, the name beside the version fields', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: { ...TEMPLATE, version: 1 } }));
    await client.createAgent({ name: 'planner', ...BODY });
    expect(captured[0]).toEqual({
      method: 'POST',
      url: '/api/agents',
      body: { name: 'planner', ...BODY },
    });
  });

  it('saveAgentVersion POSTs the whole body to the versions route', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: TEMPLATE }));
    await client.saveAgentVersion('planner', BODY);
    expect(captured[0]).toEqual({
      method: 'POST',
      url: '/api/agents/planner/versions',
      body: BODY,
    });
  });

  it('listAgentVersions GETs the history', async () => {
    const version = {
      version: 1,
      body: BODY,
      is_current: true,
      created_at: '2026-01-01T00:00:00Z',
      tags: ['stable'],
    };
    const { client, captured } = harness(() => jsonResponse({ data: [version] }));
    const out = await client.listAgentVersions('planner');
    expect(captured[0]).toMatchObject({ method: 'GET', url: '/api/agents/planner/versions' });
    expect(out[0]?.tags).toEqual(['stable']);
  });

  it('getAgentVersion GETs one version by its number', async () => {
    const version = {
      version: 3,
      body: BODY,
      is_current: false,
      created_at: '2026-01-01T00:00:00Z',
      tags: [],
    };
    const { client, captured } = harness(() => jsonResponse({ data: version }));
    const out = await client.getAgentVersion('team notes', 3);
    expect(captured[0]).toMatchObject({
      method: 'GET',
      url: '/api/agents/team%20notes/versions/3',
    });
    expect(out.version).toBe(3);
    expect(out.body.instructions).toBe('Plan the work.');
  });

  it('setAgentTags PUTs the tags of one version', async () => {
    const answer = { name: 'planner', version: 3, tags: ['stable'] };
    const { client, captured } = harness(() => jsonResponse({ data: answer }));
    expect(await client.setAgentTags('planner', 3, { tags: ['stable'] })).toEqual(answer);
    expect(captured[0]).toEqual({
      method: 'PUT',
      url: '/api/agents/planner/versions/3/tags',
      body: { tags: ['stable'] },
    });
  });

  it('validateAgent POSTs the draft', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: { valid: true } }));
    expect(await client.validateAgent(BODY)).toEqual({ valid: true });
    expect(captured[0]).toEqual({ method: 'POST', url: '/api/agents/validate', body: BODY });
  });

  it('surfaces a refused draft as a LOUD ApiError with its text', async () => {
    const { client } = harness(() => jsonResponse({ error: 'unknown tool docs_*' }, 400));
    await expect(client.validateAgent(BODY)).rejects.toThrow('unknown tool docs_*');
  });

  it('renameAgent POSTs the new name and answers the renamed template', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { ...TEMPLATE, name: 'scheduler' } }),
    );
    const out = await client.renameAgent('planner', { new_name: 'scheduler' });
    expect(out.name).toBe('scheduler');
    expect(captured[0]).toEqual({
      method: 'POST',
      url: '/api/agents/planner/rename',
      body: { new_name: 'scheduler' },
    });
  });

  it('shareAgent POSTs whom the template is shared with', async () => {
    const answer = { name: 'planner', visibility: 'shared', shared_with: ['alice'] };
    const { client, captured } = harness(() => jsonResponse({ data: answer }));
    expect(await client.shareAgent('planner', { with: ['alice'] })).toEqual(answer);
    expect(captured[0]).toEqual({
      method: 'POST',
      url: '/api/agents/planner/share',
      body: { with: ['alice'] },
    });
  });

  it('unshareAgent POSTs no body', async () => {
    const answer = { name: 'planner', visibility: 'private', shared_with: null };
    const { client, captured } = harness(() => jsonResponse({ data: answer }));
    expect(await client.unshareAgent('planner')).toEqual(answer);
    expect(captured[0]).toEqual({
      method: 'POST',
      url: '/api/agents/planner/unshare',
      body: undefined,
    });
  });

  it('rollbackAgent POSTs the version', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: TEMPLATE }));
    await client.rollbackAgent('planner', 1);
    expect(captured[0]).toEqual({
      method: 'POST',
      url: '/api/agents/planner/rollback',
      body: { version: 1 },
    });
  });

  it('deleteAgent DELETEs the template', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: { name: 'planner' } }));
    expect(await client.deleteAgent('planner')).toEqual({ name: 'planner' });
    expect(captured[0]).toMatchObject({ method: 'DELETE', url: '/api/agents/planner' });
  });

  it('surfaces the delete refusal with open sessions as a LOUD ApiError with its text', async () => {
    const { client } = harness(() =>
      jsonResponse({ error: 'agent planner has 2 open sessions' }, 409),
    );
    await expect(client.deleteAgent('planner')).rejects.toThrow(
      'agent planner has 2 open sessions',
    );
  });

  it('listAgentKinds GETs the installed kinds', async () => {
    const kind = {
      name: 'claude-code',
      description: 'A coding agent.',
      capabilities: { custom_image: true, images: false, structured_output: false },
      kind_settings_schema: { type: 'object', properties: {} },
      skills_path: '.claude/skills',
      signin_connector: null,
    };
    const { client, captured } = harness(() => jsonResponse({ data: { items: [kind], total: 1 } }));
    const out = await client.listAgentKinds();
    expect(captured[0]).toMatchObject({ method: 'GET', url: '/api/agent-kinds' });
    expect(out.items[0]?.capabilities.custom_image).toBe(true);
  });

  it('listSkills GETs the installed skills', async () => {
    const skill = { name: 'helper', version: '1.0.0', description: 'Helps.' };
    const { client, captured } = harness(() => jsonResponse({ data: [skill] }));
    expect(await client.listSkills()).toEqual([skill]);
    expect(captured[0]).toMatchObject({ method: 'GET', url: '/api/skills' });
  });

  it('getAgentDefaults GETs the default tools and the default agent file', async () => {
    const defaults = { tools: 'all-readable', instructions: 'line one\nline two' };
    const { client, captured } = harness(() => jsonResponse({ data: defaults }));
    expect(await client.getAgentDefaults()).toEqual(defaults);
    expect(captured[0]).toMatchObject({ method: 'GET', url: '/api/agent-defaults' });
  });

  it('throws ApiSchemaError LOUDLY on defaults missing the instructions', async () => {
    const { client } = harness(() => jsonResponse({ data: { tools: 'all-readable' } }));
    await expect(client.getAgentDefaults()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
