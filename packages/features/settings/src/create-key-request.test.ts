import { describe, expect, it } from 'vitest';

import { createKeyRequest } from './create-key-request';
import { DESCRIPTION_REQUIRED } from './key-form-rules';

const FIELDS = {
  userId: 'bot',
  description: 'Nightly sync',
  fullAccess: false,
  selected: new Set(['tools:read']),
  policyFields: {},
  isAdmin: false,
  owner: null,
  fullAccessAvailable: true,
};

describe('createKeyRequest', () => {
  it('refuses a blank user id first', () => {
    expect(createKeyRequest({ ...FIELDS, userId: '  ', description: '' })).toEqual({
      refusal: 'Key user ID is required.',
    });
  });

  it("refuses an admin's key with no owner chosen", () => {
    expect(createKeyRequest({ ...FIELDS, isAdmin: true })).toEqual({
      refusal: 'Choose the principal that owns this key.',
    });
  });

  it('refuses what the shared key rules refuse', () => {
    expect(createKeyRequest({ ...FIELDS, description: '' })).toEqual({
      refusal: DESCRIPTION_REQUIRED,
    });
  });

  it("sends no owner for a non-admin, and the admin's owner otherwise", () => {
    expect(createKeyRequest(FIELDS)).toEqual({
      body: { user_id: 'bot', description: 'Nightly sync', scopes: ['tools:read'] },
    });
    expect(
      createKeyRequest({
        ...FIELDS,
        isAdmin: true,
        fullAccess: true,
        owner: { user_id: 'svc-1', kind: 'service', display_name: 'Acme Bot' },
      }),
    ).toEqual({
      body: { user_id: 'bot', description: 'Nightly sync', scopes: ['*'], owner_user_id: 'svc-1' },
    });
  });
});
