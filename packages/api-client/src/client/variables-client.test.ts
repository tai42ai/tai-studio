/** Transport-level tests for the variables' list, create, replace, delete and sharing. */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiConflictError, ApiSchemaError, type Variable } from '../index';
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

const REGION: Variable = {
  name: 'REPORT_REGION',
  value: 'north',
  secret: false,
  has_value: true,
  owner: 'p-1',
  owner_display_name: 'Alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  transferred_by: null,
  transferred_at: null,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};
const EMPTIED: Variable = {
  ...REGION,
  name: 'API_KEY',
  value: null,
  secret: true,
  has_value: false,
  transferred_by: 'p-0',
  transferred_at: '2026-12-02T10:00:00Z',
};

describe('variables client transport', () => {
  it('listVariables reads a plain variable and an emptied secret', async () => {
    const { client, sent } = clientAnswering({ data: { items: [EMPTIED, REGION] } });
    expect((await client.listVariables()).items).toEqual([EMPTIED, REGION]);
    expect(sent()).toMatchObject({ url: '/api/variables', method: 'GET' });
  });

  it('listVariables rejects a row that does not say whether it holds a value', async () => {
    const { has_value: _dropped, ...row } = REGION;
    const { client } = clientAnswering({ data: { items: [row] } });
    await expect(client.listVariables()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('createVariable POSTs the name, the value as typed and whether it is secret', async () => {
    const { client, sent } = clientAnswering({ data: REGION });
    const body = { name: 'REPORT_REGION', value: ' one\n  two\n', secret: false };
    expect(await client.createVariable(body)).toEqual(REGION);
    expect(sent()).toEqual({ url: '/api/variables', method: 'POST', body });
  });

  it('createVariable throws the refusal of a taken name', async () => {
    const { client } = clientAnswering({ error: 'variable API_KEY already exists' }, 409);
    await expect(client.createVariable({ name: 'API_KEY', value: 'v' })).rejects.toBeInstanceOf(
      ApiConflictError,
    );
  });

  it('replaceVariable PUTs the value alone on the name', async () => {
    const { client, sent } = clientAnswering({ data: REGION });
    await client.replaceVariable('REPORT_REGION', 'south');
    expect(sent()).toEqual({
      url: '/api/variables/REPORT_REGION',
      method: 'PUT',
      body: { value: 'south' },
    });
  });

  it('deleteVariable DELETEs the name', async () => {
    const { client, sent } = clientAnswering({ data: { name: 'REPORT_REGION' } });
    expect(await client.deleteVariable('REPORT_REGION')).toEqual({ name: 'REPORT_REGION' });
    expect(sent()).toMatchObject({ url: '/api/variables/REPORT_REGION', method: 'DELETE' });
  });

  it('shareVariable POSTs whom it is shared with, unshareVariable no body', async () => {
    const shared = { name: 'REPORT_REGION', visibility: 'shared', shared_with: ['p-2'] };
    const share = clientAnswering({ data: shared });
    expect(await share.client.shareVariable('REPORT_REGION', { with: ['p-2'] })).toEqual(shared);
    expect(share.sent()).toEqual({
      url: '/api/variables/REPORT_REGION/share',
      method: 'POST',
      body: { with: ['p-2'] },
    });
    const unshare = clientAnswering({
      data: { name: 'REPORT_REGION', visibility: 'private', shared_with: null },
    });
    await unshare.client.unshareVariable('REPORT_REGION');
    expect(unshare.sent()).toEqual({
      url: '/api/variables/REPORT_REGION/unshare',
      method: 'POST',
      body: undefined,
    });
  });
});
