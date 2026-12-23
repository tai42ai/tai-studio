import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { SseFrame } from './sse';
import { parsedEvents, parseSseEvent } from './sse-event';

const vocabulary = z.object({ name: z.literal('moved'), to: z.string() });
const whole = (data: unknown) => data;

async function* framesOf(...frames: SseFrame[]): AsyncGenerator<SseFrame> {
  yield* frames;
}

describe('parseSseEvent', () => {
  it('yields an event of the vocabulary with the frame’s resume token', () => {
    const event = { name: 'moved', to: 'b' };
    const frame = { event: 'moved', data: JSON.stringify(event), id: '7' };
    expect(parseSseEvent(vocabulary, frame, whole)).toEqual({ known: true, id: '7', event });
  });

  it('validates the value made from the frame’s data', () => {
    const frame = { event: 'moved', data: '"b"' };
    expect(parseSseEvent(vocabulary, frame, (to) => ({ name: frame.event, to }))).toEqual({
      known: true,
      event: { name: 'moved', to: 'b' },
    });
  });

  it.each([
    ['data that is no JSON', { event: 'moved', data: '{"name"', id: '7' }],
    ['a shape the vocabulary does not take', { event: 'moved', data: '{"name":"moved"}' }],
  ])('keeps the whole frame of %s', (_case, frame) => {
    const id = 'id' in frame ? { id: frame.id } : {};
    expect(parseSseEvent(vocabulary, frame, whole)).toEqual({ known: false, ...id, raw: frame });
  });

  it('lets an error of the value’s maker through', () => {
    const raised = new Error('no value');
    expect(() =>
      parseSseEvent(vocabulary, { event: 'moved', data: '{}' }, () => {
        throw raised;
      }),
    ).toThrow(raised);
  });
});

describe('parsedEvents', () => {
  it('yields each frame parsed, in order', async () => {
    const names = [];
    const frames = framesOf({ event: 'a', data: '' }, { event: 'b', data: '' });
    for await (const name of parsedEvents(frames, (frame) => frame.event)) names.push(name);
    expect(names).toEqual(['a', 'b']);
  });

  it('lets an error of the parser through', async () => {
    const raised = new Error('no parse');
    const events = parsedEvents(framesOf({ event: 'a', data: '' }), () => {
      throw raised;
    });
    await expect(events.next()).rejects.toBe(raised);
  });
});
