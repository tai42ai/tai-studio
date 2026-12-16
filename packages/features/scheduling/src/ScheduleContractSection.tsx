/**
 * The add-schedule dialog's door-contract section: the execution-key picker (the api key
 * every recurring fire runs as) and the target kind's jq fields — a tool's four door-contract
 * jqs, or an agent or a session target's start expression.
 */
import {
  type ExecutionKeyBinding,
  ExecutionKeyPicker,
  type ExecutionKeyQuery,
  type PlacedRefusal,
  refusalUnder,
  type TargetKind,
  type TemplatedTextCatalog,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ScheduleDoorContractFields } from './ScheduleDoorContractFields';
import { SCHEDULE_SESSION_START_EXPR_DECLARATION } from './scheduleJqDeclarations';
import { ScheduleTemplatedJqField } from './ScheduleTemplatedJqField';
import type { ScheduleContractState } from './use-schedule-contract';

export interface ScheduleContractSectionProps {
  readonly contract: ScheduleContractState;
  readonly kind: TargetKind | undefined;
  readonly keysQuery: ExecutionKeyQuery;
  /** How the dialog binds its key (`useExecutionKeyBinding()`). */
  readonly binding: ExecutionKeyBinding;
  /** The save's refusal, shown under the control of the member it names. */
  readonly refusal: PlacedRefusal | null;
  readonly templatedTextTemplates: TemplatedTextCatalog;
}

export function ScheduleContractSection({
  contract,
  kind,
  keysQuery,
  binding,
  refusal,
  templatedTextTemplates,
}: ScheduleContractSectionProps): ReactNode {
  return (
    <>
      <ExecutionKeyPicker
        query={keysQuery}
        binding={binding}
        value={contract.executionKey}
        onValueChange={contract.setExecutionKey}
        recordKind="schedule"
        error={refusalUnder(refusal, 'runs_as')}
      />
      {kind === 'tool' ? (
        <ScheduleDoorContractFields
          contract={contract.contract}
          onStartExprChange={contract.setStartExpr}
          onCancelExprChange={contract.setCancelExpr}
          onResumeExprChange={contract.setResumeExpr}
          onExtrasExprChange={contract.setExtrasExpr}
          templatedTextTemplates={templatedTextTemplates}
          errors={{
            start_expr: refusalUnder(refusal, 'start_expr'),
            cancel_expr: refusalUnder(refusal, 'cancel_expr'),
            resume_expr: refusalUnder(refusal, 'resume_expr'),
            extras_expr: refusalUnder(refusal, 'extras_expr'),
          }}
        />
      ) : (
        <ScheduleTemplatedJqField
          label="Start expression"
          description="jq over the input building the session's input {text, attachments}; null starts no turn"
          value={contract.sessionStartExpr}
          onChange={contract.setSessionStartExpr}
          declaration={SCHEDULE_SESSION_START_EXPR_DECLARATION}
          templatedTextTemplates={templatedTextTemplates}
          error={refusalUnder(refusal, 'start_expr')}
        />
      )}
    </>
  );
}
