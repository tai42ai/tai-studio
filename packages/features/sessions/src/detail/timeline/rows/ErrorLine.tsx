/** The row of an `error` event, with the act its code offers. */
import type { SessionEventOf } from '@tai42/api-client';
import { AppLink, Button, ErrorState } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { RowOwner } from '../../fold';
import type { RowAct, RowControls } from '../row-controls';
import { RowControlGroup, RowRefusal, WorkTag } from './row-parts';

export function ErrorLine({
  owner,
  error,
  position,
  controls: { forceClose, closePending },
  act,
}: {
  readonly owner: RowOwner;
  readonly error: SessionEventOf<'error'>['data'];
  readonly position: number;
  readonly controls: RowControls;
  readonly act: RowAct | undefined;
}): ReactNode {
  return (
    <div className="tai-stack tai-stack-2">
      <ErrorState message={`${error.code}: ${error.message}`} />
      <WorkTag owner={owner} />
      {error.code === 'close_refused' && forceClose !== undefined ? (
        <RowControlGroup>
          <Button
            type="button"
            variant="danger"
            aria-disabled={closePending}
            pending={act?.state === 'pending'}
            pendingLabel="Closing"
            onClick={() => {
              forceClose(position);
            }}
          >
            Close with force
          </Button>
        </RowControlGroup>
      ) : null}
      {error.code === 'credential_unresolved' ? (
        <span>
          <AppLink to="connections" className="tai-link">
            Open Connections
          </AppLink>
        </span>
      ) : null}
      <RowRefusal act={act} />
    </div>
  );
}
