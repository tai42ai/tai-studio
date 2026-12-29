/**
 * Transport-level tests for the runs client methods: `listRuns` (the runs index) and the
 * `exportRuns` DOWNLOAD — URL, HTTP method, the `{ data }` envelope unwrap, the
 * `RunsPageQuery` → query-string encoding (each filter, pagination and the omission of unset
 * keys), and the raw `Blob` with a LOUD error carrying the server's text on a non-2xx (never a
 * silent empty Blob). A fake `fetch` records each request and returns a canned body.
 */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiError, ApiSchemaError, type RunsPageQuery } from '../index';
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
  const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    captured.push({ url: urlString(url), method: init?.method ?? 'GET' });
    return responder();
  });
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  return { client: createApiClient(config), captured };
}

/** Parse the captured relative URL's query params (resolved against a dummy base). */
function query(url: string): URLSearchParams {
  return new URL(url, 'http://localhost').searchParams;
}

const runsPage = {
  items: [
    {
      runId: 'run_1',
      traceId: 'trace_1',
      kind: 'tool',
      door: 'api:tools',
      tool: 'echo',
      outcome: 'success',
      startedAt: '2026-07-11T00:00:00Z',
      endedAt: '2026-07-11T00:00:01Z',
      costUsd: 0.04,
      inputTokens: 200,
      outputTokens: 100,
    },
  ],
  next_cursor: null,
};

