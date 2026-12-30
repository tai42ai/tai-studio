/**
 * The typed entry under the attach control: an image by its URL or a stored file by its
 * id. Enter, or leaving the input, adds the trimmed text and empties the input; Enter
 * never submits the enclosing form. A URL the attachment does not take stays in the
 * input with the refusal under it until the text changes, and holds the form not ready.
 */
import { type KeyboardEvent, type ReactNode, type Ref, useId, useState } from 'react';

import { XCircleIcon } from '../components/icons';
import { TextInput } from '../components/inputs';
import { isInputMethodKey } from '../input-method';
import { useFormReadyHold } from './form-readiness';
import { readTypedAttachment, type TypedAttachment } from './typed-attachment';

export const ATTACHMENT_ENTRY_LABEL = 'Image URL or stored file';
export const ATTACHMENT_ENTRY_REFUSAL =
  "Type an image's http or https link or its data: URI, or a stored file's id.";

const LINE_STYLE = { margin: 0 } as const;

export interface AttachmentEntryProps {
  readonly onAdd: (entry: TypedAttachment) => void;
  readonly ref?: Ref<HTMLInputElement>;
}

export function AttachmentEntry({ onAdd, ref }: AttachmentEntryProps): ReactNode {
  const inputId = useId();
  const helpId = `${inputId}-help`;
  const errorId = `${inputId}-err`;
  const [draft, setDraft] = useState('');
  const [refused, setRefused] = useState(false);
  useFormReadyHold(!refused);

  const add = (): void => {
    const text = draft.trim();
    if (text === '') return;
    const reading = readTypedAttachment(text);
    if (!reading.ok) {
      setRefused(true);
      return;
    }
    setDraft('');
    onAdd(reading.entry);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter' || isInputMethodKey(event.nativeEvent)) return;
    event.preventDefault();
    add();
  };

  return (
    <div className="tai-field">
      <label htmlFor={inputId} className="tai-field-label">
        {ATTACHMENT_ENTRY_LABEL}
      </label>
      <TextInput
        ref={ref}
        id={inputId}
        value={draft}
        placeholder="https://example.com/image.png"
        onChange={(event) => {
          setDraft(event.target.value);
          setRefused(false);
        }}
        onBlur={add}
        onKeyDown={onKeyDown}
        aria-invalid={refused ? true : undefined}
        aria-describedby={refused ? `${helpId} ${errorId}` : helpId}
        aria-errormessage={refused ? errorId : undefined}
        autoComplete="off"
        spellCheck={false}
      />
      <p id={helpId} className="tai-field-hint" style={LINE_STYLE}>
        Add an image by its link, which the model&apos;s provider opens, or a stored file by its id.
        Press Enter to add it.
      </p>
      {refused ? (
        <p id={errorId} role="alert" className="tai-field-error" style={LINE_STYLE}>
          <XCircleIcon />
          {ATTACHMENT_ENTRY_REFUSAL}
        </p>
      ) : null}
    </div>
  );
}
