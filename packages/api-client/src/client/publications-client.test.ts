/**
 * Transport-level tests for the publications sub-client: each method's method, URL, body and
 * answer, the form an upload is sent as, and what a refusal carries.
 */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiSchemaError, refusedFieldFromError } from '../index';
import { createApiClient } from './index';

const BODY = {
  kind: 'files',
  store: 'k3m9x2p7',
  preview: 'a1b2c3d4',
  files: { count: 2, bytes: 640 },
  source: { kind: 'upload' },
  environment: null,
  start: null,
  port: null,
};
const VERSION = {
  version: 2,
  created_at: '2026-03-01T10:00:00Z',
  body: BODY,
  is_live: true,
  is_test: false,
  preview_answers: true,
  preview_address: 'https://status--a1b2c3d4.example.com',
};
const PUBLISHED = { ...VERSION, address: 'https://status.example.com' };
const FACTS = {
  name: 'status',
  kind: 'files',
  owner: 'u-1',
  owner_display_name: 'Alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  address: 'https://status.example.com',
};
const ENTRY = {
  ...FACTS,
  domain: null,
  live_version: 2,
  files: { count: 2, bytes: 640 },
  test_version: null,
  app_state: null,
};
const SETTINGS = { tools: ['generate_uuid'], sandbox_profile: null, target: null, domain: null };
const PUBLICATION = {
  ...FACTS,
  live: { version: 2, body: BODY },
  test: null,
  settings: SETTINGS,
  runs_as: 'u-1',
};
const LANE = {
  state: 'up',
  version: 2,
  held_version: 2,
  held_profile: null,
  started_at: '2026-03-01T10:00:00Z',
  start_error: null,
  start_output: 'listening on 8080',
};
const APP = { live: LANE, test: { ...LANE, state: 'nothing published' }, sandbox_profile: null };
const PUBLISHING = {
  domain: 'example.com',
  source: 'setting',
  scheme: 'https',
  platform_host: 'platform.example.com',
  base_url: 'https://platform.example.com',
  kinds: [{ name: 'chat', label: 'Chat', target_help: 'A web route of yours.' }],
};

/** A client whose fetch answers `body` and records each call as the `Request` built from it. */
function clientAnswering(body: unknown, status = 200) {
  const requests: Request[] = [];
  const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const path = url instanceof Request ? url.url : url;
    requests.push(new Request(new URL(path, 'http://host.test'), init));
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  const sent = (): Request => {
    const [request] = requests;
    if (!request || requests.length > 1) {
      throw new Error(`expected one request, got ${String(requests.length)}`);
    }
    return request;
  };
  return { client: createApiClient(config), sent };
}

type Client = ReturnType<typeof createApiClient>;

interface JsonCase {
  readonly name: string;
  readonly call: (client: Client) => Promise<unknown>;
  readonly method: string;
  readonly url: string;
  readonly body?: unknown;
  readonly data: unknown;
}

const JSON_CASES: readonly JsonCase[] = [
  {
    name: 'listPublications',
    call: (c) => c.listPublications(),
    method: 'GET',
    url: '/api/publications',
    data: { items: [ENTRY] },
  },
  {
    name: 'createPublication',
    call: (c) => c.createPublication({ name: 'help', kind: 'chat', target: 'chat-line' }),
    method: 'POST',
    url: '/api/publications',
    body: { name: 'help', kind: 'chat', target: 'chat-line' },
    data: PUBLICATION,
  },
  {
    name: 'getPublication',
    call: (c) => c.getPublication('a/b'),
    method: 'GET',
    url: '/api/publications/a%2Fb',
    data: PUBLICATION,
  },
  {
    name: 'deletePublication',
    call: (c) => c.deletePublication('status'),
    method: 'DELETE',
    url: '/api/publications/status',
    data: { name: 'status' },
  },
  {
    name: 'listPublicationVersions',
    call: (c) => c.listPublicationVersions('status'),
    method: 'GET',
    url: '/api/publications/status/versions',
    data: [VERSION],
  },
  {
    name: 'publishVersion from a session',
    call: (c) =>
      c.publishVersion('board', {
        session: 'ses-1',
        path: 'board',
        kind: 'app',
        start: 'node server.js',
        port: 8080,
        live: false,
      }),
    method: 'POST',
    url: '/api/publications/board/versions',
    body: {
      session: 'ses-1',
      path: 'board',
      kind: 'app',
      start: 'node server.js',
      port: 8080,
      live: false,
    },
    data: PUBLISHED,
  },
  {
    name: 'publishVersion from storage',
    call: (c) => c.publishVersion('status', { stored: 'pages/status' }),
    method: 'POST',
    url: '/api/publications/status/versions',
    body: { stored: 'pages/status' },
    data: PUBLISHED,
  },
  {
    name: 'goLive',
    call: (c) => c.goLive('status', { version: 1 }),
    method: 'POST',
    url: '/api/publications/status/live',
    body: { version: 1 },
    data: PUBLICATION,
  },
  {
    name: 'renamePublication',
    call: (c) => c.renamePublication('status', { new_name: 'events' }),
    method: 'POST',
    url: '/api/publications/status/rename',
    body: { new_name: 'events' },
    data: PUBLICATION,
  },
  {
    name: 'savePublicationSettings with a null that clears and the rest left out',
    call: (c) => c.savePublicationSettings('status', { domain: null, tools: [] }),
    method: 'PUT',
    url: '/api/publications/status/settings',
    body: { domain: null, tools: [] },
    data: { ...SETTINGS, runs_as: null },
  },
  {
    name: 'sharePublication',
    call: (c) => c.sharePublication('status', { with: '*' }),
    method: 'POST',
    url: '/api/publications/status/share',
    body: { with: '*' },
    data: { ...PUBLICATION, visibility: 'shared', shared_with: '*' },
  },
  {
    name: 'unsharePublication',
    call: (c) => c.unsharePublication('status'),
    method: 'POST',
    url: '/api/publications/status/unshare',
    data: PUBLICATION,
  },
  {
    name: 'getPublicationApp',
    call: (c) => c.getPublicationApp('board'),
    method: 'GET',
    url: '/api/publications/board/app',
    data: APP,
  },
  {
    name: 'getPublishing',
    call: (c) => c.getPublishing(),
    method: 'GET',
    url: '/api/publishing',
    data: PUBLISHING,
  },
];

