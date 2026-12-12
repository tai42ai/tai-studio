/**
 * The Doors group's rows after the Doors page, read at load from the door registry
 * (`GET /api/doors`): each page `doorsGroupPages` places, a page the session's projection
 * covers as a link and a token with no page as itself, disabled, with " (no page)". While
 * the registry loads the group holds the Doors page alone; a failed opening read shows the
 * group's error with Retry, and a failed re-read keeps the rows under the group's line.
 */
import type { MeProjection } from '@tai42/api-client';
import {
  doorsListKey,
  ErrorState,
  FailedRefreshBoundary,
  noPageLabel,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { doorsGroupPages } from './doors-group';
import { NavItem } from './nav-item';
import { LISTED_TOKENS } from './routes';
import { tokenCovered } from './token-requirements';

export function DoorsGroupRows({ projection }: { projection: MeProjection }): ReactNode {
  const api = useApi();
  const doors = useQuery({
    queryKey: doorsListKey,
    queryFn: ({ signal }) => api.listDoors(signal),
  });
  if (doors.isPending) return null;
  if (doors.isLoadingError) {
    return (
      <li>
        <ErrorState message="Doors could not be loaded." onRetry={() => void doors.refetch()} />
      </li>
    );
  }
  const rows = doorsGroupPages(doors.data.doors, LISTED_TOKENS).map((page) => {
    if (page.kind === 'no-page') {
      return (
        <li key={page.token}>
          <span className="tai-nav-link" aria-disabled="true">
            {noPageLabel(page.token)}
          </span>
        </li>
      );
    }
    return tokenCovered(projection, page.token) ? (
      <NavItem key={page.token} token={page.token} />
    ) : null;
  });
  return (
    <>
      {doors.isRefetchError ? (
        <li>
          <FailedRefreshBoundary noun="doors" reads={[doors]} />
        </li>
      ) : null}
      {rows}
    </>
  );
}
