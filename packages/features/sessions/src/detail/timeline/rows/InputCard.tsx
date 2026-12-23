/** The **You** row: one input, whichever door it came by, and what became of it. */
import { Badge } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { InputRow } from '../../fold';
import { PreservedText, RowCard } from './row-parts';

/** The door of this screen's own sends. */
const OWN_DOOR = 'api:sessions';

export function InputCard({ row }: { readonly row: InputRow }): ReactNode {
  const { echo, queued } = row;
  const { text, attachments, door } = echo.data;
  const count = attachments.length;
  return (
    <RowCard
      owner={row}
      style={{ background: 'var(--tai-color-accent-tint)' }}
      head={
        <>
          <span className="tai-label">You</span>
          {queued ? <Badge variant="neutral">Queued</Badge> : null}
          {echo.event === 'input.dropped' ? (
            <Badge variant="warning">Dropped: {echo.data.cause}</Badge>
          ) : null}
          {count === 0 ? null : (
            <Badge variant="neutral">
              {count === 1 ? '1 attachment' : `${String(count)} attachments`}
            </Badge>
          )}
          {door === OWN_DOOR ? null : <Badge variant="neutral">via {door}</Badge>}
        </>
      }
    >
      {text === null ? null : <PreservedText>{text}</PreservedText>}
    </RowCard>
  );
}
