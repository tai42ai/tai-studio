/**
 * The composer at the detail's foot: a message and its attachments, sent as one input of the
 * session. What was sent is drawn by the session's own events, never here. A refusal shows under
 * the composer, which keeps its content, and on the page's line once the composer is gone. The host
 * keys it by the session.
 */
import {
  type AttachmentItem,
  AttachmentPicker,
  attachmentsReady,
  Button,
  Card,
  Field,
  Textarea,
  useApi,
  useFocusReturnOnLeave,
  useToldOnceGone,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { type CSSProperties, type KeyboardEvent, type ReactNode, useRef, useState } from 'react';

const controlsStyle: CSSProperties = {
  alignItems: 'flex-start',
  flexWrap: 'nowrap',
};

const attachStyle: CSSProperties = { flex: 1, minWidth: 0 };

/** The code of a key the input method took, which Safari sends once the composition has ended. */
const INPUT_METHOD_KEY = 229;

const ofInputMethod = (event: globalThis.KeyboardEvent): boolean =>
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- no other member tells this key
  event.isComposing || event.keyCode === INPUT_METHOD_KEY;

export interface ComposerProps {
  readonly sessionId: string;
  readonly placeholder: string;
  /** The session takes no message yet: no control answers. */
  readonly disabled: boolean;
  /** Whether the caller may store a media, which "Attach" does. */
  readonly attaches: boolean;
  /** The page's line of a message refused once the composer is gone. */
  readonly lineEnds: WriteLineEnds;
}

export function Composer({
  sessionId,
  placeholder,
  disabled,
  attaches,
  lineEnds,
}: ComposerProps): ReactNode {
  const api = useApi();
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [items, setItems] = useState<readonly AttachmentItem[]>([]);
  // The mutation's own `isPending` reaches the render a task late, after a second Enter could.
  const [sending, setSending] = useState(false);

  const tellOnceGone = useToldOnceGone(lineEnds.failed);
  const input = useMutation({
    onMutate: lineEnds.opened,
    mutationFn: () =>
      api.sendSessionInput(sessionId, {
        text: text.trim() === '' ? null : text,
        attachments: items.flatMap((item) =>
          item.state === 'attached' ? [item.media.media_id] : [],
        ),
      }),
    onSuccess: () => {
      setText('');
      setItems([]);
    },
    onError: (error) => {
      tellOnceGone({
        error,
        scope: 'send message',
        about: `send the message to session ${sessionId}`,
      });
    },
    onSettled: () => {
      setSending(false);
    },
  });

  const empty = text.trim() === '' && items.length === 0;
  const blocked = disabled || empty || !attachmentsReady(items);

  const send = (): void => {
    if (blocked || sending) return;
    setSending(true);
    // "Send" is disabled once the text clears, which would drop the focus it holds.
    textRef.current?.focus();
    input.mutate();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    // An Enter that ends an input method's composition is the text's own.
    if (event.key !== 'Enter' || event.shiftKey || ofInputMethod(event.nativeEvent)) return;
    event.preventDefault();
    send();
  };

  return (
    <div ref={root} className="tai-stack tai-stack-3">
      <Card>
        <div className="tai-stack tai-stack-3">
          <Field label="Message" hideLabel>
            <Textarea
              ref={textRef}
              rows={2}
              maxRows={8}
              aria-label="Message"
              value={text}
              placeholder={placeholder}
              disabled={disabled}
              // Not `disabled`, which would drop the focus.
              readOnly={sending}
              onKeyDown={onKeyDown}
              onChange={(event) => {
                setText(event.target.value);
              }}
            />
          </Field>
          <div className="tai-row" style={controlsStyle}>
            <div style={attachStyle}>
              {attaches ? (
                <AttachmentPicker
                  items={items}
                  onItemsChange={setItems}
                  disabled={disabled || sending}
                />
              ) : null}
            </div>
            <Button
              type="button"
              variant="primary"
              disabled={blocked}
              pending={sending}
              pendingLabel="Sending"
              onClick={send}
            >
              Send
            </Button>
          </div>
        </div>
      </Card>
      {input.isError ? <WriteFailure error={input.error} scope="send message" /> : null}
    </div>
  );
}
