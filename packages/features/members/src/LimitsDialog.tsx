/**
 * The "Limits…" dialog of a person: "Limits for <name>", five rows over
 * `GET /api/limits/{person}` — four numbers and the network reach — each blank or
 * unset at the deployment default (its placeholder) with "Use default" clearing an
 * override; "Save" writes `PUT /api/limits/{person}` with the rows the administrator
 * changed and closes. A refused save keeps the dialog open with the server's text
 * under the rows it names, or once under the rows where it names none. The minutes and
 * the hours take any fraction, so a stored value of no whole unit never blocks a save.
 */
import type { NetworkReach, PersonLimits } from '@tai42/api-client';
import {
  Button,
  Dialog,
  errorMessage,
  ErrorState,
  Field,
  NumberInput,
  Select,
  Skeleton,
  Spinner,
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
    <button
      type="button"
      className="tai-link tai-link-button"
      aria-label={`Use default ${label}`}
      disabled={disabled}
      onClick={onClick}
    >
      Use default
    </button>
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

function LimitsForm({
  person,
  limits,
  onSaved,
  onClose,
}: Omit<LimitsDialogProps, 'name'> & { readonly limits: PersonLimits }): ReactNode {
  const api = useApi();
  const [draft, setDraft] = useState<LimitsDraft>(() => draftOf(limits.override));
  const save = useMutation({
    mutationFn: () => api.setPersonLimits(person, changedMembers(limits.override, draft)),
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
      {save.error !== null && named.length === 0 ? (
        <WriteFailure error={save.error} scope="save limits" />
      ) : null}
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <Spinner label="Saving" /> : null}
          {save.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  );
}

export function LimitsDialog({ person, name, onSaved, onClose }: LimitsDialogProps): ReactNode {
  const api = useApi();
  const limits = useQuery({
    queryKey: personLimitsKey(person),
    queryFn: ({ signal }) => api.getPersonLimits(person, signal),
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
