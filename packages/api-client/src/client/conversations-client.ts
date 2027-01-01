/** Conversation route, thread, transcript, config, failure and erasure sub-client. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import type {
  ConversationDeliveryStatus,
  ConversationRouteCreate,
  ConversationTargetKind,
  ConversationThreadMode,
  TargetConversationConfig,
  TranscriptOrder,
} from '../schemas';
import * as s from '../schemas';
import { sharedRecord, type ShareRequest } from '../schemas/sharing';
import type { Transport } from './transport';

/**
 * The thread-list filter set (GET `/api/conversations/{route}/threads` query
 * params, alongside `cursor`/`page_size`). `status` narrows to threads whose newest
 * record sits in one delivery state; `address` is a SUBSTRING match over the
 * client address. Both omitted when undefined — an unfiltered listing.
 */
export interface ConversationThreadFilters {
  readonly status?: ConversationDeliveryStatus;
  readonly address?: string;
}

/**
 * One transcript read (GET `/api/conversations/{route}/transcript` query params).
 * `order` is not a default the caller may skip: `asc` reads the thread from its
 * beginning and `desc` from its newest end, and which one a screen wants is a
 * decision that screen must make. `q` narrows the page to records whose text
 * matches it (a SUBSTRING), omitted for an unfiltered read. `cursor` is the prior
 * page's `next_cursor`, absent for the first page.
 */
export interface ConversationTranscriptQuery {
  readonly routeName: string;
  readonly threadId: string;
  readonly cursor?: string;
  readonly pageSize: number;
  readonly order: TranscriptOrder;
  readonly q?: string;
}

/**
 * A route-scoped message search (GET
 * `/api/conversations/{route}/messages/search` query params). `q` is the required
 * needle — a substring over record text, across every thread on the route;
 * `cursor` is the prior page's `next_cursor`, absent for the first page.
 */
export interface ConversationMessageSearchQuery {
  readonly routeName: string;
  readonly q: string;
  readonly cursor?: string;
  readonly pageSize: number;
}

/**
 * Body for sending a message into a thread (POST
 * `/api/conversations/{route}/thread/messages`). `thread_id` names the thread
 * (an api-door address, passed as a value); `text` is the message. `address` is
 * an optional override the server otherwise derives from the thread, omitted
 * when undefined.
 */
export interface ConversationThreadMessageBody {
  readonly thread_id: string;
  readonly text: string;
  readonly address?: string;
}

/**
 * Body for putting an emoji on a participant's message (POST
 * `/api/conversations/{route}/messages/{message_id}/reaction`). `emoji` is what the
 * route's channel takes: a character, or a name where the channel names its emoji.
 */
export interface ConversationMessageReactionBody {
  readonly emoji: string;
}

/** Route CRUD: the stored routing rows and their create/replace/delete doors. */
function conversationRouteMethods(t: Transport) {
  const { req } = t;
  return {
    // The stored routing rows, each with its `callback_secret` withheld — the
    // conversation monitor's route picker.
    listConversationRoutes: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_conversations.path, s.conversationRoutes, { signal }),
    // The replies a route on `door` may word in its `reply_texts`: the platform's, and
    // those the door's channel declares. With no `door`, the platform's alone.
    listConversationReplyCodes: (door: string | undefined, signal?: AbortSignal) =>
      req(apiRoutes.get_api_conversation_reply_codes.path, s.conversationReplyCodes, {
        signal,
        query: { door },
      }),
    // Create or REPLACE a route (an UPSERT: the same door is the create and the
    // edit path). `route_name` rides the URL path AND the body; the door rejects a
    // disagreeing pair, so both come from the one create object. The reply carries
    // the freshly-minted `callback_secret` for an `api`-door row, returned ONCE.
    createOrReplaceConversationRoute: (route: ConversationRouteCreate) =>
      req(
        buildPath(apiRoutes.post_api_conversations_route_name.path, {
          route_name: route.route_name,
        }),
        s.conversationRouteWritten,
        {
          method: 'POST',
          body: route,
        },
      ),
    // Delete a route by name (destructive + authority-changing server-side): it
    // drops the routing row and reclaims the thread indexes it owned.
    deleteConversationRoute: (routeName: string) =>
      req(
        buildPath(apiRoutes.delete_api_conversations_route_name.path, { route_name: routeName }),
        s.conversationRouteDeleted,
        {
          method: 'DELETE',
        },
      ),
    shareRoute: (routeName: string, body: ShareRequest) =>
      req(
        buildPath(apiRoutes.post_api_conversations_route_name_share.path, {
          route_name: routeName,
        }),
        sharedRecord,
        { method: 'POST', body },
      ),
    unshareRoute: (routeName: string) =>
      req(
        buildPath(apiRoutes.post_api_conversations_route_name_unshare.path, {
          route_name: routeName,
        }),
        sharedRecord,
        { method: 'POST' },
      ),
  };
}

