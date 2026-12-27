/** The "Input" field's text read as the input an agent or a session receives. */
import { describe, expect, it } from 'vitest';

import { parseSessionInput, SESSION_INPUT_INVALID } from './session-input';

describe('parseSessionInput', () => {
  it('reads a JSON object as the input, whatever members it carries', () => {
    expect(parseSessionInput(' {"text": "tick", "attachments": []} ', { required: true })).toEqual({
      ok: true,
      input: { text: 'tick', attachments: [] },
    });
  });

  it('reads blank text as no input where the input is optional', () => {
    expect(parseSessionInput('  ', { required: false })).toEqual({ ok: true, input: null });
  });

  it('refuses blank text where the input is required', () => {
    expect(parseSessionInput('', { required: true })).toEqual({
      ok: false,
      message: SESSION_INPUT_INVALID,
    });
  });

  it.each(['{"text":', '"tick"', '[1]', 'null', '3'])('refuses %s, no JSON object', (raw) => {
    expect(parseSessionInput(raw, { required: false })).toEqual({
      ok: false,
      message: 'Enter a JSON object.',
    });
  });

  it('refuses a number that cannot be held exactly, naming it', () => {
    expect(parseSessionInput('{"text": 123456789012345678}', { required: true })).toEqual({
      ok: false,
      message:
        'The number 123456789012345678 cannot be kept exactly, so another one would be sent.',
    });
  });
});
