/**
 * Where a custom connector's server runs and as what: its sandbox profile, and the key it runs as;
 * and how long a connection made with it lasts unused.
 */
import {
  ExecutionKeyPicker,
  Field,
  NumberInput,
  SandboxProfilePicker,
  sandboxProfilesQuery,
  tokensPayloadKey,
  useApi,
  useExecutionKeyBinding,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export function SandboxProfileField({
  value,
  error,
  onChange,
}: {
  /** The profile's name; `null` for the deployment's default. */
  readonly value: string | null;
  readonly error: string | undefined;
  readonly onChange: (profile: string | null) => void;
}): ReactNode {
  const api = useApi();
  const query = useQuery(sandboxProfilesQuery(api));
  return (
    <SandboxProfilePicker
      query={query}
      value={value}
      onValueChange={onChange}
      description="Your tool's sandbox runs with these limits, whoever calls it."
      error={error}
    />
  );
}

export function RunsAsField({
  value,
  error,
  onChange,
}: {
  readonly value: string;
  readonly error: string | undefined;
  readonly onChange: (key: string) => void;
}): ReactNode {
  const api = useApi();
  const binding = useExecutionKeyBinding();
  const query = useQuery({
    queryKey: tokensPayloadKey,
    queryFn: ({ signal }) => api.listTokensPayload(signal),
    enabled: binding.mode === 'checked',
  });
  return (
    <ExecutionKeyPicker
      query={query}
      binding={binding}
      value={value}
      onValueChange={onChange}
      error={error}
      recordKind="connector"
      optional
    />
  );
}

export function SessionLifeField({
  value,
  error,
  onChange,
}: {
  /** The seconds as typed; empty for the installation's value. */
  readonly value: string;
  readonly error: string | undefined;
  readonly onChange: (seconds: string) => void;
}): ReactNode {
  return (
    <Field
      label="Session life (seconds)"
      description="How long a connection made with it lasts without being used. Empty uses the installation's value."
      error={error}
    >
      <NumberInput
        value={value}
        min={1}
        step={1}
        autoComplete="off"
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}
