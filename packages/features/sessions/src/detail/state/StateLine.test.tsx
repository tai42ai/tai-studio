/** The state line: which of its words come first, and the region that announces them. */
import type { schemas } from '@tai42/api-client';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makeSession } from '../../test-utils';
import { EMPTY_TIMELINE, foldSessionEvents } from '../fold';
import { sessionFrame } from '../fold/test-utils';
import { StateLine, type StateLineProps } from './StateLine';
import type { PendingActs } from './use-pending-acts';

const CLOSE: PendingActs = { close: { act: 'close' } };
const MOVE: PendingActs = { move: { act: 'move', version: 4 } };
const REWIND: PendingActs = { rewind: { act: 'rewind', turn: 2 } };

const ASLEEP = { state: 'idle', compute: 'asleep' } as const;
const WAKING = 'Waking the sandbox for the upload…';

function lineOf(
  record: Partial<schemas.Session>,
  props: Partial<Omit<StateLineProps, 'session'>> = {},
): string | null {
  const { unmount } = render(
    <StateLine
      session={makeSession(record)}
      timeline={EMPTY_TIMELINE}
      pending={{}}
      uploading={false}
      {...props}
    />,
  );
  const text = screen.getByRole('status').textContent;
  unmount();
  return text;
}

describe('the state line', () => {
  it('says the first that holds: a close, a move, a rewind, an upload, the state', () => {
    const uploading = true;
    expect(lineOf(ASLEEP, { uploading, pending: { ...REWIND, ...MOVE, ...CLOSE } })).toBe(
      'Closing…',
    );
    expect(lineOf(ASLEEP, { uploading, pending: { ...REWIND, ...MOVE } })).toBe('Moving to v4…');
    expect(lineOf(ASLEEP, { uploading, pending: REWIND })).toBe('Rewinding to before turn 2…');
    expect(lineOf(ASLEEP, { uploading })).toBe(WAKING);
    expect(lineOf(ASLEEP)).toBe('The sandbox is asleep. Your next message wakes it.');
  });

  it('says a closing session before any other act', () => {
    expect(lineOf({ state: 'closing' }, { pending: MOVE })).toBe('Closing…');
  });

  it('says an upload brings the sandbox up only where one is down and the session is open', () => {
    for (const state of ['idle', 'failed'] as const) {
      expect(lineOf({ state, compute: 'asleep' }, { uploading: true })).toBe(WAKING);
      expect(lineOf({ state, compute: 'none' }, { uploading: true })).toBe(
        'Starting the sandbox for the upload…',
      );
    }
    expect(lineOf({ state: 'idle', compute: 'creating' }, { uploading: true })).toBe(
      'The sandbox is starting.',
    );
    expect(lineOf({ state: 'running', compute: 'running' }, { uploading: true })).toMatch(
      /^The agent is working\./,
    );
    expect(lineOf({ state: 'opening', compute: 'none' }, { uploading: true })).toBe(
      'The session is being prepared.',
    );
  });

  it('reads the timeline for what the record does not carry', () => {
    const failed = sessionFrame('session.failed', { code: 'start_failed', message: 'no room' });
    const timeline = foldSessionEvents(EMPTY_TIMELINE, [failed]);
    expect(lineOf({ state: 'failed' }, { timeline })).toBe(
      'The session failed: no room. Your next message retries.',
    );
  });

  it('keeps its region, empty, where the state has nothing to say', () => {
    expect(lineOf({ state: 'idle', compute: 'running' })).toBe('');
  });
});
