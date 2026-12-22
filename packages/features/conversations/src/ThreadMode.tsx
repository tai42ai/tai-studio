/**
 * A thread's reply mode: whether the route's target answers on its own (`agent`) or is held
 * back so a human answers (`manual`). One of the conversation monitor's thread
 * mutations, grafted onto the otherwise read-only monitor.
 *
 * The read tells the checkbox its state; flipping it PUTs the new mode and, on
 * success, invalidates the read so the control re-settles from the server's own
 * answer. The checkbox is drawn where the caller's grant reaches the write; without it the
 * mode's sentence stands over a line that says so. A read failure and a flip failure each
 * surface LOUDLY: a refused flip shows under the control while the person is on this thread
 * and on the page's line once they are not.
 */
import { apiRoutes, type ConversationThreadMode } from '@tai42/api-client';
import {
  Card,
  Checkbox,
  errorMessage,
  ErrorState,
  OutsideAccessNote,
  Skeleton,
  useApi,
  useCanWrite,
  useRegisterRefreshableRead,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode } from 'react';

import { conversationThreadModeKey } from './keys';
import { shownUnder, type WriteLineEnds } from './write-line';

const headerStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-3)',
};

export function ThreadMode({
  route,
  threadId,
  line,
}: {
  readonly route: string;
  readonly threadId: string;
  /** The page's write line, which outlives this thread's pane. */
  readonly line: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const queryKey = conversationThreadModeKey(route, threadId);
  const canSetMode = useCanWrite(
    apiRoutes.put_api_conversations_route_name_thread_mode.path,
    'PUT',
  );

  const mode = useQuery({
    queryKey,
    queryFn: ({ signal }) => api.getConversationThreadMode(route, threadId, signal),
  });
  useRegisterRefreshableRead(mode);

  const mutation = useMutation({
    mutationFn: (next: ConversationThreadMode) =>
      api.setConversationThreadMode(route, threadId, next),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error, next) => {
      line.failed({
        seat: { place: { route, thread: threadId }, control: 'mode' },
        scope: 'set thread mode',
        about: `set thread ${threadId} to ${next === 'agent' ? 'agent' : 'manual'} replies`,
        error,
      });
    },
  });
  const failure = shownUnder(line.line, { route, thread: threadId }, 'mode') ? line.line : null;

  let body: ReactNode;
  if (mode.isPending) {
    body = <Skeleton height={40} />;
  } else if (mode.isLoadingError) {
    body = <ErrorState message={errorMessage(mode.error)} onRetry={() => void mode.refetch()} />;
  } else {
    body = (
      <div style={headerStyle}>
        {canSetMode ? (
          <Checkbox
            label="Agent replies automatically"
            checked={mode.data.mode === 'agent'}
            aria-disabled={mutation.isPending}
            onCheckedChange={(next) => {
              line.started();
              mutation.mutate(next ? 'agent' : 'manual');
            }}
          />
        ) : null}
        <span className="tai-muted" style={{ fontSize: 'var(--tai-text-xs)' }}>
          {mode.data.mode === 'agent'
            ? 'The agent answers new messages in this thread.'
            : 'New messages wait for a human reply.'}
        </span>
        {canSetMode ? null : (
          <OutsideAccessNote>Changing the reply mode is outside your access.</OutsideAccessNote>
        )}
        {failure !== null ? <WriteFailure error={failure.error} scope={failure.scope} /> : null}
      </div>
    );
  }

  return <Card>{body}</Card>;
}
