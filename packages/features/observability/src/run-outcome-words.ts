/**
 * The word each outcome of a run is shown by, in the table's badge and the Outcome filter.
 */
import type { RunOutcome } from './filters';

export const RUN_OUTCOME_LABEL: Readonly<Record<RunOutcome, string>> = {
  running: 'Running',
  success: 'Success',
  error: 'Error',
  parked: 'Parked',
  aborted: 'Aborted',
};
