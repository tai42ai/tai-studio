import type { StreamInteraction } from '@tai42/studio-sdk';
import { Badge, ChevronDownIcon, ChevronRightIcon } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';
import { useId, useState } from 'react';

import type { InteractionGroup } from './inbox-grouping';
import { groupPendingLabel } from './inbox-grouping';
import { InboxCard } from './InboxCard';

export const listStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-4)',
};

export const groupStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-3)',
};

const groupHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--tai-space-2)',
  justifyContent: 'flex-start',
};

/**
 * One group of the inbox at its one stable place in the list. Each card owns its
 * answer write, so every card stays mounted — hidden, never removed — across a
 * collapse and across the group growing or shrinking. Only a group of several
 * questions gets the `tai-card` frame and the collapsible "Related questions"
 * header (keyboard operable, `aria-expanded`, defaults expanded, carrying the
 * pending count); a lone question stays a bare card, since grouping chrome would
 * be noise.
 */
export function InboxGroup({
  group,
  onCancel,
}: {
  readonly group: InteractionGroup;
  readonly onCancel: (interaction: StreamInteraction) => void;
}): ReactNode {
  const [open, setOpen] = useState(true);
  const panelId = useId();
  const framed = group.items.length > 1;
  const collapsed = framed && !open;
  return (
    <div
      className={framed ? 'tai-card' : undefined}
      style={framed ? groupStyle : undefined}
      data-testid={framed ? 'interaction-group' : undefined}
      data-group-id={group.groupId}
    >
      {framed ? (
        <button
          type="button"
          className="tai-btn tai-btn-ghost"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            setOpen((prev) => !prev);
          }}
          style={groupHeaderStyle}
        >
          {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
          <span>Related questions</span>
          <Badge variant={group.pending > 0 ? 'primary' : 'neutral'}>
            {groupPendingLabel(group)}
          </Badge>
        </button>
      ) : null}
      {/* No inline `display` while hidden: it would beat the user agent's
          `[hidden] { display: none }`. */}
      <div id={panelId} hidden={collapsed} style={collapsed ? undefined : listStyle}>
        {group.items.map((interaction) => (
          <InboxCard
            key={interaction.interaction_id}
            interaction={interaction}
            onCancel={() => {
              onCancel(interaction);
            }}
          />
        ))}
      </div>
    </div>
  );
}
