/**
 * How an owned record's ownership reads on its row: its visibility `Badge` (Private ·
 * Shared · Shared with <n>) and, while an administrator has it disabled, the `Badge`
 * Disabled.
 */
import type { ReactNode } from 'react';

import { Badge } from './badge';

/** Whom a record is shared with: everyone (`*`), the principals listed, or nobody (`null`). */
export type SharedWith = readonly string[] | '*' | null;

/** "Private", "Shared" (everyone) or "Shared with <n>". */
export function visibilityLabel(sharedWith: SharedWith): string {
  if (sharedWith === null) return 'Private';
  if (sharedWith === '*') return 'Shared';
  return `Shared with ${String(sharedWith.length)}`;
}

export function VisibilityBadge({ sharedWith }: { readonly sharedWith: SharedWith }): ReactNode {
  return (
    <Badge variant={sharedWith === null ? 'neutral' : 'primary'}>
      {visibilityLabel(sharedWith)}
    </Badge>
  );
}

/** The visibility badge, then Disabled while the record is disabled. */
export function OwnershipBadges({
  sharedWith,
  enabled,
}: {
  readonly sharedWith: SharedWith;
  readonly enabled: boolean;
}): ReactNode {
  return (
    <span className="tai-row">
      <VisibilityBadge sharedWith={sharedWith} />
      {enabled ? null : <Badge variant="warning">Disabled</Badge>}
    </span>
  );
}
