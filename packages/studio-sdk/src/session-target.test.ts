/** Which sessions a record may target, how one reads, and how a row reads its session target. */
import type { Session, SessionListing } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import {
  type CallerSessionsRead,
  sessionHasEnded,
  sessionOptionLabel,
  sessionTargetsOf,
  sessionTargetView,
  type TargetedRecord,
} from './session-target';

const NOW = Date.parse('2026-12-07T12:00:00Z');

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'ses-1',
    agent: 'assistant',
    agent_version: 3,
    state: 'idle',
    owner: 'u-test',
    opened_at: '2026-12-01T09:00:00Z',
    expires_at: '2999-01-01T00:00:00Z',
    ...overrides,
  } as Session;
}

function sessionsRead(overrides: Partial<CallerSessionsRead> = {}): CallerSessionsRead {
  const data: SessionListing = { items: [makeSession()], total: 1 };
  return {
    data,
    isLoadingError: false,
    error: null,
    refetch: () => Promise.resolve(undefined),
    ...overrides,
  };
}

describe('sessionHasEnded', () => {
  it.each(['closing', 'closed', 'expired'] as const)('reads a %s session as ended', (state) => {
    expect(sessionHasEnded(makeSession({ state }), NOW)).toBe(true);
  });

  it.each(['opening', 'idle', 'running', 'waiting', 'failed'] as const)(
    'reads a %s session before its deadline as open',
    (state) => {
      expect(sessionHasEnded(makeSession({ state }), NOW)).toBe(false);
    },
  );

  it('reads a session past its deadline as ended before the expiry ran', () => {
    expect(sessionHasEnded(makeSession({ expires_at: '2026-12-07T11:59:59Z' }), NOW)).toBe(true);
  });
});

describe('sessionOptionLabel', () => {
  it('reads "<agent> v<version> · <state> · opened <when>"', () => {
    const session = makeSession();
    expect(sessionOptionLabel(session)).toBe(
      `assistant v3 · idle · opened ${new Date(session.opened_at).toLocaleString()}`,
    );
  });
});

describe('sessionTargetView', () => {
  it("reads one of the caller's open sessions by its agent and version", () => {
    expect(sessionTargetView('ses-1', [makeSession()], NOW)).toEqual({
      kind: 'own',
      id: 'ses-1',
      label: 'assistant v3',
      closed: false,
    });
  });

  it("marks one of the caller's ended sessions Closed", () => {
    expect(sessionTargetView('ses-1', [makeSession({ state: 'closed' })], NOW)).toMatchObject({
      closed: true,
    });
  });

  it("reads a session the caller's sessions do not hold as not theirs", () => {
    expect(sessionTargetView('ses-9', [makeSession()], NOW)).toEqual({ kind: 'not-yours' });
  });
});

describe('sessionTargetsOf', () => {
  const record = (overrides: Partial<TargetedRecord> = {}): TargetedRecord => ({
    target_kind: 'session',
    target_name: 'ses-1',
    owner: 'u-test',
    ...overrides,
  });
  const ownedByCaller = (candidate: TargetedRecord): boolean => candidate.owner === 'u-test';

  it("reads an owned row's session against the caller's sessions", () => {
    const targets = sessionTargetsOf(ownedByCaller, sessionsRead(), NOW);
    expect(targets.targetOf(record())).toEqual({
      kind: 'own',
      id: 'ses-1',
      label: 'assistant v3',
      closed: false,
    });
  });

  it('reads no session target on a row another person owns, or one that targets no session', () => {
    const targets = sessionTargetsOf(ownedByCaller, sessionsRead(), NOW);
    expect(targets.targetOf(record({ owner: 'u-other' }))).toBeNull();
    expect(targets.targetOf(record({ target_kind: 'agent', target_name: 'assistant' }))).toBeNull();
  });

  it('reads no session target while the sessions are unread', () => {
    const targets = sessionTargetsOf(ownedByCaller, sessionsRead({ data: undefined }), NOW);
    expect(targets.targetOf(record())).toBeNull();
    expect(targets.failure).toBeNull();
  });

  it("states the sessions read's opening failure with its retry", () => {
    const refetch = vi.fn(() => Promise.resolve(undefined));
    const error = new Error('offline');
    const targets = sessionTargetsOf(
      ownedByCaller,
      sessionsRead({ data: undefined, isLoadingError: true, error, refetch }),
      NOW,
    );
    expect(targets.failure?.error).toBe(error);
    targets.failure?.retry();
    expect(refetch).toHaveBeenCalledOnce();
  });
});
