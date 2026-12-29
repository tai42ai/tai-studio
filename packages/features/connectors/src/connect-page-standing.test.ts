import type { CapabilityState } from '@tai42/studio-sdk';
import { describe, expect, it } from 'vitest';

import { pageStandingOf } from './connect-page-standing';
import { connection, connector, fullProjection, scopedProjection } from './test-utils';

const files = connector();
const mine = connection();
const admin: CapabilityState = { status: 'ready', projection: fullProjection() };
const reader: CapabilityState = { status: 'ready', projection: scopedProjection() };

const listed = (rereading: boolean, ...data: (typeof mine)[]) =>
  ({ status: 'ready', data: data.length === 0 ? [mine] : data, rereading }) as const;

describe('the standing of a connect page', () => {
  it('waits while the connections are read, and while they are read again', () => {
    for (const unread of [{ status: 'loading' } as const, listed(true)]) {
      expect(pageStandingOf(files, unread, admin)).toEqual({ status: 'waiting' });
    }
  });

  it("offers the caller's own connection's reconnect", () => {
    expect(pageStandingOf(files, listed(false), admin)).toEqual({
      status: 'offered',
      subject: { mode: 'reconnect', connector: files, connection: mine },
    });
  });

  it("offers the reconnect of the connection the caller shared, not of another person's", () => {
    const shared = { ...mine, visibility: 'shared' } as const;
    expect(pageStandingOf(files, listed(false, shared), admin)).toMatchObject({
      status: 'offered',
      subject: { mode: 'reconnect', connection: shared },
    });
    expect(
      pageStandingOf(files, listed(false, { ...shared, owner: 'u-other' }), admin),
    ).toMatchObject({ status: 'offered', subject: { mode: 'connect' } });
  });

  it('refuses the reconnect of a connection unavailable to the caller', () => {
    const unavailable = { ...mine, unavailable: 'its connector was unshared' };
    expect(pageStandingOf(files, listed(false, unavailable), admin).status).toBe('refused');
  });

  it('keeps a refusal while the list is read again', () => {
    for (const rereading of [false, true]) {
      expect(pageStandingOf(files, listed(rereading), reader).status).toBe('refused');
    }
  });
});
