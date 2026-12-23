import { describe, expect, it } from 'vitest';

import { kindListing, SIGN_IN_CONNECTOR } from '../reads/test-utils';
import { signInConnectorOf } from './sign-in';

describe('the connector a kind signs in through', () => {
  it("is the kind's own entry's", () => {
    expect(signInConnectorOf(kindListing(), 'demo')).toBe(SIGN_IN_CONNECTOR);
  });

  it('is none where the kind names none or is not installed', () => {
    expect(signInConnectorOf(kindListing(null), 'demo')).toBeNull();
    expect(signInConnectorOf(kindListing(), 'another-kind')).toBeNull();
  });
});
