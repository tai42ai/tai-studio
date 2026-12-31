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
import { apiRoutes, type ConversationMessage, isChannelRoute } from '@tai42/api-client';
import {
  Button,
  Field,
  Popover,
  TextInput,
  useApi,
  useCanWrite,
  useOpenDialog,
  useRegisterRefreshableRead,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, type SyntheticEvent, useState } from 'react';

import { conversationRoutesQuery } from './routes-query';
import { failedOnPage, type WriteLineEnds } from './write-line';

const REACT = { kind: 'react' } as const;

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

  const trimmed = text.trim();
  const onSubmit = (event: SyntheticEvent): void => {
    event.preventDefault();
    if (trimmed === '') return;
    line.started();
    mutation.mutate(trimmed);
  };

  return (
    <form aria-label={label} onSubmit={onSubmit} className="tai-stack tai-stack-3">
      <Field label="Emoji">
        <TextInput
          value={text}
          placeholder="👍"
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </Field>
      {mutation.isError ? <WriteFailure error={mutation.error} scope="react to message" /> : null}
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
  );
}

export function ReactPopover({
  record,
  line,
}: {
  readonly record: ConversationMessage;
  /** The page's write line, which outlives the popover. */
  readonly line: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const routes = useQuery(conversationRoutesQuery(api));
  useRegisterRefreshableRead(routes);
  const canReact = useCanWrite(
    apiRoutes.post_api_conversations_route_name_messages_message_id_reaction.path,
  );
  const dialogs = useOpenDialog<typeof REACT>();

  const row = routes.data?.items.find((item) => item.route_name === record.route_name);
  if (!canReact || row === undefined || !isChannelRoute(row)) return null;

  const label = `React to message ${record.message_id}`;
  return (
    <Popover
      label={label}
      open={dialogs.dialog !== null}
      onOpenChange={(open) => {
        if (open) dialogs.open(REACT);
        else dialogs.close(REACT);
      }}
      trigger={
        <button type="button" className="tai-link-button" aria-label={label} style={triggerStyle}>
          React
        </button>
      }
    >
      <ReactForm
        key={dialogs.key}
        record={record}
        label={label}
        line={line}
        onSent={() => {
          dialogs.close(REACT);
        }}
        onFailed={dialogs.failureOfDialogAct(
          REACT,
          failedOnPage(line, (error: unknown) => ({
            scope: 'react to message',
            about: `react to message ${record.message_id}`,
            error,
          })),
        )}
      />
    </Popover>
  );
}
