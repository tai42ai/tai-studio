/** The line of each state and compute, read off the record and the timeline. */
import { formatTimestamp } from '@tai42/studio-sdk';
import { describe, expect, it } from 'vitest';

import { SESSION_STATES } from '../../session-words';
import { makeSession } from '../../test-utils';
import { EMPTY_TIMELINE, foldSessionEvents } from '../fold';
import { sessionFrame as frame } from '../fold/test-utils';
import { stateRow } from './state-table';
import { expiredLine } from './state-text';

type Frames = Parameters<typeof foldSessionEvents>[1];

function textOf(record: Parameters<typeof makeSession>[0], frames: Frames = []): string | null {
  const session = makeSession(record);
  return stateRow(session.state).text(session, foldSessionEvents(EMPTY_TIMELINE, frames));
}

const ASLEEP = 'The sandbox is asleep. Your next message wakes it.';

describe('the line of a state', () => {
  it.each([
    [{ state: 'opening', compute: 'creating' }, 'The session is being prepared.'],
    [{ state: 'idle', compute: 'running' }, null],
    [{ state: 'idle', compute: 'creating' }, 'The sandbox is starting.'],
    [{ state: 'idle', compute: 'asleep', compute_cause: 'sleep' }, ASLEEP],
    [
      {
        state: 'idle',
        compute: 'asleep',
        compute_cause: 'recovered',
        compute_detail: 'the host restarted',
      },
      `${ASLEEP} It was put to sleep by a recovery: the host restarted.`,
    ],
    [
      { state: 'idle', compute: 'asleep', compute_cause: 'recovered', compute_detail: null },
      `${ASLEEP} It was put to sleep by a recovery.`,
    ],
    [{ state: 'idle', compute: 'none' }, 'The sandbox is off. Your next message starts it.'],
    [{ state: 'running' }, 'The agent is working. A message you send now runs as the next turn.'],
    [
      { state: 'waiting' },
      'The agent asked a question. Answer it on its card; a message you send now runs as the next turn.',
    ],
    [{ state: 'closing' }, 'Closing…'],
  ] as const)('of %o', (record, text) => {
    expect(textOf(record)).toBe(text);
  });
});

describe('the line of a failed session', () => {
  it("says the newest failure's message once the timeline holds one", () => {
    const failed = (message: string) => frame('session.failed', { code: 'start_failed', message });
    expect(textOf({ state: 'failed' })).toBe('The session failed. Your next message retries.');
    expect(textOf({ state: 'failed' }, [failed('first'), failed('no room left')])).toBe(
      'The session failed: no room left. Your next message retries.',
    );
  });
});

describe('the line of an expired session', () => {
  const EXPIRES = '2026-12-03T09:00:00Z';
  const REMOVAL = '2026-12-10T09:00:00Z';

  it.each([
    ['lifetime', 'the session reached its longest session of 2 days'],
    ['kind_state', "Its agent kind keeps a session's state only until then"],
    ['account_ended', 'Your account was ended by an administrator'],
  ] as const)('says when, why (%s) and until when it is read', (expiry_cause, words) => {
    expect(
      textOf({ state: 'expired', expires_at: EXPIRES, expiry_cause, removal_at: REMOVAL }),
    ).toBe(
      `Expired ${formatTimestamp(EXPIRES)}: ${words}. You can read the history and download the ` +
        "workspace's files, one by one, until the session is closed or the retention removes it on " +
        `${formatTimestamp(REMOVAL)}. It still counts toward your open sessions.`,
    );
  });

  it('names no removal date while the record has none', () => {
    expect(textOf({ state: 'expired', expires_at: EXPIRES, removal_at: null })).toContain(
      'or the retention removes it. It still counts',
    );
  });
});

describe('the expired line', () => {
  it('is the whole line of an expired session, and nothing in any other state', () => {
    const expired = makeSession({ state: 'expired' });
    expect(expiredLine(expired)).toBe(textOf({ state: 'expired' }));
    expect(expiredLine(expired)).toMatch(/^Expired .* open sessions\.$/);
    for (const state of SESSION_STATES.filter((other) => other !== 'expired')) {
      expect(expiredLine(makeSession({ state }))).toBeNull();
    }
  });
});

describe('the line of a closed session', () => {
  const closed_at = '2026-12-04T09:00:00Z';
  const when = formatTimestamp(closed_at);

  it('says who closed it and how once the timeline holds its close', () => {
    const closed = (forced: boolean) => [frame('session.closed', { by: 'alice', forced })];
    expect(textOf({ state: 'closed', closed_at })).toBe(`Closed on ${when}`);
    expect(textOf({ state: 'closed', closed_at }, closed(false))).toBe(
      `Closed by alice on ${when}`,
    );
    expect(textOf({ state: 'closed', closed_at }, closed(true))).toBe(
      `Closed by alice on ${when} with force`,
    );
  });
});
