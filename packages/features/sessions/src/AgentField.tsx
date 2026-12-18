/**
 * The open dialog's Agent field: the caller's agents, each with its kind, a disabled one listed
 * and not choosable. It takes the dialog's focus as the agents land.
 */
import type { AgentListing } from '@tai42/api-client';
import { AppLink, ErrorState, Field, SearchableSelect, Skeleton } from '@tai42/studio-sdk';
import { type ReactNode, useEffect, useRef } from 'react';

import type { OpeningRead } from './use-opening-read';

export interface AgentFieldProps {
  readonly agents: OpeningRead<AgentListing>;
  /** The agent the address names. */
  readonly asked: string | undefined;
  readonly value: string;
  readonly onChange: (name: string) => void;
}

function AgentSelect({
  listing,
  asked,
  value,
  onChange,
}: Omit<AgentFieldProps, 'agents'> & { readonly listing: AgentListing }): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
  }, []);
  const unknown =
    value === '' && asked !== undefined && !listing.items.some((item) => item.name === asked);
  return (
    <div ref={root}>
      <Field
        label="Agent"
        error={unknown ? `No agent named ${asked} is among your agents.` : undefined}
      >
        <SearchableSelect
          options={listing.items.map(({ name, kind, enabled }) => ({
            value: name,
            label: enabled ? name : `${name} (disabled)`,
            description: kind,
            disabled: !enabled,
          }))}
          value={value}
          onValueChange={onChange}
          placeholder="Search agents"
          searchLabel="Search agents"
        />
      </Field>
    </div>
  );
}

export function AgentField({ agents, ...choice }: AgentFieldProps): ReactNode {
  if (agents.status === 'landed' && agents.data.items.length > 0) {
    return <AgentSelect listing={agents.data} {...choice} />;
  }
  if (agents.status === 'landed') {
    return (
      <p style={{ margin: 0 }}>
        You have no agents. Create one on the{' '}
        <AppLink to="agents" className="tai-link">
          Agents screen
        </AppLink>
        .
      </p>
    );
  }
  return (
    <Field label="Agent" group>
      {agents.status === 'failed' ? (
        <ErrorState message={agents.message} onRetry={agents.retry} />
      ) : (
        <Skeleton height={36} />
      )}
    </Field>
  );
}
