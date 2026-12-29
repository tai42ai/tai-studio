import type { ConnectionView, ListedConnector } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import {
  CONNECTION_STATE_LABEL,
  connectorNounOf,
  detailFactsOf,
  valueFactsOf,
} from './connection-label';

const CONNECTION = {
  way: 'token',
  details: { team: 'Acme', region: 'eu' },
  values: { workspace: 'main', other: 'x' },
} as unknown as ConnectionView;

const CONNECTOR = {
  noun: { one: 'account', many: 'accounts' },
  details_labels: [{ key: 'team', label: 'Team' }],
  ways: [
    { id: 'oauth', fields: [{ key: 'other', label: 'Of another way' }] },
    { id: 'token', fields: [{ key: 'workspace', label: 'Workspace' }] },
  ],
} as unknown as ListedConnector;

describe("a connection's state", () => {
  it('has a label each', () => {
    expect(CONNECTION_STATE_LABEL).toEqual({
      connected: 'Connected',
      expired: 'Expired',
      revoked: 'Revoked',
      error: 'Error',
    });
  });
});

describe("a connection's noun", () => {
  it("is its connector's, and the generic one where that is not read", () => {
    expect(connectorNounOf(CONNECTOR)).toEqual({ one: 'account', many: 'accounts' });
    expect(connectorNounOf(null)).toEqual({ one: 'connection', many: 'connections' });
  });
});

describe("a connection's facts", () => {
  it("reads the details by the connector's labels, and by key where it names none", () => {
    expect(detailFactsOf(CONNECTION, CONNECTOR)).toEqual([
      { key: 'team', label: 'Team', value: 'Acme' },
      { key: 'region', label: 'region', value: 'eu' },
    ]);
  });

  it.each([
    ['is not read', null],
    ['declares no labels', { connectable: true, ways: [] } as unknown as ListedConnector],
  ])('reads the details by key where the connector %s', (_, connector) => {
    expect(detailFactsOf(CONNECTION, connector).map(({ label }) => label)).toEqual([
      'team',
      'region',
    ]);
  });

  it("reads the values by the labels of the connection's own way", () => {
    expect(valueFactsOf(CONNECTION, CONNECTOR)).toEqual([
      { key: 'workspace', label: 'Workspace', value: 'main' },
      { key: 'other', label: 'other', value: 'x' },
    ]);
  });

  it('reads no value where the reader is given none', () => {
    expect(valueFactsOf({ ...CONNECTION, values: null }, CONNECTOR)).toEqual([]);
  });
});
