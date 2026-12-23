/**
 * The rows of a log, in groups, so that a long one costs what its tail does: a frame draws again
 * only the groups it changed, the groups before the tail are drawn after it, and the browser lays
 * out those near the part in view. Once drawn, every row is in the document, for the tab order and
 * for a search of the page.
 */
import { Skeleton } from '@tai42/studio-sdk';
import { type CSSProperties, memo, type ReactNode } from 'react';

import type { TimelineRow } from '../fold';
import type { RowAct, RowControls } from './row-controls';
import type { ExpiryWords } from './rows/EventLine';
import { TimelineRowView } from './TimelineRowView';
import { TAIL_GROUPS, useDrawnGroups } from './use-drawn-groups';

const GROUP_ROWS = 50;

/** About the height of a group, in pixels, where it has none of its own yet. */
const GROUP_HEIGHT = GROUP_ROWS * 80;

/**
 * Positioned, to hold what the rows hide from sight, which would else be placed against the
 * region's frame; padded, so a group does not clip the focus ring of a control at a row's edge.
 */
const groupStyle: CSSProperties = { position: 'relative', padding: 'var(--tai-space-1)' };

/** Before the tail: laid out only near the part of the log in view. */
const deferredStyle: CSSProperties = {
  ...groupStyle,
  contentVisibility: 'auto',
  containIntrinsicBlockSize: `auto ${String(GROUP_HEIGHT)}px`,
};

export interface RowGroupsProps {
  readonly rows: readonly TimelineRow[];
  /** One object until an act's offer changes: every row is drawn again with a new one. */
  readonly controls: RowControls;
  /** How the acts asked at the rows stand, by the row's position; one object as `controls` is. */
  readonly acts: ReadonlyMap<number, RowAct>;
  /** The questions whose card is on the screen, by `ask_id`; one object as `controls` is. */
  readonly shownCards: ReadonlySet<string>;
  /** One function until its words change, as `controls` is. */
  readonly expiryWords: ExpiryWords;
}

interface RowGroupProps extends RowGroupsProps {
  /** The position of the group's first row. */
  readonly from: number;
  readonly tail: boolean;
}

/** Whether a group is the same: its own rows, and everything else it is given. */
function sameGroup(
  { rows: before, ...held }: RowGroupProps,
  { rows: after, ...given }: RowGroupProps,
): boolean {
  const { from } = given;
  const rowsSame = Array.from({ length: GROUP_ROWS }, (_, at) => from + at).every(
    (position) => before[position] === after[position],
  );
  return (
    rowsSame &&
    (Object.keys(given) as (keyof typeof given)[]).every((name) => held[name] === given[name])
  );
}

const RowGroup = memo(function RowGroup({
  rows,
  from,
  tail,
  controls,
  acts,
  shownCards,
  expiryWords,
}: RowGroupProps): ReactNode {
  return (
    <div className="tai-stack tai-stack-3" style={tail ? groupStyle : deferredStyle}>
      {rows.slice(from, from + GROUP_ROWS).map((row, index) => {
        const position = from + index;
        return (
          <TimelineRowView
            key={position}
            row={row}
            position={position}
            controls={controls}
            act={acts.get(position)}
            answerable={row.kind === 'question' && shownCards.has(row.ask.ask_id)}
            expiryWords={expiryWords}
          />
        );
      })}
    </div>
  );
}, sameGroup);

export function RowGroups(props: RowGroupsProps): ReactNode {
  const count = Math.ceil(props.rows.length / GROUP_ROWS);
  const drawn = useDrawnGroups(count);
  return Array.from({ length: count }, (_, group) =>
    drawn.has(group) ? (
      <RowGroup
        key={group}
        from={group * GROUP_ROWS}
        tail={group >= count - TAIL_GROUPS}
        {...props}
      />
    ) : (
      <Skeleton key={group} height={GROUP_HEIGHT} />
    ),
  );
}
