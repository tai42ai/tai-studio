/**
 * The tracing filter bar's local draft: the form state mirrored from the URL search,
 * and the codecs that seed it from a search and fold it back into a search patch. The
 * "any" choice drops out (becomes `undefined`) so an unset filter leaves the URL clean.
 */
import { schemas } from '@tai42/api-client';

import type { ObservabilitySearch, RunOutcome } from './filters';

/** The Outcome select's "any" sentinel (no outcome filter). */
export const OUTCOME_ANY = 'any';

const RUN_OUTCOME_LABEL: Readonly<Record<RunOutcome, string>> = {
  running: 'Running',
  success: 'Success',
  error: 'Error',
  parked: 'Parked',
  aborted: 'Aborted',
};

/** The outcomes the runs index records, in the order the Outcome select lists them. */
export const RUN_OUTCOMES: readonly { readonly value: RunOutcome; readonly label: string }[] =
  schemas.runOutcome.options.map((value) => ({ value, label: RUN_OUTCOME_LABEL[value] }));

export interface FilterDraft {
  outcome: string;
}

export function draftFromSearch(search: ObservabilitySearch): FilterDraft {
  return { outcome: search.outcome ?? OUTCOME_ANY };
}

export function draftToPatch(draft: FilterDraft): Partial<ObservabilitySearch> {
  const outcome = RUN_OUTCOMES.find(({ value }) => value === draft.outcome)?.value;
  return { outcome };
}

/** The filter keys the bar owns, so Clear drops exactly these. */
export const BAR_FILTER_KEYS: readonly (keyof ObservabilitySearch)[] = ['outcome'];