/** Thread reads: listings, transcript, message search. */
function conversationThreadReadMethods(t: Transport) {
  const { req } = t;
  return {
    // One route's threads, newest activity first, read by the route's owner and
    // those it is shared with; a route out of reach is the route's own 404.
    // `cursor` is the prior page's `next_cursor`, absent for the first page.
    listConversationThreads: (
      routeName: string,
      cursor: string | undefined,
      pageSize: number,
      filters: ConversationThreadFilters = {},
      signal?: AbortSignal,
    ) =>
      req(
        buildPath(apiRoutes.get_api_conversations_route_name_threads.path, {
          route_name: routeName,
        }),
        s.conversationThreadsPage,
        {
          signal,
          query: { cursor, page_size: pageSize, status: filters.status, address: filters.address },
        },
      ),
    // One thread's transcript, read in the asked-for direction: whole records for
    // the route's owner, the caller projection for every other reader.
    // The `thread_id` rides the QUERY STRING, never the path: it embeds the api
    // door's `{principal}/{end user}` address with the principal already
    // percent-encoded, which a path segment would have to encode a second time
    // and the server would then decode once too few. A query value is decoded
    // exactly once whatever it holds, so it is passed through verbatim.
    readConversationTranscript: (query: ConversationTranscriptQuery, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_conversations_route_name_transcript.path, {
          route_name: query.routeName,
        }),
        s.conversationTranscriptPage,
        {
          signal,
          query: {
            thread_id: query.threadId,
            cursor: query.cursor,
            page_size: query.pageSize,
            order: query.order,
            q: query.q,
          },
        },
      ),
    // Search every record on a route by text, across threads, newest first. The
    // needle rides the QUERY (`q`). The page's `truncated` flag says the match set
    // outran the door's scan cap.
    searchConversationMessages: (query: ConversationMessageSearchQuery, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_conversations_route_name_messages_search.path, {
          route_name: query.routeName,
        }),
        s.conversationMessageSearchPage,
        { signal, query: { q: query.q, cursor: query.cursor, page_size: query.pageSize } },
      ),
  };
}

/** What a human sends into a thread: a message, or an emoji on the participant's message. */
function conversationThreadSendMethods(t: Transport) {
  const { req } = t;
  return {
    // Send a human message into a thread. The `thread_id` rides the BODY (a POST,
    // never a path segment) — same encode-once reasoning as the transcript read.
    sendConversationThreadMessage: (routeName: string, body: ConversationThreadMessageBody) =>
      req(
        buildPath(apiRoutes.post_api_conversations_route_name_thread_messages.path, {
          route_name: routeName,
        }),
        s.conversationThreadMessageSent,
        { method: 'POST', body },
      ),
    // Put an emoji on the participant's message a record holds, on its own route.
    reactToConversationMessage: (
      routeName: string,
      messageId: string,
      body: ConversationMessageReactionBody,
    ) =>
      req(
        buildPath(apiRoutes.post_api_conversations_route_name_messages_message_id_reaction.path, {
          route_name: routeName,
          message_id: messageId,
        }),
        s.conversationMessageReacted,
        { method: 'POST', body },
      ),
  };
}

/** A thread's reply mode: its read and its flip. */
function conversationThreadModeMethods(t: Transport) {
  const { req } = t;
  return {
    // Read a thread's reply mode (`agent`/`manual`) and where it comes from. The
    // `thread_id` rides the QUERY value, encoded once, as the transcript read does.
    getConversationThreadMode: (routeName: string, threadId: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_conversations_route_name_thread_mode.path, {
          route_name: routeName,
        }),
        s.conversationThreadModeState,
        { signal, query: { thread_id: threadId } },
      ),
    // Flip a thread's reply mode. The `thread_id` rides the BODY (a PUT).
    setConversationThreadMode: (
      routeName: string,
      threadId: string,
      mode: ConversationThreadMode,
    ) =>
      req(
        buildPath(apiRoutes.put_api_conversations_route_name_thread_mode.path, {
          route_name: routeName,
        }),
        s.conversationThreadModeState,
        { method: 'PUT', body: { thread_id: threadId, mode } },
      ),
  };
}

