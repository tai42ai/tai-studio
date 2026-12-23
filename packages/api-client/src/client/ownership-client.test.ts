/** Transport-level tests for the team-things view and its three acts: their URLs, bodies and parses. */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiSchemaError } from '../index';
import { createApiClient } from './index';

function clientAnswering(body: unknown) {
  const fetchImpl = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  return { client: createApiClient(config), fetchImpl };
}

const THING = { kind: 'presets', name: 'digest', owner: 'p-1', enabled: false };

describe('ownership client transport', () => {
  it('listTeamThings names every owner and no cursor on the first page', async () => {
    const { client, fetchImpl } = clientAnswering({ data: { items: [THING], next: null } });
    const page = await client.listTeamThings({ owner: ['p-1', 'p-2'] });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/ownership/team-things?owner=p-1&owner=p-2');
    expect(page.items).toEqual([THING]);
  });

  it('listTeamThings sends the cursor as after_kind and after_name', async () => {
    const { client, fetchImpl } = clientAnswering({ data: { items: [], next: null } });
    await client.listTeamThings({
      owner: ['p-1'],
      after_kind: 'presets',
      after_name: 'digest',
    });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      '/api/ownership/team-things?owner=p-1&after_kind=presets&after_name=digest',
    );
  });

  it('listTeamThings sends the kind beside every owner', async () => {
    const { client, fetchImpl } = clientAnswering({ data: { items: [THING], next: null } });
    await client.listTeamThings({ owner: ['p-1', 'p-2'], kind: 'presets' });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      '/api/ownership/team-things?owner=p-1&owner=p-2&kind=presets',
    );
  });

  it('transferTeamThing POSTs `to` on the kind and a nested name', async () => {
    const answer = {
      ...THING,
      owner: 'p-9',
      transferred_at: '2026-12-07T10:00:00Z',
      transferred_by: 'p-0',
    };
    const { client, fetchImpl } = clientAnswering({ data: answer });
    const out = await client.transferTeamThing('files', 'a/b.md', { to: 'p-9' });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/ownership/team-things/files/a/b.md/transfer');
    expect(fetchImpl.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(JSON.parse(fetchImpl.mock.calls[0]?.[1]?.body as string)).toEqual({ to: 'p-9' });
    expect(out.owner).toBe('p-9');
  });

  it('disableTeamThing and enableTeamThing POST their act and parse the row', async () => {
    const { client, fetchImpl } = clientAnswering({ data: THING });
    await client.disableTeamThing('presets', 'digest');
    await client.enableTeamThing('presets', 'digest');
    expect(fetchImpl.mock.calls.map((call) => call[0])).toEqual([
      '/api/ownership/team-things/presets/digest/disable',
      '/api/ownership/team-things/presets/digest/enable',
    ]);
  });

  it('throws ApiSchemaError LOUDLY on a page with no next member', async () => {
    const { client } = clientAnswering({ data: { items: [] } });
    await expect(client.listTeamThings({ owner: ['p-1'] })).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
