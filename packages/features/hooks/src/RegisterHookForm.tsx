/**
 * Register / edit form: builds a {@link HookParams} and posts it to
 * `api.registerHook` (the documented upsert edit path). `name`, `topic` and the target
 * (a tool, an agent or one of the caller's sessions; Tool on a blank form) are required,
 * and the execution key is the server's to require; the optional `condition`, the target
 * kind's jqs (a tool's four door-contract jqs, a session's start expression) and the
 * subject default to unset. The kind's JSON field (a tool's arguments, or the input) is
 * parsed with `JSON.parse` — a parse failure (or a non-object result) is a LOUD inline
 * field error that blocks submit, so no API call fires on bad input; what was typed
 * under another kind is kept for a switch back and not sent.
 *
 * Two modes on one form. With no `initial` it is the blank create form. With an
 * `initial` hook (the per-row Edit door) it starts prefilled, saves back over it under
 * its fixed name and closes via `onClose` on success. Its host supplies the surface and the
 * heading. A register POST is an upsert: the create form watches the full hooks list and shows
 * an inline replace notice the moment the typed name hits a registered hook. A failed request surfaces loudly and
 * inline: under the control of the member it names while that control is on screen,
 * else in an `ErrorState`.
 */
import { type HookParams, refusedFieldFromError } from '@tai42/api-client';
import {
  boundExecutionKey,
  Button,
  ErrorState,
  FormReadyScope,
  placeRefusal,
  StateBindingSection,
  type TargetKind,
  useFormReadiness,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { type ReactNode, type SyntheticEvent } from 'react';

import { buildHookParams } from './buildHookParams';
import { fireGateUnsatisfiable } from './fire-path-gate';
import { HookConditionExprFields } from './HookConditionExprFields';
import { HookFormReadNotices } from './HookFormReadNotices';
import { HookIdentityFields } from './HookIdentityFields';
import { HookSubjectSection } from './HookSubjectSection';
import { useHookFormData } from './useHookFormData';
import { useHookFormFields } from './useHookFormFields';
import { useRegisterHook } from './useRegisterHook';

/** The request-body members whose control each target kind draws. */
const MEMBERS_ON_SCREEN: Readonly<Record<TargetKind, readonly string[]>> = {
  tool: [
    'runs_as',
    'target_name',
    'tool_kwargs',
    'run_max_attempts',
    'condition',
    'start_expr',
    'cancel_expr',
    'resume_expr',
    'extras_expr',
  ],
  agent: ['runs_as', 'target_name', 'input', 'run_max_attempts', 'condition', 'start_expr'],
  session: ['runs_as', 'target_name', 'input', 'run_max_attempts', 'condition', 'start_expr'],
};

export interface RegisterHookFormProps {
  /**
   * A hook to edit: the form starts prefilled from it and saves back over it.
   * Absent renders the blank create form.
   */
  readonly initial?: HookParams;
  /**
   * Called on a successful save AND on Cancel, so the host `Dialog` closes. Given
   * only in edit mode; a blank create form resets in place instead.
   */
  readonly onClose?: () => void;
  /** Told each refusal, for the seat of a host whose dialog may be gone. */
  readonly onFailed?: WriteLineEnds['failed'];
}

export function RegisterHookForm({
  initial,
  onClose,
  onFailed,
}: RegisterHookFormProps = {}): ReactNode {
  const editing = initial !== undefined;
  const fields = useHookFormFields(initial);
  const kind = fields.target.target_kind;
  const readiness = useFormReadiness();
  const data = useHookFormData({
    target: fields.target,
    subjectOpen: fields.subjectOpen,
    stateBinding: fields.stateBinding,
  });

  const trimmedName = fields.name.trim();
  const executionKey = boundExecutionKey(fields.executionKey, data.binding);
  /** What a submit of the form as it stands makes. */
  const built = (targetKind: TargetKind): ReturnType<typeof buildHookParams> =>
    buildHookParams({
      name: fields.name,
      topic: fields.topic,
      targetKind,
      targetName: fields.target.target_name ?? '',
      executionKey,
      toolKwargs: fields.toolKwargs,
      retry: fields.target.retry,
      input: fields.input,
      maxAttempts: fields.maxAttempts,
      subjectTarget: fields.subjectTarget,
      subjectKind: fields.subjectKind,
      subjectKeyExpr: fields.subjectKeyExpr,
      condition: fields.condition,
      startExpr: fields.startExpr,
      cancelExpr: fields.cancelExpr,
      resumeExpr: fields.resumeExpr,
      extrasExpr: fields.extrasExpr,
      sessionStartExpr: fields.sessionStartExpr,
      stateBinding: fields.stateBinding,
    });
  const mutation = useRegisterHook({
    onClose,
    onFailed,
    onRegistered: (sent) => {
      // A form edited while the create ran is the next hook's.
      const now = kind === undefined ? undefined : built(kind);
      if (now?.ok === true && JSON.stringify(now.params) === JSON.stringify(sent)) fields.reset();
    },
  });
  const missing = {
    name: trimmedName === '',
    topic: fields.topic.trim() === '',
    target: (fields.target.target_name ?? '') === '',
  };
  const unsatisfiable = fireGateUnsatisfiable(data.keysQuery, data.binding, executionKey ?? '');
  const refusal = placeRefusal(
    mutation.error,
    refusedFieldFromError(mutation.error),
    kind === undefined ? [] : MEMBERS_ON_SCREEN[kind],
  );
  // A register POST is an upsert: warn when the typed name hits a registered hook. Saving
  // back over the edited hook is the point of the edit.
  const replacesExisting = !editing && data.existingNames.has(trimmedName);

  const onSubmit = (event: SyntheticEvent): void => {
    event.preventDefault();
    if (!readiness.ready) return;
    // A submit starts with no verdict of an earlier save.
    mutation.reset();
    fields.setSubmitted(true);
    fields.setKwargsError(null);
    fields.setInputError(null);
    fields.setSubjectError(null);
    if (kind === undefined || missing.name || missing.topic || missing.target || unsatisfiable) {
      return;
    }
    const result = built(kind);
    if (!result.ok) {
      if (result.field === 'kwargs') fields.setKwargsError(result.message);
      else if (result.field === 'input') fields.setInputError(result.message);
      else fields.setSubjectError(result.message);
      return;
    }
    mutation.mutate(result.params);
  };

  return (
    <form
      aria-label={editing ? 'Edit hook' : 'Register hook'}
      onSubmit={onSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}
    >
      <FormReadyScope value={readiness.hold}>
        <HookFormReadNotices data={data} target={fields.target} nameFixed={editing} />
        <HookIdentityFields
          fields={fields}
          missing={missing}
          refusal={refusal}
          nameFixed={editing}
          replacesExisting={replacesExisting}
          trimmedName={trimmedName}
          keysQuery={data.keysQuery}
          toolsQuery={data.toolsQuery}
          toolDisplayNames={data.toolDisplayNames}
          toolDescriptions={data.toolDescriptions}
          agentsQuery={data.agentsQuery}
          sessionsQuery={data.sessionsQuery}
          binding={data.binding}
        />
        <HookSubjectSection
          fields={fields}
          targets={data.targets}
          templatedTextTemplates={data.templatedTextTemplates}
        />
        <HookConditionExprFields
          fields={fields}
          kind={kind}
          templatedTextTemplates={data.templatedTextTemplates}
          refusal={refusal}
        />
        <StateBindingSection
          inputInjections
          outcomeOnlyOnTurn
          value={fields.stateBinding}
          onChange={fields.setStateBinding}
          {...data.stateBinding}
        />
      </FormReadyScope>
      {refusal !== null && refusal.member === null ? (
        <ErrorState message={refusal.message} />
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-3)' }}>
        {editing ? (
          <Button type="button" onClick={() => onClose?.()} disabled={mutation.isPending}>
            Cancel
          </Button>
        ) : null}
        <Button
          type="submit"
          variant="primary"
          disabled={unsatisfiable}
          aria-disabled={!readiness.ready}
          pending={mutation.isPending}
          pendingLabel={editing ? 'Saving' : 'Registering'}
        >
          {editing ? 'Save changes' : 'Register'}
        </Button>
      </div>
    </form>
  );
}
