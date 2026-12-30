/**
 * The dialog that adds a sandbox profile, or edits the one it is given, whose name is shown
 * read-only. A blank `CPU`, `Memory` or `Disk class` is the provider's default. A refusal that
 * names a field shows under it, any other under the form.
 */
import {
  refusedFieldFromError,
  type SandboxInfo,
  type SandboxNetworkTier,
  type SandboxProfile,
  type SandboxProfileEdit,
} from '@tai42/api-client';
import {
  errorMessage,
  ErrorState,
  Field,
  FormDialog,
  NumberInput,
  placeRefusal,
  readAgain,
  refusalUnder,
  sandboxKey,
  sandboxProfilesKey,
  Select,
  TextInput,
  useApi,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

/** The network tiers, least open first. */
const TIERS: readonly SandboxNetworkTier[] = ['none', 'internal', 'egress'];

/** The unset network's option: the select draws an empty value as its placeholder. */
const PERSONS_REACH = 'persons-reach';

const PROVIDER_DEFAULT = 'Provider default';

/** The request-body members the form draws a control for. */
const MEMBERS = [
  'name',
  'description',
  'network',
  'cpu',
  'memory_mb',
  'disk_class',
  'idle_seconds',
] as const;
type Member = (typeof MEMBERS)[number];

/** What the controls hold; a blank text is a value not set. */
interface ProfileDraft extends Record<Exclude<Member, 'network'>, string> {
  readonly network: SandboxNetworkTier | null;
}

const NEW_PROFILE: ProfileDraft = {
  name: '',
  description: '',
  network: null,
  cpu: '',
  memory_mb: '',
  disk_class: '',
  idle_seconds: '1800',
};

function draftOf(profile: SandboxProfile): ProfileDraft {
  return {
    name: profile.name,
    description: profile.description,
    network: profile.network,
    cpu: String(profile.cpu ?? ''),
    memory_mb: String(profile.memory_mb ?? ''),
    disk_class: profile.disk_class ?? '',
    idle_seconds: String(profile.idle_seconds),
  };
}

/** The values the draft sets, the name aside: every one of them, a cleared one `null`. */
function valuesOf(draft: ProfileDraft) {
  return {
    description: draft.description,
    network: draft.network,
    cpu: draft.cpu === '' ? null : Number(draft.cpu),
    memory_mb: draft.memory_mb === '' ? null : Number(draft.memory_mb),
    disk_class: draft.disk_class === '' ? null : draft.disk_class,
    idle_seconds: Number(draft.idle_seconds),
  } satisfies SandboxProfileEdit;
}

/** The tiers the provider enforces up to the deployment's ceiling, and the one picked where it is none of them. */
function tiersOffered(
  sandbox: SandboxInfo | undefined,
  picked: SandboxNetworkTier | null,
): readonly SandboxNetworkTier[] {
  const ceiling = TIERS.findIndex((tier) => tier === sandbox?.policy.egress);
  return TIERS.filter(
    (tier, openness) =>
      tier === picked || (openness <= ceiling && sandbox?.tiers_enforced.includes(tier)),
  );
}

function NetworkField({
  value,
  onChange,
  error,
}: {
  readonly value: SandboxNetworkTier | null;
  readonly onChange: (network: SandboxNetworkTier | null) => void;
  readonly error: string | undefined;
}): ReactNode {
  const api = useApi();
  const sandbox = useQuery({
    queryKey: sandboxKey,
    queryFn: ({ signal }) => api.getSandbox(signal),
  });
  useRegisterRefreshableRead(sandbox);
  return (
    <Field label="Network" error={error} group={sandbox.isLoadingError}>
      {sandbox.isLoadingError ? (
        <ErrorState message={errorMessage(sandbox.error)} onRetry={() => void sandbox.refetch()} />
      ) : (
        <Select
          value={value ?? PERSONS_REACH}
          disabled={sandbox.isPending}
          options={[
            { value: PERSONS_REACH, label: "The most the person's reach allows" },
            ...tiersOffered(sandbox.data, value).map((tier) => ({ value: tier, label: tier })),
          ]}
          onValueChange={(next) => {
            onChange(TIERS.find((tier) => tier === next) ?? null);
          }}
        />
      )}
    </Field>
  );
}

export interface SandboxProfileDialogProps {
  /** The profile to edit; absent, the dialog adds one. */
  readonly profile?: SandboxProfile;
  /** Told once the write landed. */
  readonly onSaved: () => void;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function SandboxProfileDialog({
  profile,
  onSaved,
  onFailed,
  onClose,
}: SandboxProfileDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<ProfileDraft>(() =>
    profile === undefined ? NEW_PROFILE : draftOf(profile),
  );
  const scope = profile === undefined ? 'add sandbox profile' : 'save sandbox profile';
  const save = useMutation({
    mutationFn: ({ name, ...values }: { name: string } & ReturnType<typeof valuesOf>) =>
      profile === undefined
        ? api.createSandboxProfile({ name, ...values })
        : api.editSandboxProfile(name, values),
    onError: (error, { name }) => {
      onFailed({ error, scope, about: `${scope} ${name}` });
    },
    onSettled: () => {
      void readAgain(queryClient, sandboxProfilesKey);
    },
  });
  const placed = (error: unknown) => placeRefusal(error, refusedFieldFromError(error), MEMBERS);
  const refusal = placed(save.error);
  const textOf = (member: Exclude<Member, 'network'>) => ({
    value: draft[member],
    autoComplete: 'off',
    onChange: ({ target }: { readonly target: { readonly value: string } }) => {
      setDraft((held) => ({ ...held, [member]: target.value }));
    },
  });

  return (
    <FormDialog
      title={profile === undefined ? 'Add a sandbox profile' : `Edit ${profile.name}`}
      refreshNoun="the sandbox"
      submitLabel={profile === undefined ? 'Create' : 'Save'}
      pendingLabel={profile === undefined ? 'Creating' : 'Saving'}
      submitDisabled={draft.name === '' || draft.idle_seconds === ''}
      errorScope={scope}
      failureShownInBody={(error) => (placed(error)?.member ?? null) !== null}
      onSubmit={async () => {
        await save.mutateAsync({ name: draft.name, ...valuesOf(draft) });
        onSaved();
      }}
      onClose={onClose}
    >
      <div className="tai-stack">
        <Field
          label="Name"
          description="Letters, digits, _ and -, at most 64. It never changes."
          error={refusalUnder(refusal, 'name')}
        >
          <TextInput {...textOf('name')} readOnly={profile !== undefined} />
        </Field>
        <Field label="Description" error={refusalUnder(refusal, 'description')}>
          <TextInput {...textOf('description')} />
        </Field>
        <NetworkField
          value={draft.network}
          onChange={(network) => {
            setDraft((held) => ({ ...held, network }));
          }}
          error={refusalUnder(refusal, 'network')}
        />
        <Field label="CPU" error={refusalUnder(refusal, 'cpu')}>
          <NumberInput {...textOf('cpu')} min={0} step="any" placeholder={PROVIDER_DEFAULT} />
        </Field>
        <Field label="Memory (MiB)" error={refusalUnder(refusal, 'memory_mb')}>
          <NumberInput {...textOf('memory_mb')} min={1} step={1} placeholder={PROVIDER_DEFAULT} />
        </Field>
        <Field
          label="Disk class"
          description="A class named on the provider's page."
          error={refusalUnder(refusal, 'disk_class')}
        >
          <TextInput {...textOf('disk_class')} placeholder={PROVIDER_DEFAULT} />
        </Field>
        <Field label="Idle (seconds)" error={refusalUnder(refusal, 'idle_seconds')}>
          <NumberInput {...textOf('idle_seconds')} min={1} step={1} />
        </Field>
      </div>
    </FormDialog>
  );
}
