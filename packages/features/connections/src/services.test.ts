import { describe, expect, it } from 'vitest';

import {
  connectableListings,
  connectorsById,
  ownsConnection,
  partitionConnections,
  reconnectTargetOf,
  replacedSharedOf,
  serviceNameOf,
  wayLabelOf,
} from './services';
import { connection, connector, listing, twoWayConnector } from './test-utils';

describe('partitionConnections', () => {
  it('lists each connection once, in the part its visibility names', () => {
    const own = connection({ connection_id: 'own' });
    const shared = connection({ connection_id: 'shared', visibility: 'shared' });
    const parts = partitionConnections([own, shared]);
    expect(parts.yours).toEqual([own]);
    expect(parts.shared).toEqual([shared]);
  });
});

describe('reconnectTargetOf — the record a Connect opens Reconnect over', () => {
  const one = connector();

  it('is none where the caller has no private connection of the connector', () => {
    expect(reconnectTargetOf(one, [connection({ connector_id: 'other' })])).toBeNull();
  });

  it('is the one record listed, whatever its holds_slot', () => {
    const replaced = connection({ holds_slot: false, state: 'revoked' });
    expect(reconnectTargetOf(one, [replaced])).toBe(replaced);
  });

  it('is the record whose holds_slot is true, never a record beside it', () => {
    const beside = connection({ connection_id: 'beside', holds_slot: false, state: 'revoked' });
    const holder = connection({ connection_id: 'holder', holds_slot: true, state: 'error' });
    expect(reconnectTargetOf(one, [beside, holder])).toBe(holder);
  });

  it('reads holds_slot alone, never the state or its text', () => {
    const connected = connection({ connection_id: 'a', holds_slot: false, state: 'connected' });
    const lapsed = connection({
      connection_id: 'b',
      holds_slot: true,
      state: 'expired',
      state_text: 'the grant expired',
    });
    expect(reconnectTargetOf(one, [connected, lapsed])).toBe(lapsed);
  });

  it('is any of them where none holds the slot', () => {
    const first = connection({ connection_id: 'first', holds_slot: false });
    const second = connection({ connection_id: 'second', holds_slot: false });
    expect([first, second]).toContain(reconnectTargetOf(one, [first, second]));
  });

  it('is none for a many connector, which always connects anew', () => {
    const many = connector({ cardinality: 'many' });
    expect(reconnectTargetOf(many, [connection({ holds_slot: null })])).toBeNull();
  });
});

describe('replacedSharedOf — the listed shared connection a share replaces', () => {
  const shared = connection({
    connection_id: 'theirs',
    owner: 'u-other',
    visibility: 'shared',
    account_identity: 'bob@acme.example',
  });

  it('is the shared connection listed for the same one connector', () => {
    expect(replacedSharedOf(connector(), 'acme_files', [shared], 'mine')).toBe(shared);
  });

  it('is none for a many connector', () => {
    expect(
      replacedSharedOf(connector({ cardinality: 'many' }), 'acme_files', [shared], 'mine'),
    ).toBeNull();
  });

  it('is none where the shared one listed is the one being shared', () => {
    expect(replacedSharedOf(connector(), 'acme_files', [shared], 'theirs')).toBeNull();
  });

  it('is none where the connector is not installed', () => {
    expect(replacedSharedOf(undefined, 'acme_files', [shared], 'mine')).toBeNull();
  });
});

describe('connectableListings', () => {
  it('keeps the uninstalled listings that ship a connector', () => {
    const ships = listing();
    const shipsNone = listing({ ref: 'acme/tools', connectors: [] });
    const installed = listing({ ref: 'acme/installed' });
    expect(connectableListings([ships, shipsNone, installed], new Set(['acme/installed']))).toEqual(
      [ships],
    );
  });
});

describe("a row's names", () => {
  const connectors = connectorsById([twoWayConnector()]);

  it("shows the connector's name, else its id", () => {
    expect(serviceNameOf(connection(), connectors)).toBe('Acme Files');
    expect(serviceNameOf(connection({ connector_id: 'gone' }), connectors)).toBe('gone');
  });

  it("shows the way's label where the connector declares several ways", () => {
    expect(wayLabelOf(connection({ way: 'token' }), connectors)).toBe('Access token');
    expect(wayLabelOf(connection(), connectorsById([connector()]))).toBeNull();
  });
});

describe('ownsConnection', () => {
  it('is the owner alone, or anyone where no identity is checked', () => {
    expect(ownsConnection(connection(), { checked: true, principal: 'u-test' })).toBe(true);
    expect(ownsConnection(connection(), { checked: true, principal: 'u-other' })).toBe(false);
    expect(ownsConnection(connection(), { checked: true, principal: null })).toBe(false);
    expect(ownsConnection(connection(), { checked: false })).toBe(true);
  });
});
