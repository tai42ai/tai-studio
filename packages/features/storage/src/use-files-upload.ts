/**
 * A batch of picked files and its upload. The backend door stays single-item, so the
 * batch LOOPS it — one request per file, each id derived from the file name — keeping a
 * per-file success/failure. A conflict (an id already stored, or a name picked twice)
 * blocks the whole batch first, which waits for the stored ids; where they cannot be read, only
 * a name picked twice does. `onClose` runs only when every file succeeded; a partial
 * failure keeps the failed files listed to retry, and a 401 ends the batch at its file.
 * The templates door stores text only, so on it every file must decode as UTF-8 and a
 * file that does not blocks the batch, a refusal like any other. A file that cannot be read fails alone, on either door.
 */
import { ApiUnauthorizedError } from '@tai42/api-client';
import { errorMessage, useApi } from '@tai42/studio-sdk';
import { useState } from 'react';

import {
  batchFailure,
  type FileEntry,
  notTextFailure,
  readFileBase64,
  readFileUtf8,
  type StoredNames,
  uploadConflicts,
  type UploadFailure,
} from './upload-data';
import type { StorageDoor } from './use-storage-doors';

export interface FilesUpload {
  readonly entries: readonly FileEntry[];
  readonly conflicts: readonly string[];
  /** The files the templates door refuses: their bytes are not UTF-8 text. */
  readonly notText: readonly string[];
  readonly canSubmit: boolean;
  readonly submitting: boolean;
  readonly choose: (files: readonly File[]) => void;
  readonly submit: () => Promise<void>;
}

/** What a batch reads as text, by file id: the templates door's; empty on the storage door. */
interface TextsRead {
  readonly texts: ReadonlyMap<string, string>;
  readonly notText: readonly string[];
  readonly unreadable: ReadonlyMap<string, unknown>;
}

async function readTexts(door: StorageDoor, entries: readonly FileEntry[]): Promise<TextsRead> {
  const texts = new Map<string, string>();
  const notText: string[] = [];
  const unreadable = new Map<string, unknown>();
  for (const { id, file } of door === 'templates' ? entries : []) {
    try {
      const text = await readFileUtf8(file);
      if (text === null) notText.push(id);
      else texts.set(id, text);
    } catch (error) {
      unreadable.set(id, error);
    }
  }
  return { texts, notText, unreadable };
}

export function useFilesUpload({
  door,
  storedNames,
  onWritten,
  onFailed,
  onClose,
}: {
  readonly door: StorageDoor;
  readonly storedNames: StoredNames;
  readonly onWritten: (ids: readonly string[]) => void;
  readonly onFailed: (failure: UploadFailure) => void;
  readonly onClose: () => void;
}): FilesUpload {
  const api = useApi();
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [notText, setNotText] = useState<readonly string[]>([]);

  const outstanding = entries.filter((entry) => entry.status !== 'done');
  const conflicts = uploadConflicts(outstanding, storedNames);
  const canSubmit =
    outstanding.length > 0 &&
    storedNames !== 'pending' &&
    conflicts.length === 0 &&
    notText.length === 0 &&
    !submitting;

  const choose = (files: readonly File[]): void => {
    setEntries(files.map((file) => ({ id: file.name, file, status: 'pending', error: null })));
    setNotText([]);
  };

  const patch = (entryId: string, next: Partial<FileEntry>): void => {
    setEntries((prev) =>
      prev.map((entry) => (entry.id === entryId ? { ...entry, ...next } : entry)),
    );
  };

  const submit = async (): Promise<void> => {
    if (!canSubmit) return;
    setSubmitting(true);
    const read = await readTexts(door, outstanding);
    const written: string[] = [];
    const failures: UploadFailure[] = [];
    const fail = (entryId: string, error: unknown): void => {
      patch(entryId, { status: 'error', error: errorMessage(error) });
      failures.push({ error, what: entryId });
    };
    for (const [entryId, error] of read.unreadable) fail(entryId, error);
    if (read.notText.length > 0) {
      setNotText(read.notText);
      setSubmitting(false);
      onFailed(notTextFailure(outstanding, read.notText));
      return;
    }
    for (const entry of outstanding) {
      if (read.unreadable.has(entry.id)) continue;
      patch(entry.id, { status: 'uploading', error: null });
      try {
        const text = read.texts.get(entry.id);
        if (text !== undefined) {
          await api.uploadTemplate(entry.id, text);
        } else {
          const content = await readFileBase64(entry.file);
          await api.uploadStorageResource({ id: entry.id, content_base64: content });
        }
        patch(entry.id, { status: 'done', error: null });
        written.push(entry.id);
      } catch (err) {
        fail(entry.id, err);
        // Every further call would meet the same dead credential.
        if (err instanceof ApiUnauthorizedError) break;
      }
    }
    setSubmitting(false);
    if (written.length > 0) onWritten(written);
    const failed = batchFailure(failures);
    if (failed === null) onClose();
    else onFailed(failed);
  };

  return { entries, conflicts, notText, canSubmit, submitting, choose, submit };
}