describe('publications client JSON methods', () => {
  it.each(JSON_CASES)('$name', async ({ call, method, url, body, data }) => {
    const { client, sent } = clientAnswering({ data });
    expect(await call(client)).toEqual(data);
    const request = sent();
    expect(request.method).toBe(method);
    expect(request.url).toBe(`http://host.test${url}`);
    const text = await request.text();
    expect(text === '' ? undefined : JSON.parse(text)).toEqual(body);
  });

  it.each(JSON_CASES)('$name refuses an answer off its schema', async ({ call }) => {
    const { client } = clientAnswering({ data: 1 });
    await expect(call(client)).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('publishVersion of uploaded files', () => {
  const page = new Blob(['<h1>Status</h1>'], { type: 'text/html' });
  const styles = new Blob(['h1 {}'], { type: 'text/css' });

  it('sends one part per file under its path, and each option given as text', async () => {
    const { client, sent } = clientAnswering({ data: PUBLISHED });
    const published = await client.publishVersion('status', {
      kind: 'files',
      live: false,
      files: [
        { path: 'index.html', content: page },
        { path: 'assets/main.css', content: styles },
      ],
    });
    expect(published).toEqual(PUBLISHED);
    const request = sent();
    expect(request.method).toBe('POST');
    expect(request.url).toBe('http://host.test/api/publications/status/versions');
    expect(request.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/);
    const form = await request.formData();
    expect([...form.keys()].sort()).toEqual(['file', 'file', 'kind', 'live']);
    expect(form.get('kind')).toBe('files');
    expect(form.get('live')).toBe('false');
    const files = form.getAll('file') as File[];
    expect(files.map((file) => file.name)).toEqual(['index.html', 'assets/main.css']);
    expect(await Promise.all(files.map((file) => file.text()))).toEqual([
      '<h1>Status</h1>',
      'h1 {}',
    ]);
  });

  it('sends no part for an option left out, undefined or null', async () => {
    const { client, sent } = clientAnswering({ data: PUBLISHED });
    await client.publishVersion('status', {
      kind: undefined,
      start: null,
      files: [{ path: 'index.html', content: page }],
    });
    expect([...(await sent().formData()).keys()]).toEqual(['file']);
  });
});

describe('a refusal', () => {
  it('carries its status, its text and the field it names', async () => {
    const { client } = clientAnswering(
      { error: 'a publication named events exists', field: 'new_name' },
      409,
    );
    const refusal: unknown = await client
      .renamePublication('status', { new_name: 'events' })
      .catch((error: unknown) => error);
    expect(refusal).toMatchObject({ status: 409, message: 'a publication named events exists' });
    expect(refusedFieldFromError(refusal)).toBe('new_name');
  });

  it('carries the code of a deployment where publishing is off', async () => {
    const { client } = clientAnswering(
      {
        error: 'publishing requires TAI_PUBLIC_BASE_URL to be set',
        code: 'publishing-not-configured',
      },
      501,
    );
    await expect(client.getPublishing()).rejects.toMatchObject({
      status: 501,
      code: 'publishing-not-configured',
    });
  });
});
