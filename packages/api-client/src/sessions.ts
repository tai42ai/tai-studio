/**
 * The session event log's frames (`GET /api/sessions/{id}/events`): the union of every event of
 * the vocabulary, discriminated on `event`, and the parser of one SSE frame into it. Hand-written:
 * the OpenAPI document carries no shape of a stream's frames.
 */
import { z } from 'zod';

import { answerFormat } from './schemas/interactions';
import { mediaRef, session } from './schemas/sessions';
import { jsonSchema } from './schemas/shared';
import type { SseFrame } from './sse';

const timestamp = z.iso.datetime({ offset: true });

/**
 * What every event carries beside its name and data. `turn` is `0` on an event of the session
 * itself; `work_id` marks an event of open work, whose `turn` is the one that started the work;
 * `frame_id` is the engine's own id of the frame the event reports.
 */
const envelope = {
  session_id: z.string(),
  turn: z.number().int(),
  at: timestamp,
  frame_id: z.string().optional(),
  work_id: z.string().optional(),
};

/** An event the log holds, `seq` its place there. */
const logged = <Name extends string, Data extends z.ZodType>(event: Name, data: Data) =>
  z.object({ ...envelope, seq: z.number().int(), event: z.literal(event), data });

/** An event sent live and never logged, so it has no `seq`. */
const liveOnly = <Name extends string, Data extends z.ZodType>(event: Name, data: Data) =>
  z.object({ ...envelope, seq: z.null(), event: z.literal(event), data });

const noData = z.object({});
const text = z.object({ text: z.string() });
const failure = z.object({ code: z.string(), message: z.string() });

/** The record alone: the event is logged without the compute a read of the session adds. */
const openedRecord = session.omit({ compute: true, compute_cause: true, compute_detail: true });

const inputEcho = z.object({
  input_id: z.string(),
  text: z.string().nullable(),
  attachments: z.array(mediaRef),
  door: z.string(),
  reply_to: z.object({ route: z.string(), address: z.string(), message_id: z.string() }).optional(),
});

/** `kind` is the engine's own word for what started the turn, `null` where it has not named it. */
const engineOrigin = z.object({ source: z.literal('engine'), kind: z.string().nullable() });

const call = z.object({
  call_id: z.string(),
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()),
});
const succeededCall = z.object({
  call_id: z.string(),
  name: z.string(),
  ok: z.literal(true),
  result: z.unknown(),
});
const failedCall = z.object({
  call_id: z.string(),
  name: z.string(),
  ok: z.literal(false),
  error: z.string(),
});
const bridgeCost = { cost_usd: z.number().optional() };

const askExpiryAction = z.enum(['resume', 'kill']);

