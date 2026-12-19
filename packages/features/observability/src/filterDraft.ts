/**
 * The runs filter bar's local draft: the form state mirrored from the URL search,
 * and the codecs that seed it from a search and fold it back into a search patch. A text
 * is written without the spaces around it; an empty one and the "any" choices drop out
 * (become `undefined`) so an unset filter leaves the URL clean.
 */
import { schemas } from '@tai42/api-client';

import { filterText, type ObservabilitySearch, type RunOutcome } from './filters';

/** The Outcome value that stands for no filter; the select refuses an empty one. */
export const OUTCOME_ANY = 'any';

/** The Preset value that stands for no filter: no preset has an empty name. */
export const PRESET_ANY = '';

/** The word each outcome is shown by. */
export const RUN_OUTCOME_LABEL: Readonly<Record<RunOutcome, string>> = {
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
  readonly principal: string;
  readonly preset: string;
  readonly session: string;
  readonly outcome: string;
}

export function draftFromSearch(search: ObservabilitySearch): FilterDraft {
  return {
    principal: search.principal ?? '',
    preset: search.preset ?? PRESET_ANY,
    session: search.session ?? '',
    outcome: search.outcome ?? OUTCOME_ANY,
  };
}

export function draftToPatch(draft: FilterDraft): Partial<ObservabilitySearch> {
  return {
    principal: filterText(draft.principal.trim()),
    preset: draft.preset === PRESET_ANY ? undefined : draft.preset,
    session: filterText(draft.session.trim()),
    outcome: RUN_OUTCOMES.find(({ value }) => value === draft.outcome)?.value,
  };
}

/** The draft with no filter set: what Clear folds back into the URL. */
export const EMPTY_DRAFT: FilterDraft = draftFromSearch({});
