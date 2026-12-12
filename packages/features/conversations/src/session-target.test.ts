/** Which sessions a route may target, how one reads, and how a row reads its session target. */
import { describe, expect, it } from 'vitest';

import { sessionHasEnded, sessionOptionLabel, sessionTargetView } from './session-target';
import { makeSession } from './test-utils';

const NOW = Date.parse('2026-12-07T12:00:00Z');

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
  const route = (target_name: string) => ({ target_name });

  it("reads one of the caller's open sessions by its agent and version", () => {
    expect(sessionTargetView(route('ses-1'), [makeSession()], NOW)).toEqual({
      kind: 'own',
      label: 'assistant v3',
      closed: false,
    });
  });

  it("marks one of the caller's ended sessions Closed", () => {
    expect(
      sessionTargetView(route('ses-1'), [makeSession({ state: 'closed' })], NOW),
    ).toMatchObject({
      closed: true,
    });
  });

  it("reads a session the caller's sessions do not hold as not theirs", () => {
    expect(sessionTargetView(route('ses-9'), [makeSession()], NOW)).toEqual({ kind: 'not-yours' });
  });
});
