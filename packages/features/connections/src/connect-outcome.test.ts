import { describe, expect, it } from 'vitest';

import { outcomeLine } from './connect-outcome';

const answer = { connectionId: 'c1', askHeld: null, askClosed: null };

describe('outcomeLine — what a finished flow says', () => {
  it('says the session continues where the asked flow carries neither', () => {
    expect(outcomeLine(answer, true)).toBe('Connected. Your session continues.');
  });

  it("names the closed ask with the server's text", () => {
    expect(outcomeLine({ ...answer, askClosed: 'Interaction already answered' }, true)).toBe(
      'Connected. The question this answered is no longer open: Interaction already answered.',
    );
  });

  it("names the held ask with the step's text", () => {
    expect(outcomeLine({ ...answer, askHeld: 'Pick the number to bind' }, true)).toBe(
      "Connected. Your session's question is still open: Pick the number to bind.",
    );
  });

  it('says what an answer carries even where this page named no ask', () => {
    expect(outcomeLine({ ...answer, askHeld: 'Pick the number to bind' }, false)).toBe(
      "Connected. Your session's question is still open: Pick the number to bind.",
    );
  });

  it('says connected where a flow named no ask and its answer carries neither', () => {
    expect(outcomeLine(answer, false)).toBe('Connected successfully.');
  });
});
