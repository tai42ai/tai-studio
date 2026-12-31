/**
 * A field of the platform's attachment type: the attach control with no text box, and
 * the typed entry under it. Each file uploads as it is chosen and enters the value as
 * its media id once attached; each typed entry follows the ids as `{url}` or `{file}`.
 * An upload in flight or failed holds the form not ready. One that may be left unset offers
 * "Not set" first, apart from the empty list.
 */
import { type ReactNode, useContext, useLayoutEffect, useRef, useState } from 'react';

import {
  AttachmentChip,
  type AttachmentItem,
  AttachmentPicker,
  attachmentsReady,
} from '../components/attachment-picker';
import { AttachmentEntry } from './attachment-entry';
import { attachedIds, attachmentList, settleUploads, shownUploads } from './attachments-value';
import { FormErrorWordsContext } from './context';
import { FieldGroup } from './field-group';
import { useFormReadyHold } from './form-readiness';
import { useNewestValue } from './newest-value';
import { NotSetCheckbox } from './not-set';
import { isTypedAttachment, typedAttachmentWords } from './typed-attachment';

/** A value item the field draws as a chip of its own: a media id no upload here made, or a typed entry. */
interface HeldChip {
  readonly key: string;
  /** The item's place in the value. */
  readonly index: number;
  readonly name: string;
  readonly word: string | undefined;
}

/** A value item's chip words, or `undefined` for an upload's media id or an unreadable item. */
function chipWords(
  item: unknown,
  uploaded: ReadonlySet<string>,
): Pick<HeldChip, 'name' | 'word'> | undefined {
  if (typeof item === 'string')
    return uploaded.has(item) ? undefined : { name: item, word: undefined };
  return isTypedAttachment(item) ? typedAttachmentWords(item) : undefined;
}

/**
 * The chips after the uploads': each value item that is neither an upload's media id
 * nor unreadable, keyed by its words and its count among equals so a chip keeps its
 * element when another leaves.
 */
function heldChips(list: readonly unknown[], uploads: readonly AttachmentItem[]): HeldChip[] {
  const uploaded = new Set(attachedIds(uploads));
  const seen = new Map<string, number>();
  return list.flatMap((item, index) => {
    const words = chipWords(item, uploaded);
    if (words === undefined) return [];
    const base = JSON.stringify(item);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return [{ key: `${base}#${String(count)}`, index, ...words }];
  });
}

export interface AttachmentsFieldProps {
  readonly heading: string;
  readonly description: string | undefined;
  readonly error: string | undefined;
  readonly mayBeUnset: boolean;
  readonly value: unknown;
  readonly onChange: (value: unknown) => void;
}

export function AttachmentsField({
  heading,
  description,
  error,
  mayBeUnset,
  value,
  onChange,
}: AttachmentsFieldProps): ReactNode {
  const errorWords = useContext(FormErrorWordsContext);
  const [uploads, setUploads] = useState<readonly AttachmentItem[]>([]);
  const uploadsRef = useRef(uploads);
  // Uploads settle after the render that started them, so a change reads the newest value.
  const newest = useNewestValue(value, onChange);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const shown = shownUploads(uploads, value);
  useFormReadyHold(attachmentsReady(shown));
  const worded = shown.map((item) =>
    item.state === 'failed'
      ? { ...item, error: errorWords.upload_failed({ name: item.name, reason: item.error }) }
      : item,
  );
  const list = attachmentList(value);
  const chips = heldChips(list, shown);

  const onItemsChange = (
    update: (current: readonly AttachmentItem[]) => readonly AttachmentItem[],
  ): void => {
    const before = uploadsRef.current;
    const settled = settleUploads(newest.read(), before, update(before));
    uploadsRef.current = settled.uploads;
    setUploads(settled.uploads);
    if (settled.value !== undefined) newest.emit(settled.value);
  };

  // A removed chip hands the focus to the chip that takes its place, else the typed entry.
  const focusAt = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const position = focusAt.current;
    if (position === undefined) return;
    focusAt.current = undefined;
    const items = rootRef.current?.querySelectorAll<HTMLElement>('[role="listitem"]') ?? [];
    const next =
      position < chips.length ? items[items.length - chips.length + position] : undefined;
    (next?.querySelector<HTMLElement>('button') ?? inputRef.current)?.focus();
  });

  const removeChip = (chip: HeldChip, position: number): void => {
    focusAt.current = position;
    // An upload that settled since this render may have moved the item in the value.
    const current = attachmentList(newest.read());
    const at = current.indexOf(list[chip.index]);
    newest.emit(current.filter((_, index) => index !== at));
  };

  return (
    <FieldGroup heading={heading} description={description} error={error} atRoot={false}>
      {mayBeUnset ? <NotSetCheckbox value={value} empty={[]} onChange={newest.emit} /> : null}
      <div ref={rootRef} className="tai-stack tai-stack-2">
        <AttachmentPicker items={worded} onItemsChange={onItemsChange}>
          {chips.map((chip, position) => (
            <AttachmentChip
              key={chip.key}
              name={chip.name}
              word={chip.word}
              onRemove={() => {
                removeChip(chip, position);
              }}
            />
          ))}
        </AttachmentPicker>
        <AttachmentEntry
          ref={inputRef}
          onAdd={(entry) => {
            newest.emit([...attachmentList(newest.read()), entry]);
          }}
        />
      </div>
    </FieldGroup>
  );
}
