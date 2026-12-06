/**
 * The tracing filter bar: the time-range picker plus the Outcome select, with Apply /
 * Clear. The draft is re-seeded from the URL filter set DURING RENDER (React's
 * adjust-state-on-prop-change pattern) rather than by remounting on a `key`, so the
 * focused control keeps its keyboard caret the instant Apply commits (WCAG 2.4.3).
 */
import { Button, Card, DateRangePicker, Field, Select, useAppNavigate } from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import {
  BAR_FILTER_KEYS,
  draftFromSearch,
  draftToPatch,
  type FilterDraft,
  OUTCOME_ANY,
  RUN_OUTCOMES,
} from './filterDraft';
import { mergeSearch, type ObservabilitySearch, rangeToPatch, searchToRange } from './filters';

const OUTCOME_OPTIONS = [{ value: OUTCOME_ANY, label: 'Any outcome' }, ...RUN_OUTCOMES];

export interface FilterBarProps {
  readonly search: ObservabilitySearch;
  readonly disabled: boolean;
}

export function FilterBar({ search, disabled }: FilterBarProps): ReactNode {
  const navigate = useAppNavigate();
  const [draft, setDraft] = useState<FilterDraft>(() => draftFromSearch(search));
  const seed = JSON.stringify(draftFromSearch(search));
  const [seededFrom, setSeededFrom] = useState(seed);
  if (seededFrom !== seed) {
    setSeededFrom(seed);
    setDraft(draftFromSearch(search));
  }

  const apply = (): void => {
    navigate('observability', mergeSearch(search, draftToPatch(draft)));
  };

  const clear = (): void => {
    const cleared: Partial<ObservabilitySearch> = {};
    for (const key of BAR_FILTER_KEYS) cleared[key] = undefined;
    setDraft(draftFromSearch({ tab: search.tab }));
    navigate('observability', mergeSearch(search, cleared));
  };

  const onRangeChange = (value: Parameters<typeof rangeToPatch>[0]): void => {
    navigate('observability', mergeSearch(search, rangeToPatch(value)));
  };

  return (
    <Card>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
        <DateRangePicker
          aria-label="Run time range"
          value={searchToRange(search)}
          onValueChange={onRangeChange}
          disabled={disabled}
        />
        <div style={{ width: '12rem' }}>
          <Field label="Outcome">
            <Select
              options={OUTCOME_OPTIONS}
              value={draft.outcome}
              onValueChange={(value) => {
                setDraft({ outcome: value });
              }}
            />
          </Field>
        </div>
        <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
          <Button variant="primary" onClick={apply} disabled={disabled}>
            Apply filters
          </Button>
          <Button onClick={clear} disabled={disabled}>
            Clear
          </Button>
        </div>
      </div>
    </Card>
  );
}
