/** The pieces the timeline's rows are made of. Every string is drawn as text, never as HTML. */
import { Card, errorMessage, useFocusReturnOnLeave } from '@tai42/studio-sdk';
import { type CSSProperties, type ReactNode, useRef } from 'react';

import type { RowOwner } from '../../fold';
import type { RowAct } from '../row-controls';

const smallStyle: CSSProperties = { fontSize: 'var(--tai-text-xs)' };

const lineStyle: CSSProperties = { margin: 0, overflowWrap: 'anywhere' };

/** Whose act a row is, where open work made it rather than the turn itself. */
export function WorkTag({ owner }: { readonly owner: RowOwner }): ReactNode {
  if (owner.workId === undefined) return null;
  return (
    <span className="tai-muted" style={smallStyle}>
      Work of turn {owner.turn}
    </span>
  );
}

/** One muted line of the session itself; `warning` gives it the warning ink. */
export function SystemLine({
  owner,
  warning = false,
  children,
}: {
  readonly owner: RowOwner;
  readonly warning?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className="tai-row">
      <p className={warning ? 'tai-status tai-status-warn' : 'tai-muted'} style={lineStyle}>
        {/* One child: the warning line is a flex box, and each child would be an item of it. */}
        <span>{children}</span>
      </p>
      <WorkTag owner={owner} />
    </div>
  );
}

/** A row with a body of its own: its label line, then the body. */
export function RowCard({
  owner,
  head,
  style,
  children,
}: {
  readonly owner?: RowOwner;
  readonly head: ReactNode;
  readonly style?: CSSProperties;
  readonly children?: ReactNode;
}): ReactNode {
  return (
    <Card style={style}>
      <div className="tai-stack tai-stack-2">
        <div className="tai-row">
          {head}
          {owner === undefined ? null : <WorkTag owner={owner} />}
        </div>
        {children}
      </div>
    </Card>
  );
}

/** Text with its own line breaks kept. */
export function PreservedText({ children }: { readonly children: string }): ReactNode {
  return <p style={{ ...lineStyle, whiteSpace: 'pre-wrap' }}>{children}</p>;
}

/** The controls of a row: where they leave with the focus in them, it stays in the timeline. */
export function RowControlGroup({
  inline = false,
  children,
}: {
  /** Set within a sentence, not on a line of its own. */
  readonly inline?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const root = useRef<HTMLSpanElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <span ref={root} className={inline ? undefined : 'tai-row'}>
      {children}
    </span>
  );
}

/** The refusal of the act asked at a row, under it. */
export function RowRefusal({ act }: { readonly act: RowAct | undefined }): ReactNode {
  if (act?.state !== 'refused') return null;
  return (
    <p role="alert" className="tai-status tai-status-err" style={lineStyle}>
      {errorMessage(act.error)}
    </p>
  );
}
