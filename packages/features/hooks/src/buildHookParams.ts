/**
 * Assemble the register body from the form's raw field values. Parses the
 * `tool_kwargs` textarea and validates the optional subject; a bad value returns a
 * field-scoped error rather than a thrown exception, so the form can place the
 * message under the offending control and fire no request. An untouched subject is
 * omitted; a partially-filled one is refused loudly.
 */
import type { HookRegister, HookSubject, StateBinding, TemplatedText } from '@tai42/api-client';
import { errorMessage } from '@tai42/studio-sdk';

import { parseJsonObject } from './jsonObjectField';

export interface HookFormValues {
  readonly name: string;
  readonly topic: string;
  readonly tool: string;
  /** The key the hook runs as; `undefined` sends none, and the hook runs as its owner. */
  readonly executionKey: string | undefined;
  readonly toolKwargs: string;
  readonly subjectTarget: string;
  readonly subjectKind: string;
  readonly subjectKeyExpr: TemplatedText | null;
  readonly condition: TemplatedText | null;
  readonly startExpr: TemplatedText | null;
  readonly cancelExpr: TemplatedText | null;
  readonly resumeExpr: TemplatedText | null;
  readonly extrasExpr: TemplatedText | null;
  readonly stateBinding: StateBinding | null;
}

export type HookParamsResult =
  | { readonly ok: true; readonly params: HookRegister }
  | { readonly ok: false; readonly field: 'kwargs' | 'subject'; readonly message: string };

/** A subject is present when any of its three inputs is non-blank. */
function subjectTouched(values: HookFormValues): boolean {
  return (
    values.subjectTarget !== '' ||
    values.subjectKind.trim() !== '' ||
    values.subjectKeyExpr !== null
  );
}

/** Build the subject or return a loud field error; `null` when untouched. */
function resolveSubject(values: HookFormValues): HookSubject | null | { readonly message: string } {
  if (!subjectTouched(values)) return null;
  const separator = values.subjectTarget.indexOf(':');
  if (separator < 0 || values.subjectKind.trim() === '' || values.subjectKeyExpr === null) {
    return { message: 'A subject needs a target, a kind, and a key expression.' };
  }
  return {
    target_kind: values.subjectTarget.slice(0, separator) as HookSubject['target_kind'],
    target_name: values.subjectTarget.slice(separator + 1),
    kind: values.subjectKind.trim(),
    key_expr: values.subjectKeyExpr,
  };
}

export function buildHookParams(values: HookFormValues): HookParamsResult {
  let toolKwargs: Record<string, unknown>;
  try {
    toolKwargs = parseJsonObject(values.toolKwargs, 'tool_kwargs') ?? {};
  } catch (error) {
    return { ok: false, field: 'kwargs', message: errorMessage(error) };
  }

  const subject = resolveSubject(values);
  if (subject !== null && 'message' in subject) {
    return { ok: false, field: 'subject', message: subject.message };
  }

  return {
    ok: true,
    params: {
      name: values.name.trim(),
      topic: values.topic.trim(),
      tool: values.tool.trim(),
      ...(values.executionKey !== undefined ? { runs_as: values.executionKey } : {}),
      tool_kwargs: toolKwargs,
      subject,
      condition: values.condition,
      start_expr: values.startExpr,
      cancel_expr: values.cancelExpr,
      resume_expr: values.resumeExpr,
      extras_expr: values.extrasExpr,
      state_binding: values.stateBinding,
    },
  };
}
