import type { ParsedSessionEvent } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { EMPTY_TIMELINE, foldSessionEvents, type Timeline } from '../fold';
import { sessionFrame } from '../fold/test-utils';
import { standingQuestions } from './standing-questions';

const asked = (id: string): ParsedSessionEvent =>
  sessionFrame('ask', {
    ask_id: id,
    question: id,
    answer_format: 'text',
    expiry_at: '2026-12-01T10:00:00Z',
  });
const answered = (id: string): ParsedSessionEvent =>
  sessionFrame('ask.answered', { ask_id: id, by: 'u-test' });

const log = (...events: readonly ParsedSessionEvent[]): Timeline =>
  foldSessionEvents(EMPTY_TIMELINE, events);

describe('the questions with a card', () => {
  it('are the pending ones whose frame is held, in log order', () => {
    const timeline = log(asked('a'), asked('b'), asked('c'), answered('b'));
    expect(standingQuestions([], timeline, new Set(['c', 'b', 'a']))).toEqual(['a', 'c']);
    expect(standingQuestions([], timeline, new Set(['c']))).toEqual(['c']);
  });

  it('keep those that stood and the rows do not reach, after the reached ones', () => {
    const framed = new Set(['a', 'b']);
    expect(standingQuestions(['a', 'b'], EMPTY_TIMELINE, framed)).toEqual(['a', 'b']);
    expect(standingQuestions(['a', 'b'], log(asked('a')), framed)).toEqual(['a', 'b']);
  });

  it('drop one that stood once the rows end it or its frame is gone', () => {
    const framed = new Set(['a', 'b']);
    expect(standingQuestions(['a', 'b'], log(asked('a'), answered('a')), framed)).toEqual(['b']);
    expect(standingQuestions(['a', 'b'], log(answered('a')), framed)).toEqual(['b']);
    expect(standingQuestions(['a', 'b'], EMPTY_TIMELINE, new Set(['b']))).toEqual(['b']);
  });

  it('are the same list while they do not change', () => {
    const previous = ['a'];
    expect(standingQuestions(previous, log(asked('a')), new Set(['a', 'b']))).toBe(previous);
  });
});
