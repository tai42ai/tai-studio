/**
 * The add-schedule dialog's door-contract section: the execution-key picker (the api
 * key every recurring fire runs as) and the four door-contract jq fields.
 */
import {
  type ExecutionKeyBinding,
  ExecutionKeyPicker,
  type ExecutionKeyQuery,
  type TemplatedTextCatalog,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ScheduleDoorContractFields } from './ScheduleDoorContractFields';
import type { ScheduleContractState } from './use-schedule-contract';

export interface ScheduleContractSectionProps {
  readonly contract: ScheduleContractState;
  readonly keysQuery: ExecutionKeyQuery;
  /** How the dialog binds its key (`useExecutionKeyBinding()`). */
  readonly binding: ExecutionKeyBinding;
  /** The save's refusal of the key, shown under the picker. */
  readonly keyRefusal: string | null;
  readonly templatedTextTemplates: TemplatedTextCatalog;
}

export function ScheduleContractSection({
  contract,
  keysQuery,
  binding,
  keyRefusal,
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
        error={keyRefusal ?? undefined}
      />
      <ScheduleDoorContractFields
        contract={contract.contract}
        onStartExprChange={contract.setStartExpr}
        onCancelExprChange={contract.setCancelExpr}
        onResumeExprChange={contract.setResumeExpr}
        onExtrasExprChange={contract.setExtrasExpr}
        templatedTextTemplates={templatedTextTemplates}
      />
    </>
  );
}
