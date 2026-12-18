/** One SSE frame read as an event of a stream's vocabulary: the form every event stream of the client yields. */
import type { z } from 'zod';

import type { SseFrame } from './sse';

/**
 * One frame of a stream: an event of its vocabulary, or a frame whose name or shape the vocabulary
 * does not take, kept whole in `raw` as it came off the wire, for the reader to show. `id` is the
 * frame's resume token, absent on a frame that carries none.
 */
export type ParsedSseEvent<Event> =
  | { readonly known: true; readonly id?: string; readonly event: Event }
  | { readonly known: false; readonly id?: string; readonly raw: SseFrame };

/**
 * Parse one frame into `vocabulary`; `valueOf` makes the value it validates from the frame's JSON
 * data. A frame it does not take is surfaced, never thrown or dropped.
 */
export function parseSseEvent<Vocabulary extends z.ZodType>(
  vocabulary: Vocabulary,
  frame: SseFrame,
  valueOf: (data: unknown) => unknown,
): ParsedSseEvent<z.output<Vocabulary>> {
  const id = frame.id === undefined ? {} : { id: frame.id };
  let data: unknown;
  try {
    data = JSON.parse(frame.data);
  } catch {
    return { known: false, ...id, raw: frame };
  }
  const parsed = vocabulary.safeParse(valueOf(data));
  return parsed.success
    ? { known: true, ...id, event: parsed.data }
    : { known: false, ...id, raw: frame };
}

/** A stream's frames, each parsed by `parse`. */
export async function* parsedEvents<Parsed>(
  frames: AsyncGenerator<SseFrame>,
  parse: (frame: SseFrame) => Parsed,
): AsyncGenerator<Parsed> {
  for await (const frame of frames) yield parse(frame);
}
