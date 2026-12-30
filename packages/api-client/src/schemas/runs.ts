/**
 * The runs index. The route's document leaves the entries of a row's `attempts`, `calls` and
 * `connections` open; their shapes are written here, as the server records them.
 */
import { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/**
 * A row's entries in the order recorded. An entry of another shape is kept as `known: false`
 * with what was served, so the list's length is the count of entries and the page still parses.
 */
function entriesOf<Entry extends z.ZodType>(entry: Entry) {
  return z.array(
    z.unknown().transform((raw) => {
      const parsed = entry.safeParse(raw);
      return parsed.success
        ? { known: true as const, entry: parsed.data }
        : { known: false as const, raw };
    }),
  );
}

/** One attempt's outcome; `retried` says whether another attempt followed the error. */
export const runAttempt = z.discriminatedUnion('outcome', [
  z.object({ attempt: z.number().int(), outcome: z.literal('success') }),
  z.object({
    attempt: z.number().int(),
    outcome: z.literal('error'),
    error_kind: z.string(),
    retried: z.boolean(),
  }),
]);
export type RunAttempt = z.infer<typeof runAttempt>;

/** What a run acted with: a connection, or the named setting its sign-in fell back to. */
export const runConnection = z.union([
  z.object({ connection_id: z.string(), shared: z.boolean() }),
  z.object({ setting: z.string() }),
]);
export type RunConnection = z.infer<typeof runConnection>;

const runCallFields = {
  /** The engine's own id of the call, `null` where no engine made it. */
  call_id: z.string().nullable(),
  name: z.string(),
  arguments_digest: z.string(),
  attempts: entriesOf(runAttempt),
  cost_usd: z.number().nullable(),
  connection: runConnection.nullable(),
  /** The display name of who the call acted as, set only where that is not the row's principal. */
  principal: z.string().nullish(),
};

/** One tool call nested in a run: its result, absent where the row could not hold it, or its error. */
export const runCall = z.discriminatedUnion('ok', [
  z.object({ ...runCallFields, ok: z.literal(true), result: z.unknown().optional() }),
  z.object({ ...runCallFields, ok: z.literal(false), error: z.string() }),
]);
export type RunCall = z.infer<typeof runCall>;

/** One runs-index row as the caller reads it (`GET /api/runs`). */
export const run = openapi.runView.extend({
  attempts: entriesOf(runAttempt).nullable().default(null),
  calls: entriesOf(runCall).nullable().default(null),
  connections: entriesOf(runConnection).nullable().default(null),
});
export type Run = z.infer<typeof run>;

/** A run's outcome as the runs index records it. */
export const runOutcome = openapi.runView.shape.outcome;
export type RunOutcome = z.infer<typeof runOutcome>;

export const runsPage = openapi.runsPage.extend({ items: z.array(run) });
