import type { CapabilityState } from '@tai42/studio-sdk';
import { describe, expect, it } from 'vitest';

import { pageStandingOf } from './connect-page-standing';
import { connection, connector, fullProjection, scopedProjection } from './test-utils';

const files = connector();
const mine = connection();
const connectors = { status: 'ready', data: [files], rereading: false } as const;
const admin: CapabilityState = { status: 'ready', projection: fullProjection() };
const reader: CapabilityState = { status: 'ready', projection: scopedProjection() };

const listed = (rereading: boolean) => ({
  connectors,
  connections: { status: 'ready', data: [mine], rereading } as const,
});

describe('the standing of a connect page', () => {
  it('waits off the connect page, while a read is out, and while the list is read again', () => {
    const waiting = { status: 'waiting' };
    expect(pageStandingOf(null, listed(false), admin)).toEqual(waiting);
    for (const unread of [
      { ...listed(false), connectors: { status: 'loading' } as const },
      { ...listed(false), connections: { status: 'loading' } as const },
      listed(true),
    ]) {
      expect(pageStandingOf(files.id, unread, admin)).toEqual(waiting);
    }
  });

  it('says a connector no installed service carries', () => {
    expect(pageStandingOf('nowhere', listed(false), admin)).toEqual({ status: 'uncarried' });
  });

  it("offers the caller's own connection's reconnect", () => {
    expect(pageStandingOf(files.id, listed(false), admin)).toEqual({
      status: 'offered',
      subject: { mode: 'reconnect', connector: files, connection: mine },
    });
  });

  it('keeps a refusal while the list is read again', () => {
    for (const rereading of [false, true]) {
      expect(pageStandingOf(files.id, listed(rereading), reader).status).toBe('refused');
    }
  });
});
