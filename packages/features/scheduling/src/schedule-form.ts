/**
 * Pure model, validation, and submit-body assembly for the add-schedule form —
 * no React, so the branchy parts are unit-testable apart from the dialog.
 */
import type {
  RetryLevel,
  ScheduleCreate,
  SessionInput,
  StateBinding,
  TemplatedText,
} from '@tai42/api-client';
import {
  buildSubject,
  errorMessage,
  inexactNumberError,
  type TargetChoice,
} from '@tai42/studio-sdk';

export type ScheduleMode = 'interval' | 'crontab';

export const MODE_OPTIONS = [
  { value: 'interval', label: 'Interval' },
  { value: 'crontab', label: 'Crontab' },
] as const;

/**
 * Parse the tool arguments textarea into a JSON object. A blank field means "no arguments"
 * (`{}`). Anything that is not a JSON object (array, scalar, malformed), and an
 * object with a number that cannot be held exactly, is a validation failure carrying a human message — never silently coerced.
 */
export function parseKwargs(
  raw: string,
): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    return { ok: false, message: `Tool arguments must be valid JSON: ${errorMessage(error)}` };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, message: 'Tool arguments must be a JSON object.' };
  }
  const inexact = inexactNumberError(trimmed);
  if (inexact !== undefined) return { ok: false, message: inexact };
  return { ok: true, value: parsed as Record<string, unknown> };
}

/** The form values validation reads. */
export interface ScheduleFormValues {
  readonly name: string;
  readonly target: TargetChoice;
  readonly mode: ScheduleMode;
  readonly interval: string;
  readonly cron: string;
}

/** The derived validation flags the dialog shows and the submit guard reads. */
export interface ScheduleValidation {
  readonly nameMissing: boolean;
  readonly targetMissing: boolean;
  readonly intervalInvalid: boolean;
  readonly cronMissing: boolean;
  readonly cronInvalid: boolean;
  readonly intervalValue: number;
}

/** The field error a cron expression of the wrong length shows. */
export const CRON_FIELDS_MESSAGE =
  'Use 5 fields (minute hour day-of-month month day-of-week). For a pace in seconds, choose Interval.';

/** The five crontab fields the typed cadence carries. */
export interface CronFields {
  readonly minute: string;
  readonly hour: string;
  readonly day_of_month: string;
  readonly month_of_year: string;
  readonly day_of_week: string;
}

/**
 * Split a typed cron expression into the five crontab fields: 5 whitespace-separated
 * fields map in order; any other count is the field error.
 * The served `CrontabCadence` carries the fields only, so the expression is split here.
 */
export function splitCronExpression(
  expr: string,
): { ok: true; fields: CronFields } | { ok: false; message: string } {
  const parts = expr
    .trim()
    .split(/\s+/)
    .filter((part) => part !== '');
  const [minute, hour, dayOfMonth, monthOfYear, dayOfWeek] = parts;
  if (
    parts.length !== 5 ||
    minute === undefined ||
    hour === undefined ||
    dayOfMonth === undefined ||
    monthOfYear === undefined ||
    dayOfWeek === undefined
  ) {
    return { ok: false, message: CRON_FIELDS_MESSAGE };
  }
  return {
    ok: true,
    fields: {
      minute,
      hour,
      day_of_month: dayOfMonth,
      month_of_year: monthOfYear,
      day_of_week: dayOfWeek,
    },
  };
}

/** Whether any field-level validation flag blocks the submit. */
export function hasFieldError(v: ScheduleValidation): boolean {
  return v.nameMissing || v.targetMissing || v.intervalInvalid || v.cronMissing || v.cronInvalid;
}

/** Derive the field-level validation flags from the current form values. */
export function validateScheduleForm(v: ScheduleFormValues): ScheduleValidation {
  const nameMissing = v.name.trim() === '';
  const targetMissing = (v.target.target_name ?? '') === '';
  const intervalValue = Number(v.interval);
  const intervalInvalid =
    v.mode === 'interval' &&
    (v.interval.trim() === '' || !Number.isFinite(intervalValue) || intervalValue <= 0);
  const cronMissing = v.mode === 'crontab' && v.cron.trim() === '';
  const cronInvalid = v.mode === 'crontab' && !cronMissing && !splitCronExpression(v.cron).ok;
  return { nameMissing, targetMissing, intervalInvalid, cronMissing, cronInvalid, intervalValue };
}

