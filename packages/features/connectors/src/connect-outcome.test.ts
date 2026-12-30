import { describe, expect, it } from 'vitest';

import { connectionMadeOf, outcomeLine } from './connect-outcome';
import { GENERIC_WORDS, signInWords } from './connection-words';

const answer = {
  connectionId: 'c1',
  askHeld: null,
  askClosed: null,
  askConfirm: null,
  ask: 'ask-9',
};
const unasked = { ...answer, ask: null };

describe.each([
  { opening: 'Connected.', words: GENERIC_WORDS },
  { opening: 'Signed in.', words: signInWords(['acme-agent']) },
])('outcomeLine — what a finished flow says, opening on "$opening"', ({ opening, words }) => {
  it('says the session continues where the asked flow carries neither', () => {
    expect(outcomeLine(answer, words)).toBe(`${opening} Your session continues.`);
  });

  it("names the closed ask with the server's text", () => {
    expect(outcomeLine({ ...answer, askClosed: 'Interaction already answered' }, words)).toBe(
      `${opening} The question this answered is no longer open: Interaction already answered.`,
    );
  });

  it("names the held ask with the step's text", () => {
    expect(outcomeLine({ ...answer, askHeld: 'Pick the number to bind' }, words)).toBe(
      `${opening} Your session's question is still open: Pick the number to bind.`,
    );
  });

  it("asks for the person's word with the server's text", () => {
    const askConfirm = { ask: 'ask-9', text: 'Bind the new account?' };
    expect(outcomeLine({ ...answer, askConfirm }, words)).toBe(
      `${opening} Your session's question needs your word: Bind the new account?`,
    );
  });

  it('says what an answer carries even where this page named no ask', () => {
    expect(outcomeLine({ ...unasked, askHeld: 'Pick the number to bind' }, words)).toBe(
      `${opening} Your session's question is still open: Pick the number to bind.`,
    );
  });

  it('says the opening alone where a flow named no ask and its answer carries neither', () => {
    expect(outcomeLine(unasked, words)).toBe(opening);
  });
});

describe('connectionMadeOf — the connection an answer tells of', () => {
  const said = { connection_id: 'c1', ask: 'ask-9', ask_held: null, ask_closed: null };

  it('holds the ask the answer names', () => {
    expect(connectionMadeOf({ ...said, ask_confirm: null })).toEqual(answer);
  });

  it('holds the ask that waits on a word with its text', () => {
    expect(connectionMadeOf({ ...said, ask_confirm: 'Bind it?' })).toEqual({
      connectionId: 'c1',
      askHeld: null,
      askClosed: null,
      askConfirm: { ask: 'ask-9', text: 'Bind it?' },
      ask: 'ask-9',
    });
  });

  it('refuses an answer that asks for a word and names no ask', () => {
    expect(() => connectionMadeOf({ ...said, ask: null, ask_confirm: 'Bind it?' })).toThrow();
  });
});
