/** The words of each cause of an expiry, and the length a session's longest session reads as. */
import { describe, expect, it } from 'vitest';

import { expiryWords } from './expiry-words';

const OPENED = '2026-12-01T09:00:00Z';

const lifetimeOf = (seconds: number): string =>
  expiryWords({
    cause: 'lifetime',
    openedAt: OPENED,
    expiresAt: new Date(Date.parse(OPENED) + seconds * 1000).toISOString(),
  });

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('the words of an expiry', () => {
  it.each([
    ['1 day', DAY],
    ['2 days', 2 * DAY],
    ['36 hours', 36 * HOUR],
    ['1 hour', HOUR],
    ['90 minutes', 90 * MINUTE],
    ['1 minute', MINUTE],
  ])('say the longest session as %s', (length, seconds) => {
    expect(lifetimeOf(seconds)).toBe(`the session reached its longest session of ${length}`);
  });

  it('round the length to the minute, never under one', () => {
    expect(lifetimeOf(2 * DAY + 4)).toMatch(/ of 2 days$/);
    expect(lifetimeOf(HOUR - 4)).toMatch(/ of 1 hour$/);
    expect(lifetimeOf(5)).toMatch(/ of 1 minute$/);
  });

  it.each([
    ['kind_state', "Its agent kind keeps a session's state only until then"],
    ['account_ended', 'Your account was ended by an administrator'],
  ] as const)('say %s', (cause, words) => {
    expect(expiryWords({ cause, openedAt: OPENED, expiresAt: OPENED })).toBe(words);
  });
});
