/**
 * The attachments field's value: the media ids it holds, then its other items (the
 * typed attachments), each in the order given. The uploads the field holds in flight
 * enter the value as each one attaches, in the order they were chosen.
 */
import type { AttachmentItem } from '../components/attachment-picker';

/** The field's value as a list; an absent value holds nothing. */
export function attachmentList(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The media ids of the uploads that attached, in their order. */
export function attachedIds(items: readonly AttachmentItem[]): string[] {
  return items.flatMap((item) => (item.state === 'attached' ? [item.media.media_id] : []));
}

function mediaIdsOf(list: readonly unknown[]): string[] {
  return list.filter((item): item is string => typeof item === 'string');
}

/**
 * The uploads the field shows: every one still uploading or failed, and every attached
 * one whose media id the value still holds.
 */
export function shownUploads(
  uploads: readonly AttachmentItem[],
  value: unknown,
): readonly AttachmentItem[] {
  const held = new Set(mediaIdsOf(attachmentList(value)));
  return uploads.filter((item) => item.state !== 'attached' || held.has(item.media.media_id));
}

/** The uploads after a change, and the value they make, `undefined` where it is unchanged. */
export interface SettledUploads {
  readonly uploads: readonly AttachmentItem[];
  readonly value: readonly unknown[] | undefined;
}

/**
 * Apply a change of the uploads (`before` to `after`) to the value. A media id the
 * value holds that no upload attached stays first; an attached upload stays in the
 * value while the value holds its id, and a newly attached one joins it; the other
 * items follow.
 */
export function settleUploads(
  value: unknown,
  before: readonly AttachmentItem[],
  after: readonly AttachmentItem[],
): SettledUploads {
  const given = attachmentList(value);
  const ids = mediaIdsOf(given);
  const inValue = new Set(ids);
  const attachedBefore = new Set(attachedIds(before));
  const uploads = after.filter(
    (item) =>
      item.state !== 'attached' ||
      inValue.has(item.media.media_id) ||
      !attachedBefore.has(item.media.media_id),
  );
  const next = [
    ...ids.filter((id) => !attachedBefore.has(id)),
    ...attachedIds(uploads),
    ...given.filter((item) => typeof item !== 'string'),
  ];
  const unchanged = next.length === given.length && next.every((item, i) => item === given[i]);
  return { uploads, value: unchanged ? undefined : next };
}
