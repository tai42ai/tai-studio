/**
 * The tracing filter bar's local draft: the form state mirrored from the URL search,
 * and the codecs that seed it from a search and fold it back into a search patch. The
 * "any" choice drops out (becomes `undefined`) so an unset filter leaves the URL clean.
 */
import type { ObservabilitySearch, RunOutcome } from './filters';

/** The Outcome select's "any" sentinel (no outcome filter). */
export const OUTCOME_ANY = 'any';

/** The outcomes the runs index records, in the order the Outcome select lists them. */
export const RUN_OUTCOMES: readonly { readonly value: RunOutcome; readonly label: string }[] = [
  { value: 'running', label: 'Running' },
  { value: 'success', label: 'Success' },
  { value: 'error', label: 'Error' },
  { value: 'parked', label: 'Parked' },
  { value: 'aborted', label: 'Aborted' },
];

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
