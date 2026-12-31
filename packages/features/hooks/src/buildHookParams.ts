/**
 * Assemble the register body from the form's raw field values. The body carries the target
 * kind's own members alone: a tool target its `tool_kwargs`, retry choice and four
 * door-contract jqs, an agent or a session target its `input` (blank sends none) and start
 * expression; what was typed under another kind is not sent. Parses the kind's JSON field and
 * validates the optional subject; a bad value returns a field-scoped error rather than a thrown exception,
 * so the form can place the message under the offending control and fire no request. An
 * untouched subject is omitted; a partially-filled one is refused loudly.
 */
import type {
  HookRegister,
  HookSubject,
  RetryLevel,
  StateBinding,
  TemplatedText,
} from '@tai42/api-client';
import { errorMessage, parseSessionInput, type TargetKind } from '@tai42/studio-sdk';

import { parseJsonObject } from './jsonObjectField';

export interface HookFormValues {
  readonly name: string;
  readonly topic: string;
  readonly targetKind: TargetKind;
  readonly targetName: string;
  /** The key the hook runs as. `undefined` sends none: with access control off the hook runs as
   *  the deployment, with it on the server refuses the write. */
  readonly executionKey: string | undefined;
  /** A tool target's arguments, as typed. */
  readonly toolKwargs: string;
  /** A tool target's retry choice; `undefined` sends none. */
  readonly retry: RetryLevel | undefined;
  /** An agent or a session target's input, as typed. */
  readonly input: string;
  /** The hook's own attempts, as typed; empty sends `null`. */
  readonly maxAttempts: string;
  readonly subjectTarget: string;
  readonly subjectKind: string;
  readonly subjectKeyExpr: TemplatedText | null;
  readonly condition: TemplatedText | null;
  readonly startExpr: TemplatedText | null;
  readonly cancelExpr: TemplatedText | null;
  readonly resumeExpr: TemplatedText | null;
  readonly extrasExpr: TemplatedText | null;
  /** An agent or a session target's start expression. */
  readonly sessionStartExpr: TemplatedText | null;
  readonly stateBinding: StateBinding | null;
}

export type HookParamsResult =
  | { readonly ok: true; readonly params: HookRegister }
  | {
      readonly ok: false;
      readonly field: 'kwargs' | 'input' | 'subject';
      readonly message: string;
    };

type FireMembers =
  | { readonly ok: true; readonly members: Partial<HookRegister> }
  | { readonly ok: false; readonly field: 'kwargs' | 'input'; readonly message: string };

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

/** The members each fire carries for the target's kind. */
function fireMembers(values: HookFormValues): FireMembers {
  if (values.targetKind === 'tool') {
    let toolKwargs: Record<string, unknown>;
    try {
      toolKwargs = parseJsonObject(values.toolKwargs, 'tool_kwargs') ?? {};
    } catch (error) {
      return { ok: false, field: 'kwargs', message: errorMessage(error) };
    }
    return {
      ok: true,
      members: {
        tool_kwargs: toolKwargs,
        ...(values.retry !== undefined ? { retry: values.retry } : {}),
        start_expr: values.startExpr,
        cancel_expr: values.cancelExpr,
        resume_expr: values.resumeExpr,
        extras_expr: values.extrasExpr,
      },
    };
  }
  const input = parseSessionInput(values.input, { required: false });
  if (!input.ok) return { ok: false, field: 'input', message: input.message };
  return { ok: true, members: { input: input.input, start_expr: values.sessionStartExpr } };
}

export function buildHookParams(values: HookFormValues): HookParamsResult {
  const fire = fireMembers(values);
  if (!fire.ok) return fire;

  const subject = resolveSubject(values);
  if (subject !== null && 'message' in subject) {
    return { ok: false, field: 'subject', message: subject.message };
  }

  return {
    ok: true,
    params: {
      name: values.name.trim(),
      topic: values.topic.trim(),
      target_kind: values.targetKind,
      target_name: values.targetName,
      ...(values.executionKey !== undefined ? { runs_as: values.executionKey } : {}),
      ...fire.members,
      run_max_attempts: values.maxAttempts === '' ? null : Number(values.maxAttempts),
      subject,
      condition: values.condition,
      state_binding: values.stateBinding,
    },
  };
}
