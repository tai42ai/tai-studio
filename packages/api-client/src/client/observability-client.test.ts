/**
 * Transport-level tests for the observability client methods:
 * `getObservabilityMetrics`, `getObservabilityCapabilities`, the four trace reads
 * (`exportTrace` a DOWNLOAD) — URL, HTTP method, the `{ data }` envelope unwrap, and the
 * raw-`Blob` download with a LOUD error carrying the server's text on a non-2xx (never a
 * silent empty Blob). A fake `fetch` records each request and returns a canned body.
 */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiError } from '../index';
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

const metrics = {
  summary: {
    totalRuns: 3,
    totalCost: 0.12,
    totalTokens: 900,
    averageLatencyMs: 42,
    avgCostPerRun: 0.04,
    avgTokensPerRun: 300,
    timeToFirstTokenMs: null,
  },
  timeSeries: [
    { bucket: '2026-07-11T00:00:00Z', runs: 3, cost: 0.12, avgLatencyMs: 42, totalTokens: 900 },
  ],
  byModel: [{ model: 'gpt', calls: 3, cost: 0.12, totalTokens: 900, avgLatencyMs: 42 }],
  byModelAvailable: true,
  granularity: 'day',
};

const trace = {
  traceId: 'trace_1',
  timestamp: '2026-07-11T00:00:00Z',
  tags: ['prod'],
  totalCost: 0.04,
  input: 'hi',
  output: 'ok',
  metadata: null,
  spans: [],
};

describe('observability metrics + trace transport', () => {
  it('getObservabilityMetrics GETs the metrics route and encodes the window query', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: metrics }));
    const out = await client.getObservabilityMetrics({
      from: '2026-07-01',
      to: '2026-07-11',
      granularity: 'day',
    });
    const q = query(captured[0]?.url ?? '');
    expect(captured[0]?.url.split('?')[0]).toBe('/api/observability/metrics');
    expect(q.get('from')).toBe('2026-07-01');
    expect(q.get('to')).toBe('2026-07-11');
    expect(q.get('granularity')).toBe('day');
    expect(out.summary.totalRuns).toBe(3);
  });

  it('getObservabilityMetrics omits unset window keys and sends no query when empty', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: metrics }));
    await client.getObservabilityMetrics();
    expect(captured[0]?.url).toBe('/api/observability/metrics');
  });

  it('getRunTrace GETs the id-encoded trace route and parses the trace', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: trace }));
    const out = await client.getRunTrace('trace 1');
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/observability/runs/trace%201/trace');
    expect(out.traceId).toBe('trace_1');
  });

  // A `.`/`..`/absolute/empty trace id would be collapsed by the browser URL parser
  // and silently retarget the request, so the id→path encoder rejects it at the
  // client boundary before any request leaves. Both the trace read and the export
  // download inherit the guard.
  it('rejects an unsafe trace id before any request, still encodes a legit one', async () => {
    const rule = /path segment must not be/;
    const { client, captured } = harness(() => jsonResponse({ data: trace }));
    expect(() => client.getRunTrace('..')).toThrow(rule);
    expect(() => client.getRunTrace('.')).toThrow(rule);
    expect(() => client.getRunTrace('')).toThrow(rule);
    expect(() => client.exportTrace('..')).toThrow(rule);
    expect(captured).toHaveLength(0);
    await client.getRunTrace('trace 1');
    expect(captured[0]?.url).toBe('/api/observability/runs/trace%201/trace');
  });
});

describe('observability capabilities, outline and resolved values', () => {
  const capabilities = { metrics: { measures: ['count'], dimensions: ['model'] } };

  it('getObservabilityCapabilities GETs the capabilities route and parses the declaration', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: capabilities }));
    const out = await client.getObservabilityCapabilities();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/observability/capabilities');
    expect(out).toEqual(capabilities);
  });

  it('getRunTraceOutline GETs the id-encoded outline route and parses spans without payloads', async () => {
    const outline = {
      traceId: 'trace_1',
      spans: [
        {
          id: 's1',
          parentId: null,
          traceId: 'trace_1',
          name: 'run',
          kind: 'CHAIN',
          level: 'DEFAULT',
          statusMessage: null,
          start: null,
          end: null,
          model: null,
          inputTokens: null,
          outputTokens: null,
          totalTokens: null,
          metadata: { 'tai42.step_role': 'grouping' },
        },
      ],
    };
    const { client, captured } = harness(() => jsonResponse({ data: outline }));
    const out = await client.getRunTraceOutline('trace 1');
    expect(captured[0]?.url).toBe('/api/observability/runs/trace%201/trace/outline');
    expect(out.spans[0]?.kind).toBe('CHAIN');
  });

  it('getResolvedSpanValue GETs the resolved route with the field and an encoded pointer', async () => {
    const resolved = {
      traceId: 'trace_1',
      spanId: 'span 1',
      field: 'output',
      pointer: '/a b/0',
      value: { x: 1 },
    };
    const { client, captured } = harness(() => jsonResponse({ data: resolved }));
    const out = await client.getResolvedSpanValue('trace_1', 'span 1', 'output', {
      pointer: '/a b/0',
    });
    const url = captured[0]?.url ?? '';
    expect(url.split('?')[0]).toBe('/api/observability/runs/trace_1/spans/span%201/resolved');
    const q = query(url);
    expect([...q.keys()]).toEqual(['field', 'pointer']);
    expect(q.get('field')).toBe('output');
    expect(q.get('pointer')).toBe('/a b/0');
    expect(out.value).toEqual({ x: 1 });
  });

  it('getResolvedSpanValue sends no pointer for the whole value', async () => {
    const resolved = { traceId: 't', spanId: 's', field: 'input', pointer: '', value: null };
    const { client, captured } = harness(() => jsonResponse({ data: resolved }));
    await client.getResolvedSpanValue('t', 's', 'input', {});
    expect(captured[0]?.url).toBe('/api/observability/runs/t/spans/s/resolved?field=input');
    await client.getResolvedSpanValue('t', 's', 'input', { pointer: '' });
    expect(captured[1]?.url).toBe('/api/observability/runs/t/spans/s/resolved?field=input');
  });
});

describe('observability downloads', () => {
  it('exportTrace with resolve asks the server to resolve every reference', async () => {
    const { client, captured } = harness(
      () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    await client.exportTrace('trace_1', { resolve: true });
    expect(captured[0]?.url).toBe('/api/observability/runs/trace_1/trace/export?resolve=true');
  });

  it('exportTrace GETs the trace-export route and returns the raw Blob', async () => {
    const bytes = new TextEncoder().encode('trace-doc');
    const { client, captured } = harness(
      () => new Response(bytes, { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    const blob = await client.exportTrace('trace_1');
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/observability/runs/trace_1/trace/export');
    expect(blob.type).toBe('application/json');
    expect(await blob.text()).toBe('trace-doc');
  });

  it('exportTrace throws LOUDLY on a non-2xx (no silent empty Blob)', async () => {
    const { client } = harness(() => jsonResponse({ error: 'trace unavailable' }, 404));
    await expect(client.exportTrace('trace_1')).rejects.toBeInstanceOf(ApiError);
  });

  it('a download failure whose body is not JSON carries the status text', async () => {
    const { client } = harness(
      () => new Response('<html>bad gateway</html>', { status: 502, statusText: 'Bad Gateway' }),
    );
    await expect(client.exportTrace('trace_1')).rejects.toMatchObject({
      message: 'Bad Gateway',
      status: 502,
    });
  });
});
