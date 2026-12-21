/**
 * The "Limits…" dialog of a person: "Limits for <name>", seven rows over
 * `GET /api/limits/{person}` — four numbers, the network reach, the environment reach
 * and the disk class — each blank or unset at the deployment default (its placeholder)
 * with "Use default" clearing an override; "Save" writes `PUT /api/limits/{person}`
 * with the rows the administrator changed and closes. A refused save keeps the dialog
 * open with the server's text under the rows it names, or once under the rows where it
 * names none. The minutes and the hours take any fraction, so a stored value of no
 * whole unit never blocks a save.
 */
import type { EnvironmentReach, NetworkReach, PersonLimits } from '@tai42/api-client';
import {
  ActionButton,
  Button,
  Dialog,
  errorMessage,
  ErrorState,
  Field,
  NumberInput,
  Select,
  Skeleton,
  TextInput,
  useApi,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { personLimitsKey } from './keys';
import {
  changedMembers,
  DEFAULT_DRAFT,
  defaultPlaceholders,
  draftOf,
  ENVIRONMENT_LABEL,
  type LimitMember,
  type LimitsDraft,
  membersNamedBy,
  NETWORK_LABEL,
} from './limits-form';

const NETWORK_LINE =
  "Platform tools only: sessions this person opens from now on reach the platform's tools, the services of the installed agent engines and the model service each session signs in to, nothing else";

const NETWORK_OPTIONS = (Object.keys(NETWORK_LABEL) as NetworkReach[]).map((value) => ({
  value,
  label: NETWORK_LABEL[value],
}));

const ENVIRONMENT_LINE =
  "Base image only: agents this person saves from now on run their kind's base image as it is, with no packages and no image of their own";

const ENVIRONMENT_OPTIONS = (Object.keys(ENVIRONMENT_LABEL) as EnvironmentReach[]).map((value) => ({
  value,
  label: ENVIRONMENT_LABEL[value],
}));

const DISK_CLASS_LINE =
  "The provider's class for the saved disks of sessions this person opens from now on; a class the installed provider does not offer refuses those sessions at their open";

export interface LimitsDialogProps {
  /** The member id or principal id the server resolves to the person's row. */
  readonly person: string;
  /** The person's name in the title: an email or a display name. */
  readonly name: string;
  readonly onSaved: () => void;
  readonly onClose: () => void;
}

function UseDefault({
  label,
  onClick,
  disabled,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled: boolean;
}): ReactNode {
  return (
    <ActionButton
      type="button"
      className="tai-link tai-link-button"
      aria-label={`Use default ${label}`}
      disabled={disabled}
      onClick={onClick}
    >
      Use default
    </ActionButton>
  );
}

interface RowsProps {
  readonly draft: LimitsDraft;
  readonly setDraft: (next: LimitsDraft) => void;
  readonly placeholders: Record<LimitMember, string>;
  readonly errors: Partial<Record<LimitMember, string>>;
  readonly disabled: boolean;
}

/** A count takes whole numbers from 1; the idle shutdown takes any positive number of minutes. */
const NUMBER_RULE = {
  max_open_sessions: { min: 1, step: 1 },
  max_agents: { min: 1, step: 1 },
  idle_shutdown_seconds: { min: 0, step: 'any' },
} as const;

function CountRow({
  member,
  label,
  unit,
  ...props
}: RowsProps & {
  readonly member: keyof typeof NUMBER_RULE;
  readonly label: string;
  readonly unit?: string;
}): ReactNode {
  const { draft, setDraft, placeholders, errors, disabled } = props;
  return (
    <Field label={label} error={errors[member]} group>
      <div className="tai-row">
        <Field label={label} hideLabel>
          <NumberInput
            min={NUMBER_RULE[member].min}
            step={NUMBER_RULE[member].step}
            value={draft[member]}
            placeholder={placeholders[member]}
            disabled={disabled}
            onChange={(event) => {
              setDraft({ ...draft, [member]: event.target.value });
            }}
          />
        </Field>
        {unit === undefined ? null : <span className="tai-muted">{unit}</span>}
        <UseDefault
          label={label}
          disabled={disabled}
          onClick={() => {
            setDraft({ ...draft, [member]: DEFAULT_DRAFT[member] });
          }}
        />
      </div>
    </Field>
  );
}

function LifetimeRow({ draft, setDraft, placeholders, errors, disabled }: RowsProps): ReactNode {
  const lifetime = draft.max_lifetime_seconds;
  return (
    <Field label="Longest session" error={errors.max_lifetime_seconds} group>
      <div className="tai-row">
        <Field label="Longest session days" hideLabel>
          <NumberInput
            min={0}
            value={lifetime.days}
            placeholder={placeholders.max_lifetime_seconds}
            disabled={disabled}
            onChange={(event) => {
              setDraft({
                ...draft,
                max_lifetime_seconds: { ...lifetime, days: event.target.value },
              });
            }}
          />
        </Field>
        <span className="tai-muted">days</span>
        <Field label="Longest session hours" hideLabel>
          <NumberInput
            min={0}
            step="any"
            value={lifetime.hours}
            disabled={disabled}
            onChange={(event) => {
              setDraft({
                ...draft,
                max_lifetime_seconds: { ...lifetime, hours: event.target.value },
              });
            }}
          />
        </Field>
        <span className="tai-muted">hours</span>
        <UseDefault
          label="Longest session"
          disabled={disabled}
          onClick={() => {
            setDraft({ ...draft, max_lifetime_seconds: DEFAULT_DRAFT.max_lifetime_seconds });
          }}
        />
      </div>
    </Field>
  );
}

function NetworkRow({ draft, setDraft, placeholders, errors, disabled }: RowsProps): ReactNode {
  return (
    <Field label="Network" description={NETWORK_LINE} error={errors.network_reach} group>
      <div className="tai-row">
        <Field label="Network" hideLabel>
          <Select
            options={NETWORK_OPTIONS}
            value={draft.network_reach}
            placeholder={placeholders.network_reach}
            disabled={disabled}
            onValueChange={(next) => {
              if (next === 'open' || next === 'tools-only')
                setDraft({ ...draft, network_reach: next });
            }}
          />
        </Field>
        <UseDefault
          label="Network"
          disabled={disabled}
          onClick={() => {
            setDraft({ ...draft, network_reach: '' });
          }}
        />
      </div>
    </Field>
  );
}

function EnvironmentRow({ draft, setDraft, placeholders, errors, disabled }: RowsProps): ReactNode {
  return (
    <Field
      label="Environment"
      description={ENVIRONMENT_LINE}
      error={errors.environment_reach}
      group
    >
      <div className="tai-row">
        <Field label="Environment" hideLabel>
          <Select
            options={ENVIRONMENT_OPTIONS}
            value={draft.environment_reach}
            placeholder={placeholders.environment_reach}
            disabled={disabled}
            onValueChange={(next) => {
              if (next === 'custom' || next === 'base')
                setDraft({ ...draft, environment_reach: next });
            }}
          />
        </Field>
        <UseDefault
          label="Environment"
          disabled={disabled}
          onClick={() => {
            setDraft({ ...draft, environment_reach: DEFAULT_DRAFT.environment_reach });
          }}
        />
      </div>
    </Field>
  );
}

function DiskClassRow({ draft, setDraft, placeholders, errors, disabled }: RowsProps): ReactNode {
  return (
    <Field label="Disk class" description={DISK_CLASS_LINE} error={errors.disk_class} group>
      <div className="tai-row">
        <Field label="Disk class" hideLabel>
          <TextInput
            value={draft.disk_class}
            placeholder={placeholders.disk_class}
            disabled={disabled}
            onChange={(event) => {
              setDraft({ ...draft, disk_class: event.target.value });
            }}
          />
        </Field>
        <UseDefault
          label="Disk class"
          disabled={disabled}
          onClick={() => {
            setDraft({ ...draft, disk_class: DEFAULT_DRAFT.disk_class });
          }}
        />
      </div>
    </Field>
  );
}

function LimitsForm({
  person,
  limits,
  onSaved,
  onClose,
}: Omit<LimitsDialogProps, 'name'> & { readonly limits: PersonLimits }): ReactNode {
  const api = useApi();
  const [draft, setDraft] = useState<LimitsDraft>(() => draftOf(limits.override));
  const save = useMutation({
    mutationFn: () => api.setLimits(person, changedMembers(limits.override, draft)),
    onSuccess: onSaved,
  });
  const refusal = save.error === null ? null : errorMessage(save.error);
  const named = refusal === null ? [] : membersNamedBy(refusal);
  const errors: Partial<Record<LimitMember, string>> = {};
  if (refusal !== null) for (const member of named) errors[member] = refusal;
  const rows: RowsProps = {
    draft,
    setDraft,
    placeholders: defaultPlaceholders(limits),
    errors,
    disabled: save.isPending,
  };
  return (
    <form
      className="tai-stack"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <CountRow {...rows} member="max_open_sessions" label="Open sessions" />
      <CountRow {...rows} member="max_agents" label="Agents" />
      <LifetimeRow {...rows} />
      <CountRow {...rows} member="idle_shutdown_seconds" label="Idle shutdown" unit="minutes" />
      <NetworkRow {...rows} />
      <EnvironmentRow {...rows} />
      <DiskClassRow {...rows} />
      {save.error !== null && named.length === 0 ? (
        <WriteFailure error={save.error} scope="save limits" />
      ) : null}
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" pending={save.isPending} pendingLabel="Saving">
          Save
        </Button>
      </div>
    </form>
  );
}

export function LimitsDialog({ person, name, onSaved, onClose }: LimitsDialogProps): ReactNode {
  const api = useApi();
  const limits = useQuery({
    queryKey: personLimitsKey(person),
    queryFn: ({ signal }) => api.getLimits(person, signal),
    gcTime: 0,
  });
  let body: ReactNode;
  if (limits.isPending) {
    body = <Skeleton height={240} />;
  } else if (limits.isLoadingError) {
    body = (
      <ErrorState message={errorMessage(limits.error)} onRetry={() => void limits.refetch()} />
    );
  } else {
    body = <LimitsForm person={person} limits={limits.data} onSaved={onSaved} onClose={onClose} />;
  }
  return (
    <Dialog
      title={`Limits for ${name}`}
      refreshReads={[limits]}
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {body}
    </Dialog>
  );
}
