/** The session another one was forked from, and the point of its conversation the fork took. */
import type { schemas } from '@tai42/api-client';
import { AppLink } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function ForkedFrom({
  source,
}: {
  readonly source: NonNullable<schemas.Session['forked_from']>;
}): ReactNode {
  return (
    <>
      <AppLink to="sessions" search={{ session: source.session }} className="tai-link tai-mono">
        {source.session}
      </AppLink>{' '}
      <span className="tai-muted" style={{ whiteSpace: 'nowrap' }}>
        {source.turn === null ? 'as it stood' : `before turn ${String(source.turn)}`}
      </span>
    </>
  );
}
