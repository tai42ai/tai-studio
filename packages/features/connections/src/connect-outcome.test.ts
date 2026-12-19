import { describe, expect, it } from 'vitest';

import { outcomeLine } from './connect-outcome';
import { GENERIC_WORDS, signInWords } from './connection-words';

const answer = { connectionId: 'c1', askHeld: null, askClosed: null, ask: 'ask-9' };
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

  it('says what an answer carries even where this page named no ask', () => {
    expect(outcomeLine({ ...unasked, askHeld: 'Pick the number to bind' }, words)).toBe(
      `${opening} Your session's question is still open: Pick the number to bind.`,
    );
  });

  it('says the opening alone where a flow named no ask and its answer carries neither', () => {
    expect(outcomeLine(unasked, words)).toBe(opening);
  });
});
