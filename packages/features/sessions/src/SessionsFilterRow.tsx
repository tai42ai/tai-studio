/**
 * The list's two filters, each kept in the address. The agents offered are the caller's; where
 * their first read fails the Agent filter is disabled under the server's text, with Retry.
 */
import type { AgentListing } from '@tai42/api-client';
import { Button, errorMessage, Field, SearchableSelect, Select } from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import type { SessionsFilter } from './keys';
import { SESSION_STATES, sessionStateWord } from './session-words';

/** The State value that stands for no filter; the select refuses an empty one. */
const ANY_STATE = 'any';

/** The Agent value that stands for no filter: no agent has an empty name. */
const ANY_AGENT = '';

export interface SessionsFilterRowProps {
  readonly filter: SessionsFilter;
  readonly onChange: (filter: SessionsFilter) => void;
  readonly agents: UseQueryResult<AgentListing>;
}

export function isFiltered({ state, agent }: SessionsFilter): boolean {
  return state !== undefined || agent !== undefined;
}

export function ClearFiltersButton({
  onChange,
  variant,
}: Pick<SessionsFilterRowProps, 'onChange'> & { readonly variant?: 'ghost' }): ReactNode {
  return (
    <Button
      type="button"
      variant={variant}
      onClick={() => {
        onChange({});
      }}
    >
      Clear filters
    </Button>
  );
}

export function SessionsFilterRow({ filter, onChange, agents }: SessionsFilterRowProps): ReactNode {
  return (
    <div
      className="tai-row"
      role="group"
      aria-label="Filter sessions"
      style={{ alignItems: 'flex-end' }}
    >
      <Field label="State">
        <Select
          value={filter.state ?? ANY_STATE}
          onValueChange={(next) => {
            onChange({ ...filter, state: SESSION_STATES.find((state) => state === next) });
          }}
          options={[
            { value: ANY_STATE, label: 'All states' },
            ...SESSION_STATES.map((state) => ({ value: state, label: sessionStateWord(state) })),
          ]}
        />
      </Field>
      <Field
        label="Agent"
        description={agents.isLoadingError ? errorMessage(agents.error) : undefined}
      >
        <SearchableSelect
          value={filter.agent ?? ANY_AGENT}
          disabled={agents.data === undefined}
          searchLabel="Search agents"
          onValueChange={(next) => {
            onChange({ ...filter, agent: next === ANY_AGENT ? undefined : next });
          }}
          options={[
            { value: ANY_AGENT, label: 'All agents' },
            ...(agents.data?.items ?? []).map(({ name }) => ({ value: name, label: name })),
          ]}
        />
      </Field>
      {agents.isLoadingError ? (
        <Button type="button" onClick={() => void agents.refetch()}>
          Retry
        </Button>
      ) : null}
      {isFiltered(filter) ? <ClearFiltersButton onChange={onChange} variant="ghost" /> : null}
    </div>
  );
}
