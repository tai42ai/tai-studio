/**
 * `RoleBadge` — a principal's one role as a neutral badge. A `null` role — access not written
 * from a role template — reads "No role", with a tooltip saying so; the badge sits in a
 * button so the explanation opens on keyboard focus as well as on hover.
 */
import type { CSSProperties, ReactNode } from 'react';

import { Badge } from './badge';
import { Tooltip } from './tooltip';

export const NO_ROLE_LABEL = 'No role';
const NO_ROLE_NOTE = 'Access was set directly, not from a role.';

/** A badge's tooltip trigger: a bare button, so the badge alone is what shows. */
export const badgeTriggerStyle: CSSProperties = {
  padding: 0,
  border: 'none',
  background: 'none',
  font: 'inherit',
  cursor: 'help',
};

export function RoleBadge({ role }: { readonly role: string | null }): ReactNode {
  if (role !== null) {
    return <Badge variant="neutral">{role}</Badge>;
  }
  return (
    <Tooltip content={NO_ROLE_NOTE}>
      <button type="button" style={badgeTriggerStyle} data-testid="no-role-badge">
        <Badge variant="neutral">{NO_ROLE_LABEL}</Badge>
      </button>
    </Tooltip>
  );
}
