/** Which sessions a route may target, how one reads, and how a row reads its session target. */
import { describe, expect, it } from 'vitest';

import {
  sessionHasEnded,
  sessionOptionLabel,
  sessionRefusalOf,
  sessionTargetView,
} from './session-target';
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
  const route = (target_name: string, transferred_at: string | null = null) => ({
    target_name,
    transferred_at,
  });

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

  it("reads a session the caller's sessions do not hold, on a route transferred to the caller, as another person's", () => {
    expect(sessionTargetView(route('ses-9', '2026-12-01T09:00:00Z'), [makeSession()], NOW)).toEqual(
      { kind: 'another' },
    );
  });

  it("reads a session the caller's sessions do not hold, on a route never transferred, as removed", () => {
    expect(sessionTargetView(route('ses-9'), [makeSession()], NOW)).toEqual({ kind: 'removed' });
  });
});

describe('sessionRefusalOf', () => {
  const target = { target_kind: 'session', target_name: 'ses-9' } as const;

  it('takes the refusal that names the picked session', () => {
    expect(sessionRefusalOf('session ses-9 is not yours', target)).toBe(
      'session ses-9 is not yours',
    );
  });

  it('leaves a refusal that names another thing, or a target that is no session', () => {
    expect(sessionRefusalOf('route name taken', target)).toBeNull();
    expect(
      sessionRefusalOf('session ses-9 is not yours', {
        target_kind: 'agent',
        target_name: 'ses-9',
      }),
    ).toBeNull();
  });
});
