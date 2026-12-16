/**
 * Register / edit form: builds a {@link HookParams} and posts it to
 * `api.registerHook` (the documented upsert edit path). `name`, `topic` and `tool`
 * are required, and the execution key is the server's to require; the optional `condition`, the four
 * door-contract jqs (`start_expr`/`cancel_expr`/`resume_expr`/`extras_expr`) and the
 * subject default to unset. The `tool_kwargs` textarea is parsed with `JSON.parse` — a parse
 * failure (or a non-object result) is a LOUD inline field error that blocks submit,
 * so no API call fires on bad input.
 *
 * Two modes on one form. With no `initial` it is the blank create form. With an
 * `initial` hook (the per-row Edit door) it starts prefilled and saves back over it;
 * in edit mode it is chrome-free (its host `Dialog` supplies the surface) and closes
 * via `onClose` on success. A register POST is an upsert: the form watches the full
 * hooks list and shows an inline replace notice the moment the typed name hits
 * another hook (never the one being edited). A failed request surfaces loudly and
 * inline: a refusal of the execution key under its picker, any other in an `ErrorState`.
 */
import { type HookParams, runsAsRefusalOf } from '@tai42/api-client';
import {
  boundExecutionKey,
  Button,
  Card,
  errorMessage,
  ErrorState,
  StateBindingSection,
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
}

export function RegisterHookForm({ initial, onClose }: RegisterHookFormProps = {}): ReactNode {
  const editing = initial !== undefined;
  const fields = useHookFormFields(initial);
  const data = useHookFormData({
    tool: fields.tool,
    subjectOpen: fields.subjectOpen,
    stateBinding: fields.stateBinding,
  });
  const mutation = useRegisterHook({ onClose, onReset: fields.reset });

  const trimmedName = fields.name.trim();
  const executionKey = boundExecutionKey(fields.executionKey, data.binding);
  const missing = {
    name: trimmedName === '',
    topic: fields.topic.trim() === '',
    tool: fields.tool.trim() === '',
  };
  const unsatisfiable = fireGateUnsatisfiable(data.keysQuery, data.binding, executionKey ?? '');
  const keyRefusal = runsAsRefusalOf(mutation.error);
  // A register POST is an upsert: warn when the typed name hits ANOTHER hook — never
  // the one being edited, whose own name saving back over is the point of the edit.
  const replacesExisting =
    trimmedName !== '' && trimmedName !== initial?.name && data.existingNames.has(trimmedName);

  const onSubmit = (event: SyntheticEvent): void => {
    event.preventDefault();
    // A submit starts with no verdict of an earlier save.
    mutation.reset();
    fields.setSubmitted(true);
    fields.setKwargsError(null);
    fields.setSubjectError(null);
    if (missing.name || missing.topic || missing.tool || unsatisfiable) {
      return;
    }
    const result = buildHookParams({
      name: fields.name,
      topic: fields.topic,
      tool: fields.tool,
      executionKey,
      toolKwargs: fields.toolKwargs,
      subjectTarget: fields.subjectTarget,
      subjectKind: fields.subjectKind,
      subjectKeyExpr: fields.subjectKeyExpr,
      condition: fields.condition,
      startExpr: fields.startExpr,
      cancelExpr: fields.cancelExpr,
      resumeExpr: fields.resumeExpr,
      extrasExpr: fields.extrasExpr,
      stateBinding: fields.stateBinding,
    });
    if (!result.ok) {
      if (result.field === 'kwargs') fields.setKwargsError(result.message);
      else fields.setSubjectError(result.message);
      return;
    }
    mutation.mutate(result.params);
  };

  const form = (
    <form
      aria-label={editing ? 'Edit hook' : 'Register hook'}
      onSubmit={onSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}
    >
      <HookFormReadNotices data={data} tool={fields.tool} />
      <HookIdentityFields
        fields={fields}
        missing={missing}
        keyRefusal={keyRefusal}
        replacesExisting={replacesExisting}
        trimmedName={trimmedName}
        keysQuery={data.keysQuery}
        toolsQuery={data.toolsQuery}
        toolDisplayNames={data.toolDisplayNames}
        toolDescriptions={data.toolDescriptions}
        binding={data.binding}
      />
      <HookSubjectSection
        fields={fields}
        targets={data.targets}
        templatedTextTemplates={data.templatedTextTemplates}
      />
      <HookConditionExprFields
        fields={fields}
        templatedTextTemplates={data.templatedTextTemplates}
      />
      <StateBindingSection
        inputInjections
        outcomeOnlyOnTurn
        value={fields.stateBinding}
        onChange={fields.setStateBinding}
        {...data.stateBinding}
      />
      {mutation.isError && keyRefusal === null ? (
        <ErrorState message={errorMessage(mutation.error)} />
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
          pending={mutation.isPending}
          pendingLabel={editing ? 'Saving' : 'Registering'}
        >
          {editing ? 'Save changes' : 'Register'}
        </Button>
      </div>
    </form>
  );

  // Edit mode renders chrome-free: the host `Dialog` supplies the panel and title.
  if (editing) return form;

  return (
    <Card>
      <h2 style={{ margin: '0 0 var(--tai-space-4)', fontSize: 'var(--tai-text-lg)' }}>
        Register hook
      </h2>
      {form}
    </Card>
  );
}
