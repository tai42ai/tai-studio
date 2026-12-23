/** The runs index and its export sub-client. */
import { apiRoutes } from '../generated/api-routes';
import { apiDownload } from '../http';
import type { RunOutcome } from '../schemas';
import * as s from '../schemas';
import type { Transport } from './transport';

/** The runs index filter (`GET /api/runs`), shared by `listRuns` and the `exportRuns` download. */
export interface RunsQuery {
  readonly preset?: string;
  readonly version?: number;
  readonly principal?: string;
  readonly session?: string;
  readonly interaction?: string;
  readonly outcome?: RunOutcome;
  readonly from?: string;
  readonly to?: string;
}

/**
 * One page of the runs index; `cursor` is the prior page's `next_cursor`, absent for the
 * first page.
 */
export interface RunsPageQuery extends RunsQuery {
  readonly cursor?: string;
  readonly page_size?: number;
}

export function runsClient(t: Transport) {
  const { config, req } = t;
  return {
    listRuns: (params: RunsPageQuery = {}, signal?: AbortSignal) =>
      req(apiRoutes.get_api_runs.path, s.runsPage, { query: { ...params }, signal }),
    exportRuns: (
      params: RunsQuery & { format: 'csv' | 'json' },
      signal?: AbortSignal,
    ): Promise<Blob> =>
      apiDownload(config, apiRoutes.get_api_runs_export.path, { query: { ...params }, signal }),
  };
}
