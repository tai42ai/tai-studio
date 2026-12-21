/**
 * A batch of picked files and its upload. The backend door stays single-item, so the
 * batch LOOPS it — one request per file, each id derived from the file name — keeping a
 * per-file success/failure. A conflict (an id already stored, or a name picked twice)
 * blocks the whole batch first. `onClose` runs only when every file succeeded; a partial
 * failure keeps the failed files listed to retry, and a 401 ends the batch at its file.
 * The templates door stores text only, so on it every file must decode as UTF-8 and a
 * file that does not blocks the batch.
 */
import { ApiUnauthorizedError } from '@tai42/api-client';
import { errorMessage, useApi } from '@tai42/studio-sdk';
import { useState } from 'react';

import {
  batchFailure,
  type FileEntry,
  readFileBase64,
  readFileUtf8,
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

export function useFilesUpload({
  door,
  existingIds,
  onWritten,
  onFailed,
  onClose,
}: {
  readonly door: StorageDoor;
  readonly existingIds: readonly string[];
  readonly onWritten: (ids: readonly string[]) => void;
  readonly onFailed: (failure: UploadFailure) => void;
  readonly onClose: () => void;
}): FilesUpload {
  const api = useApi();
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [notText, setNotText] = useState<readonly string[]>([]);

  const outstanding = entries.filter((entry) => entry.status !== 'done');
  const conflicts = uploadConflicts(outstanding, existingIds);
  const canSubmit =
    outstanding.length > 0 && conflicts.length === 0 && notText.length === 0 && !submitting;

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
    const texts = new Map<string, string>();
    if (door === 'templates') {
      const undecodable: string[] = [];
      for (const entry of outstanding) {
        const text = await readFileUtf8(entry.file);
        if (text === null) undecodable.push(entry.id);
        else texts.set(entry.id, text);
      }
      if (undecodable.length > 0) {
        setNotText(undecodable);
        setSubmitting(false);
        return;
      }
    }
    const written: string[] = [];
    const failures: UploadFailure[] = [];
    for (const entry of outstanding) {
      patch(entry.id, { status: 'uploading', error: null });
      try {
        const text = texts.get(entry.id);
        if (text !== undefined) {
          await api.uploadTemplate(entry.id, text);
        } else {
          const content = await readFileBase64(entry.file);
          await api.uploadStorageResource({ id: entry.id, content_base64: content });
        }
        patch(entry.id, { status: 'done', error: null });
        written.push(entry.id);
      } catch (err) {
        patch(entry.id, { status: 'error', error: errorMessage(err) });
        failures.push({ error: err, what: entry.id });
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
