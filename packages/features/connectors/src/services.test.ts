import type { ConnectorTypeView } from '@tai42/api-client';
import type { CapabilityState } from '@tai42/studio-sdk';
import { describe, expect, it } from 'vitest';

import {
  connectableListings,
  connectLineOf,
  connectorsById,
  mayListTools,
  mayOffer,
  partitionConnections,
  type PrimaryAct,
  primaryActOf,
  reconnectTargetOf,
  replacedSharedOf,
  serviceNameOf,
} from './services';
import {
  connection,
  connector,
  connectorDetail,
  customSource,
  fullProjection,
  listing,
  scopedProjection,
  twoWayConnector,
} from './test-utils';

const ALICE: CapabilityState = { status: 'ready', projection: scopedProjection() };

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

  it('is none where the caller has no connection of the connector', () => {
    expect(reconnectTargetOf(ALICE, one, [connection({ connector_id: 'other' })])).toBeNull();
  });

  it('is the one record listed, whatever its holds_slot', () => {
    const replaced = connection({ holds_slot: false, state: 'revoked' });
    expect(reconnectTargetOf(ALICE, one, [replaced])).toBe(replaced);
  });

  it('is the record whose holds_slot is true, never a record beside it', () => {
    const beside = connection({ connection_id: 'beside', holds_slot: false, state: 'revoked' });
    const holder = connection({ connection_id: 'holder', holds_slot: true, state: 'error' });
    expect(reconnectTargetOf(ALICE, one, [beside, holder])).toBe(holder);
  });

  it('reads holds_slot alone, never the state or its text', () => {
    const connected = connection({ connection_id: 'a', holds_slot: false, state: 'connected' });
    const lapsed = connection({
      connection_id: 'b',
      holds_slot: true,
      state: 'expired',
      state_text: 'the grant expired',
    });
    expect(reconnectTargetOf(ALICE, one, [connected, lapsed])).toBe(lapsed);
  });

  it('is any of them where none holds the slot', () => {
    const first = connection({ connection_id: 'first', holds_slot: false });
    const second = connection({ connection_id: 'second', holds_slot: false });
    expect([first, second]).toContain(reconnectTargetOf(ALICE, one, [first, second]));
  });

  it("is the one the caller shared, never another person's shared one", () => {
    const shared = connection({ visibility: 'shared' });
    expect(reconnectTargetOf(ALICE, one, [shared])).toBe(shared);
    expect(reconnectTargetOf(ALICE, one, [{ ...shared, owner: 'u-other' }])).toBeNull();
  });

  it('is none for a many connector, which always connects anew', () => {
    const many = connector({ cardinality: 'many' });
    expect(reconnectTargetOf(ALICE, many, [connection({ holds_slot: null })])).toBeNull();
  });
});

describe('mayOffer', () => {
  const admin: CapabilityState = { status: 'ready', projection: fullProjection() };
  const reconnect = (unavailable: string | null) =>
    ({
      mode: 'reconnect',
      connector: connector(),
      connection: connection({ unavailable }),
    }) as const;

  it('offers no reconnect of a connection unavailable to its owner', () => {
    expect(mayOffer(admin, reconnect(null))).toBe(true);
    expect(mayOffer(admin, reconnect('its connector was unshared'))).toBe(false);
  });
});

