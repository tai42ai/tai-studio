/**
 * Which connectors take the sign-in words: those an agent kind names as its sign-in
 * connector, and none while the kinds are not read.
 */
import { describe, expect, it } from 'vitest';

import { connectionWordsOf, GENERIC_WORDS, signInKindsOf } from './connection-words';
import { agentKind, connection, connector } from './test-utils';

describe('signInKindsOf — the kinds that sign in through each connector', () => {
  it.each([
    ['no kind', [], []],
    ['a kind that names no sign-in connector', [agentKind({ signin_connector: null })], []],
    ['one kind', [agentKind()], [['acme_files', ['acme-agent']]]],
    [
      'two kinds of one connector, in read order',
      [agentKind({ name: 'writer' }), agentKind({ name: 'reader' })],
      [['acme_files', ['writer', 'reader']]],
    ],
    [
      'two kinds of two connectors',
      [agentKind(), agentKind({ name: 'reader', signin_connector: 'acme_mail' })],
      [
        ['acme_files', ['acme-agent']],
        ['acme_mail', ['reader']],
      ],
    ],
  ])('reads %s', (_, kinds, expected) => {
    expect([...signInKindsOf(kinds)]).toEqual(expected);
  });
});

describe("connectionWordsOf — each connector's words", () => {
  const ready = {
    status: 'ready',
    data: signInKindsOf([agentKind()]),
    rereading: false,
  } as const;

  it("takes the sign-in words for a kind's sign-in connector alone", () => {
    const wordsOf = connectionWordsOf(ready);
    expect(wordsOf('acme_files').connect.act).toBe('Sign in');
    expect(wordsOf('acme_mail')).toBe(GENERIC_WORDS);
  });

  it.each([
    { status: 'loading' } as const,
    { status: 'refused' } as const,
    { status: 'failed', error: new Error('kinds down'), retry: () => undefined } as const,
  ])('takes the generic words while the kinds read is $status', (state) => {
    expect(connectionWordsOf(state)('acme_files')).toBe(GENERIC_WORDS);
  });

  it('names both kinds of one connector on its card', () => {
    const kinds = signInKindsOf([agentKind({ name: 'writer' }), agentKind({ name: 'reader' })]);
    const words = connectionWordsOf({ status: 'ready', data: kinds, rereading: false })(
      'acme_files',
    );
    expect(words.serviceLine(connector())).toBe(
      'Your sign-in for sessions of writer and reader. Each session runs the agent as you.',
    );
  });
});

describe("the words of a view's lines", () => {
  const signIn = connectionWordsOf({
    status: 'ready',
    data: signInKindsOf([agentKind()]),
    rereading: false,
  })('acme_files');

  it('names a failed act', () => {
    expect(GENERIC_WORDS.disconnect.failedOn('Acme Files')).toBe('disconnect Acme Files');
    expect(signIn.disconnect.failedOn('Acme Files')).toBe('sign out of Acme Files');
    expect(GENERIC_WORDS.reconnect.failed).toBe('reconnect');
    expect(signIn.reconnect.failed).toBe('sign in again');
  });

  it('says how the consent a change needs is granted', () => {
    expect(GENERIC_WORDS.consentRequired).toBe(
      'This change needs the vendor’s consent, but no sign-in link was returned. Reconnect this connection to grant it.',
    );
    expect(signIn.consentRequired).toBe(
      'This change needs the vendor’s consent, but no sign-in link was returned. Sign in again to grant it.',
    );
  });

  it("reads a generic connection's text from its record", () => {
    expect(GENERIC_WORDS.stateText(connection())).toBeNull();
    expect(GENERIC_WORDS.stateText(connection({ state: 'error', state_text: 'boom' }))).toBe(
      'boom',
    );
  });
});
