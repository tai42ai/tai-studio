/** Transport-level tests for the formats, the two lists of conversions and the places' lines. */
import { describe, expect, it, vi } from 'vitest';

import {
  type ApiConfig,
  ApiConflictError,
  ApiSchemaError,
  type ConversionPlace,
  type MediaConversion,
} from '../index';
import { createApiClient } from './index';

function clientAnswering(body: unknown, status = 200) {
  const fetchImpl = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  const sent = () => {
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    const raw = init?.body;
    return {
      url,
      method: init?.method ?? 'GET',
      body: typeof raw === 'string' ? (JSON.parse(raw) as unknown) : undefined,
    };
  };
  return { client: createApiClient(config), sent };
}

const PAIR = { from_format: 'application/pdf', to_format: 'text/plain' };
const PAIR_PATH = 'application%2Fpdf/text%2Fplain';

const FOR_EVERYONE: MediaConversion = {
  ...PAIR,
  owner: null,
  tool: 'document_to_text',
  file_argument: 'link',
  is_default: true,
  declared_by: 'platform',
  declared_at: '2026-12-01T10:00:00Z',
  loaded: true,
  in_reach: true,
};
const OWN: MediaConversion = {
  ...FOR_EVERYONE,
  owner: 'p-1',
  tool: 'my_reader',
  declared_by: 'p-1',
  loaded: false,
  in_reach: false,
};
const REMOVED = { ...PAIR, tool: 'my reader' };

const ROUTE: ConversionPlace = {
  kind: 'routes',
  name: 'chat-line',
  owner: 'p-1',
  owner_display_name: 'Alice',
  conversions: [
    { ...PAIR, tool: 'document_to_text', loaded: true },
    { from_format: 'audio/ogg', to_format: 'text/plain', tool: null, loaded: false },
  ],
  editable: true,
  target: 'agent',
};
const PRESET: ConversionPlace = {
  kind: 'presets',
  name: 'summary',
  owner: 'p-2',
  owner_display_name: 'Bob',
  conversions: [],
  editable: false,
  target: null,
};

describe('media formats client transport', () => {
  it('listMediaFormats reads each format with its label and kind', async () => {
    const items = [{ format: 'application/pdf', label: 'PDF', kind: 'document' }];
    const { client, sent } = clientAnswering({ data: { items } });
    expect((await client.listMediaFormats()).items).toEqual(items);
    expect(sent()).toEqual({ url: '/api/media-formats', method: 'GET', body: undefined });
  });

  it('listMediaConversions reads one for everyone and one of the caller', async () => {
    const { client, sent } = clientAnswering({ data: { items: [FOR_EVERYONE, OWN] } });
    expect((await client.listMediaConversions()).items).toEqual([FOR_EVERYONE, OWN]);
    expect(sent()).toMatchObject({ url: '/api/media-formats/conversions', method: 'GET' });
  });

  it('listMediaConversions rejects a row that does not say whether its tool is loaded', async () => {
    const { loaded: _dropped, ...row } = OWN;
    const { client } = clientAnswering({ data: { items: [row] } });
    await expect(client.listMediaConversions()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('listConversionPlaces reads a line without a tool and a place without a target', async () => {
    const { client, sent } = clientAnswering({ data: { items: [ROUTE, PRESET] } });
    expect((await client.listConversionPlaces()).items).toEqual([ROUTE, PRESET]);
    expect(sent()).toMatchObject({ url: '/api/media-formats/places', method: 'GET' });
  });

  it('each declare POSTs its body to its own list', async () => {
    const body = { ...PAIR, tool: 'my_reader', file_argument: 'link', make_default: true };
    const everyone = clientAnswering({ data: FOR_EVERYONE });
    expect(await everyone.client.declareMediaConversion(body)).toEqual(FOR_EVERYONE);
    expect(everyone.sent()).toEqual({
      url: '/api/media-formats/conversions',
      method: 'POST',
      body,
    });
    const own = clientAnswering({ data: OWN });
    expect(await own.client.declareMyMediaConversion(body)).toEqual(OWN);
    expect(own.sent()).toEqual({ url: '/api/media-formats/my-conversions', method: 'POST', body });
  });

  it('declareMyMediaConversion throws the refusal of a conversion the list has', async () => {
    const { client } = clientAnswering({ error: 'already declared' }, 409);
    await expect(
      client.declareMyMediaConversion({ ...PAIR, tool: 'my_reader' }),
    ).rejects.toBeInstanceOf(ApiConflictError);
  });

  it('each default PUTs the tool alone on the pair, the slash of a format encoded', async () => {
    const everyone = clientAnswering({ data: FOR_EVERYONE });
    await everyone.client.setDefaultMediaConversion(FOR_EVERYONE, 'document_to_text');
    expect(everyone.sent()).toEqual({
      url: `/api/media-formats/conversions/${PAIR_PATH}/default`,
      method: 'PUT',
      body: { tool: 'document_to_text' },
    });
    const own = clientAnswering({ data: OWN });
    await own.client.setMyDefaultMediaConversion(OWN, 'my_reader');
    expect(own.sent()).toEqual({
      url: `/api/media-formats/my-conversions/${PAIR_PATH}/default`,
      method: 'PUT',
      body: { tool: 'my_reader' },
    });
  });

  it('each remove DELETEs the tool of the pair, every segment encoded', async () => {
    const everyone = clientAnswering({ data: REMOVED });
    expect(await everyone.client.removeMediaConversion(PAIR, 'my reader')).toEqual(REMOVED);
    expect(everyone.sent()).toEqual({
      url: `/api/media-formats/conversions/${PAIR_PATH}/my%20reader`,
      method: 'DELETE',
      body: undefined,
    });
    const own = clientAnswering({ data: REMOVED });
    expect(await own.client.removeMyMediaConversion(PAIR, 'my reader')).toEqual(REMOVED);
    expect(own.sent()).toEqual({
      url: `/api/media-formats/my-conversions/${PAIR_PATH}/my%20reader`,
      method: 'DELETE',
      body: undefined,
    });
  });

  it('setPlaceConversions PUTs the lines alone and reads the place back', async () => {
    const { client, sent } = clientAnswering({ data: ROUTE });
    expect(
      await client.setPlaceConversions('routes', 'chat line', { conversions: [PAIR] }),
    ).toEqual(ROUTE);
    expect(sent()).toEqual({
      url: '/api/media-formats/places/routes/chat%20line',
      method: 'PUT',
      body: { conversions: [PAIR] },
    });
  });

  it('setPlaceConversions sends an empty list to take the lines away', async () => {
    const { client, sent } = clientAnswering({ data: { ...PRESET, editable: true } });
    await client.setPlaceConversions('presets', 'summary', { conversions: [] });
    expect(sent().body).toEqual({ conversions: [] });
  });
});
