import { describe, expect, it } from 'vitest';

import { parseInteractionFrame } from './interactions';

const question = {
  interaction_id: 'q1',
  group_id: 'g1',
  answer_format: 'text',
  question: 'Approve?',
  format_payload: null,
  created_at: '2026-07-04T00:00:00Z',
  timeout_at: '2026-07-04T00:05:00Z',
  sensitive: false,
};

function add(extra: Record<string, unknown> = {}) {
  return { event: 'interaction.add', data: JSON.stringify({ ...question, ...extra }), id: '1-0' };
}

describe('parseInteractionFrame', () => {
  it('parses an added question through the paged read’s own schema', () => {
    const parsed = parseInteractionFrame(
      add({
        format_payload: { wording: { answer: { submit: 'Send' } } },
        media: [{ kind: 'sticker' }],
        payload: { count: 7 },
      }),
    );
    expect(parsed).toMatchObject({
      known: true,
      id: '1-0',
      event: {
        event: 'interaction.add',
        data: {
          interaction_id: 'q1',
          question: 'Approve?',
          format_payload: {},
          wording: { malformed: false, value: { answer: { submit: 'Send' } } },
          media: [{ malformed: true }],
          payload: { count: 7 },
          channel: null,
        },
      },
    });
  });

  it.each(['text', 'confirm', 'select', 'form', 'external', 'free'])(
    'parses an added %s question',
    (answer_format) => {
      expect(parseInteractionFrame(add({ answer_format })).known).toBe(true);
    },
  );

  it('parses a settled question, a removal with its reason where it carries one', () => {
    const ids = { interaction_id: 'q1', group_id: 'g1' };
    expect(
      parseInteractionFrame({ event: 'interaction.answered', data: JSON.stringify(ids) }),
    ).toEqual({ known: true, event: { event: 'interaction.answered', data: ids } });
    expect(
      parseInteractionFrame({ event: 'interaction.removed', data: JSON.stringify(ids) }),
    ).toEqual({ known: true, event: { event: 'interaction.removed', data: ids } });
    const cancelled = { ...ids, reason: 'cancelled' };
    expect(
      parseInteractionFrame({ event: 'interaction.removed', data: JSON.stringify(cancelled) }),
    ).toEqual({ known: true, event: { event: 'interaction.removed', data: cancelled } });
  });

  it.each([
    ['text that is no JSON', { event: 'interaction.add', data: 'not json' }],
    ['an empty body', { event: 'interaction.add', data: '' }],
    ['a value that is no object', { event: 'interaction.add', data: '[]' }],
    ['a settled question without its id', { event: 'interaction.answered', data: '{}' }],
    ['an unknown event', { event: 'interaction.moved', data: JSON.stringify(question) }],
    ['an unknown answer format', add({ answer_format: 'bogus' })],
    ['a null question', add({ question: null })],
    ['a non-string question', add({ question: 123 })],
    ['a non-string created_at', add({ created_at: 12345 })],
    ['a non-object format_payload', add({ format_payload: 'oops' })],
    ['a non-object payload', add({ payload: 'oops' })],
    ['a non-array media', add({ media: 'oops' })],
    ['a non-string recipient', add({ recipient: 7 })],
    ['a non-boolean sensitive', add({ sensitive: 'yes' })],
  ])('surfaces %s whole, with its resume token', (_case, frame) => {
    const id = 'id' in frame ? { id: frame.id } : {};
    expect(parseInteractionFrame(frame)).toEqual({ known: false, ...id, raw: frame });
  });
});
