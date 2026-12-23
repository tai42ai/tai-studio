/** The fork window's sentence in each form the record's two dates select. */
import { formatTimestamp } from '@tai42/studio-sdk';
import { describe, expect, it } from 'vitest';

import { forkWindowLine } from './fork-window';

const EARLY = '2026-12-10T09:00:00Z';
const LATE = '2026-12-20T09:00:00Z';

const lineOf = (removal_at: string | null, kind_state_until: string | null) =>
  forkWindowLine({ state: 'expired', removal_at, kind_state_until });

describe("the fork window's sentence", () => {
  it.each([
    [EARLY, null, EARLY],
    [EARLY, LATE, EARLY],
    [LATE, EARLY, EARLY],
  ])('removed at %s, the kind state kept until %s: names %s', (removal, kind, named) => {
    expect(lineOf(removal, kind)).toBe(
      `This session has expired: it can be forked until ${formatTimestamp(named)}.`,
    );
  });

  it('names no date while neither is known', () => {
    expect(lineOf(null, null)).toBe(
      'This session has expired: it can be forked until it is removed.',
    );
  });

  it("names the kind state's date as the latest while the removal has none", () => {
    expect(lineOf(null, LATE)).toBe(
      `This session has expired: it can be forked until it is removed, and no later than ${formatTimestamp(LATE)}.`,
    );
  });

  it('is absent in any other state', () => {
    expect(
      forkWindowLine({ state: 'idle', removal_at: EARLY, kind_state_until: EARLY }),
    ).toBeNull();
  });
});
