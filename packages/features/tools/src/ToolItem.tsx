/**
 * One tool row: its display label as an `AppLink` setting `?tool=` (preserving the
 * active `?tags=` and `?q=`), the real name shown secondary+mono when a display name
 * overrides it, and — for who may edit the tool — an Edit affordance opening the overlay dialog.
 */
import { AppLink, Button } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ToolBadges } from './badges';
import type { ToolView } from './toolView';

/** Push a following flex item to the far edge of its `.tai-row`. */
const spacerStyle = { marginLeft: 'auto' };

export interface ToolItemProps {
  readonly view: ToolView;
  readonly selected: boolean;
  readonly preserveTags: readonly string[];
  readonly preserveQuery: string | undefined;
  readonly canEdit: boolean;
  readonly onEdit: (view: ToolView) => void;
}

/** The selector, within a list, of the link that opens the tool of a real name. */
export function toolLinkSelector(name: string): string {
  return `[data-tool-name="${CSS.escape(name)}"] > a`;
}

/** The link's spoken name: the words the row shows, so a renamed tool answers to both. */
function linkName(view: ToolView): string {
  return `Open tool ${view.hasCustomName ? `${view.displayName} ${view.name}` : view.name}`;
}

export function ToolItem({
  view,
  selected,
  preserveTags,
  preserveQuery,
  canEdit,
  onEdit,
}: ToolItemProps): ReactNode {
  return (
    <div className="tai-row" data-tool-name={view.name}>
      <AppLink
        to="tools"
        search={{
          tool: view.name,
          tags: preserveTags.length > 0 ? [...preserveTags] : undefined,
          q: preserveQuery,
        }}
        aria-label={linkName(view)}
        aria-current={selected ? 'page' : undefined}
        className="tai-nav-item"
      >
        <span className={view.hasCustomName ? undefined : 'tai-mono'}>{view.displayName}</span>
        {view.hasCustomName ? <span className="tai-muted tai-mono">{view.name}</span> : null}
      </AppLink>
      <ToolBadges badges={view.badges} />
      {canEdit ? (
        <>
          <div style={spacerStyle} />
          <Button
            variant="ghost"
            aria-label={`Edit tool ${view.name}`}
            onClick={() => {
              onEdit(view);
            }}
          >
            Edit
          </Button>
        </>
      ) : null}
    </div>
  );
}
