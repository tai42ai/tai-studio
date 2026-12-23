/**
 * The compose box at a thread's foot: a textarea and a send button that POST a
 * human message into the thread. One of the conversation monitor's thread
 * mutations, grafted onto the otherwise read-only monitor.
 *
 * On success the input clears and the transcript read is invalidated, so the tail
 * shows the sent message at once rather than on its next poll. The box is drawn where the
 * caller's grant reaches the send, and a line stands in its place otherwise. A send failure
 * surfaces LOUDLY and the typed text is kept: the refusal shows under the control while the
 * person is on this thread and on the page's line once they are not.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Button,
  Card,
  Field,
  OutsideAccessNote,
  Textarea,
  useApi,
  useCanWrite,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, type SyntheticEvent, useState } from 'react';

import { conversationTranscriptPrefix } from './keys';
import { shownUnder, type WriteLineEnds } from './write-line';

const formStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-3)',
};

export function ComposeMessage({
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
  const [text, setText] = useState('');
  const canSend = useCanWrite(apiRoutes.post_api_conversations_route_name_thread_messages.path);

  const mutation = useMutation({
    mutationFn: (message: string) =>
      api.sendConversationThreadMessage(route, { thread_id: threadId, text: message }),
    onSuccess: () => {
      setText('');
      void queryClient.invalidateQueries({
        queryKey: conversationTranscriptPrefix(route, threadId),
      });
    },
    onError: (error) => {
      line.failed({
        seat: { place: { route, thread: threadId }, control: 'send' },
        scope: 'send message',
        about: `send a message to thread ${threadId}`,
        error,
      });
    },
  });
  const failure = shownUnder(line.line, { route, thread: threadId }, 'send') ? line.line : null;

  const trimmed = text.trim();
  const onSubmit = (event: SyntheticEvent): void => {
    event.preventDefault();
    if (trimmed === '') return;
    line.started();
    mutation.mutate(trimmed);
  };

  if (!canSend) {
    return <OutsideAccessNote>Sending a message is outside your access.</OutsideAccessNote>;
  }

  return (
    <Card>
      <form aria-label="Send a message" onSubmit={onSubmit} style={formStyle}>
        <Field label="Message">
          <Textarea
            value={text}
            placeholder="Type a reply…"
            disabled={mutation.isPending}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </Field>
        {failure !== null ? <WriteFailure error={failure.error} scope={failure.scope} /> : null}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            type="submit"
            variant="primary"
            disabled={trimmed === ''}
            pending={mutation.isPending}
            pendingLabel="Sending"
          >
            Send
          </Button>
        </div>
      </form>
    </Card>
  );
}
