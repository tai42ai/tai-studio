/**
 * The optional `condition` gate plus the target kind's jq fields: a tool target's four
 * door-contract jqs (`start_expr` builds the fired tool's kwargs, `cancel_expr` /
 * `resume_expr` act on the run's parked interactions, `extras_expr` builds the started
 * run's extras), or an agent or a session target's start expression building the
 * session's input from the event. Each is authored as templated text (inline jq or a
 * stored template id), defaults to unset, and shows the save's refusal of its member.
 */
import {
  type PlacedRefusal,
  refusalUnder,
  type TargetKind,
  type TemplatedTextCatalog,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import {
  HOOK_CANCEL_EXPR_DECLARATION,
  HOOK_CONDITION_DECLARATION,
  HOOK_EXTRAS_EXPR_DECLARATION,
  HOOK_RESUME_EXPR_DECLARATION,
  HOOK_SESSION_START_EXPR_DECLARATION,
  HOOK_START_EXPR_DECLARATION,
} from './hookJqDeclarations';
import { HookTemplatedJqField } from './HookTemplatedJqField';
import type { HookFormFields } from './useHookFormFields';

export interface HookConditionExprFieldsProps {
  readonly fields: HookFormFields;
  readonly kind: TargetKind | undefined;
  readonly templatedTextTemplates: TemplatedTextCatalog;
  /** The save's refusal, shown under the field of the member it names. */
  readonly refusal: PlacedRefusal | null;
}

export function HookConditionExprFields({
  fields,
  kind,
  templatedTextTemplates,
  refusal,
}: HookConditionExprFieldsProps): ReactNode {
  return (
    <>
      <HookTemplatedJqField
        label="Condition"
        description="Optional. Gates whether the hook fires; blank leaves it unset."
        value={fields.condition}
        onChange={fields.setCondition}
        declaration={HOOK_CONDITION_DECLARATION}
        templatedTextTemplates={templatedTextTemplates}
        resetToken={fields.formResetToken}
        error={refusalUnder(refusal, 'condition')}
      />
      {kind === 'tool' ? (
        <HookToolExprFields
          fields={fields}
          templatedTextTemplates={templatedTextTemplates}
          refusal={refusal}
        />
      ) : (
        <HookTemplatedJqField
          label="Start expression"
          description="jq over the event's payload building the session's input {text, attachments}; null starts no turn"
          value={fields.sessionStartExpr}
          onChange={fields.setSessionStartExpr}
          declaration={HOOK_SESSION_START_EXPR_DECLARATION}
          templatedTextTemplates={templatedTextTemplates}
          resetToken={fields.formResetToken}
          error={refusalUnder(refusal, 'start_expr')}
        />
      )}
    </>
  );
}

/** A tool target's four door-contract jq fields. */
function HookToolExprFields({
  fields,
  templatedTextTemplates,
  refusal,
}: Omit<HookConditionExprFieldsProps, 'kind'>): ReactNode {
  return (
    <>
      <HookTemplatedJqField
        label="Start"
        description="Optional. Builds the fired tool's kwargs from the event; blank fires the stored kwargs. A stored argument of the same name wins. Reads $parked."
        value={fields.startExpr}
        onChange={fields.setStartExpr}
        declaration={HOOK_START_EXPR_DECLARATION}
        templatedTextTemplates={templatedTextTemplates}
        resetToken={fields.formResetToken}
        error={refusalUnder(refusal, 'start_expr')}
      />
      <HookTemplatedJqField
        label="Cancel"
        description="Optional. Names the parked interactions to cancel; blank cancels nothing. Reads $parked."
        value={fields.cancelExpr}
        onChange={fields.setCancelExpr}
        declaration={HOOK_CANCEL_EXPR_DECLARATION}
        templatedTextTemplates={templatedTextTemplates}
        resetToken={fields.formResetToken}
        error={refusalUnder(refusal, 'cancel_expr')}
      />
      <HookTemplatedJqField
        label="Resume"
        description="Optional. Names the parked interactions to resume with an answer or to take; blank resumes nothing. Reads $parked."
        value={fields.resumeExpr}
        onChange={fields.setResumeExpr}
        declaration={HOOK_RESUME_EXPR_DECLARATION}
        templatedTextTemplates={templatedTextTemplates}
        resetToken={fields.formResetToken}
        error={refusalUnder(refusal, 'resume_expr')}
      />
      <HookTemplatedJqField
        label="Extras"
        description="Optional. Builds the extras mapping handed to the started run; blank sends none. Reads $parked."
        value={fields.extrasExpr}
        onChange={fields.setExtrasExpr}
        declaration={HOOK_EXTRAS_EXPR_DECLARATION}
        templatedTextTemplates={templatedTextTemplates}
        resetToken={fields.formResetToken}
        error={refusalUnder(refusal, 'extras_expr')}
      />
    </>
  );
}
