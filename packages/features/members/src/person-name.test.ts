import type { MemberRow } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { personName } from './person-name';

const ROW: MemberRow = {
  id: 'p-1',
  email: null,
  role: 'editor',
  created_at: '2026-07-11T00:00:00Z',
  principals: [{ user_id: 'p-1', display_name: 'Ada', disabled: false, role: 'editor' }],
  disabled: false,
  handle: null,
  provider_name: null,
  action_keys: [],
};

describe('personName', () => {
  it("names a row by its email, else by its one principal's display name", () => {
    expect(personName({ ...ROW, email: 'alice@example.com' })).toBe('alice@example.com');
    expect(personName(ROW)).toBe('Ada');
  });

  it('refuses a row with neither an email nor a principal', () => {
    expect(() => personName({ ...ROW, principals: [] })).toThrow(
      'directory row p-1 names neither an email nor a principal',
    );
  });
});
