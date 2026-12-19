/**
 * The Outcome cell of a run: its outcome's badge and, under it on a failed run that
 * carries the failure's text, a disclosure of that text.
 */
import type { Run } from '@tai42/api-client';
import { Badge, TD } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';

import type { RunOutcome } from './filters';
import { RUN_OUTCOME_LABEL } from './run-outcome-words';

const OUTCOME_VARIANT: Readonly<Record<RunOutcome, string>> = {
  running: 'primary',
  success: 'success',
  error: 'danger',
  parked: 'warning',
  aborted: 'neutral',
};

/** The text sets the column's width up to its measure: a table cell would else squeeze it to the badge's. */
const errorTextStyle: CSSProperties = {
  margin: 0,
  width: 'max-content',
  maxWidth: '60ch',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
};

export function RunOutcomeCell({ outcome, error }: Pick<Run, 'outcome' | 'error'>): ReactNode {
  return (
    <TD>
      <Badge variant={OUTCOME_VARIANT[outcome]}>{RUN_OUTCOME_LABEL[outcome]}</Badge>
      {error === null ? null : (
        <details style={{ cursor: 'auto' }}>
          <summary style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>Error</summary>
          <p style={errorTextStyle}>{error}</p>
        </details>
      )}
    </TD>
  );
}
