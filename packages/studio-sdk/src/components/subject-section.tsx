/**
 * The optional-subject sub-form shared by every form that keys a run's state to a
 * conversation subject (the add-schedule dialog, the tool run panel and the hook form). A
 * collapsible block whose target / kind / key fields render only while expanded. The error
 * shows whether the block is open or closed, since a closed block still holds its values.
 *
 * Presentational and prop-driven, like {@link ExecutionKeyPicker}: the host feature owns
 * the conversation-targets query (the SDK holds no data-fetching library) and hands the read
 * in as `targets`; the Target field draws its four states. {@link useSubjectFields} owns the
 * field state; the host feature wraps it with its own targets query under its own query-key
 * namespace. The
 * caption and the two placeholders are the only copy that differs between hosts, so they
 * are props. The key is a plain text field by default; a host whose key is computed (an
 * expression over an event, say) hands its own key field in instead.
 */
import type { StateSubject } from '@tai42/api-client';
import { type ReactNode, useState } from 'react';

import { errorMessage } from '../errors';
import { Field } from './field';
import { TextInput } from './inputs';
import { ErrorState } from './primitives';
import { SearchableSelect } from './searchable-select';

/** One conversation-target option: `target_kind:target_name` value, `kind · name` label. */
export interface SubjectTargetOption {
  readonly value: string;
  readonly label: string;
}

/** The message a partially-filled subject is refused with (all three fields or none). */
export const SUBJECT_INCOMPLETE_MESSAGE = 'A subject needs a target, a kind, and a key.';

/** Map the conversation routes read to the target select's options: one option per
 * distinct target, in first-seen order, since several routes may share a target. */
export function toSubjectTargetOptions(
  routes: readonly { readonly target_kind: string; readonly target_name: string }[],
): SubjectTargetOption[] {
  const byValue = new Map<string, SubjectTargetOption>();
  for (const route of routes) {
    const value = `${route.target_kind}:${route.target_name}`;
    if (!byValue.has(value)) {
      byValue.set(value, { value, label: `${route.target_kind} · ${route.target_name}` });
    }
  }
  return [...byValue.values()];
}

/**
 * Build a {@link StateSubject} from the sub-form values: `null` when untouched (no
 * subject), a subject when target, kind and key are all set, or a loud failure when only
 * some are — never a silently dropped partial subject. The target splits on its FIRST
 * colon, so a target name may itself contain one.
 */
export function buildSubject(v: {
  readonly target: string;
  readonly kind: string;
  readonly key: string;
}): { ok: true; subject: StateSubject | null } | { ok: false; message: string } {
  const touched = v.target !== '' || v.kind.trim() !== '' || v.key.trim() !== '';
  if (!touched) return { ok: true, subject: null };
  const separator = v.target.indexOf(':');
  const targetKind = separator < 0 ? '' : v.target.slice(0, separator);
  const targetName = separator < 0 ? '' : v.target.slice(separator + 1);
  if (targetKind === '' || targetName === '' || v.kind.trim() === '' || v.key.trim() === '') {
    return { ok: false, message: SUBJECT_INCOMPLETE_MESSAGE };
  }
  // The target is chosen from the conversation-routes options, so its kind is one of the
  // route target kinds; the value carries it as text and this narrows it to the subject's
  // union without a runtime schema (the SDK holds no api-client value import).
  return {
    ok: true,
    subject: {
      target_kind: targetKind as StateSubject['target_kind'],
      target_name: targetName,
      kind: v.kind.trim(),
      key: v.key.trim(),
    },
  };
}

/** Subject field state + setters + the collapse toggle. The host feature owns the
 *  open-gated conversation-targets query and hands it to the section as `targets`. */
export function useSubjectFields() {
  const [target, setTarget] = useState('');
  const [kind, setKind] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  return { target, setTarget, kind, setKind, key, setKey, error, setError, open, setOpen };
}

/** The conversation-targets read a host hands the section: the routes it lists. */
export interface SubjectTargetsRead {
  readonly data:
    | {
        readonly items: readonly {
          readonly target_kind: string;
          readonly target_name: string;
        }[];
      }
    | undefined;
  /** No list is known yet. */
  readonly isPending: boolean;
  /** The opening read failed: no list is known. */
  readonly isLoadingError: boolean;
  readonly error: unknown;
  readonly refetch: () => Promise<unknown>;
}