/** Per-target presentation configs, keyed by `(target_kind, target_name)`. Admin surface. */
function conversationConfigMethods(t: Transport) {
  const { req } = t;
  return {
    // The stored per-target presentation configs (each `(target_kind, target_name)`
    // pair's multichannel flag + first-contact greeting). Admin config surface.
    listConversationConfigs: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_conversation_configs.path, s.conversationConfigs, { signal }),
    // One config by its `(target_kind, target_name)` key. 404 when unknown.
    getConversationConfig: (
      targetKind: ConversationTargetKind,
      targetName: string,
      signal?: AbortSignal,
    ) =>
      req(
        buildPath(apiRoutes.get_api_conversation_configs_target_kind_target_name.path, {
          target_kind: targetKind,
          target_name: targetName,
        }),
        s.targetConversationConfig,
        { signal },
      ),
    // Create or REPLACE a config (an UPSERT: the same door is the create and the
    // edit path). The `(target_kind, target_name)` key rides the URL path; the door
    // rejects a body whose key disagrees, so both come from the one config object.
    setConversationConfig: (config: TargetConversationConfig) =>
      req(
        buildPath(apiRoutes.put_api_conversation_configs_target_kind_target_name.path, {
          target_kind: config.target_kind,
          target_name: config.target_name,
        }),
        s.conversationConfigWritten,
        { method: 'PUT', body: config },
      ),
    // Delete a config by its key. 404 when the key is unknown.
    deleteConversationConfig: (targetKind: ConversationTargetKind, targetName: string) =>
      req(
        buildPath(apiRoutes.delete_api_conversation_configs_target_kind_target_name.path, {
          target_kind: targetKind,
          target_name: targetName,
        }),
        s.conversationConfigDeleted,
        { method: 'DELETE' },
      ),
  };
}

/** Failed-message audit and the destructive thread/person erasure (GDPR) doors. */
function conversationFailureAndErasureMethods(t: Transport) {
  const { req } = t;
  return {
    // Every answer record whose delivery ended `failed` on the routes the session
    // reads; not a paged window (returns `{items, total}`).
    listFailedConversationMessages: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_conversations_messages_failed.path, s.conversationFailedMessages, {
        signal,
      }),
    // Forget ONE thread on a route (destructive): its checkpoint, answer records and
    // thread indexes. The `thread_id` rides the QUERY value, encoded once — it embeds
    // the api door's percent-encoded `{principal}/{end user}` address, which a path
    // segment would encode a second time. `removed` counts the records this call
    // cleared; a valid id on its own route always succeeds, never a 404. Where the thread's
    // address goes to a session, the delete is that session's close: `force` closes it
    // through a running or waiting turn and open work, which the plain delete refuses `409`.
    deleteConversationThread: (
      routeName: string,
      threadId: string,
      options: { readonly force?: boolean } = {},
    ) =>
      req(
        buildPath(apiRoutes.delete_api_conversations_route_name_thread.path, {
          route_name: routeName,
        }),
        s.conversationThreadDeleted,
        {
          method: 'DELETE',
          query: { thread_id: threadId, ...(options.force === true ? { force: 'true' } : {}) },
        },
      ),
    // Erase a LINKED person ENTIRELY (GDPR, wide blast radius): its aggregated thread
    // and checkpoint, its person row, and every address→person index mapping, across
    // EVERY route it wrote under. The `person_id` is a uuid4 with no percent-encoded
    // principal, so it rides the PATH cleanly. `erased` says whether this call removed
    // the person row (idempotent — a retry answers `false`, never a 404).
    deleteConversationPerson: (personId: string) =>
      req(
        buildPath(apiRoutes.delete_api_conversations_persons_person_id.path, {
          person_id: personId,
        }),
        s.conversationPersonDeleted,
        {
          method: 'DELETE',
        },
      ),
  };
}

export function conversationsClient(t: Transport) {
  // Declaration emit prepends each spread group's members, so the groups are
  // spread in reverse of their public order to keep the surface route → thread
  // → config → failure and erasure.
  return {
    ...conversationFailureAndErasureMethods(t),
    ...conversationConfigMethods(t),
    ...conversationThreadModeMethods(t),
    ...conversationThreadSendMethods(t),
    ...conversationThreadReadMethods(t),
    ...conversationRouteMethods(t),
  };
}
