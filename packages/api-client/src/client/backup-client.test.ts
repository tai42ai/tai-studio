/**
 * Transport-level tests for the backup client methods: `listBackupSections`,
 * `importBackup`, and the `exportBackup` DOWNLOAD — URL, HTTP method, request-body
 * shaping, the `{ data }` envelope unwrap, the raw-`Blob` download, and a LOUD
 * error on a non-2xx (never a silent empty Blob) plus an `ApiSchemaError` on a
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

describe('backup client transport', () => {
  it('listBackupSections GETs the sections route and parses the { name, secret } rows', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: [
          { name: 'presets', secret: false },
          { name: 'api-keys', secret: true },
        ],
      }),
    );
    const out = await client.listBackupSections();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/backup/sections');
    expect(out[1]).toEqual({ name: 'api-keys', secret: true });
  });

  it('importBackup POSTs { document, sections, mode } and parses the per-section report (incl. the manifest fanout)', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          ok: true,
          sections: {
            presets: {
              created: 1,
              updated: 0,
              skipped: 0,
              errors: [],
              details: {},
              fanout: null,
              recycle: null,
              awaiting_respawn: [],
            },
            // The manifest/env restores apply through the config pipeline, so their
            // report carries the mode-wrapped fleet fanout; it must parse, not strip.
            manifest: {
              created: 0,
              updated: 1,
              skipped: 0,
              errors: [],
              details: {},
              fanout: {
                mode: 'local-only',
                note: 'no worker bus configured; only this worker reloaded',
              },
              recycle: null,
              awaiting_respawn: [],
            },
          },
        },
      }),
    );
    const document = { version: 1, created_at: 'now', sections: { presets: [], manifest: {} } };
    const out = await client.importBackup({
      document,
      sections: ['presets', 'manifest'],
      mode: 'overwrite',
    });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/backup/import');
    expect(captured[0]?.body).toEqual({
      document,
      sections: ['presets', 'manifest'],
      mode: 'overwrite',
    });
    expect(out.ok).toBe(true);
    expect(out.sections.presets?.created).toBe(1);
    expect(out.sections.manifest?.fanout?.mode).toBe('local-only');
  });

  it('importBackup parses the server reply whose sections without a fan-out carry fanout null', async () => {
    // The server serializes every report field: a section that broadcast nothing sends
    // `fanout: null` and `recycle: null`, beside its open `details` map.
    const { client } = harness(() =>
      jsonResponse({
        data: {
          ok: false,
          sections: {
            env: {
              created: 0,
              updated: 0,
              skipped: 0,
              errors: ['TAI_BUS_HEARTBEAT_TTL needs a recycle'],
              details: {},
              fanout: null,
              recycle: null,
              awaiting_respawn: [],
            },
          },
        },
      }),
    );
    const out = await client.importBackup({
      document: { version: 1, created_at: 'now', sections: { env: {} } },
      sections: ['env'],
      mode: 'skip',
    });
    expect(out.ok).toBe(false);
    expect(out.sections.env?.fanout).toBeNull();
    expect(out.sections.env?.errors).toEqual(['TAI_BUS_HEARTBEAT_TTL needs a recycle']);
  });

  it('importBackup parses the open details map, with the API keys an access-control restore minted', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          ok: true,
          sections: {
            access_control: {
              created: 1,
              updated: 0,
              skipped: 0,
              errors: [],
              details: {
                skipped_existing: 2,
                new_api_keys: [
                  { user_id: 'svc-alpha', description: 'Relay key', api_key: 'tai-minted-alpha' },
                ],
              },
              fanout: null,
              recycle: null,
              awaiting_respawn: [],
            },
          },
        },
      }),
    );
    const out = await client.importBackup({
      document: {},
      sections: ['access_control'],
      mode: 'skip',
    });
    expect(out.sections.access_control?.details).toEqual({
      skipped_existing: 2,
      new_api_keys: [
        { user_id: 'svc-alpha', description: 'Relay key', api_key: 'tai-minted-alpha' },
      ],
    });
  });

  it('exportBackup POSTs { sections } and returns the raw Blob with its content type', async () => {
    const bytes = new TextEncoder().encode('{"version":1}');
    const { client, captured } = harness(
      () =>
        new Response(bytes, {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'content-disposition': 'attachment; filename="backup.json"',
          },
        }),
    );
    const blob = await client.exportBackup(['presets', 'api-keys']);
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/backup/export');
    expect(captured[0]?.body).toEqual({ sections: ['presets', 'api-keys'] });
    expect(blob.type).toBe('application/json');
    expect(await blob.text()).toBe('{"version":1}');
  });

  it('exportBackup throws LOUDLY on a non-2xx (no silent empty Blob)', async () => {
    const { client } = harness(() => jsonResponse({ error: 'export failed' }, 500));
    await expect(client.exportBackup(['presets'])).rejects.toBeInstanceOf(ApiError);
  });

  it('throws ApiSchemaError LOUDLY on a drifting import report (ok missing)', async () => {
    const { client } = harness(() => jsonResponse({ data: { sections: {} } }));
    await expect(
      client.importBackup({ document: {}, sections: [], mode: 'skip' }),
    ).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
