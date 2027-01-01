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
import { Card, Field, OutsideAccessNote, Textarea, useApi, useCanWrite } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { conversationTranscriptPrefix } from './keys';
import { SendTextForm } from './SendTextForm';
import { shownUnder, type WriteLineEnds } from './write-line';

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

  if (!canSend) {
    return <OutsideAccessNote>Sending a message is outside your access.</OutsideAccessNote>;
  }

  return (
    <Card>
      <SendTextForm
        label="Send a message"
        text={text}
        pending={mutation.isPending}
        failure={failure}
        line={line}
        onSend={mutation.mutate}
      >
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
      </SendTextForm>
    </Card>
  );
}
