/**
 * The add-schedule dialog's door-contract state: the execution key a fire runs as, a tool
 * target's four door-contract jqs, and an agent or a session target's start expression, each
 * kind's kept while another kind is picked. Kept in one hook so the dialog body stays small;
 * the pure `ScheduleDoorContract` it exposes feeds `buildScheduleBody`.
 */
import type { TemplatedText } from '@tai42/api-client';
import type { DoorContractFields } from '@tai42/studio-sdk';
import { useState } from 'react';

import type { ScheduleDoorContract } from './schedule-form';

export interface ScheduleContractState extends DoorContractFields {
  /** The pure door contract the submit body reads. */
  readonly contract: ScheduleDoorContract;
}

export function useScheduleContract(): ScheduleContractState {
  const [executionKey, setExecutionKey] = useState('');
  const [startExpr, setStartExpr] = useState<TemplatedText | null>(null);
  const [cancelExpr, setCancelExpr] = useState<TemplatedText | null>(null);
  const [resumeExpr, setResumeExpr] = useState<TemplatedText | null>(null);
  const [extrasExpr, setExtrasExpr] = useState<TemplatedText | null>(null);
  const [sessionStartExpr, setSessionStartExpr] = useState<TemplatedText | null>(null);

  return {
    executionKey,
    setExecutionKey,
    startExpr,
    setStartExpr,
    cancelExpr,
    setCancelExpr,
    resumeExpr,
    setResumeExpr,
    extrasExpr,
    setExtrasExpr,
    sessionStartExpr,
    setSessionStartExpr,
    contract: { startExpr, cancelExpr, resumeExpr, extrasExpr },
  };
}
