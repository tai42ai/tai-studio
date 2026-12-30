/**
 * `SandboxProfilePicker` — picks the sandbox profile a record's sandboxes are made from, off the
 * profiles in the caller's reach (`GET /api/sandbox/profiles`), a read the host makes with
 * {@link sandboxProfilesQuery} and hands in. `Deployment default` comes first and stores no name.
 * A stored name the list does not hold stays shown and picked. A failed opening read is its text
 * with Retry, a failed re-read the host's line. On a 403 the session may not list the profiles:
 * the no-grant line stands in place of the select and names the stored choice.
 */
import type { ApiClient, SandboxProfile } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { errorMessage, isForbiddenError } from '../errors';
import { useRegisterRefreshableRead } from './failed-refresh-notice';
import { Field } from './field';
import type { ListReadFlags } from './named-list-picker';
import { OutsideAccessNote } from './outside-access-note';
import { ErrorState } from './primitives';
import { Select } from './select';

/** The sandbox profiles in the caller's reach; a write that changes a profile invalidates it. */
export const sandboxProfilesKey = ['sandbox', 'profiles'] as const;

/** The read of the sandbox profiles in the caller's reach, as the options a TanStack query takes. */
export function sandboxProfilesQuery(api: ApiClient) {
  return {
    queryKey: sandboxProfilesKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listSandboxProfiles(signal),
  };
}

/** The subset of the profiles' read this picker reads; a TanStack query result satisfies it. */
export interface SandboxProfileListQuery extends ListReadFlags {
  readonly data: { readonly items: readonly SandboxProfile[] } | undefined;
}

export interface SandboxProfilePickerProps {
  readonly query: SandboxProfileListQuery;
  /** The profile's name; `null` for the deployment's default. */
  readonly value: string | null;
  readonly onValueChange: (profile: string | null) => void;
  /** The line under the picker: what runs with the profile's limits on the host's record. */
  readonly description: string;
  /** The server's refusal of the profile. */
  readonly error?: string | undefined;
  readonly disabled?: boolean;
}

/** The deployment's default in the list, which draws an empty value as its placeholder; no name holds a space. */
const DEFAULT_PROFILE = ' ';
const DEFAULT_LABEL = 'Deployment default';

export interface SandboxLimits extends Pick<SandboxProfile, 'cpu' | 'memory_mb' | 'idle_seconds'> {
  /** The network's words. */
  readonly network: string;
  /** The disk class's words; absent, the line says none. */
  readonly diskClass?: string;
}

/** A sandbox's limits on one line, `default` where the deployment decides one. */
export function sandboxLimitsLine(limits: SandboxLimits): string {
  const { network, cpu, memory_mb: memory, diskClass, idle_seconds: idle } = limits;
  return [
    network,
    `${String(cpu ?? 'default')} cpu`,
    `${String(memory ?? 'default')} MiB`,
    ...(diskClass === undefined ? [] : [diskClass]),
    `idle ${String(idle)} s`,
  ].join(' · ');
}

/** The words of a profile's network: `null` is the most the reach of the session's person allows. */
export function sandboxNetworkLabel(network: SandboxProfile['network']): string {
  return network ?? "Person's reach";
}

function profileLabel(profile: SandboxProfile): string {
  const { name, network, cpu, memory_mb, idle_seconds } = profile;
  const line = sandboxLimitsLine({
    network: sandboxNetworkLabel(network),
    cpu,
    memory_mb,
    idle_seconds,
  });
  return `${name} — ${line}`;
}

export function SandboxProfilePicker({
  query,
  value,
  onValueChange,
  description,
  error,
  disabled = false,
}: SandboxProfilePickerProps): ReactNode {
  const refused = query.isError && isForbiddenError(query.error);
  useRegisterRefreshableRead({
    isRefetchError: query.isRefetchError && !refused,
    error: query.error,
    refetch: query.refetch,
  });
  const listed = query.data?.items ?? [];
  const unlisted = value !== null && !listed.some(({ name }) => name === value) ? [value] : [];
  return (
    <Field
      label="Sandbox profile"
      description={description}
      group={refused || query.isLoadingError}
      error={error}
    >
      {refused ? (
        <OutsideAccessNote>
          {value ?? DEFAULT_LABEL} stays set. Picking another is outside your access — it needs read
          access to sandbox profiles.
        </OutsideAccessNote>
      ) : query.isLoadingError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        <Select
          value={value ?? DEFAULT_PROFILE}
          disabled={disabled || query.isPending}
          options={[
            { value: DEFAULT_PROFILE, label: DEFAULT_LABEL },
            ...unlisted.map((name) => ({ value: name, label: name })),
            ...listed.map((profile) => ({ value: profile.name, label: profileLabel(profile) })),
          ]}
          onValueChange={(next) => {
            onValueChange(next === DEFAULT_PROFILE ? null : next);
          }}
        />
      )}
    </Field>
  );
}
