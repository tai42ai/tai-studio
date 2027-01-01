import type { TemplatedText } from '@tai42/api-client';

/** What a door's form holds of the run each fire starts: who it runs as, and its jqs. */
export interface DoorContractFields {
  readonly executionKey: string;
  readonly setExecutionKey: (value: string) => void;
  readonly startExpr: TemplatedText | null;
  readonly setStartExpr: (value: TemplatedText | null) => void;
  readonly cancelExpr: TemplatedText | null;
  readonly setCancelExpr: (value: TemplatedText | null) => void;
  readonly resumeExpr: TemplatedText | null;
  readonly setResumeExpr: (value: TemplatedText | null) => void;
  readonly extrasExpr: TemplatedText | null;
  readonly setExtrasExpr: (value: TemplatedText | null) => void;
  /** An agent or a session target's start expression, building the input each fire sends. */
  readonly sessionStartExpr: TemplatedText | null;
  readonly setSessionStartExpr: (value: TemplatedText | null) => void;
}
