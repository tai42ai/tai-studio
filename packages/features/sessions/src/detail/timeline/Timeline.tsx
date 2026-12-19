/**
 * A session's event log as rows, in a scroll region of its own that follows its tail. It takes
 * the height the column it stands in leaves it, so the host bounds that column.
 */
import { ArrowDownIcon, Button, ScrollRegion, Skeleton } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';

import type { TimelineRow } from '../fold';
import type { SessionConnection } from '../stream';
import type { RowAct, RowControls } from './row-controls';
import type { ExpiryWords } from './rows/EventLine';
import { StreamFoot } from './StreamFoot';
import { TimelineRowView } from './TimelineRowView';
import { useTailFollow } from './use-tail-follow';

const columnStyle: CSSProperties = { minHeight: 0 };

const frameStyle: CSSProperties = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
};

const regionStyle: CSSProperties = { minHeight: 0, overflowY: 'auto' };

/**
 * Positioned, to hold what the rows hide from sight, which would else be placed against the
 * frame; padded, so the region does not clip the focus ring of a control at a row's edge.
 */
const rowsStyle: CSSProperties = { position: 'relative', padding: 'var(--tai-space-1)' };

/**
 * Inside the region, so the tab order meets it before the rows' controls, and placed against the
 * frame, so it does not scroll with them.
 */
const jumpStyle: CSSProperties = {
  position: 'absolute',
  insetInline: 0,
  bottom: 'var(--tai-space-3)',
  zIndex: 'var(--tai-z-sticky)',
  display: 'flex',
  justifyContent: 'center',
  pointerEvents: 'none',
};

export interface TimelineProps {
  readonly rows: readonly TimelineRow[];
  readonly connection: SessionConnection;
  /** The session is being opened, so its log may hold nothing yet. */
  readonly opening: boolean;
  /** One object until an act's offer changes: every row is drawn again with a new one. */
  readonly controls: RowControls;
  /** How the acts asked at the rows stand, by the row's position. */
  readonly acts: ReadonlyMap<number, RowAct>;
  /** The questions whose card is on the screen, by `ask_id`. */
  readonly shownCards: ReadonlySet<string>;
  /** One function until its words change, as `controls` is. */
  readonly expiryWords: ExpiryWords;
}

function LoadingRows(): ReactNode {
  return (
    <>
      <Skeleton height={48} />
      <Skeleton height={48} />
      <Skeleton height={48} />
    </>
  );
}

export function Timeline({
  rows,
  connection,
  opening,
  controls,
  acts,
  shownCards,
  expiryWords,
}: TimelineProps): ReactNode {
  const { regionRef, following, jumpToTail } = useTailFollow(rows, acts);
  const logIsEmpty = opening && connection.state === 'live';
  return (
    <div className="tai-stack tai-stack-2" style={columnStyle}>
      <div style={frameStyle}>
        <ScrollRegion label="Session timeline" axis="vertical" ref={regionRef} style={regionStyle}>
          {following ? null : (
            <div style={jumpStyle}>
              <Button
                type="button"
                variant="secondary"
                style={{ pointerEvents: 'auto' }}
                onClick={jumpToTail}
              >
                <ArrowDownIcon />
                Jump to latest
              </Button>
            </div>
          )}
          <div className="tai-stack tai-stack-3" style={rowsStyle}>
            {rows.length === 0 && !logIsEmpty ? <LoadingRows /> : null}
            {rows.map((row, position) => (
              <TimelineRowView
                key={position}
                row={row}
                position={position}
                controls={controls}
                act={acts.get(position)}
                answerable={row.kind === 'question' && shownCards.has(row.ask.ask_id)}
                expiryWords={expiryWords}
              />
            ))}
          </div>
        </ScrollRegion>
      </div>
      <StreamFoot connection={connection} />
    </div>
  );
}
