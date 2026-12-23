import { describe, expect, it } from 'vitest';

import type { AttachmentItem } from '../components/attachment-picker';
import { settleUploads, shownUploads } from './attachments-value';

const uploading = (id: string): AttachmentItem => ({
  id,
  name: `${id}.png`,
  size: 1,
  state: 'uploading',
});
const attached = (id: string, mediaId: string): AttachmentItem => ({
  id,
  name: `${id}.png`,
  size: 1,
  state: 'attached',
  media: { media_id: mediaId, kind: 'image' },
});
const failed = (id: string): AttachmentItem => ({
  id,
  name: `${id}.png`,
  size: 1,
  state: 'failed',
  error: 'refused',
});

describe('settleUploads', () => {
  it('adds attached media ids in the order the files were chosen, before the typed entries', () => {
    const typed = { url: 'https://example.com/a.png' };
    const before = [uploading('a'), uploading('b')];
    const bFirst = settleUploads([typed], before, [uploading('a'), attached('b', 'm-b')]);
    expect(bFirst.value).toEqual(['m-b', typed]);
    const aNext = settleUploads(bFirst.value, bFirst.uploads, [
      attached('a', 'm-a'),
      attached('b', 'm-b'),
    ]);
    expect(aNext.value).toEqual(['m-a', 'm-b', typed]);
  });

  it('changes nothing while a file uploads or fails', () => {
    expect(settleUploads([], [], [uploading('a')]).value).toBeUndefined();
    expect(settleUploads([], [uploading('a')], [failed('a')]).value).toBeUndefined();
    expect(settleUploads(undefined, [], [uploading('a')]).value).toBeUndefined();
  });

  it('drops a removed upload from the value', () => {
    const before = [attached('a', 'm-a'), attached('b', 'm-b')];
    expect(settleUploads(['m-a', 'm-b'], before, [attached('b', 'm-b')]).value).toEqual(['m-b']);
  });

  it('keeps a media id no upload here made, first', () => {
    const settled = settleUploads(['m-0'], [uploading('a')], [attached('a', 'm-a')]);
    expect(settled.value).toEqual(['m-0', 'm-a']);
  });

  it('forgets an attached upload whose id the value no longer holds', () => {
    const settled = settleUploads(
      [],
      [attached('a', 'm-a')],
      [attached('a', 'm-a'), uploading('b')],
    );
    expect(settled.uploads).toEqual([uploading('b')]);
    expect(settled.value).toBeUndefined();
  });
});

describe('shownUploads', () => {
  it('shows uploading and failed files, and attached ones the value holds', () => {
    const uploads = [uploading('a'), failed('b'), attached('c', 'm-c'), attached('d', 'm-d')];
    expect(shownUploads(uploads, ['m-c']).map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });
});
