/**
 * Picks the api key a stored record (a route, a hook, a trigger link, a schedule, a connector,
 * a publication) RUNS AS. Presentational and prop-driven — the host feature owns the api-key list
 * query and hands it in, so this component (and the SDK) stay free of a
 * data-fetching library, exactly as {@link ToolPicker} does.
 *
 * The `binding` decides what renders: nothing with access control off, a pending
 * control while the session's projection loads, and otherwise the keys of the
 * principal the session acts as — the only keys a record of theirs binds, an
 * administrator's included — plus the session's own identity when it is an api key
 * the list does not hold. A stored key those keys do not hold is flagged with what the
 * server will make of it, compared with the session's identity. The server decides
 * authorization; the host form shows the server's refusal of `runs_as` under the picker,
 * verbatim. A record that may run as no key offers the empty value first: `None`, or for a
 * publication, which then runs as its owner, `You (your account)`.
 */
import type { ServerOwnedPolicyClaim, TokensPayload } from '@tai42/api-client';
import { type ReactNode, useId } from 'react';

import { errorMessage, isForbiddenError } from '../errors';
import type { ExecutionKeyBinding, OwnIdentity } from '../hooks/useCapabilities';
import { Badge } from './badge';
import { useRegisterRefreshableRead } from './failed-refresh-notice';
import { Field } from './field';
import { ErrorState } from './primitives';
import { Select, type SelectOption } from './select';

/**
 * The subset of the api-key list query this picker reads. A caller's TanStack
 * `UseQueryResult<TokensPayload>` satisfies it structurally, so the SDK names no
 * query library.
 */
export interface ExecutionKeyQuery {
  readonly data: TokensPayload | undefined;
  readonly isPending: boolean;
  readonly isError: boolean;
  /** The opening read failed: no list is known. */
  readonly isLoadingError: boolean;
  /** A re-read failed over a list still known. */
  readonly isRefetchError: boolean;
  readonly error: unknown;
  readonly refetch: () => Promise<unknown>;
}

/** A string claim of a key's `policy_data`, or undefined where it holds none. */
function policyClaim(
  key: TokensPayload[number],
  claim: ServerOwnedPolicyClaim,
): string | undefined {
  const data = key.policy_data;
  if (typeof data !== 'object' || data === null) return undefined;
  const value = data[claim];
  return typeof value === 'string' ? value : undefined;
}

/** The mint's stable fingerprint (never key material). */
const keyFingerprint = (key: TokensPayload[number]): string | undefined =>
  policyClaim(key, 'key_fingerprint');

/** The principal a key belongs to: its owner claim, or the key itself where it names none. */
const keyOwner = (key: TokensPayload[number]): string =>
  policyClaim(key, 'owner_user_id') ?? key.user_id;

/** A key's label: its id, plus whichever of description / fingerprint it has. */
function keyLabel(key: TokensPayload[number]): string {
  const suffix = [key.description, keyFingerprint(key)]
    .filter((part) => part !== undefined && part !== '')
    .join(' · ');
  return suffix === '' ? key.user_id : `${key.user_id} — ${suffix}`;
}

/** The keys of `principal` the read answered, one per `user_id` (what a binding names), first occurrence wins. */
function ownKeys(query: ExecutionKeyQuery, principal: string): TokensPayload {
  const seen = new Set<string>();
  return (query.data ?? []).filter((key) => {
    if (keyOwner(key) !== principal || seen.has(key.user_id)) return false;
    seen.add(key.user_id);
    return true;
  });
}

/** Resolved, and holding no key of `principal`. */
function holdsNoOwnKey(query: ExecutionKeyQuery, principal: string): boolean {
  return query.data !== undefined && ownKeys(query, principal).length === 0;
}

/**
 * Whether the form has a key to send: always with access control off, never while the
 * projection is pending, and otherwise once the list read has answered (loaded, or
 * refused with a 403) and the picker holds a value, lists a key, or offers a key
 * session's own identity. Under a checked binding the picker renders its `Select`
 * exactly while the list read is pending, this holds, or the record may run as no key.
 */
