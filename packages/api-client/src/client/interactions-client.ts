/** Interaction listing/answer and the SSE stream sub-clients. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import { apiStream } from '../http';
import { parseInteractionFrame } from '../interactions';
import {
  type InteractionAnswerBody,
  interactionAnswered,
  interactionCancelled,
  interactionReaction,
  interactionsPage,
  type ReactionEvent,
} from '../schemas';
import { parsedEvents } from '../sse-event';
import type { Transport } from './transport';

export function interactionsClient(t: Transport) {
  const { req } = t;
  return {
    // One page of the pending interactions (the tail-only stream's paged base). The
    // door filters by audience before paging — the SAME filter the stream applies —
    // so `total` is the caller's own count, and every terminal frame it later receives
    // refers to a question within that `total`. `cursor` is the prior page's
    // `next_cursor`, absent for the first page.
    listInteractions: (cursor: string | undefined, pageSize: number, signal?: AbortSignal) =>
      req(apiRoutes.get_api_interactions.path, interactionsPage, {
        signal,
        query: { cursor, page_size: pageSize },
      }),
    answerInteraction: (interactionId: string, body: InteractionAnswerBody) =>
      req(
        buildPath(apiRoutes.post_api_interactions_interaction_id_answer.path, {
          interaction_id: interactionId,
        }),
        interactionAnswered,
        {
          method: 'POST',
          body,
        },
      ),
    // React to a still-open form while it is being filled: the in-app, authenticated
    // sibling of the answer door (`POST /api/interactions/{id}/react`). It carries the
    // event that fired (a field changed / a page advanced / the form submitted) and the
    // partial `values` filled so far, and returns the form update to apply (the reply's
    // `update`). It is STATELESS
    // on the server — it records no answer and resolves no interaction — so it never
    // substitutes for the answer door. A handler error/timeout surfaces as the shared
    // `apiRequest` status handling (loud), never a stale value.
    reactInteraction: (interactionId: string, event: ReactionEvent, values: unknown) =>
      req(
        buildPath(apiRoutes.post_api_interactions_interaction_id_react.path, {
          interaction_id: interactionId,
        }),
        interactionReaction,
        {
          method: 'POST',
          body: { event, values },
        },
      ).then((reply) => reply.update),
    // Withdraw a pending ask WITHOUT answering it (a bodyless POST): the question is
    // resolved as cancelled and the run that asked never resumes. Terminal like an
    // answer, so the loud failure mappings mirror it — a 409 (already answered, so no
    // longer cancellable) surfaces as `ApiConflictError`, a 404 (unknown/already gone)
    // and a 403 (not this caller's audience) as `ApiError` — all via the shared
    // `apiRequest` status handling.
    cancelInteraction: (interactionId: string) =>
      req(
        buildPath(apiRoutes.post_api_interactions_interaction_id_cancel.path, {
          interaction_id: interactionId,
        }),
        interactionCancelled,
        {
          method: 'POST',
        },
      ),
  };
}

export function interactionsStreamClient(t: Transport) {
  const { config } = t;
  return {
    /**
     * Open the authed interactions SSE stream. The stream is TAIL-ONLY: its cursor
     * is the stream tail at connect, so it carries no backlog and no
     * `interaction.backlog_done` frame — the pending base comes from
     * `listInteractions`. The caller drives reconnect and refetches that base on
     * each (re)connect. Yields parsed events, a frame that does not parse among them
     * as `known: false`.
     *
     * `lastEventId` (the id of the last frame the caller saw) resumes the stream AFTER it,
     * replaying any frame — including a card's `answered` — that landed during a disconnect
     * gap. Omitted on a first connect. A refused open throws the typed error with its status.
     */
    streamInteractions: async (signal?: AbortSignal, lastEventId?: string) =>
      parsedEvents(
        await apiStream(config, apiRoutes.get_api_interactions_stream.path, {
          signal,
          lastEventId,
        }),
        parseInteractionFrame,
      ),
  };
}
