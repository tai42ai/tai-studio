/** The divider a turn opens with, and the two acts from the point before that turn. */
import { Button } from '@tai42/studio-sdk';
import { type CSSProperties, type ReactNode, useId } from 'react';

import type { TurnRow } from '../../fold';
import type { RowControls } from '../row-controls';
import { RowControlGroup } from './row-parts';

const ruleStyle: CSSProperties = {
  flex: '1 1 var(--tai-space-4)',
  borderTop: '1px solid var(--tai-color-border)',
};

function suffixOf({ origin, droppedBefore }: TurnRow): string {
  const named = origin?.kind == null ? '' : ` (${origin.kind})`;
  const started = origin === undefined ? '' : ` · the agent's own${named}`;
  const dropped =
    droppedBefore === undefined
      ? ''
      : ` · dropped by the rewind to before turn ${String(droppedBefore)}`;
  return `${started}${dropped}`;
}

export function TurnDivider({
  row,
  controls: { forkFrom, rewindTo, rewindPending },
}: {
  readonly row: TurnRow;
  readonly controls: RowControls;
}): ReactNode {
  const labelId = useId();
  const { turn } = row;
  const inConversation = row.droppedBefore === undefined;
  const offered = inConversation && (forkFrom !== undefined || rewindTo !== undefined);
  return (
    <div className="tai-row">
      <span aria-hidden="true" style={ruleStyle} />
      <span id={labelId} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        Turn {turn}
        <span className="tai-muted">{suffixOf(row)}</span>
      </span>
      <span aria-hidden="true" style={ruleStyle} />
      {offered ? (
        <RowControlGroup>
          {forkFrom === undefined ? null : (
            <Button
              type="button"
              variant="ghost"
              aria-describedby={labelId}
              onClick={() => {
                forkFrom(turn);
              }}
            >
              Fork from here
            </Button>
          )}
          {rewindTo === undefined ? null : (
            <Button
              type="button"
              variant="ghost"
              aria-describedby={labelId}
              disabled={rewindPending}
              onClick={() => {
                rewindTo(turn);
              }}
            >
              Rewind to here
            </Button>
          )}
        </RowControlGroup>
      ) : null}
    </div>
  );
}
