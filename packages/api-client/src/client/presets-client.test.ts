/**
 * Transport-level tests for the single-tier preset + tool-tags client methods:
 * URL/query/method building, the envelope unwrap, and a LOUD `ApiSchemaError` on a
 * drifting response (never a silent coerce). A fake `fetch` records each request
 * and returns a canned body.
 */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiSchemaError } from '../index';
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

const record = {
  owner: 'alice',
  name: 'paris_weather',
  base_tool: 'weather',
  description: 'Paris weather',
  active_version: 1,
  extensions: [],
  output_schema: null,
  input_schema: null,
  input_map: null,
  output_map: null,
  state_binding: null,
  conversions: [],
  conflicted: false,
  conflicted_reason: null,
  displaced_from: null,
  uses: [],
  used_by: [],
};

describe('preset client transport', () => {
  it('listPresets() hits /api/presets with no query', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: [record] }));
    const out = await client.listPresets();
    expect(captured[0]?.url).toBe('/api/presets');
    expect(out[0]?.name).toBe('paris_weather');
  });

  it('createPreset POSTs the body and parses the new record row', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: record }));
    const out = await client.createPreset({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
    });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/presets');
    expect(out.active_version).toBe(1);
    expect(out.conflicted).toBe(false);
  });

  it('createPreset carries output_schema and extension combos through the body', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: record }));
    await client.createPreset({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
      extensions: [['chain']],
      output_schema: { type: 'object' },
    });
    expect(captured[0]?.body).toMatchObject({
      extensions: [['chain']],
      output_schema: { type: 'object' },
    });
  });

  it('createPreset carries an !ENV secret-reference kwarg to the body verbatim', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: record }));
    // A marker is an ordinary string on the wire: the client never resolves it — the
    // server reads the environment variable at bind time and stores the marker verbatim.
    await client.createPreset({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
      fixed_kwargs: { units: 'metric', api_token: '!ENV ${SERVICE_API_TOKEN}' },
    });
    expect(captured[0]?.body).toMatchObject({
      fixed_kwargs: { units: 'metric', api_token: '!ENV ${SERVICE_API_TOKEN}' },
    });
  });

  it('createPreset sends input_schema verbatim when provided', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: record }));
    await client.createPreset({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
      input_schema: { type: 'object', properties: { city: { type: 'string' } } },
    });
    expect(captured[0]?.body).toMatchObject({
      input_schema: { type: 'object', properties: { city: { type: 'string' } } },
    });
  });

  it('createPreset sends the conversion lines it is given', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: record }));
    const conversions = [{ from_format: 'application/pdf', to_format: 'text/plain' }];
    await client.createPreset({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
      conversions,
    });
    expect(captured[0]?.body).toMatchObject({ conversions });
  });

  it('createPreset omits input_schema from the body when not provided', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: record }));
    await client.createPreset({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
    });
    expect(captured[0]?.body).not.toHaveProperty('input_schema');
  });

  it('savePresetVersion POSTs to the versions route', async () => {
    const version = {
      version: 3,
      body: {
        base_tool: 'weather',
        description: '',
        fixed_kwargs: {},
        extensions: [],
        output_schema: null,
        input_schema: null,
        input_map: null,
        output_map: null,
      },
      tags: [],
      created_at: 'now',
      is_current: true,
    };
    const { client, captured } = harness(() => jsonResponse({ data: version }));
    await client.savePresetVersion('paris_weather', { description: 'refreshed' });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/presets/paris_weather/versions');
    expect(captured[0]?.body).toEqual({ description: 'refreshed' });
  });

  it('savePresetVersion carries an !ENV secret-reference kwarg to the body verbatim', async () => {
    const version = {
      version: 8,
      body: {
        base_tool: 'weather',
        description: '',
        fixed_kwargs: { api_token: '!ENV ${SERVICE_API_TOKEN}' },
        extensions: [],
        output_schema: null,
        input_schema: null,
        input_map: null,
        output_map: null,
      },
      tags: [],
      created_at: 'now',
      is_current: true,
    };
    const { client, captured } = harness(() => jsonResponse({ data: version }));
    await client.savePresetVersion('paris_weather', {
      fixed_kwargs: { api_token: '!ENV ${SERVICE_API_TOKEN}' },
    });
    expect(captured[0]?.body).toEqual({
      fixed_kwargs: { api_token: '!ENV ${SERVICE_API_TOKEN}' },
    });
  });

  it('savePresetVersion sends input_schema verbatim when provided', async () => {
    const version = {
      version: 4,
      body: {
        base_tool: 'weather',
        description: '',
        fixed_kwargs: {},
        extensions: [],
        output_schema: null,
        input_schema: null,
        input_map: null,
        output_map: null,
      },
      tags: [],
      created_at: 'now',
      is_current: true,
    };
    const { client, captured } = harness(() => jsonResponse({ data: version }));
    await client.savePresetVersion('paris_weather', {
      input_schema: { type: 'object', properties: { city: { type: 'string' } } },
    });
    expect(captured[0]?.body).toEqual({
      input_schema: { type: 'object', properties: { city: { type: 'string' } } },
    });
  });

  it('savePresetVersion serializes a SET state_binding exactly', async () => {
    const version = {
      version: 5,
      body: {
        base_tool: 'weather',
        description: '',
        fixed_kwargs: {},
        extensions: [],
        output_schema: null,
        input_schema: null,
        input_map: null,
        output_map: null,
        state_binding: null,
      },
      tags: [],
      created_at: 'now',
      is_current: true,
    };
    const binding = {
      states: [
        {
          state: 'account',
          templates: [],
          subject_expr: { content: '.subject' },
          scope_expr: null,
          input_injections: [],
          updates: [],
        },
      ],
    };
    const { client, captured } = harness(() => jsonResponse({ data: version }));
    await client.savePresetVersion('paris_weather', { state_binding: binding });
    expect(captured[0]?.body).toEqual({ state_binding: binding });
  });

  it('savePresetVersion omits state_binding from the body when the key is absent (carry-forward)', async () => {
    const version = {
      version: 6,
      body: {
        base_tool: 'weather',
        description: '',
        fixed_kwargs: {},
        extensions: [],
        output_schema: null,
        input_schema: null,
        input_map: null,
        output_map: null,
        state_binding: null,
      },
      tags: [],
      created_at: 'now',
      is_current: true,
    };
    const { client, captured } = harness(() => jsonResponse({ data: version }));
    await client.savePresetVersion('paris_weather', { description: 'refreshed' });
    expect(captured[0]?.body).not.toHaveProperty('state_binding');
  });

  it('savePresetVersion sends an explicit null state_binding when clearing', async () => {
    const version = {
      version: 7,
      body: {
        base_tool: 'weather',
        description: '',
        fixed_kwargs: {},
        extensions: [],
        output_schema: null,
        input_schema: null,
        input_map: null,
        output_map: null,
        state_binding: null,
      },
      tags: [],
      created_at: 'now',
      is_current: true,
    };
    const { client, captured } = harness(() => jsonResponse({ data: version }));
    await client.savePresetVersion('paris_weather', { state_binding: null });
    expect(captured[0]?.body).toEqual({ state_binding: null });
    expect(Object.prototype.hasOwnProperty.call(captured[0]?.body as object, 'state_binding')).toBe(
      true,
    );
  });

  it('rollbackPreset POSTs {version} to the rollback route', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          name: 'paris_weather',
          active_version: 2,
          fanout: { mode: 'local-only', note: 'only this worker reloaded' },
        },
      }),
    );
    await client.rollbackPreset('paris_weather', 2);
    expect(captured[0]?.url).toBe('/api/presets/paris_weather/rollback');
    expect(captured[0]?.body).toEqual({ version: 2 });
  });

  it('deletePreset DELETEs the preset route', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          name: 'paris_weather',
          deleted: true,
          fanout: { mode: 'local-only', note: 'only this worker reloaded' },
        },
      }),
    );
    await client.deletePreset('paris_weather');
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe('/api/presets/paris_weather');
  });

  it('renamePreset POSTs {new_name} to the rename route and parses the re-keyed record', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          name: 'london_weather',
          renamed_from: 'paris weather',
          active_version: 3,
          fanout: { mode: 'local-only', note: 'only this worker reloaded' },
        },
      }),
    );
    const out = await client.renamePreset('paris weather', 'london_weather');
    expect(captured[0]?.method).toBe('POST');
    // The CURRENT name is URL-encoded in the path; the target rides in the body.
    expect(captured[0]?.url).toBe('/api/presets/paris%20weather/rename');
    expect(captured[0]?.body).toEqual({ new_name: 'london_weather' });
    expect(out).toMatchObject({
      name: 'london_weather',
      renamed_from: 'paris weather',
      active_version: 3,
    });
  });

  it('getPreset GETs the detail route and parses fixed_kwargs', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { ...record, fixed_kwargs: { city: 'Paris' } } }),
    );
    const out = await client.getPreset('paris_weather');
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/presets/paris_weather');
    expect(out.fixed_kwargs).toEqual({ city: 'Paris' });
  });

  it('getPreset reads an author-set input_schema back off the record', async () => {
    const input_schema = { type: 'object', properties: { city: { type: 'string' } } };
    const { client } = harness(() =>
      jsonResponse({ data: { ...record, input_schema, fixed_kwargs: {} } }),
    );
    const out = await client.getPreset('paris_weather');
    expect(out.input_schema).toEqual(input_schema);
  });

  it('listPresetVersions GETs the versions route', async () => {
    const version = {
      version: 1,
      body: {
        base_tool: 'weather',
        description: '',
        fixed_kwargs: {},
        extensions: [],
        output_schema: null,
        input_schema: null,
        input_map: null,
        output_map: null,
      },
      tags: [],
      created_at: 'now',
      is_current: true,
    };
    const { client, captured } = harness(() => jsonResponse({ data: [version] }));
    const out = await client.listPresetVersions('paris_weather');
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/presets/paris_weather/versions');
    expect(out[0]?.version).toBe(1);
  });

  it('getPresetVersion GETs a single version route', async () => {
    const version = {
      version: 2,
      body: {
        base_tool: 'weather',
        description: '',
        fixed_kwargs: {},
        extensions: [],
        output_schema: null,
        input_schema: null,
        input_map: null,
        output_map: null,
      },
      tags: [],
      created_at: 'now',
      is_current: false,
    };
    const { client, captured } = harness(() => jsonResponse({ data: version }));
    const out = await client.getPresetVersion('paris_weather', 2);
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/presets/paris_weather/versions/2');
    expect(out.version).toBe(2);
  });

  it('getPresetReferees GETs the referees route for the action and parses the holders', async () => {
    const holder = {
      kind: 'preset',
      tag: 'presets',
      name: 'nightly',
      locator: { preset: 'nightly' },
      summary: 'base of preset nightly',
      owned_kind: null,
    };
    const { client, captured } = harness(() =>
      jsonResponse({ data: { action: 'delete', holders: [holder] } }),
    );
    const out = await client.getPresetReferees('weather', 'delete');
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/presets/weather/referees?action=delete');
    expect(out.holders).toEqual([holder]);
  });

  it('validatePreset POSTs the draft to the validate route and parses the verdict', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { valid: false, error: 'base tool missing' } }),
    );
    const out = await client.validatePreset({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
    });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/presets/validate');
    expect(captured[0]?.body).toEqual({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
    });
    expect(out).toEqual({ valid: false, error: 'base tool missing' });
  });

  it('validatePreset carries a SET state_binding through the draft body', async () => {
    const binding = {
      states: [
        {
          state: 'account',
          templates: [],
          subject_expr: { content: '.subject' },
          scope_expr: null,
          input_injections: [],
          updates: [],
        },
      ],
    };
    const { client, captured } = harness(() =>
      jsonResponse({ data: { valid: true, error: null } }),
    );
    await client.validatePreset({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
      state_binding: binding,
    });
    expect(captured[0]?.body).toEqual({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
      state_binding: binding,
    });
  });

  it('validatePreset omits state_binding from the body when the key is absent', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { valid: true, error: null } }),
    );
    await client.validatePreset({
      name: 'paris_weather',
      base_tool: 'weather',
      description: 'Paris weather',
    });
    expect(captured[0]?.body).not.toHaveProperty('state_binding');
  });

  it('validatePresetVersion POSTs the draft to the version validate route, an explicit null kept', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { valid: true, error: null } }),
    );
    const out = await client.validatePresetVersion('paris_weather', { state_binding: null });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/presets/paris_weather/versions/validate');
    expect(captured[0]?.body).toEqual({ state_binding: null });
    expect(out).toEqual({ valid: true, error: null });
  });

  it('setPresetVersionTags PUTs {tags} to the version-tags route', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { name: 'paris_weather', version: 2, tags: ['stable'] } }),
    );
    const out = await client.setPresetVersionTags('paris_weather', 2, ['stable']);
    expect(captured[0]?.method).toBe('PUT');
    expect(captured[0]?.url).toBe('/api/presets/paris_weather/versions/2/tags');
    expect(captured[0]?.body).toEqual({ tags: ['stable'] });
    expect(out.tags).toEqual(['stable']);
  });

  it('listToolTags hits /api/tools/tags', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: [
          {
            name: 'weather',
            description: null,
            tags: [],
            badges: [],
            hidden: false,
            owner: null,
            schedulable: false,
          },
        ],
      }),
    );
    const out = await client.listToolTags();
    expect(captured[0]?.url).toBe('/api/tools/tags');
    expect(out[0]?.name).toBe('weather');
  });

  it('throws ApiSchemaError LOUDLY on a drifting preset row (no silent coerce)', async () => {
    const { conflicted: _dropped, ...broken } = record;
    const { client } = harness(() => jsonResponse({ data: [broken] }));
    await expect(client.listPresets()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  // A `.`/`..`/absolute/empty preset name would be collapsed by the browser URL
  // parser and silently retarget the request, so the id→path encoder rejects it at
  // the client boundary before any request leaves. (The numeric `version` segment
  // stringifies to digits and can never be unsafe.)
  it('rejects an unsafe preset name before any request, still encodes a legit one', async () => {
    const rule = /path segment must not be/;
    const { client, captured } = harness(() =>
      jsonResponse({ data: { ...record, fixed_kwargs: {} } }),
    );
    expect(() => client.getPreset('..')).toThrow(rule);
    expect(() => client.getPreset('.')).toThrow(rule);
    expect(() => client.getPreset('')).toThrow(rule);
    expect(() => client.deletePreset('..')).toThrow(rule);
    expect(captured).toHaveLength(0);
    await client.getPreset('paris weather');
    expect(captured[0]?.url).toBe('/api/presets/paris%20weather');
  });
});

describe('preset sharing transport', () => {
  it('sharePreset POSTs whom the record is shared with', async () => {
    const answer = { name: 'daily digest', visibility: 'shared', shared_with: ['p-1'] };
    const { client, captured } = harness(() => jsonResponse({ data: answer }));
    expect(await client.sharePreset('daily digest', { with: ['p-1'] })).toEqual(answer);
    expect(captured[0]).toMatchObject({
      url: '/api/presets/daily%20digest/share',
      method: 'POST',
      body: { with: ['p-1'] },
    });
  });

  it('unsharePreset POSTs no body', async () => {
    const answer = { name: 'daily digest', visibility: 'private', shared_with: null };
    const { client, captured } = harness(() => jsonResponse({ data: answer }));
    expect(await client.unsharePreset('daily digest')).toEqual(answer);
    expect(captured[0]).toMatchObject({
      url: '/api/presets/daily%20digest/unshare',
      method: 'POST',
      body: undefined,
    });
  });

  it('throws ApiSchemaError LOUDLY on a sharing answer with no visibility', async () => {
    const { client } = harness(() =>
      jsonResponse({ data: { name: 'daily digest', shared_with: '*' } }),
    );
    await expect(client.sharePreset('daily digest', { with: '*' })).rejects.toBeInstanceOf(
      ApiSchemaError,
    );
    await expect(client.unsharePreset('daily digest')).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
