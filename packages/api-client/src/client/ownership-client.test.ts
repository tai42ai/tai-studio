/** Transport-level tests for the team-things view with its acts and the caller's own things with their share. */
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

const NOUN = { one: 'preset', many: 'presets' };
const MINE = {
  kind: 'presets',
  noun: NOUN,
  name: 'digest',
  label: 'Daily digest',
  enabled: true,
  shared_with: ['p-2'],
  share_path: '/api/presets/digest/share',
  unshare_path: '/api/presets/digest/unshare',
};
const KINDS = [
  { kind: 'presets', noun: NOUN, share_route: '/api/presets/{name}/share' },
  { kind: 'connections', noun: { one: 'connection', many: 'connections' }, share_route: null },
];

describe('my things client transport', () => {
  it('listMyThings GETs every kind and the first page of rows', async () => {
    const page = { kinds: KINDS, items: [MINE], next: { kind: 'presets', name: 'digest' } };
    const { client, fetchImpl } = clientAnswering({ data: page });
    expect(await client.listMyThings()).toEqual(page);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/ownership/my-things');
  });

  it('listMyThings sends the kind and the cursor', async () => {
    const { client, fetchImpl } = clientAnswering({
      data: { kinds: KINDS, items: [], next: null },
    });
    await client.listMyThings({ kind: 'presets', after_kind: 'presets', after_name: 'digest' });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      '/api/ownership/my-things?kind=presets&after_kind=presets&after_name=digest',
    );
  });

  it('listMyThings reads a thing shared with everyone and one its kind never shares', async () => {
    const everyones = { ...MINE, shared_with: '*' };
    const unshared = { ...MINE, shared_with: null, share_path: null, unshare_path: null };
    const { client } = clientAnswering({
      data: { kinds: KINDS, items: [everyones, unshared], next: null },
    });
    expect((await client.listMyThings()).items).toEqual([everyones, unshared]);
  });

  it('throws ApiSchemaError LOUDLY on a page with no kinds', async () => {
    const { client } = clientAnswering({ data: { items: [], next: null } });
    await expect(client.listMyThings()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it("shareMyThing POSTs the audience to the row's own path, whatever view its kind answers", async () => {
    const { client, fetchImpl } = clientAnswering({ data: { id: 'c-1', source: {} } });
    await client.shareMyThing(MINE.share_path, { with: ['p-2', 'p-3'] });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/presets/digest/share');
    expect(fetchImpl.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(JSON.parse(fetchImpl.mock.calls[0]?.[1]?.body as string)).toEqual({
      with: ['p-2', 'p-3'],
    });
  });

  it("unshareMyThing POSTs no body to the row's own path", async () => {
    const { client, fetchImpl } = clientAnswering({ data: { name: 'digest' } });
    await client.unshareMyThing(MINE.unshare_path);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/presets/digest/unshare');
    expect(fetchImpl.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(fetchImpl.mock.calls[0]?.[1]?.body).toBeUndefined();
  });
});
