/** What the detail offers in each state: the composer, the acts and the files panel. */
import type { schemas } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { stateRow } from './state-table';

const SENDS = { placeholder: 'Message the agent', disabled: false };
const UP = { body: 'listing', uploads: true, downloads: true };
const REMOVED = { body: 'removed', uploads: false, downloads: false };

describe('the table of states', () => {
  it.each([
    [
      'opening',
      { placeholder: 'Message the agent', disabled: true },
      ['fork', 'close', 'rewind'],
      { body: 'opening', uploads: true, downloads: true },
    ],
    ['idle', SENDS, ['fork', 'move', 'close', 'rewind'], UP],
    ['running', SENDS, ['stop', 'fork', 'move', 'close', 'rewind'], UP],
    ['waiting', SENDS, ['stop', 'fork', 'move', 'close', 'rewind'], UP],
    [
      'failed',
      { placeholder: 'Send a message to retry', disabled: false },
      ['fork', 'move', 'close', 'rewind'],
      UP,
    ],
    ['expired', null, ['fork', 'close'], { ...UP, uploads: false }],
    ['closing', null, [], REMOVED],
    ['closed', null, [], REMOVED],
  ] as const)(
    'offers in %s its composer, its acts and its files',
    (state, composer, acts, files) => {
      const row = stateRow(state);
      expect(row.composer).toEqual(composer);
      expect(row.acts).toEqual(acts);
      expect(row.files('running')).toEqual(files);
    },
  );

  const bodies = (state: schemas.SessionState): string[] =>
    (['running', 'creating', 'asleep', 'none'] as const).map(
      (compute) => stateRow(state).files(compute).body,
    );

  it.each(['idle', 'running', 'waiting', 'failed', 'expired'] as const)(
    'shows the files of a session in %s by its compute',
    (state) => {
      expect(bodies(state)).toEqual(['listing', 'starting', 'asleep', 'asleep']);
    },
  );

  it.each([
    ['opening', 'opening'],
    ['closing', 'removed'],
    ['closed', 'removed'],
  ] as const)('shows the files of a session in %s alike for every compute', (state, body) => {
    expect(bodies(state)).toEqual([body, body, body, body]);
  });
});
