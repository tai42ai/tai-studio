/** The sessions sub-client: a session's record, its acts, its event stream, its workspace files and its media. */
import { type ApiPathTemplate, apiRoutes, buildPath } from '../generated/api-routes';
import { apiDownload, apiStream } from '../http';
import * as s from '../schemas';
import { type ParsedSessionEvent, parseSessionFrame } from '../sessions';
import type { SseFrame } from '../sse';
import type { Transport } from './transport';

/** What narrows the sessions listing, each field matched exactly. */
export interface SessionsQuery {
  readonly state?: s.SessionState;
  readonly agent?: string;
}

async function* parsedEvents(frames: AsyncGenerator<SseFrame>): AsyncGenerator<ParsedSessionEvent> {
  for await (const frame of frames) yield parseSessionFrame(frame);
}

/**
 * The body a workspace put sends. The server unpacks a body typed `application/x-tar` and stores
 * any other, and a `File`'s type is only the browser's guess from its name, so a `File` is sent as
 * plain bytes: a picked archive lands as the archive. A `Blob` keeps the type its maker gave it.
 */
function fileBody(body: Blob | File): Blob {
  return body instanceof File ? body.slice(0, body.size, 'application/octet-stream') : body;
}

export function sessionsClient(t: Transport) {
  const { config, req, upload } = t;
  const sessionPath = (route: ApiPathTemplate, id: string) => buildPath(route, { session_id: id });
  // One route serves the put, the get and the listing. An empty `path` is the workspace's root.
  const filePath = (id: string, path: string) =>
    buildPath(apiRoutes.get_api_sessions_session_id_files_path.path, { session_id: id, path });
  return {
    openSession: (body: s.SessionOpen, signal?: AbortSignal) =>
      req(apiRoutes.post_api_sessions.path, s.session, { method: 'POST', body, signal }),
    listSessions: ({ state, agent }: SessionsQuery, signal?: AbortSignal) =>
      req(apiRoutes.get_api_sessions.path, s.sessionListing, { query: { state, agent }, signal }),
    getSession: (id: string, signal?: AbortSignal) =>
      req(sessionPath(apiRoutes.get_api_sessions_session_id.path, id), s.sessionDetail, { signal }),
    /**
     * Open the session's event stream: its log from the start, or after `lastEventId` (the `id` of
     * the last event the caller saw that carried one), then live. A refused open throws the typed
     * error with its status, a refused cursor's `409` or `400` among them. The caller reconnects.
     */
    streamSessionEvents: async (id: string, signal: AbortSignal, lastEventId?: string) =>
      parsedEvents(
        await apiStream(
          config,
          sessionPath(apiRoutes.get_api_sessions_session_id_events.path, id),
          { signal, lastEventId },
        ),
      ),
    sendSessionInput: (id: string, input: s.SessionInput, signal?: AbortSignal) =>
      req(sessionPath(apiRoutes.post_api_sessions_session_id_input.path, id), s.inputAccepted, {
        method: 'POST',
        body: input,
        signal,
      }),
    stopSession: (id: string) =>
      req(sessionPath(apiRoutes.post_api_sessions_session_id_stop.path, id), s.stopAccepted, {
        method: 'POST',
      }),
    closeSession: (id: string, body: s.SessionClose) =>
      req(sessionPath(apiRoutes.post_api_sessions_session_id_close.path, id), s.session, {
        method: 'POST',
        body,
      }),
    moveSessionAgentVersion: (id: string, body: s.SessionVersionMove) =>
      req(sessionPath(apiRoutes.post_api_sessions_session_id_agent_version.path, id), s.session, {
        method: 'POST',
        body,
      }),
    // Answers the new session's record.
    forkSession: (id: string, body: s.SessionFork) =>
      req(sessionPath(apiRoutes.post_api_sessions_session_id_fork.path, id), s.session, {
        method: 'POST',
        body,
      }),
    // Answers while the rewind is pending; `session.rewound` on the stream ends it.
    rewindSession: (id: string, body: s.SessionRewind) =>
      req(sessionPath(apiRoutes.post_api_sessions_session_id_rewind.path, id), s.session, {
        method: 'POST',
        body,
      }),
    /**
     * Put a file at the workspace `path`. A `Blob` typed `application/x-tar` is a directory: its
     * members land under `path`. A `File` is always stored as its bytes.
     */
    putSessionFile: (id: string, path: string, body: Blob | File, signal?: AbortSignal) =>
      req(filePath(id, path), s.filePut, { method: 'PUT', body: fileBody(body), signal }),
    /** A workspace file's bytes; of a directory, a tar of its content, typed `application/x-tar`. */
    getSessionFile: (id: string, path: string, signal?: AbortSignal) =>
      apiDownload(config, filePath(id, path), { signal }),
    listSessionDir: (id: string, path: string, signal?: AbortSignal) =>
      req(filePath(id, path), s.workspaceListing, { accept: 'application/json', signal }),
    uploadMedia: (file: File, signal?: AbortSignal) => {
      const form = new FormData();
      form.append('file', file);
      return upload(apiRoutes.post_api_media.path, s.mediaAccepted, form, { signal });
    },
  };
}