/** The four door-contract jqs a schedule may carry, authored as templated text. */
export interface ScheduleDoorContract {
  readonly startExpr: TemplatedText | null;
  readonly cancelExpr: TemplatedText | null;
  readonly resumeExpr: TemplatedText | null;
  readonly extrasExpr: TemplatedText | null;
}

/** The add-schedule request body: the served `ScheduleCreate` document. The door jqs and the
 * execution key are top-level create params. */
export type ScheduleBody = ScheduleCreate;

/**
 * What each fire carries, by the target's kind: a tool's arguments, its retry choice
 * (`undefined` sends none) and its four door jqs, or
 * the input an agent or a session receives and the start expression building it.
 */
export type ScheduleFire =
  | {
      readonly kind: 'tool';
      readonly kwargs: Record<string, unknown>;
      readonly retry: RetryLevel | undefined;
      readonly contract: ScheduleDoorContract;
    }
  | {
      readonly kind: 'agent' | 'session';
      readonly input: SessionInput;
      readonly startExpr: TemplatedText | null;
    };

/** The values needed to assemble the submit body (the target is picked past the guards). */
export interface ScheduleBodyInput {
  readonly targetName: string;
  readonly fire: ScheduleFire;
  readonly name: string;
  readonly mode: ScheduleMode;
  readonly intervalValue: number;
  readonly cron: string;
  readonly subjectTarget: string;
  readonly subjectKind: string;
  readonly subjectKey: string;
  readonly stateBinding: StateBinding | null;
  /** The key every fire runs as; `undefined` sends none (access control off). */
  readonly executionKey: string | undefined;
}

/** The door-contract wire fields, each emitted only when its jq is set. */
function doorContractBody(contract: ScheduleDoorContract): Partial<ScheduleBody> {
  return {
    ...(contract.startExpr !== null ? { start_expr: contract.startExpr } : {}),
    ...(contract.cancelExpr !== null ? { cancel_expr: contract.cancelExpr } : {}),
    ...(contract.resumeExpr !== null ? { resume_expr: contract.resumeExpr } : {}),
    ...(contract.extrasExpr !== null ? { extras_expr: contract.extrasExpr } : {}),
  };
}

/** The fire's wire fields: a tool's arguments, retry choice and set door jqs, or an input and its start. */
function fireBody(fire: ScheduleFire): Partial<ScheduleBody> {
  if (fire.kind === 'tool') {
    return {
      tool_kwargs: { ...fire.kwargs },
      ...(fire.retry !== undefined ? { retry: fire.retry } : {}),
      ...doorContractBody(fire.contract),
    };
  }
  return {
    input: fire.input,
    ...(fire.startExpr !== null ? { start_expr: fire.startExpr } : {}),
  };
}

/**
 * Assemble the add-schedule body: the target by its kind and name (a BASE tool — the server
 * resolves the backend's schedule vehicle —, an agent or a session), what each fire carries for
 * that kind, the typed cadence — `{kind: 'interval', every}` or the five crontab fields split
 * from the typed expression — and the schedule name. The optional subject is either fully
 * specified (target + kind + key) and sent as the top-level door field (the fire's state
 * context, never a tool argument), or omitted; a partial subject is a loud validation failure.
 * A bound key is sent as it stands.
 */
export function buildScheduleBody(
  v: ScheduleBodyInput,
): { ok: true; body: ScheduleBody } | { ok: false; field: 'subject' | 'cron'; message: string } {
  let cadence: NonNullable<ScheduleBody['cadence']>;
  if (v.mode === 'interval') {
    cadence = { kind: 'interval', every: v.intervalValue };
  } else {
    const split = splitCronExpression(v.cron);
    if (!split.ok) return { ok: false, field: 'cron', message: split.message };
    cadence = { kind: 'crontab', ...split.fields };
  }
  const subject = buildSubject({
    target: v.subjectTarget,
    kind: v.subjectKind,
    key: v.subjectKey,
  });
  if (!subject.ok) {
    return { ok: false, field: 'subject', message: subject.message };
  }
  return {
    ok: true,
    body: {
      target_kind: v.fire.kind,
      target_name: v.targetName,
      ...fireBody(v.fire),
      cadence,
      schedule_name: v.name.trim(),
      // Each optional field is sent only when set — an absent key leaves the server default.
      ...(subject.subject !== null ? { subject: subject.subject } : {}),
      ...(v.executionKey !== undefined ? { runs_as: v.executionKey } : {}),
      ...(v.stateBinding !== null ? { state_binding: v.stateBinding } : {}),
    },
  };
}
