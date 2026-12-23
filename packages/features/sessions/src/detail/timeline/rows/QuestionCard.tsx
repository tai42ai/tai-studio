/** The record of one question in the log: what was asked, and how it ended. */
import { Badge } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { QuestionRow } from '../../fold';
import { PreservedText, RowCard } from './row-parts';

function statusWords({ ask, ending }: QuestionRow, answerable: boolean): string {
  switch (ending?.event) {
    case undefined:
      return answerable ? 'Pending — answer it on the card below' : 'Pending — loading its card…';
    case 'ask.answered':
      return `Answered by ${ending.data.by}`;
    case 'ask.expired':
      return ask.on_expiry === 'kill' ? 'Expired — the turn ended' : 'Expired';
    case 'ask.withdrawn':
      return `Withdrawn: ${ending.data.cause}`;
  }
}

export function QuestionCard({
  row,
  answerable,
}: {
  readonly row: QuestionRow;
  /** The card that answers it is on the screen. */
  readonly answerable: boolean;
}): ReactNode {
  const { question, payload } = row.ask;
  return (
    <RowCard
      owner={row}
      head={
        <>
          <Badge variant="warning">Question</Badge>
          {payload === undefined ? null : <Badge variant="neutral">Structured</Badge>}
        </>
      }
    >
      {question === '' ? null : <PreservedText>{question}</PreservedText>}
      <span className="tai-muted">{statusWords(row, answerable)}</span>
    </RowCard>
  );
}
