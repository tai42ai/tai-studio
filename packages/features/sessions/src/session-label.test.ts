/** The label of a session a record opened, and of one no record did. */
import { describe, expect, it } from 'vitest';

import { sessionLabel } from './session-label';
import { makeSession } from './test-utils';

describe('sessionLabel', () => {
  it.each([
    ['route', 'chat', '+15551234567'],
    ['schedule', 'nightly', 'nightly'],
    ['hook', 'alerts', 'status-42'],
  ] as const)('reads the key of the %s that opened it', (kind, name, key) => {
    expect(sessionLabel(makeSession({ origin: { key, record: { kind, name } } }))).toBe(key);
  });

  it("reads its agent's name where no record opened it", () => {
    expect(sessionLabel(makeSession({ agent: 'writer', origin: null }))).toBe('writer');
  });
});
