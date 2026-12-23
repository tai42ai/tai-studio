/**
 * How the reads name a connection by its id: its service and its connector's words, the id
 * and the act's own connector standing in where the reads do not list it.
 */
import { describe, expect, it } from 'vitest';

import { connectionNamesOf } from './connection-names';
import { GENERIC_WORDS } from './connection-words';
import { connection, connector } from './test-utils';

const signInKinds = {
  status: 'ready',
  data: new Map([['acme_files', ['acme-agent']]]),
  rereading: false,
} as const;
const listed = connectionNamesOf({
  connectors: { status: 'ready', data: [connector()], rereading: false },
  connections: { status: 'ready', data: [connection()], rereading: false },
  signInKinds,
});

describe('connectionNamesOf', () => {
  it("names a listed connection by its service and its connector's words", () => {
    expect(listed.serviceOf('conn-1')).toBe('Acme Files');
    expect(listed.wordsOf('conn-1').connected).toBe('Signed in');
  });

  it("takes a listed connection's own connector over the one its act was made on", () => {
    expect(listed.wordsOf('conn-1', 'acme_mail').connected).toBe('Signed in');
  });

  it('names a connection not listed by its id, in the words of the connector given', () => {
    expect(listed.serviceOf('new-1')).toBe('new-1');
    expect(listed.wordsOf('new-1', 'acme_files').connected).toBe('Signed in');
    expect(listed.wordsOf('new-1')).toBe(GENERIC_WORDS);
  });

  it('names by the id and the connector given while the connections are not read', () => {
    const unread = connectionNamesOf({
      connectors: { status: 'loading' },
      connections: { status: 'loading' },
      signInKinds,
    });
    expect(unread.serviceOf('conn-1')).toBe('conn-1');
    expect(unread.wordsOf('conn-1', 'acme_files').connected).toBe('Signed in');
  });
});
