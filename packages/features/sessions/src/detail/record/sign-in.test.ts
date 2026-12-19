import { describe, expect, it } from 'vitest';

import { ownConnectionOf, signInConnectorOf } from './sign-in';
import { kindListing, SIGN_IN_CONNECTOR, signInConnection } from './test-utils';

describe('the connector a kind signs in through', () => {
  it("is the kind's own entry's", () => {
    expect(signInConnectorOf(kindListing(), 'claude-code')).toBe(SIGN_IN_CONNECTOR);
  });

  it('is none where the kind names none or is not installed', () => {
    expect(signInConnectorOf(kindListing(null), 'claude-code')).toBeNull();
    expect(signInConnectorOf(kindListing(), 'another-kind')).toBeNull();
  });
});

describe("the caller's own connection of a connector", () => {
  it('is the private one, never a shared one or one of another connector', () => {
    const own = signInConnection({ connection_id: 'own' });
    const shared = signInConnection({ connection_id: 'shared', visibility: 'shared' });
    const other = signInConnection({ connection_id: 'other', connector_id: 'acme_files' });
    expect(ownConnectionOf([shared, other, own], SIGN_IN_CONNECTOR)).toBe(own);
    expect(ownConnectionOf([shared, other], SIGN_IN_CONNECTOR)).toBeUndefined();
  });

  it('is, of several, the one that holds the slot, else the first', () => {
    const beside = signInConnection({ connection_id: 'beside', holds_slot: false });
    const holder = signInConnection({ connection_id: 'holder' });
    const second = signInConnection({ connection_id: 'second', holds_slot: null });
    expect(ownConnectionOf([beside, holder], SIGN_IN_CONNECTOR)).toBe(holder);
    expect(ownConnectionOf([beside, second], SIGN_IN_CONNECTOR)).toBe(beside);
  });
});