export function canHoldExecutionKey(
  query: ExecutionKeyQuery,
  binding: ExecutionKeyBinding,
  value: string,
): boolean {
  if (binding.mode === 'unchecked') return true;
  if (binding.mode === 'pending') return false;
  return (
    (query.data !== undefined || isForbiddenError(query.error)) &&
    (value !== '' ||
      (query.data !== undefined && !holdsNoOwnKey(query, binding.own.principal)) ||
      binding.own.kind === 'key')
  );
}

/** The unlisted line's sentence for a stored key the key list does not hold. */
function unlistedKeyHint(value: string, own: OwnIdentity): string {
  if (own.kind === 'account') {
    return `${value} is not a listed key. The server accepts only an api key you own; any other value is refused on save.`;
  }
  return `${value} is not a listed key. The server accepts an unlisted key only when it is your own identity; any other value is refused on save.`;
}

/** The second line: what the comparison of the value with the session's identity shows, or undefined when it shows
 * nothing to say (a key session's own identity). */
function unlistedKeyNote(
  value: string,
  own: OwnIdentity,
): { readonly badge: string; readonly text: string } | undefined {
  if (value === own.userId) {
    return own.kind === 'account'
      ? {
          badge: 'not an api key',
          text: `${value} is this session's account, not an api key, so the server will refuse it on save.`,
        }
      : undefined;
  }
  return {
    badge: 'not your identity',
    text: `${value} is not this session's identity (${own.userId}), so the server will refuse it on save.`,
  };
}

/** The records a key picker binds. */
export type RunsAsRecordKind =
  'schedule' | 'hook' | 'trigger link' | 'route' | 'connector' | 'publication';

/** The field's label, as every form that binds a record's key reads it. */
export const RUNS_AS_LABEL = 'Runs as';

/** The line under the field: what the key is to the record. */
export function runsAsDescription(kind: RunsAsRecordKind): string {
  if (kind === 'publication') {
    return "Visitors' calls run as you. Pick a key of yours to run them under its grants instead.";
  }
  return `The key this ${kind} fires as; one of your keys.`;
}

/** The empty choice of a record that may run as no key: what it runs as then. */
function noKeyLabel(kind: RunsAsRecordKind): string {
  return kind === 'publication' ? 'You (your account)' : 'None';
}

const FORBIDDEN_NOTE =
  'This session cannot list api keys. Picking one needs read access to GET /api/auth/tokens-payload; ask an administrator to grant it.';
const KEY_EMPTY_NOTE =
  'No api keys of yours are listed. Mint one on the settings API-keys tab to run as a narrower key.';
const ACCOUNT_EMPTY_NOTE =
  'No api keys of yours are listed. You are signed in as an account, not an api key, so your own identity cannot be picked here. Mint a key on the settings API-keys tab first.';

/** The empty choice's value in the list, which draws an empty one as its placeholder; an id holds no space. */
const NO_KEY = ' ';

const MUTED_LINE = { margin: 0, color: 'var(--tai-color-text-muted)' } as const;

function MutedLine({ text }: { readonly text: string }): ReactNode {
  return (
    <p role="status" style={MUTED_LINE}>
      {text}
    </p>
  );
}

export interface ExecutionKeyPickerProps {
  /** The api-key list read the host feature owns and hands in. */
  readonly query: ExecutionKeyQuery;
  /** How the host form binds its key (`useExecutionKeyBinding()`). */
  readonly binding: ExecutionKeyBinding;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  /** The host form's refusal of the key, shown under the field whatever it renders. */
  readonly error?: string | undefined;
  /** The record the key is bound to, named in the line under the field. */
  readonly recordKind: RunsAsRecordKind;
  /** The record may run as no key: a first choice says so, picked while `value` is empty. */
  readonly optional?: boolean;
}

