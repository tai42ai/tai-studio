/**
 * The attach control: a button that opens the file picker, and a chip for each chosen file.
 * Every file uploads as soon as it is chosen; the host holds the items and gates its submit by
 * {@link attachmentsReady}. An upload in flight ends with the control: none runs off the screen.
 */
import {
  type ChangeEvent,
  Children,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useRef,
} from 'react';

import { errorMessage } from '../errors';
import { formatBytes } from '../format';
import { useApi } from '../hooks/useApi';
import { useFocusReturnOnLeave } from './focus-return';
import { CloseIcon, XCircleIcon } from './icons';
import { Button } from './primitives';

/** How far a chosen file's upload came. */
export type AttachmentState =
  | { readonly state: 'uploading' }
  | {
      readonly state: 'attached';
      readonly media: { readonly media_id: string; readonly kind: string };
    }
  | { readonly state: 'failed'; readonly error: string };

/** One chosen file. `id` is the item's own, unlike the `media_id` an attached one carries. */
export type AttachmentItem = {
  readonly id: string;
  readonly name: string;
  /** The file's size in bytes. */
  readonly size: number;
} & AttachmentState;

/** Whether every item is attached: none uploading, none failed. */
export function attachmentsReady(items: readonly AttachmentItem[]): boolean {
  return items.every((item) => item.state === 'attached');
}

// What the file picker offers; the server decides what it takes.
const IMAGES_AND_DOCUMENTS = [
  'image/*',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
].join(',');

const nameStyle: CSSProperties = {
  maxWidth: '24ch',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

// A refusal's line under one chip leaves the chips beside it where they stand.
const rowStyle: CSSProperties = { alignItems: 'flex-start' };

const chipItemStyle: CSSProperties = { minWidth: 0 };

export interface AttachmentChipProps {
  readonly name: string;
  /** The size in bytes, where the chip stands for a file that has one. */
  readonly size?: number;
  /** The word after the name: what the attachment is, or what is happening to it. */
  readonly word?: string;
  /** Why the attachment failed, under the chip. */
  readonly error?: string;
  readonly disabled?: boolean;
  readonly onRemove: () => void;
}

/**
 * One attachment's chip, an item of the picker's list. A chip that leaves while it holds the
 * focus returns it to what is left of the picker.
 */
export function AttachmentChip({
  name,
  size,
  word,
  error,
  disabled,
  onRemove,
}: AttachmentChipProps): ReactNode {
  const errorId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(rootRef);
  return (
    <div ref={rootRef} role="listitem" className="tai-stack tai-stack-2" style={chipItemStyle}>
      <span className="tai-chip tai-chip-static">
        <span title={name} style={nameStyle}>
          {name}
        </span>
        {size === undefined ? null : <span className="tai-muted">{formatBytes(size)}</span>}
        <span className="tai-muted" aria-live="polite">
          {word}
        </span>
        <button
          type="button"
          className="tai-icon-btn"
          aria-label={`Remove ${name}`}
          aria-describedby={error === undefined ? undefined : errorId}
          disabled={disabled}
          onClick={onRemove}
        >
          <CloseIcon />
        </button>
      </span>
      {error === undefined ? null : (
        <span id={errorId} role="alert" className="tai-field-error">
          <XCircleIcon />
          {error}
        </span>
      )}
    </div>
  );
}

/** The chip's word and its error line, by the item's state. */
function chipReading(item: AttachmentItem): Pick<AttachmentChipProps, 'word' | 'error'> {
  switch (item.state) {
    case 'uploading':
      return { word: 'Uploading…' };
    case 'attached':
      return { word: item.media.kind };
    case 'failed':
      return { error: item.error };
  }
}

let itemsMade = 0;

/** An id no other item has, through every mount of every picker. */
function newItemId(): string {
  itemsMade += 1;
  return `attachment-${String(itemsMade)}`;
}

export interface AttachmentPickerProps {
  readonly items: readonly AttachmentItem[];
  /**
   * Applies `update` to the host's current items, as a state setter does: uploads settle in any
   * order, so each names its change and never the whole list.
   */
  readonly onItemsChange: (
    update: (current: readonly AttachmentItem[]) => readonly AttachmentItem[],
  ) => void;
  readonly disabled?: boolean;
  /** The host's own chips, each an {@link AttachmentChip}, after the files' in the same row. */
  readonly children?: ReactNode;
}

export function AttachmentPicker({
  items,
  onItemsChange,
  disabled,
  children,
}: AttachmentPickerProps): ReactNode {
  const api = useApi();
  const inputRef = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLButtonElement>(null);
  const uploads = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const inFlight = uploads.current;
    return () => {
      for (const controller of inFlight.values()) controller.abort();
    };
  }, []);

  const upload = (id: string, file: File): void => {
    const controller = new AbortController();
    uploads.current.set(id, controller);
    // An item removed meanwhile is no longer in the list, so its settling changes nothing.
    const settle = (state: AttachmentState): void => {
      uploads.current.delete(id);
      onItemsChange((current) =>
        current.map((item) =>
          item.id === id ? { id, name: item.name, size: item.size, ...state } : item,
        ),
      );
    };
    void api.uploadMedia(file, controller.signal).then(
      ({ media_id, kind }) => {
        settle({ state: 'attached', media: { media_id, kind } });
      },
      (error: unknown) => {
        settle({ state: 'failed', error: errorMessage(error) });
      },
    );
  };

  const onFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = Array.from(event.target.files ?? [], (file) => ({ id: newItemId(), file }));
    // Reset so choosing the same file again fires `change` again.
    event.target.value = '';
    onItemsChange((current) => [
      ...current,
      ...chosen.map(({ id, file }): AttachmentItem => ({
        id,
        name: file.name,
        size: file.size,
        state: 'uploading',
      })),
    ]);
    for (const { id, file } of chosen) upload(id, file);
  };

  const remove = (id: string): void => {
    onItemsChange((current) => current.filter((item) => item.id !== id));
    uploads.current.get(id)?.abort();
    // The pressed button leaves with its chip; focus stays on the control.
    attachRef.current?.focus();
  };

  const hasChips = items.length > 0 || Children.toArray(children).length > 0;

  return (
    <div className="tai-stack tai-stack-2">
      <div className="tai-row">
        <Button
          ref={attachRef}
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          Attach
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept={IMAGES_AND_DOCUMENTS}
          multiple
          style={{ display: 'none' }}
          aria-hidden="true"
          tabIndex={-1}
          onChange={onFiles}
        />
      </div>
      {hasChips ? (
        <div className="tai-row" role="list" aria-label="Attachments" style={rowStyle}>
          {items.map((item) => (
            <AttachmentChip
              key={item.id}
              name={item.name}
              size={item.size}
              {...chipReading(item)}
              disabled={disabled}
              onRemove={() => {
                remove(item.id);
              }}
            />
          ))}
          {children}
        </div>
      ) : null}
    </div>
  );
}
