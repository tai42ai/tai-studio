import type { PublicationAppLane } from '@tai42/api-client';
import { formatTimestamp } from '@tai42/studio-sdk';
import { describe, expect, it } from 'vitest';

import { laneLine } from './lane-line';

const STARTED_AT = '2026-05-04T10:00:00Z';
const TIME = formatTimestamp(STARTED_AT);

/** A lane that is up on its version, under the deployment's default profile. */
const UP: PublicationAppLane = {
  state: 'up',
  version: 3,
  held_version: 3,
  held_profile: null,
  started_at: STARTED_AT,
  start_error: null,
  start_output: null,
};
const FAILED: PublicationAppLane = { ...UP, state: 'failed', start_error: 'no port answered' };

describe('laneLine', () => {
  it('says the given text for a lane with no version', () => {
    const lane: PublicationAppLane = { ...UP, state: 'nothing published', version: null };
    expect(laneLine(lane, null, 'No test version.')).toBe('No test version.');
  });

  it('says what the next visit does to a sleeping lane', () => {
    expect(laneLine({ ...UP, state: 'asleep' }, null, '')).toBe(
      'Asleep. The next visit starts it.',
    );
  });

  it('says a lane is starting', () => {
    expect(laneLine({ ...UP, state: 'starting' }, null, '')).toBe('Starting…');
  });

  it('says since when a lane that holds its version is up', () => {
    expect(laneLine(UP, null, '')).toBe(`Up since ${TIME}.`);
    expect(laneLine({ ...UP, held_profile: 'large' }, 'large', '')).toBe(`Up since ${TIME}.`);
  });

  it('names the version a lane is up on when it is to run another', () => {
    expect(laneLine({ ...UP, held_version: 2 }, null, '')).toBe(
      `Up on v2 since ${TIME}; the next visit restarts it.`,
    );
  });

  it('names no version for a lane that is up while none stands whole in its sandbox', () => {
    expect(laneLine({ ...UP, held_version: null }, null, '')).toBe(
      `Up on v— since ${TIME}; the next visit restarts it.`,
    );
  });

  it('says a lane up with another profile than the saved one restarts', () => {
    expect(laneLine(UP, 'large', '')).toBe(`Up on v3 since ${TIME}; the next visit restarts it.`);
  });

  it('gives the error of a failed start', () => {
    expect(laneLine(FAILED, null, '')).toBe(
      `Failed at ${TIME}: no port answered. The next visit tries again.`,
    );
  });

  it.each([
    ['another version', { ...FAILED, held_version: 2 }, null],
    ['no version', { ...FAILED, held_version: null }, null],
    ['another profile', FAILED, 'large'],
  ])('says a failed lane that holds %s restarts', (_held, lane, savedProfile) => {
    expect(laneLine(lane, savedProfile, '')).toBe(
      `Failed at ${TIME}: no port answered. The next visit restarts it.`,
    );
  });
});
