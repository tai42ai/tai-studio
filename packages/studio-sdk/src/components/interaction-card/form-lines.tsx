/**
 * The form answer's two caller-worded lines: the stepped form's progress line
 * (`wording.form.step_progress`) and the could-not-update banner for a failed reaction
 * round-trip (`wording.form.update_failed`), each with the surface's own English when the
 * caller set none. That English stands in a `bdi`: `dir="auto"` passes over one, so the card's
 * direction is taken from the caller's words.
 */
import type { FormPage } from '@tai42/api-client';
import type { ReactNode } from 'react';
import { useId } from 'react';

import { errorMessage } from '../../errors';
import { isRecord } from '../../guards';
import { contextHeadingStyle, formContextStyle, malformedStyle } from './renderer-styles';

/** `text` with every `{token}` replaced by `value`: a plain split/join, never a pattern replace. */
function fillToken(text: string, token: string, value: string): string {
  return text.split(`{${token}}`).join(value);
}

/**
 * The current step's progress line: the caller's `label` with `{step}` / `{steps}` filled,
 * else "Step N of M", then " — <page title>". The section is named by the line itself.
 */
export function FormStepStatus({
  pages,
  step,
  label,
}: {
  readonly pages: readonly FormPage[];
  readonly step: number;
  readonly label: string | undefined;
}): ReactNode {
  const lineId = useId();
  const page = pages[step];
  if (page === undefined) return null;
  const stepText = String(step + 1);
  const stepsText = String(pages.length);
  const progress =
    label === undefined ? (
      <bdi>{`Step ${stepText} of ${stepsText}`}</bdi>
    ) : (
      fillToken(fillToken(label, 'step', stepText), 'steps', stepsText)
    );
  return (
    <section style={formContextStyle} data-testid="form-step-status" aria-labelledby={lineId}>
      <p id={lineId} style={contextHeadingStyle}>
        {progress}
        {page.title !== '' ? ` — ${page.title}` : ''}
      </p>
    </section>
  );
}

/**
 * A failed reaction round-trip: `message` the failure's own text (the surface's line
 * shows it), `reason` the server door's reason when it sent one (the caller's line fills
 * `{reason}` with it), else `null`.
 */
export interface ReactionFailure {
  readonly message: string;
  readonly reason: string | null;
}

/** The `error` text of the body a refused call carries; `null` where it carries none. */
function serverReason(error: unknown): string | null {
  if (!isRecord(error) || !isRecord(error.body)) return null;
  const reason = error.body.error;
  return typeof reason === 'string' ? reason : null;
}

/**
 * The failure a reaction round-trip threw, read by the error's shape: a refusal carries the
 * server's reason in its parsed body; any other failure (a network error, a malformed update)
 * has none.
 */
export function reactionFailure(error: unknown): ReactionFailure {
  return { message: errorMessage(error), reason: serverReason(error) };
}

/**
 * A LOUD banner for a failed reaction round-trip — never a silent or stale value: the
 * caller's `label` with `{reason}` filled by the server door's reason (empty when it sent
 * none), else "The form could not update: <message>".
 */
export function ReactionErrorNotice({
  failure,
  label,
}: {
  readonly failure: ReactionFailure | null;
  readonly label: string | undefined;
}): ReactNode {
  if (failure === null) return null;
  return (
    <p
      role="alert"
      data-testid="form-reaction-error"
      className="tai-field-error"
      style={malformedStyle}
    >
      {label === undefined ? (
        <bdi>{`The form could not update: ${failure.message}`}</bdi>
      ) : (
        fillToken(label, 'reason', failure.reason ?? '')
      )}
    </p>
  );
}
