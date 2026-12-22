/** What the header's acts say under it: a refusal, and the versions read that failed to open. */
import { Button, errorMessage } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';

import type { SessionActs } from './use-session-acts';

const lineStyle: CSSProperties = { margin: 0, overflowWrap: 'anywhere' };

function VersionsFailure({
  error,
  retry,
}: {
  readonly error: unknown;
  readonly retry: () => void;
}): ReactNode {
  return (
    <div role="alert" className="tai-row">
      <span className="tai-status tai-status-err" style={lineStyle}>
        Versions could not be loaded: {errorMessage(error)}
      </span>
      <Button type="button" onClick={retry}>
        Retry
      </Button>
    </div>
  );
}

export function HeaderActLines({
  acts: { headerRefusal, move },
}: {
  readonly acts: SessionActs;
}): ReactNode {
  return (
    <>
      {headerRefusal === null ? null : (
        <p role="alert" className="tai-status tai-status-err" style={lineStyle}>
          {errorMessage(headerRefusal.error)}
        </p>
      )}
      {move.state === 'failed' ? <VersionsFailure error={move.error} retry={move.retry} /> : null}
    </>
  );
}
