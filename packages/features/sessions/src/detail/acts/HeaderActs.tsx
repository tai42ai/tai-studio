/** The header's acts on a session, each where the session takes it. */
import { Button } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { SessionActs } from './use-session-acts';

export function HeaderActs({ acts }: { readonly acts: SessionActs }): ReactNode {
  const { offers, ask, pending, move } = acts;
  return (
    <>
      {offers('stop') ? (
        <Button
          type="button"
          variant="secondary"
          pending={acts.stopping}
          pendingLabel="Stopping"
          onClick={acts.stop}
        >
          Stop
        </Button>
      ) : null}
      {offers('fork') ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            ask({ kind: 'fork' });
          }}
        >
          Fork…
        </Button>
      ) : null}
      {move.state === 'absent' ? null : (
        <Button
          type="button"
          variant="secondary"
          disabled={move.state === 'failed' || pending.move !== undefined}
          onClick={() => {
            ask({ kind: 'move' });
          }}
        >
          Move to version…
        </Button>
      )}
      {offers('close') ? (
        <Button
          type="button"
          variant="danger"
          disabled={pending.close !== undefined}
          onClick={() => {
            ask({ kind: 'close' });
          }}
        >
          Close…
        </Button>
      ) : null}
    </>
  );
}
