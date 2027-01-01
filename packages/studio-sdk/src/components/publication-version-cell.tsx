/** `PublicationVersionCell` — a publication's live version, with its test version beside it while one stands. */
import type { PublicationEntry } from '@tai42/api-client';
import type { ReactNode } from 'react';

export type PublicationVersionCellProps = Pick<PublicationEntry, 'live_version' | 'test_version'>;

export function PublicationVersionCell({
  live_version: live,
  test_version: test,
}: PublicationVersionCellProps): ReactNode {
  return (
    <span className="tai-row">
      <span>{`v${String(live)}`}</span>
      {test === null ? null : <span className="tai-muted">{`test v${String(test)}`}</span>}
    </span>
  );
}
