/** The tools a published page may call and, for the owner, what they run as. */
import {
  ExecutionKeyPicker,
  Field,
  MultiToolPicker,
  tokensPayloadKey,
  toolsListKey,
  useApi,
  useExecutionKeyBinding,
  useToolDisplayNames,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { PageCard } from './PageCard';

export interface RunsAsFieldProps {
  /** The key picked; empty for the owner's own account. */
  readonly value: string;
  readonly onChange: (runsAs: string) => void;
  readonly error: string | undefined;
  /** The stored publication names nothing its tools run as. */
  readonly paused: boolean;
}

function RunsAsField({ value, onChange, error, paused }: RunsAsFieldProps): ReactNode {
  const api = useApi();
  const keys = useQuery({
    queryKey: tokensPayloadKey,
    queryFn: ({ signal }) => api.listTokensPayload(signal),
  });
  const binding = useExecutionKeyBinding();
  return (
    <>
      <ExecutionKeyPicker
        query={keys}
        binding={binding}
        value={value}
        onValueChange={onChange}
        error={error}
        recordKind="publication"
        optional
      />
      {paused ? (
        <p role="status" style={{ margin: 0 }}>
          Tools are paused since the transfer. Save to run them as you.
        </p>
      ) : null}
    </>
  );
}

export interface ToolsCardProps {
  readonly tools: readonly string[];
  readonly onToolsChange: (tools: readonly string[]) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
  /** Absent where the page shows nothing of a key. */
  readonly runsAs: RunsAsFieldProps | undefined;
}

export function ToolsCard({
  tools,
  onToolsChange,
  error,
  disabled,
  runsAs,
}: ToolsCardProps): ReactNode {
  const api = useApi();
  const listed = useQuery({
    queryKey: toolsListKey,
    queryFn: ({ signal }) => api.listTools(signal),
  });
  const displayNames = useToolDisplayNames();
  return (
    <PageCard title="Tools">
      <Field
        label="Tools a page may call"
        description="Anyone who reaches the address can call these as you, with the arguments they choose."
        error={error}
        group
      >
        <MultiToolPicker
          query={listed}
          displayNames={displayNames}
          value={tools}
          onChange={onToolsChange}
          disabled={disabled}
          idPrefix="publication-tools"
        />
      </Field>
      {runsAs === undefined ? null : <RunsAsField {...runsAs} />}
    </PageCard>
  );
}
