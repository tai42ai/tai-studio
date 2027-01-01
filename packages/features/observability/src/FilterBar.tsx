/**
 * The runs filter bar: the time-range picker, which writes the URL at once, then the
 * index's filters, which Apply, or Enter in a text field, writes and Clear filters drops.
 * The draft is re-seeded from the URL filter set DURING RENDER (React's
 * adjust-state-on-prop-change pattern) rather than by remounting on a `key`, and no
 * control is disabled while the runs are read, so the focused control keeps the keyboard
 * focus the instant Apply commits (WCAG 2.4.3).
 */
import {
  Button,
  Card,
  DateRangePicker,
  Field,
  mergeSearch,
  Select,
  TextInput,
  useAppNavigate,
} from '@tai42/studio-sdk';
import { type CSSProperties, type ReactNode, useState } from 'react';

import {
  draftFromSearch,
  draftToPatch,
  EMPTY_DRAFT,
  type FilterDraft,
  OUTCOME_ANY,
  RUN_OUTCOMES,
} from './filterDraft';
import { type ObservabilitySearch, rangeToPatch, searchToRange } from './filters';
import { PresetFilterField } from './PresetFilterField';

const OUTCOME_OPTIONS = [{ value: OUTCOME_ANY, label: 'Any outcome' }, ...RUN_OUTCOMES];

const MONO: CSSProperties = { fontFamily: 'var(--tai-font-mono)' };

const FIELD: CSSProperties = { flex: '1 1 12rem' };

export function FilterBar({ search }: { readonly search: ObservabilitySearch }): ReactNode {
  const navigate = useAppNavigate();
  const [draft, setDraft] = useState<FilterDraft>(() => draftFromSearch(search));
  const seed = JSON.stringify(draftFromSearch(search));
  const [seededFrom, setSeededFrom] = useState(seed);
  if (seededFrom !== seed) {
    setSeededFrom(seed);
    setDraft(draftFromSearch(search));
  }

  const edit = (change: Partial<FilterDraft>): void => {
    setDraft((current) => ({ ...current, ...change }));
  };

  const commit = (next: FilterDraft): void => {
    navigate('observability', mergeSearch(search, draftToPatch(next)));
  };

  return (
    <Card>
      <div className="tai-stack">
        <DateRangePicker
          aria-label="Run time range"
          value={searchToRange(search)}
          onValueChange={(value) => {
            navigate('observability', mergeSearch(search, rangeToPatch(value)));
          }}
        />
        <form
          className="tai-stack"
          onSubmit={(event) => {
            event.preventDefault();
            commit(draft);
          }}
        >
          <div
            className="tai-row"
            role="group"
            aria-label="Filter runs"
            style={{ alignItems: 'flex-end' }}
          >
            <Field
              label="Principal"
              description="Matches your own rows. Another person's rows are listed as facts only and never by principal."
              style={{ flex: '2 1 18rem' }}
            >
              <TextInput
                value={draft.principal}
                placeholder="Principal id"
                style={MONO}
                onChange={(event) => {
                  edit({ principal: event.target.value });
                }}
              />
            </Field>
            <PresetFilterField
              value={draft.preset}
              onValueChange={(preset) => {
                edit({ preset });
              }}
            />
            <Field label="Session" style={FIELD}>
              <TextInput
                value={draft.session}
                placeholder="Session id"
                style={MONO}
                onChange={(event) => {
                  edit({ session: event.target.value });
                }}
              />
            </Field>
            <Field label="Outcome" style={FIELD}>
              <Select
                options={OUTCOME_OPTIONS}
                value={draft.outcome}
                onValueChange={(outcome) => {
                  edit({ outcome });
                }}
              />
            </Field>
          </div>
          <div className="tai-row">
            <Button type="submit" variant="primary">
              Apply
            </Button>
            <Button
              type="button"
              onClick={() => {
                setDraft(EMPTY_DRAFT);
                commit(EMPTY_DRAFT);
              }}
            >
              Clear filters
            </Button>
          </div>
        </form>
      </div>
    </Card>
  );
}