/** What the checked picker draws, derived from the list read, the value and the session's identity. */
interface CheckedView {
  readonly options: readonly SelectOption[];
  /** A `Select` renders (a pending list, or something to hold). */
  readonly selectRenders: boolean;
  /** The muted note beside or in place of the `Select`. */
  readonly note: string | undefined;
  /** The stored value no listed option carries, once the list loaded. */
  readonly unlisted: boolean;
  /** The session's own identity is offered as an option. */
  readonly ownOffered: boolean;
}

/** The view while the binding is pending: a disabled `Select` and nothing else. */
const PENDING_VIEW: CheckedView = {
  options: [],
  selectRenders: true,
  note: undefined,
  unlisted: false,
  ownOffered: false,
};

/** The `Select`'s options: the stored value no listed option carries (flagged once the list
 * loaded), the session's own identity when offered, then the listed keys. */
function checkedOptions(
  stored: string | null,
  unlisted: boolean,
  forbidden: boolean,
  ownOffered: string | null,
  listed: readonly TokensPayload[number][],
): SelectOption[] {
  const options: SelectOption[] = [];
  if (stored !== null && (unlisted || forbidden)) {
    options.push({ value: stored, label: unlisted ? `${stored} (not a listed key)` : stored });
  }
  if (ownOffered !== null) {
    options.push({ value: ownOffered, label: `${ownOffered} — this session's identity` });
  }
  for (const key of listed) options.push({ value: key.user_id, label: keyLabel(key) });
  return options;
}

/** The muted note: the refused read's, or the empty list's for the session's kind. */
function checkedNote(
  query: ExecutionKeyQuery,
  own: OwnIdentity,
  recordKind: RunsAsRecordKind,
): string | undefined {
  if (isForbiddenError(query.error)) return FORBIDDEN_NOTE;
  if (!holdsNoOwnKey(query, own.principal)) return undefined;
  // A publication runs as the account itself, so an account needs no key to pick.
  return own.kind === 'key' || recordKind === 'publication' ? KEY_EMPTY_NOTE : ACCOUNT_EMPTY_NOTE;
}

function checkedView(
  query: ExecutionKeyQuery,
  own: OwnIdentity,
  value: string,
  recordKind: RunsAsRecordKind,
): CheckedView {
  const forbidden = isForbiddenError(query.error);
  const listed = ownKeys(query, own.principal);
  const answered = query.data !== undefined || forbidden;
  const ownOffered =
    own.kind === 'key' && answered && !listed.some((key) => key.user_id === own.userId);
  const stored = value !== '' && !(ownOffered && value === own.userId) ? value : null;
  const unlisted =
    query.data !== undefined && stored !== null && !listed.some((key) => key.user_id === stored);
  const options = checkedOptions(
    stored,
    unlisted,
    forbidden,
    ownOffered ? own.userId : null,
    listed,
  );
  const selectRenders =
    query.isPending || canHoldExecutionKey(query, { mode: 'checked', own }, value);
  return {
    options,
    selectRenders,
    note: checkedNote(query, own, recordKind),
    unlisted,
    ownOffered,
  };
}

/** The lines under the `Select`: the unlisted hint, the own-identity hint and the comparison note. */
function KeyHints({
  own,
  view,
  value,
  hintId,
  noteId,
}: {
  readonly own: OwnIdentity | undefined;
  readonly view: CheckedView;
  readonly value: string;
  readonly hintId: string;
  readonly noteId: string;
}): ReactNode {
  if (own === undefined) return null;
  const keyNote = view.unlisted ? unlistedKeyNote(value, own) : undefined;
  return (
    <>
      {view.unlisted ? (
        <p id={hintId} className="tai-field-hint" style={{ margin: 0 }}>
          <Badge variant="warning">not a listed key</Badge> {unlistedKeyHint(value, own)}
        </p>
      ) : null}
      {view.ownOffered && value === own.userId ? (
        <p id={hintId} className="tai-field-hint" style={{ margin: 0 }}>
          {`This runs as this session's own identity, ${own.userId}, with its live grants.`}
        </p>
      ) : null}
      {keyNote !== undefined ? (
        <p id={noteId} role="status" className="tai-field-hint" style={{ margin: 0 }}>
          <Badge variant="warning">{keyNote.badge}</Badge> {keyNote.text}
        </p>
      ) : null}
    </>
  );
}

