/**
 * The writes of a session's screen the caller's grant reaches, whatever the session's state. One
 * call serves the whole screen: what is not granted is not offered.
 */
import { apiRoutes } from '@tai42/api-client';
import { useCanWrite } from '@tai42/studio-sdk';

import type { SessionAct } from './state/state-table';

export type SessionGrants = Readonly<
  Record<SessionAct | 'message' | 'attach' | 'upload' | 'publish', boolean>
>;

export function useSessionGrants(): SessionGrants {
  const { put_api_sessions_session_id_files_path: putFile } = apiRoutes;
  return {
    stop: useCanWrite(apiRoutes.post_api_sessions_session_id_stop.path),
    fork: useCanWrite(apiRoutes.post_api_sessions_session_id_fork.path),
    move: useCanWrite(apiRoutes.post_api_sessions_session_id_agent_version.path),
    close: useCanWrite(apiRoutes.post_api_sessions_session_id_close.path),
    rewind: useCanWrite(apiRoutes.post_api_sessions_session_id_rewind.path),
    message: useCanWrite(apiRoutes.post_api_sessions_session_id_input.path),
    attach: useCanWrite(apiRoutes.post_api_media.path),
    upload: useCanWrite(putFile.path, putFile.method),
    publish: useCanWrite(apiRoutes.post_api_publications_name_versions.path),
  };
}
