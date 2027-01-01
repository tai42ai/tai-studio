/**
 * The form answer's two lines: the stepped form's progress line, the caller's
 * (`wording.form.step_progress`) or the surface's own English, and the could-not-update banner
 * for a failed reaction round-trip. That English stands in a `bdi`: `dir="auto"` passes over
 * one, so the card's direction is taken from the caller's words.
 */
import type { FormPage } from '@tai42/api-client';
import type { ReactNode } from 'react';
import { useId } from 'react';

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

/** A LOUD banner for a failed reaction round-trip, never a silent or stale value. */
export function ReactionErrorNotice({
  message,
}: {
  /** The failure's own text; `null` while none stands. */
  readonly message: string | null;
}): ReactNode {
  if (message === null) return null;
  return (
    <p
      role="alert"
      data-testid="form-reaction-error"
      className="tai-field-error"
      style={malformedStyle}
    >
      <bdi>{`Form update: ${message}`}</bdi>
    </p>
  );
}
