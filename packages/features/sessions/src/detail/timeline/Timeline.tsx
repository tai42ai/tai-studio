/**
 * A session's event log as rows, in a scroll region of its own that follows its tail. It takes
 * the height the column it stands in leaves it, so the host bounds that column.
 */
import {
  ArrowDownIcon,
  Button,
  ScrollRegion,
  Skeleton,
  useFocusReturnOnLeave,
} from '@tai42/studio-sdk';
import { type CSSProperties, type ReactNode, useRef } from 'react';

import type { SessionConnection } from '../stream';
import { RowGroups, type RowGroupsProps } from './RowGroups';
import { StreamFoot } from './StreamFoot';
import { useReadingPlace } from './use-reading-place';

const columnStyle: CSSProperties = { minHeight: 0 };

const frameStyle: CSSProperties = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
};

/** Its own anchoring is off: `useReadingPlace` keeps the reader's place, in every browser alike. */
const regionStyle: CSSProperties = { minHeight: 0, overflowY: 'auto', overflowAnchor: 'none' };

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

/** The rows' own padding, so the first ones take the place of the loading ones. */
const loadingStyle: CSSProperties = { padding: 'var(--tai-space-1)' };

export interface TimelineProps extends RowGroupsProps {
  readonly connection: SessionConnection;
  /** The session is being opened, so its log may hold nothing yet. */
  readonly opening: boolean;
}

function LoadingRows(): ReactNode {
  return (
    <div className="tai-stack tai-stack-3" style={loadingStyle}>
      <Skeleton height={48} />
      <Skeleton height={48} />
      <Skeleton height={48} />
    </div>
  );
}

function JumpToLatest({ onJump }: { readonly onJump: () => void }): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <div ref={root} style={jumpStyle}>
      <Button type="button" variant="secondary" style={{ pointerEvents: 'auto' }} onClick={onJump}>
        <ArrowDownIcon />
        Jump to latest
      </Button>
    </div>
  );
}

export function Timeline({ connection, opening, ...log }: TimelineProps): ReactNode {
  const { rows, acts } = log;
  const { regionRef, rowsRef, following, jumpToTail } = useReadingPlace(rows, acts);
  const logIsEmpty = opening && connection.state === 'live';
  return (
    <div className="tai-stack tai-stack-2" style={columnStyle}>
      <div style={frameStyle}>
        <ScrollRegion label="Session timeline" axis="vertical" ref={regionRef} style={regionStyle}>
          {following ? null : <JumpToLatest onJump={jumpToTail} />}
          <div ref={rowsRef} className="tai-stack tai-stack-1">
            {rows.length === 0 && !logIsEmpty ? <LoadingRows /> : null}
            <RowGroups {...log} />
          </div>
        </ScrollRegion>
      </div>
      <StreamFoot connection={connection} />
    </div>
  );
}