/** Every event of the vocabulary. */
export const sessionEvent = z.discriminatedUnion('event', [
  logged('session.opened', openedRecord),
  logged('session.agent_version', z.object({ from: z.number().int(), to: z.number().int() })),
  logged('session.asleep', noData),
  logged('session.woke', noData),
  logged('session.expired', z.object({ expires_at: timestamp, cause: session.shape.expiry_cause })),
  logged('session.failed', failure),
  logged('session.closed', z.object({ by: z.string(), forced: z.boolean() })),
  logged('session.forked', z.object({ session: z.string(), turn: z.number().int().nullable() })),
  logged('session.rewound', z.object({ turn: z.number().int(), files_restored: z.boolean() })),
  logged('kind.shutdown_failed', z.object({ cause: z.string() })),
  logged('tools.changed', z.object({ added: z.array(z.string()), removed: z.array(z.string()) })),
  logged('input.received', inputEcho),
  logged('input.queued', inputEcho),
  logged(
    'input.dropped',
    inputEcho.extend({
      cause: z.enum([
        'closed',
        'expired',
        'failed',
        'key revoked',
        'engine gone',
        'no input',
        'superseded',
      ]),
    }),
  ),
  logged(
    'turn.started',
    z.union([z.object({ input_id: z.string() }), z.object({ origin: engineOrigin })]),
  ),
  logged(
    'turn.ended',
    z.object({
      stopped: z.boolean(),
      cause: z.enum(['worker lost', 'ask expired', 'engine gone']).optional(),
      duration_ms: z.number().int(),
      origin: engineOrigin.optional(),
    }),
  ),
  liveOnly('message.delta', text),
  liveOnly('reasoning.delta', text),
  // `structured` is `null`, not absent, on a turn that asked for no structured value.
  logged('message.final', text.extend({ structured: z.unknown().optional() })),
  logged('tool.call', call),
  logged('tool.result', z.discriminatedUnion('ok', [succeededCall, failedCall])),
  logged('bridge.call', call),
  logged(
    'bridge.result',
    z.discriminatedUnion('ok', [succeededCall.extend(bridgeCost), failedCall.extend(bridgeCost)]),
  ),
  logged(
    'ask',
    z.object({
      ask_id: z.string(),
      question: z.string(),
      answer_format: answerFormat,
      options: z.array(z.string()).optional(),
      schema: jsonSchema.optional(),
      url: z.string().optional(),
      payload: z.record(z.string(), z.unknown()).optional(),
      expiry_at: timestamp,
      on_expiry: askExpiryAction.optional(),
      call_id: z.string().optional(),
    }),
  ),
  logged('ask.answered', z.object({ ask_id: z.string(), by: z.string() })),
  logged('ask.expired', z.object({ ask_id: z.string(), on_expiry: askExpiryAction.optional() })),
  logged(
    'ask.withdrawn',
    z.object({
      ask_id: z.string(),
      cause: z.enum([
        'stopped',
        'closed',
        'expired',
        'failed',
        'worker lost',
        'work ended',
        'cancelled',
        'engine gone',
      ]),
    }),
  ),
  logged('background.started', z.object({ work_id: z.string(), label: z.string() })),
  logged(
    'background.finished',
    z.object({
      work_id: z.string(),
      ok: z.boolean(),
      result: z.string(),
      // `null`, not absent, where `result` is the whole output.
      result_path: z.string().nullish(),
    }),
  ),
  logged(
    'background.lost',
    z.object({
      work_id: z.string(),
      cause: z.enum(['failed', 'engine gone', 'closed', 'expired']),
    }),
  ),
  logged(
    'usage',
    z.object({
      input_tokens: z.number().int().nullable(),
      output_tokens: z.number().int().nullable(),
      cost_usd: z.number().nullable(),
    }),
  ),
  logged('error', failure),
]);

/** One event of the vocabulary. */
export type SessionEvent = z.infer<typeof sessionEvent>;

/** The member of {@link SessionEvent} named `Name`. */
export type SessionEventOf<Name extends SessionEvent['event']> = Extract<
  SessionEvent,
  { event: Name }
>;

/**
 * One frame of the stream: an event of the vocabulary, or a frame whose name or shape the union
 * does not take, kept whole in `raw` (the text itself where it is no JSON) for the reader to show.
 * `id` is the frame's resume token, absent on a live-only event.
 */
export type ParsedSessionEvent =
  | { readonly known: true; readonly id?: string; readonly event: SessionEvent }
  | { readonly known: false; readonly id?: string; readonly raw: unknown };

/** Parse one SSE frame. A frame the union does not take is surfaced, never thrown or dropped. */
export function parseSessionFrame(frame: SseFrame): ParsedSessionEvent {
  const id = frame.id === undefined ? {} : { id: frame.id };
  let raw: unknown;
  try {
    raw = JSON.parse(frame.data);
  } catch {
    return { known: false, ...id, raw: frame.data };
  }
  const parsed = sessionEvent.safeParse(raw);
  return parsed.success ? { known: true, ...id, event: parsed.data } : { known: false, ...id, raw };
}
