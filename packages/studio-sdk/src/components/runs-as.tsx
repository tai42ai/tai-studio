/** The key an owned record runs as, as its row shows it. */
import type { ReactNode } from 'react';

/** The record's own execution key, else its owner, whom a record without one runs as. */
export function RunsAs({
  runsAs,
  owner,
}: {
  readonly runsAs: string | null;
  readonly owner: string;
}): ReactNode {
  return <code style={{ fontSize: 'var(--tai-text-sm)' }}>{runsAs ?? owner}</code>;
}
