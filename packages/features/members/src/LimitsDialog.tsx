/**
 * The "Limits…" dialog of a person: "Limits for <name>", seven rows over
 * `GET /api/limits/{person}` — four numbers, the network reach, the environment reach
 * and the disk class — each blank or unset at the deployment default (its placeholder)
 * with "Use default" clearing an override; "Save" writes `PUT /api/limits/{person}`
 * with the rows the administrator changed and closes. A refused save keeps the dialog
 * open with the server's text under the rows it names, or once under the rows where it
 * names none, and is told to the host for once the dialog is gone. The minutes and the hours take any fraction, so a stored value of no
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
  type WriteLineEnds,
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

function reachOptions<V extends string>(
  labels: Record<V, string>,
): readonly { readonly value: V; readonly label: string }[] {
  return (Object.keys(labels) as V[]).map((value) => ({ value, label: labels[value] }));
}

/** The reach rows: each a choice among its label record's words, blank at the default. */
const REACH_ROW = {
  network_reach: {
    label: 'Network',
    description:
      "Platform tools only: sessions this person opens from now on reach the platform's tools, the services of the installed agent engines and the model service each session signs in to, nothing else",
    options: reachOptions<NetworkReach>(NETWORK_LABEL),
  },
  environment_reach: {
    label: 'Environment',
    description:
      "Base image only: agents this person saves or opens from now on run their kind's base image as it is, with no packages and no image of their own",
    options: reachOptions<EnvironmentReach>(ENVIRONMENT_LABEL),
  },
} as const;

const DISK_CLASS_LINE =
  "The provider's class for the saved disks of sessions this person opens from now on; a class the installed provider does not offer refuses those sessions at their open";

const SAVE_SCOPE = 'save limits';

export interface LimitsDialogProps {
  /** The member id or principal id the server resolves to the person's row. */
  readonly person: string;
  /** The person's name in the title: an email or a display name. */
  readonly name: string;
  readonly onSaved: () => void;
  /** Told a refused write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

function UseDefault({
  label,
  onClick,
  held,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly held: boolean;
}): ReactNode {
  return (
    <ActionButton
      type="button"
      className="tai-link tai-link-button"
      aria-label={`Use default ${label}`}
      aria-disabled={held}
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
  /** A save is in flight: every row keeps its value, and the control in use the focus. */
  readonly held: boolean;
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
  const { draft, setDraft, placeholders, errors, held } = props;
  return (
    <Field label={label} error={errors[member]} group>
      <div className="tai-row">
        <Field label={label} hideLabel>
          <NumberInput
            min={NUMBER_RULE[member].min}
            step={NUMBER_RULE[member].step}
            value={draft[member]}
            placeholder={placeholders[member]}
            readOnly={held}
            onChange={(event) => {
              setDraft({ ...draft, [member]: event.target.value });
            }}
          />
        </Field>
        {unit === undefined ? null : <span className="tai-muted">{unit}</span>}
        <UseDefault
          label={label}
          held={held}
          onClick={() => {
            setDraft({ ...draft, [member]: DEFAULT_DRAFT[member] });
          }}
        />
      </div>
    </Field>
  );
}

function LifetimeRow({ draft, setDraft, placeholders, errors, held }: RowsProps): ReactNode {
  const lifetime = draft.max_lifetime_seconds;
  return (
    <Field label="Longest session" error={errors.max_lifetime_seconds} group>
      <div className="tai-row">
        <Field label="Longest session days" hideLabel>
          <NumberInput
            min={0}
            value={lifetime.days}
            placeholder={placeholders.max_lifetime_seconds}
            readOnly={held}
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
            readOnly={held}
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
          held={held}
          onClick={() => {
            setDraft({ ...draft, max_lifetime_seconds: DEFAULT_DRAFT.max_lifetime_seconds });
          }}
        />
      </div>
    </Field>
  );
}

function ReachRow({
  member,
  ...props
}: RowsProps & { readonly member: keyof typeof REACH_ROW }): ReactNode {
  const { draft, setDraft, placeholders, errors, held } = props;
  const { label, description, options } = REACH_ROW[member];
  return (
    <Field label={label} description={description} error={errors[member]} group>
      <div className="tai-row">
        <Field label={label} hideLabel>
          <Select
            options={options}
            value={draft[member]}
            placeholder={placeholders[member]}
            // No save starts from here, so it holds no focus to lose.
            disabled={held}
            onValueChange={(next) => {
              const option = options.find((candidate) => candidate.value === next);
              if (option !== undefined) setDraft({ ...draft, [member]: option.value });
            }}
          />
        </Field>
        <UseDefault
          label={label}
          held={held}
          onClick={() => {
            setDraft({ ...draft, [member]: DEFAULT_DRAFT[member] });
          }}
        />
      </div>
    </Field>
  );
}

function DiskClassRow({ draft, setDraft, placeholders, errors, held }: RowsProps): ReactNode {
  return (
    <Field label="Disk class" description={DISK_CLASS_LINE} error={errors.disk_class} group>
      <div className="tai-row">
        <Field label="Disk class" hideLabel>
          <TextInput
            value={draft.disk_class}
            placeholder={placeholders.disk_class}
            readOnly={held}
            onChange={(event) => {
              setDraft({ ...draft, disk_class: event.target.value });
            }}
          />
        </Field>
        <UseDefault
          label="Disk class"
          held={held}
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
  name,
  limits,
  onSaved,
  onFailed,
  onClose,
}: LimitsDialogProps & { readonly limits: PersonLimits }): ReactNode {
  const api = useApi();
  const [draft, setDraft] = useState<LimitsDraft>(() => draftOf(limits.override));
  const save = useMutation({
    mutationFn: () => api.setLimits(person, changedMembers(limits.override, draft)),
    onSuccess: onSaved,
    onError: (error) => {
      onFailed({ error, scope: SAVE_SCOPE, about: `save the limits of ${name}` });
    },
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
    held: save.isPending,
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
      <ReachRow {...rows} member="network_reach" />
      <ReachRow {...rows} member="environment_reach" />
      <DiskClassRow {...rows} />
      {save.error !== null && named.length === 0 ? (
        <WriteFailure error={save.error} scope={SAVE_SCOPE} />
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

export function LimitsDialog({
  person,
  name,
  onSaved,
  onFailed,
  onClose,
}: LimitsDialogProps): ReactNode {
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
    body = (
      <LimitsForm
        person={person}
        name={name}
        limits={limits.data}
        onSaved={onSaved}
        onFailed={onFailed}
        onClose={onClose}
      />
    );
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
