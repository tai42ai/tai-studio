/**
 * The "Limits…" dialog of a person: "Limits for <name>", a row per setting of
 * `GET /api/limits/{person}`, each blank or unset at the deployment default (its placeholder)
 * with "Use default" clearing an override; "Save" writes `PUT /api/limits/{person}`
 * with the rows the administrator changed and closes; every other row shows what is stored
 * as of the newest read. A refused save keeps the dialog open with the server's text under
 * the rows it names, or once under the rows where it names none, reads the limits again (it
 * may have landed), and is told to the host for once the dialog is gone. The hours
 * take any fraction, so a stored lifetime of no whole hours never blocks a save.
 */
import type { EnvironmentReach, NetworkReach, PersonLimits } from '@tai42/api-client';
import {
  ActionButton,
  Button,
  Checkbox,
  Dialog,
  errorMessage,
  ErrorState,
  Field,
  FormReadyScope,
  NumberInput,
  readAgain,
  Select,
  Skeleton,
  useApi,
  useFormReadiness,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { personLimitsKey } from './keys';
import {
  DEFAULT_DRAFT,
  defaultPlaceholders,
  draftOf,
  editedMembers,
  ENVIRONMENT_LABEL,
  type LimitMember,
  type LimitsDraft,
  membersNamedBy,
  NETWORK_LABEL,
  versionSizeText,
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

/** The on/off rows. */
const SWITCH_ROW = {
  publish_not_live: {
    label: 'Publish without going live',
    description:
      'A preview link before visitors see a version. An app gets one test copy, not counted here.',
  },
  share_with_everyone: {
    label: 'Share with everyone',
    description:
      'Off: this person shares with named people only; what they shared with everyone before stays shared',
  },
} as const;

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

/** A row of one control: its field, what stands beside it, then its "Use default". */
function MemberRow({
  label,
  description,
  error,
  note,
  held,
  onDefault,
  children,
}: {
  readonly label: string;
  readonly description?: string;
  readonly error: string | undefined;
  readonly note?: string;
  readonly held: boolean;
  readonly onDefault: () => void;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <Field label={label} description={description} error={error} group>
      <div className="tai-row">
        {children}
        {note === undefined ? null : <span className="tai-muted">{note}</span>}
        <UseDefault label={label} held={held} onClick={onDefault} />
      </div>
    </Field>
  );
}

/**
 * How often a row was put back to its default, the `key` of its number boxes: a box whose value was
 * the default already is told of no change, and keeps a text that is no number unless drawn anew.
 */
function useResets(): readonly [count: number, reset: () => void] {
  const [count, setCount] = useState(0);
  return [
    count,
    () => {
      setCount((made) => made + 1);
    },
  ];
}

interface RowsProps {
  readonly draft: LimitsDraft;
  readonly edit: (change: Partial<LimitsDraft>) => void;
  readonly placeholders: Record<LimitMember, string>;
  readonly errors: Partial<Record<LimitMember, string>>;
  /** A save is in flight: every row keeps its value, and the control in use the focus. */
  readonly held: boolean;
}

type NumberMember =
  | 'max_open_sessions'
  | 'max_agents'
  | 'max_publications'
  | 'max_apps'
  | 'max_publication_version_bytes';

interface NumberRowProps extends RowsProps {
  readonly member: NumberMember;
  readonly label: string;
}

function NumberRow({
  member,
  label,
  description,
  min,
  step,
  unit,
  ...props
}: NumberRowProps & {
  readonly description?: string;
  readonly min: number;
  readonly step: number | 'any';
  readonly unit?: string;
}): ReactNode {
  const { draft, edit, placeholders, errors, held } = props;
  const [resets, reset] = useResets();
  return (
    <MemberRow
      label={label}
      description={description}
      error={errors[member]}
      note={unit}
      held={held}
      onDefault={() => {
        edit({ [member]: DEFAULT_DRAFT[member] });
        reset();
      }}
    >
      <Field label={label} hideLabel>
        <NumberInput
          key={resets}
          min={min}
          step={step}
          value={draft[member]}
          placeholder={placeholders[member]}
          readOnly={held}
          onChange={(event) => {
            edit({ [member]: event.target.value });
          }}
        />
      </Field>
    </MemberRow>
  );
}

function CountRow(props: NumberRowProps): ReactNode {
  return <NumberRow {...props} min={1} step={1} />;
}

/** The size row: MiB of any fraction, so a stored size of no whole MiB never blocks a save. */
function LargestVersionRow({
  limits,
  ...rows
}: RowsProps & { readonly limits: PersonLimits }): ReactNode {
  const largest = versionSizeText(limits.defaults.max_publication_version_bytes);
  return (
    <NumberRow
      {...rows}
      member="max_publication_version_bytes"
      label="Largest version"
      description={`At most ${largest}, the deployment's largest version.`}
      min={0}
      step="any"
      unit="MiB"
    />
  );
}

function LifetimeRow({ draft, edit, placeholders, errors, held }: RowsProps): ReactNode {
  const lifetime = draft.max_lifetime_seconds;
  const [resets, reset] = useResets();
  return (
    <Field label="Longest session" error={errors.max_lifetime_seconds} group>
      <div className="tai-row">
        <Field label="Longest session days" hideLabel>
          <NumberInput
            key={resets}
            min={0}
            value={lifetime.days}
            // Typed hours alone are the whole lifetime: the default counts for nothing then.
            placeholder={
              lifetime.hours.trim() === '' ? placeholders.max_lifetime_seconds : undefined
            }
            readOnly={held}
            onChange={(event) => {
              edit({
                max_lifetime_seconds: { ...lifetime, days: event.target.value },
              });
            }}
          />
        </Field>
        <span className="tai-muted">days</span>
        <Field label="Longest session hours" hideLabel>
          <NumberInput
            key={resets}
            min={0}
            step="any"
            value={lifetime.hours}
            readOnly={held}
            onChange={(event) => {
              edit({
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
            edit({ max_lifetime_seconds: DEFAULT_DRAFT.max_lifetime_seconds });
            reset();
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
  const { draft, edit, placeholders, errors, held } = props;
  const { label, description, options } = REACH_ROW[member];
  return (
    <MemberRow
      label={label}
      description={description}
      error={errors[member]}
      held={held}
      onDefault={() => {
        edit({ [member]: DEFAULT_DRAFT[member] });
      }}
    >
      <Field label={label} hideLabel>
        <Select
          options={options}
          value={draft[member]}
          placeholder={placeholders[member]}
          // No save starts from here, so it holds no focus to lose.
          disabled={held}
          onValueChange={(next) => {
            const option = options.find((candidate) => candidate.value === next);
            if (option !== undefined) edit({ [member]: option.value });
          }}
        />
      </Field>
    </MemberRow>
  );
}

function SwitchRow({
  member,
  limits,
  ...props
}: RowsProps & {
  readonly member: keyof typeof SWITCH_ROW;
  readonly limits: PersonLimits;
}): ReactNode {
  const { draft, edit, placeholders, errors, held } = props;
  const { label, description } = SWITCH_ROW[member];
  const own = draft[member];
  return (
    <MemberRow
      label={label}
      description={description}
      error={errors[member]}
      note={own === null ? placeholders[member] : undefined}
      held={held}
      onDefault={() => {
        edit({ [member]: DEFAULT_DRAFT[member] });
      }}
    >
      <Field label={label} hideLabel>
        <Checkbox
          checked={own ?? limits.defaults[member]}
          aria-disabled={held}
          onCheckedChange={(checked) => {
            edit({ [member]: checked });
          }}
        />
      </Field>
    </MemberRow>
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
  const queryClient = useQueryClient();
  const [edits, setEdits] = useState<Partial<LimitsDraft>>({});
  const readiness = useFormReadiness();
  const save = useMutation({
    mutationFn: () => api.setLimits(person, editedMembers(edits)),
    onSuccess: onSaved,
    onError: (error) => {
      void readAgain(queryClient, personLimitsKey(person));
      onFailed({ error, scope: SAVE_SCOPE, about: `save the limits of ${name}` });
    },
  });
  const refusal = save.error === null ? null : errorMessage(save.error);
  const named = refusal === null ? [] : membersNamedBy(refusal);
  const errors: Partial<Record<LimitMember, string>> = {};
  if (refusal !== null) for (const member of named) errors[member] = refusal;
  const rows: RowsProps = {
    draft: { ...draftOf(limits.override), ...edits },
    edit: (change) => {
      setEdits((made) => ({ ...made, ...change }));
    },
    placeholders: defaultPlaceholders(limits),
    errors,
    held: save.isPending,
  };
  return (
    <form
      className="tai-stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (readiness.ready) save.mutate();
      }}
    >
      <FormReadyScope value={readiness.hold}>
        <CountRow {...rows} member="max_open_sessions" label="Open sessions" />
        <CountRow {...rows} member="max_agents" label="Agents" />
        <CountRow {...rows} member="max_publications" label="Publications" />
        <CountRow {...rows} member="max_apps" label="Apps" />
        <LargestVersionRow {...rows} limits={limits} />
        <SwitchRow {...rows} member="publish_not_live" limits={limits} />
        <LifetimeRow {...rows} />
        <ReachRow {...rows} member="network_reach" />
        <ReachRow {...rows} member="environment_reach" />
        <SwitchRow {...rows} member="share_with_everyone" limits={limits} />
      </FormReadyScope>
      {save.error !== null && named.length === 0 ? (
        <WriteFailure error={save.error} scope={SAVE_SCOPE} />
      ) : null}
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          aria-disabled={!readiness.ready}
          pending={save.isPending}
          pendingLabel="Saving"
        >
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