/** The ids the `Select` is described by: the hint while one shows, the note while one shows. */
function describedByIds(
  own: OwnIdentity | undefined,
  view: CheckedView,
  value: string,
  hintId: string,
  noteId: string,
): string | undefined {
  if (own === undefined) return undefined;
  const hinted = view.unlisted || (view.ownOffered && value === own.userId);
  const noted = view.unlisted && unlistedKeyNote(value, own) !== undefined;
  const ids = [hinted ? hintId : undefined, noted ? noteId : undefined].filter(
    (id) => id !== undefined,
  );
  return ids.length === 0 ? undefined : ids.join(' ');
}

/** The `Select` itself, the empty choice before the keys of a record that may run as no key. */
function KeySelect({
  options,
  value,
  recordKind,
  optional,
  loading,
  describedBy,
  onValueChange,
}: {
  readonly options: readonly SelectOption[];
  readonly value: string;
  readonly recordKind: RunsAsRecordKind;
  readonly optional: boolean;
  readonly loading: boolean;
  readonly describedBy: string | undefined;
  readonly onValueChange: (value: string) => void;
}): ReactNode {
  const offersNoKey = optional && !loading;
  return (
    <Select
      options={
        offersNoKey ? [{ value: NO_KEY, label: noKeyLabel(recordKind) }, ...options] : options
      }
      value={offersNoKey && value === '' ? NO_KEY : value}
      placeholder={loading ? 'Loading keys…' : 'Select a key'}
      disabled={loading}
      onValueChange={(next) => {
        onValueChange(next === NO_KEY ? '' : next);
      }}
      aria-describedby={describedBy}
    />
  );
}

export function ExecutionKeyPicker({
  query,
  binding,
  value,
  onValueChange,
  error,
  recordKind,
  optional = false,
}: ExecutionKeyPickerProps): ReactNode {
  const description = runsAsDescription(recordKind);
  const hintId = useId();
  const noteId = useId();
  const forbidden = isForbiddenError(query.error);
  useRegisterRefreshableRead({
    isRefetchError: binding.mode === 'checked' && query.isRefetchError && !forbidden,
    error: query.error,
    refetch: query.refetch,
  });
  if (binding.mode === 'unchecked') return null;
  if (binding.mode === 'checked' && query.isLoadingError && !forbidden) {
    return (
      <Field label={RUNS_AS_LABEL} description={description} error={error} group>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Field>
    );
  }
  // A pending binding renders the same tree as a pending list, so the control is not
  // remounted when the binding resolves.
  const own = binding.mode === 'checked' ? binding.own : undefined;
  const view = own === undefined ? PENDING_VIEW : checkedView(query, own, value, recordKind);
  const loading = own === undefined || query.isPending;
  const selectRenders = view.selectRenders || (optional && !loading);

  return (
    <Field
      label={RUNS_AS_LABEL}
      description={description}
      error={error}
      // Only the Select claims the field's control id; with nothing to hold no
      // labelable element renders, so `for` would dangle.
      group={!selectRenders}
    >
      {selectRenders ? (
        <KeySelect
          options={view.options}
          value={value}
          recordKind={recordKind}
          optional={optional}
          loading={loading}
          describedBy={describedByIds(own, view, value, hintId, noteId)}
          onValueChange={onValueChange}
        />
      ) : null}
      {view.note !== undefined ? <MutedLine text={view.note} /> : null}
      <KeyHints own={own} view={view} value={value} hintId={hintId} noteId={noteId} />
    </Field>
  );
}
