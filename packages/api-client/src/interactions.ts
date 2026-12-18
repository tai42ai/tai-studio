/** The live interactions stream's events and the parse of one frame into one. */
import { z } from 'zod';

import { interaction } from './schemas';
import type { SseFrame } from './sse';

const settled = { interaction_id: z.string(), group_id: z.string() };

const interactionEvent = z.discriminatedUnion('event', [
  z.object({ event: z.literal('interaction.add'), data: interaction }),
  z.object({ event: z.literal('interaction.answered'), data: z.object(settled) }),
  z.object({
    event: z.literal('interaction.removed'),
    // Present where the question was withdrawn (`cancelled`), absent on any other removal.
    data: z.object({ ...settled, reason: z.string().optional() }),
  }),
]);

/** One event of the stream: a new question, or one that left the pending set. */
export type InteractionEvent = z.infer<typeof interactionEvent>;

/**
 * One frame of the stream: an event, or a frame whose name or shape is none, kept whole in
 * `raw` for the reader to show. `id` is the frame's resume token.
 */
export type ParsedInteractionEvent =
  | { readonly known: true; readonly id?: string; readonly event: InteractionEvent }
  | { readonly known: false; readonly id?: string; readonly raw: SseFrame };

/** Parse one SSE frame. A frame that is no event is surfaced, never thrown or dropped. */
export function parseInteractionFrame(frame: SseFrame): ParsedInteractionEvent {
  const id = frame.id === undefined ? {} : { id: frame.id };
  let data: unknown;
  try {
    data = JSON.parse(frame.data);
  } catch {
    return { known: false, ...id, raw: frame };
  }
  const parsed = interactionEvent.safeParse({ event: frame.event, data });
  return parsed.success
    ? { known: true, ...id, event: parsed.data }
    : { known: false, ...id, raw: frame };
}
