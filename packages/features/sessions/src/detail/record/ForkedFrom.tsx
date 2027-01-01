/** The session another one was forked from, and the point of its conversation the fork took. */
import type { schemas } from '@tai42/api-client';
import { AppLink, sessionSearch } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { SessionsFilter } from '../../keys';

export function ForkedFrom({
  source,
  filter,
}: {
  readonly source: NonNullable<schemas.Session['forked_from']>;
  /** On a row of the list: the list's filters, which the link keeps. */
  readonly filter?: SessionsFilter;
}): ReactNode {
  return (
    <>
      <AppLink
        to="agents"
        search={{ ...filter, ...sessionSearch(source.session) }}
        className="tai-link tai-mono"
      >
        {source.session}
      </AppLink>{' '}
      <span className="tai-muted" style={{ whiteSpace: 'nowrap' }}>
        {source.turn === null ? 'as it stood' : `before turn ${String(source.turn)}`}
      </span>
    </>
  );
}
