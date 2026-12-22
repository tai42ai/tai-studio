import { ApiError } from './errors';
import { isMcpNotLoadedError, isMcpStartingError } from './mcp-failure';
import { isReloadingError, isWorkerLeavingError } from './worker-refusal';

/** The statuses that refuse a write of the stored config before it stores anything. */
const REFUSED_STATUSES: readonly number[] = [400, 403, 409];

/**
 * Whether `error` refuses a write of the stored config before anything was written: a `503`
 * carrying the server's own mark (the reload gate, a leaving worker, an MCP server still starting
 * or not loaded), a request it cannot apply (`400`), an access the session does not have (`403`),
 * or a tool selection still held (`409`). After any other failure the write may stand: the reload
 * that follows it can fail, and a gateway in front of the server can answer an unmarked `503` or a
 * `502` after the server wrote.
 */
export const isRefusedBeforeWriting = (error: unknown): boolean =>
  isReloadingError(error) ||
  isWorkerLeavingError(error) ||
  isMcpStartingError(error) ||
  isMcpNotLoadedError(error) ||
  (error instanceof ApiError && REFUSED_STATUSES.includes(error.status));
