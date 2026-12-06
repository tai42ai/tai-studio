/**
 * The agents explorer's kind and visibility selects. The kind's options are the installed
 * kinds; while they load the select waits, and a failed read is said with Retry.
 */
import { errorMessage, ErrorState, Field, type RouteSearch, Select } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { useAgentKinds } from './agent-reads';

/** The select value that stands for no filter; Radix refuses an empty value. */
const ANY = 'any';

type Visibility = RouteSearch<'agents'>['visibility'];

export interface AgentsFilterSelectsProps {
  readonly kind: string | undefined;
  readonly visibility: Visibility;
  readonly onKindChange: (kind: string | undefined) => void;
  readonly onVisibilityChange: (visibility: Visibility) => void;
}

function KindSelect({
  kind,
  onKindChange,
}: Pick<AgentsFilterSelectsProps, 'kind' | 'onKindChange'>): ReactNode {
  const kinds = useAgentKinds();
  if (kinds.isError) {
    return (
      <ErrorState
        message={`Agent kinds could not be loaded: ${errorMessage(kinds.error)}`}
        onRetry={() => void kinds.refetch()}
      />
    );
  }
  const names = (kinds.data?.items ?? []).map((item) => item.name);
  return (
    <Field label="Kind">
      <Select
        value={kind ?? ANY}
        disabled={kinds.isPending}
        placeholder={kinds.isPending ? 'Loading kinds…' : undefined}
        onValueChange={(next) => {
          onKindChange(next === ANY ? undefined : next);
        }}
        options={[
          { value: ANY, label: 'All kinds' },
          ...names.map((name) => ({ value: name, label: name })),
        ]}
      />
    </Field>
  );
}

export function AgentsFilterSelects({
  kind,
  visibility,
  onKindChange,
  onVisibilityChange,
}: AgentsFilterSelectsProps): ReactNode {
  return (
    <div className="tai-row" role="group" aria-label="Filter agents">
      <KindSelect kind={kind} onKindChange={onKindChange} />
      <Field label="Visibility">
        <Select
          value={visibility ?? ANY}
          onValueChange={(next) => {
            onVisibilityChange(next === 'private' || next === 'shared' ? next : undefined);
          }}
          options={[
            { value: ANY, label: 'Any visibility' },
            { value: 'private', label: 'Private' },
            { value: 'shared', label: 'Shared' },
          ]}
        />
      </Field>
    </div>
  );
}
