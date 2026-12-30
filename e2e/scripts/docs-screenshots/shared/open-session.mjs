/** The one open agent session the forced session lists hold. */
import { FRAMED_SESSION_OWNER } from './framed-session.mjs';

/** One open session of the caller's, the Session target frames' only option (forced). */
export const DOCS_SESSION = {
  id: 'ses-docs',
  agent: 'assistant',
  agent_version: 2,
  built_version: 2,
  kind: 'assistant',
  state: 'idle',
  owner: FRAMED_SESSION_OWNER,
  key: null,
  holder: null,
  opened_at: '2026-12-01T09:00:00Z',
  expires_at: '2999-01-01T00:00:00Z',
  expiry_cause: 'lifetime',
  closed_at: null,
  removal_at: null,
  kind_state_until: null,
  lease_until: null,
  last_turn_at: null,
  last_work_at: null,
  last_files_at: null,
  open_work: {},
  compute: 'asleep',
  sandbox_profile: 'default',
  network: 'none',
  cpu: null,
  memory_mb: null,
  disk_class: null,
  idle_seconds: 1800,
  keep_running: false,
  sandbox_session_id: null,
  started_builds: [],
  forked_from: null,
  origin: null,
};

/** The picker row `DOCS_SESSION` reads as, in the browser's own date format. */
export const DOCS_SESSION_OPTION = /^assistant v2 · idle · opened /;