describe('connectLineOf — what a declaration says to a person connecting', () => {
  const type: ConnectorTypeView = {
    id: 'sandboxed',
    label: 'Sandboxed',
    description: '',
    launch: 'sandbox',
    session: 'connection',
    runs_as: 'none',
    lines: { about: null, connect: 'Its server runs in your sandbox.' },
    listing: 'connect',
    definition: [],
    credential: { kinds: ['none'], field_name: null, prefix: false },
    unavailable_reason: null,
  };
  const custom = connector({
    source: {
      kind: 'custom',
      type: 'sandboxed',
      owner: 'u-test',
      owner_display_name: 'Alice',
      visibility: 'private',
      shared_with: null,
      enabled: true,
      mine: true,
      sandbox_profile: null,
      runs_as: null,
      session_ttl_seconds: null,
    },
  });

  it("is a custom connector's type's, and none of a plugin's", () => {
    expect(connectLineOf(custom, [type])).toBe('Its server runs in your sandbox.');
    expect(connectLineOf(custom, [])).toBeNull();
    expect(connectLineOf(connector(), [type])).toBeNull();
  });

  it('names the owner where the line does', () => {
    const lines = { about: null, connect: "It is <owner display name>'s code." };
    expect(connectLineOf(custom, [{ ...type, lines }])).toBe("It is Alice's code.");
  });

  it('is its own where the caller may only connect it', () => {
    const { id, name, display_name, category, cardinality, noun, ways } = custom;
    expect(
      connectLineOf(
        {
          id,
          name,
          display_name,
          category,
          cardinality,
          noun,
          ways,
          description: '',
          icon_url: null,
          client_credentials: null,
          connectable: true,
          source: { kind: 'custom', owner_display_name: 'Bob' },
          sub_services: [],
          lines: { about: null, connect: 'Runs beside your session.' },
          listing: 'connect',
        },
        [type],
      ),
    ).toBe('Runs beside your session.');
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
    expect(replacedSharedOf(connector(), [shared], 'mine')).toBe(shared);
  });

  it('is none for a many connector', () => {
    expect(replacedSharedOf(connector({ cardinality: 'many' }), [shared], 'mine')).toBeNull();
  });

  it('is none where the shared one listed is the one being shared', () => {
    expect(replacedSharedOf(connector(), [shared], 'theirs')).toBeNull();
  });
});

describe("primaryActOf — a connector's first act", () => {
  const admin: CapabilityState = { status: 'ready', projection: fullProjection() };
  const viewer: CapabilityState = { status: 'ready', projection: scopedProjection() };
  const one = connector();
  const many = connector({ cardinality: 'many' });
  const held = connection();
  const lapsed = connection({ state: 'expired' });
  const gone = 'its connector was unshared';

  it.each<[PrimaryAct, string, Parameters<typeof primaryActOf>]>([
    ['details', 'a session that may not connect', [viewer, one, []]],
    ['connect', 'one connection, none held', [admin, one, []]],
    [
      'connect',
      "another person's shared one alone",
      [admin, one, [{ ...held, owner: 'u-other', visibility: 'shared' }]],
    ],
    ['manage', 'one connection, connected', [admin, one, [held]]],
    ['reconnect', 'one connection, lapsed', [admin, one, [lapsed]]],
    [
      'manage',
      'one connection, lapsed and unavailable',
      [admin, one, [{ ...lapsed, unavailable: gone }]],
    ],
    ['connect', 'many connections, none held', [admin, many, []]],
    ['another', 'many connections, every one served', [admin, many, [held, held]]],
    ['manage', 'many connections, one lapsed', [admin, many, [held, lapsed]]],
    [
      'manage',
      'many connections, one unavailable',
      [admin, many, [{ ...held, unavailable: gone }]],
    ],
  ])('is %s for %s', (act, _of, args) => {
    expect(primaryActOf(...args)).toBe(act);
  });
});

describe('mayListTools', () => {
  const admin: CapabilityState = { status: 'ready', projection: fullProjection() };

  it('lists over a served connection of servers a connect lists', () => {
    expect(mayListTools(admin, connection(), connector(), [])).toBe(true);
  });

  it.each([
    ['a lapsed connection', connection({ state: 'expired' }), connector()],
    ['an unavailable one', connection({ unavailable: 'disabled' }), connector()],
    ['a connector with no server', connection(), connector({ sub_services: [] })],
    ['a custom one whose type is not read', connection(), connector({ source: customSource() })],
  ])('does not over %s', (_of, record, of) => {
    expect(mayListTools(admin, record, of, [])).toBe(false);
  });

  it("does not where the owner's save lists the servers, nor for a session outside the route", () => {
    const written = {
      ...connectorDetail(),
      connectable: true as const,
      source: { kind: 'custom' as const, owner_display_name: 'Bob' },
      lines: { about: null, connect: null },
      listing: 'write' as const,
    };
    expect(mayListTools(admin, connection(), written, [])).toBe(false);
    const viewer: CapabilityState = { status: 'ready', projection: scopedProjection() };
    expect(mayListTools(viewer, connection(), connector(), [])).toBe(false);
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

  it("shows the connector's name, else the record's own", () => {
    expect(serviceNameOf(connection(), connectors)).toBe('Acme Files');
    expect(
      serviceNameOf(
        connection({ connector_id: 'gone', connector_display_name: 'Gone' }),
        connectors,
      ),
    ).toBe('Gone');
  });
});
