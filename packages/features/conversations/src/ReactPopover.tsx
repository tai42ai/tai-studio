/**
 * The React action on a visitor's message, and the popover that sends an emoji to it.
 *
 * It is drawn where the message's own route is on a channel's door and the caller's grant
 * reaches the reaction. The door is read from the route list: a record gives its door to the
 * route's owner alone, and a linked person's transcript holds records of several routes.
 *
 * A refusal shows under the field while the popover is open and on the page's line once it is
 * gone. A reaction sent leaves no mark in the transcript: the platform records none.
 */
import {
  apiRoutes,
  type ConversationMessage,
  type ConversationRouteView,
  isChannelRoute,
} from '@tai42/api-client';
import {
  Field,
  heldDialog,
  Popover,
  TextInput,
  useApi,
  useCanWrite,
  useOpenDialog,
} from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useState } from 'react';

import { SendTextForm } from './SendTextForm';
import { failedOnPage, type WriteLineEnds } from './write-line';

/** One opening of the popover: each is an object of its own, which its request's ending names. */
interface ReactDialog {
  readonly kind: 'react';
}

const triggerStyle: CSSProperties = {
  alignSelf: 'flex-start',
  fontSize: 'var(--tai-text-xs)',
  color: 'var(--tai-color-text-muted)',
};

function ReactForm({
  record,
  label,
  line,
  onSent,
  onFailed,
}: {
  readonly record: ConversationMessage;
  readonly label: string;
  readonly line: WriteLineEnds;
  readonly onSent: () => void;
  /** Every refusal; the host shows it only once the popover is gone. */
  readonly onFailed: (error: unknown) => void;
}): ReactNode {
  const api = useApi();
  const [text, setText] = useState('');
  const mutation = useMutation({
    mutationFn: (emoji: string) =>
      api.reactToConversationMessage(record.route_name, record.message_id, { emoji }),
    onSuccess: onSent,
    onError: onFailed,
  });

  return (
    <SendTextForm
      label={label}
      text={text}
      pending={mutation.isPending}
      failure={mutation.isError ? { error: mutation.error, scope: 'react to message' } : null}
      line={line}
      onSend={mutation.mutate}
    >
      <Field label="Emoji">
        <TextInput
          value={text}
          placeholder="👍"
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </Field>
    </SendTextForm>
  );
}

export function ReactPopover({
  record,
  routes,
  line,
}: {
  readonly record: ConversationMessage;
  /** The page's route list, undefined until read. */
  readonly routes: readonly ConversationRouteView[] | undefined;
  /** The page's write line, which outlives the popover. */
  readonly line: WriteLineEnds;
}): ReactNode {
  const canReact = useCanWrite(
    apiRoutes.post_api_conversations_route_name_messages_message_id_reaction.path,
  );
  const dialogs = useOpenDialog<ReactDialog>();
  const held = heldDialog(dialogs, line.failed);

  const row = routes?.find((item) => item.route_name === record.route_name);
  if (!canReact || row === undefined || !isChannelRoute(row)) return null;

  const label = `React to message ${record.message_id}`;
  return (
    <Popover
      label={label}
      open={held !== null}
      onOpenChange={(open) => {
        if (open) dialogs.open({ kind: 'react' });
        else held?.onClose();
      }}
      trigger={
        <button type="button" className="tai-link-button" aria-label={label} style={triggerStyle}>
          React
        </button>
      }
    >
      {held === null ? null : (
        <ReactForm
          key={held.key}
          record={record}
          label={label}
          line={line}
          onSent={() => {
            held.onClose();
          }}
          onFailed={failedOnPage(held.onFailed, (error: unknown) => ({
            scope: 'react to message',
            about: `react to message ${record.message_id}`,
            error,
          }))}
        />
      )}
    </Popover>
  );
}
