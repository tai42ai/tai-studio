/** The live interactions stream's events and the parse of one frame into one. */
import { z } from 'zod';

import { interaction } from './schemas';
import type { SseFrame } from './sse';
import { type ParsedSseEvent, parseSseEvent } from './sse-event';

const settled = { interaction_id: z.string(), group_id: z.string() };

/** Every event of the stream. */
export const interactionEvent = z.discriminatedUnion('event', [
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

/** One frame of the stream, a frame that is no event of it among them. */
export type ParsedInteractionEvent = ParsedSseEvent<InteractionEvent>;

/** Parse one SSE frame. The frame's name is the event's, its data the event's data. */
export function parseInteractionFrame(frame: SseFrame): ParsedInteractionEvent {
  return parseSseEvent(interactionEvent, frame, (data) => ({ event: frame.event, data }));
}