/** What every subject section takes, whatever its key field. */
export interface SubjectSectionSharedProps {
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly target: string;
  readonly onTargetChange: (value: string) => void;
  readonly kind: string;
  readonly onKindChange: (value: string) => void;
  readonly error: string | null;
  readonly targets: SubjectTargetsRead;
  /** The block's descriptive caption, shown under the expanded header. */
  readonly caption: string;
  /** The target select's empty-choice placeholder. */
  readonly targetPlaceholder: string;
}

/** The TEXT key: the section draws a "Subject key" text field over `subjectKey`. */
export interface SubjectSectionTextKeyProps extends SubjectSectionSharedProps {
  readonly subjectKey: string;
  readonly onKeyChange: (value: string) => void;
  /** The Subject key field's helper description. */
  readonly subjectKeyDescription: string;
}

/** The HOST'S key: the section draws `keyField` where the key goes, labelled by the host. */
export interface SubjectSectionKeyFieldProps extends SubjectSectionSharedProps {
  readonly keyField: ReactNode;
}

/** What `SubjectSection` accepts: exactly one of the two key shapes. */
export type SubjectSectionProps =
  | (SubjectSectionTextKeyProps & { readonly keyField?: undefined })
  | (SubjectSectionKeyFieldProps & {
      readonly subjectKey?: undefined;
      readonly onKeyChange?: undefined;
      readonly subjectKeyDescription?: undefined;
    });

function SubjectKeyField(props: SubjectSectionProps): ReactNode {
  if (props.onKeyChange === undefined) return props.keyField;
  const { subjectKey, onKeyChange, subjectKeyDescription } = props;
  return (
    <Field label="Subject key" description={subjectKeyDescription}>
      <TextInput
        value={subjectKey}
        placeholder="e.g. a-42"
        onChange={(event) => {
          onKeyChange(event.target.value);
        }}
      />
    </Field>
  );
}

/** The Target field: the targets while loading, its failure with Retry, none, or the list. */
function SubjectTargetField({
  targets,
  target,
  onTargetChange,
  targetPlaceholder,
}: {
  readonly targets: SubjectTargetsRead;
  readonly target: string;
  readonly onTargetChange: (value: string) => void;
  readonly targetPlaceholder: string;
}): ReactNode {
  if (targets.isLoadingError) {
    return (
      <Field label="Target" group>
        <ErrorState message={errorMessage(targets.error)} onRetry={() => void targets.refetch()} />
      </Field>
    );
  }
  const options = toSubjectTargetOptions(targets.data?.items ?? []);
  if (!targets.isPending && options.length === 0) {
    return (
      <Field label="Target" group>
        <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>
          No conversation targets exist yet.
        </p>
      </Field>
    );
  }
  return (
    <Field label="Target">
      <SearchableSelect
        value={target}
        onValueChange={onTargetChange}
        aria-label="Subject target"
        placeholder={targets.isPending ? 'Loading targets…' : targetPlaceholder}
        disabled={targets.isPending}
        options={options}
        searchLabel="Search targets"
      />
    </Field>
  );
}

export function SubjectSection(props: SubjectSectionProps): ReactNode {
  const {
    open,
    onToggle,
    target,
    onTargetChange,
    kind,
    onKindChange,
    error,
    targets,
    caption,
    targetPlaceholder,
  } = props;
  return (
    <div>
      <button
        type="button"
        className="tai-btn tai-btn-ghost"
        aria-expanded={open}
        onClick={onToggle}
      >
        Subject (optional)
      </button>
      {open ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--tai-space-3)',
            marginTop: 'var(--tai-space-3)',
          }}
        >
          <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>{caption}</p>
          <SubjectTargetField
            targets={targets}
            target={target}
            onTargetChange={onTargetChange}
            targetPlaceholder={targetPlaceholder}
          />
          <Field
            label="Subject kind"
            description="The subject family the state declares (e.g. person)."
          >
            <TextInput
              value={kind}
              placeholder="e.g. person"
              onChange={(event) => {
                onKindChange(event.target.value);
              }}
            />
          </Field>
          <SubjectKeyField {...props} />
        </div>
      ) : null}
      {error !== null ? (
        <p
          role="alert"
          style={{ margin: 'var(--tai-space-3) 0 0', color: 'var(--tai-color-err-text)' }}
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