describe('runs index', () => {
  it('listRuns GETs the runs index and parses the page', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: runsPage }));
    const out = await client.listRuns();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/runs');
    expect(out.items[0]?.runId).toBe('run_1');
    expect(out.next_cursor).toBeNull();
  });

  it('listRuns encodes every filter and the cursor of the page it reads after', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: runsPage }));
    const params: RunsPageQuery = {
      preset: 'nightly',
      version: 3,
      principal: 'alice',
      session: 'ses_1',
      interaction: 'ask_1',
      outcome: 'error',
      from: '2026-07-01',
      to: '2026-07-11',
      cursor: 'c1',
      page_size: 50,
    };
    await client.listRuns(params);
    const q = query(captured[0]?.url ?? '');
    expect(Object.fromEntries(q)).toEqual({
      preset: 'nightly',
      version: '3',
      principal: 'alice',
      session: 'ses_1',
      interaction: 'ask_1',
      outcome: 'error',
      from: '2026-07-01',
      to: '2026-07-11',
      cursor: 'c1',
      page_size: '50',
    });
  });

  it('listRuns omits every unset key (a single filter yields exactly that param)', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: runsPage }));
    await client.listRuns({ from: '2026-07-01' });
    const q = query(captured[0]?.url ?? '');
    expect([...q.keys()]).toEqual(['from']);
  });

  it('listRuns types the attempts, calls and connections entries of a turn row', async () => {
    const attempts = [
      { attempt: 1, outcome: 'error', error_kind: 'timed_out', retried: true },
      { attempt: 2, outcome: 'success' },
    ];
    const connection = { connection_id: 'conn_1', shared: true };
    const made = { name: 'echo', arguments_digest: 'd1', cost_usd: null };
    const done = { ...made, call_id: 'c1', ok: true, result: null, attempts, connection };
    const refused = {
      ...made,
      call_id: 'c2',
      ok: false,
      error: 'refused',
      attempts: [],
      connection: null,
    };
    const row = {
      ...runsPage.items[0],
      kind: 'turn',
      attempts,
      calls: [done, refused],
      connections: [connection, { setting: 'ENGINE_KEY' }],
    };
    const { client } = harness(() => jsonResponse({ data: { ...runsPage, items: [row] } }));
    const [item] = (await client.listRuns()).items;
    const known = (entries: readonly unknown[]) => entries.map((entry) => ({ known: true, entry }));
    expect(item?.attempts).toEqual(known(attempts));
    expect(item?.calls).toEqual(known([{ ...done, attempts: known(attempts) }, refused]));
    expect(item?.connections).toEqual(known(row.connections));
  });

  it('listRuns reads the error text of a failed run, and null on a row without the field', async () => {
    const failed = { ...runsPage.items[0], outcome: 'error', error: 'quota spent' };
    const { client } = harness(() =>
      jsonResponse({ data: { ...runsPage, items: [failed, runsPage.items[0]] } }),
    );
    const { items } = await client.listRuns();
    expect(items.map((item) => item.error)).toEqual(['quota spent', null]);
  });

  it('listRuns reads a call no engine made and one whose result was not stored', async () => {
    const made = {
      name: 'echo',
      arguments_digest: 'd1',
      attempts: [],
      cost_usd: null,
      connection: null,
      ok: true,
    };
    const calls = [
      { ...made, call_id: null, result: 'done' },
      { ...made, call_id: 'c1' },
    ];
    const row = { ...runsPage.items[0], calls };
    const { client } = harness(() => jsonResponse({ data: { ...runsPage, items: [row] } }));
    const [item] = (await client.listRuns()).items;
    expect(item?.calls).toEqual(calls.map((entry) => ({ known: true, entry })));
  });

  it('listRuns keeps the principal of a call that acted as another, and reads one without it', async () => {
    const made = {
      call_id: null,
      name: 'echo',
      arguments_digest: 'd1',
      attempts: [],
      cost_usd: null,
      connection: null,
    };
    const calls = [
      { ...made, ok: true, result: 'done', principal: 'Alice' },
      { ...made, ok: false, error: 'refused', principal: 'Alice' },
      { ...made, ok: true, result: 'done', principal: null },
      { ...made, ok: true, result: 'done' },
    ];
    const row = { ...runsPage.items[0], calls };
    const { client } = harness(() => jsonResponse({ data: { ...runsPage, items: [row] } }));
    const [item] = (await client.listRuns()).items;
    expect(item?.calls).toEqual(calls.map((entry) => ({ known: true, entry })));
  });

  it('listRuns keeps an entry of another shape in its place and counts it', async () => {
    const attempt = { attempt: 1, outcome: 'skipped' };
    const call = { call_id: 'c1', name: 'echo' };
    const row = {
      ...runsPage.items[0],
      attempts: [attempt, { attempt: 2, outcome: 'success' }],
      calls: [call],
      connections: ['conn_1', { connection_id: 'conn_1' }],
    };
    const { client } = harness(() =>
      jsonResponse({ data: { ...runsPage, items: [row, runsPage.items[0]] } }),
    );
    const { items } = await client.listRuns();
    expect(items).toHaveLength(2);
    expect(items[0]?.attempts).toEqual([
      { known: false, raw: attempt },
      { known: true, entry: { attempt: 2, outcome: 'success' } },
    ]);
    expect(items[0]?.calls).toEqual([{ known: false, raw: call }]);
    expect(items[0]?.connections).toEqual([
      { known: false, raw: 'conn_1' },
      { known: false, raw: { connection_id: 'conn_1' } },
    ]);
    expect(items[1]?.attempts).toBeNull();
  });

  it('throws ApiSchemaError LOUDLY on a drifting run row (outcome not in the enum)', async () => {
    const drifted = { ...runsPage, items: [{ ...runsPage.items[0], outcome: 'weird' }] };
    const { client } = harness(() => jsonResponse({ data: drifted }));
    await expect(client.listRuns()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('runs export', () => {
  it('exportRuns encodes the filters + format in the query and returns the raw Blob', async () => {
    const bytes = new TextEncoder().encode('id,cost\nrun_1,0.04\n');
    const { client, captured } = harness(
      () => new Response(bytes, { status: 200, headers: { 'content-type': 'text/csv' } }),
    );
    const blob = await client.exportRuns({ preset: 'nightly', outcome: 'success', format: 'csv' });
    const q = query(captured[0]?.url ?? '');
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url.split('?')[0]).toBe('/api/runs/export');
    expect(q.get('preset')).toBe('nightly');
    expect(q.get('outcome')).toBe('success');
    expect(q.get('format')).toBe('csv');
    expect(blob.type).toBe('text/csv');
    expect(await blob.text()).toBe('id,cost\nrun_1,0.04\n');
  });

  it('exportRuns throws LOUDLY on a non-2xx (no silent empty Blob)', async () => {
    const { client } = harness(() => jsonResponse({ error: 'export failed' }, 500));
    await expect(client.exportRuns({ format: 'json' })).rejects.toBeInstanceOf(ApiError);
  });

  it("exportRuns past the server's bound carries the server's 413 text, not the status text", async () => {
    const text = 'the export exceeds TAI_RUNS_EXPORT_MAX_ROWS (10000); narrow the filters';
    const { client } = harness(
      () =>
        new Response(JSON.stringify({ error: text }), {
          status: 413,
          statusText: 'Payload Too Large',
          headers: { 'content-type': 'application/json' },
        }),
    );
    await expect(client.exportRuns({ format: 'csv' })).rejects.toMatchObject({
      message: text,
      status: 413,
    });
  });
});
