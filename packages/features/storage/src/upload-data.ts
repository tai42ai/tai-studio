/** Upload-dialog data: the file-entry model, its status badges, the file readers, the stored
 * names and the pre-flight conflict check against them, and a batch's failure. */
import { errorMessage } from '@tai42/studio-sdk';

export type UploadMode = 'text' | 'files';

/** The stored ids an upload is checked against: `pending` while they are read, `unread` where
 *  they cannot be. */
export type StoredNames = readonly string[] | 'pending' | 'unread';

/** One picked file, its derived resource id, and its per-file upload outcome. */
export interface FileEntry {
  readonly id: string;
  readonly file: File;
  readonly status: 'pending' | 'uploading' | 'done' | 'error';
  readonly error: string | null;
}

/** A refused upload, and what it was sending. */
export interface UploadFailure {
  readonly error: unknown;
  readonly what: string;
}

/** The one failure a batch's `failures` read as, each file with its own reason; `null` where
 *  every file landed. */
export function batchFailure(failures: readonly UploadFailure[]): UploadFailure | null {
  const [first] = failures;
  if (first === undefined) return null;
  if (failures.length === 1) return first;
  return {
    error: new Error(
      failures.map(({ error, what }) => `${what}: ${errorMessage(error)}`).join('; '),
    ),
    what: `${String(failures.length)} files`,
  };
}

/** Why a batch with files that are no text is refused on the templates door. */
export const notTextMessage = (ids: readonly string[]): string =>
  `These files are not UTF-8 text: ${ids.join(', ')}. Only text can be stored here: this deployment does not serve the storage doors, or your access does not reach them.`;

/** The one failure of a batch of which nothing is sent, since its files `notText` are no text. */
export const notTextFailure = (
  batch: readonly FileEntry[],
  notText: readonly string[],
): UploadFailure => ({
  error: new Error(notTextMessage(notText)),
  what: batch.length === 1 ? notText.join() : `${String(batch.length)} files`,
});

export const STATUS_BADGE: Record<FileEntry['status'], { label: string; variant: string }> = {
  pending: { label: 'Ready', variant: 'neutral' },
  uploading: { label: 'Uploading…', variant: 'primary' },
  done: { label: 'Uploaded', variant: 'success' },
  error: { label: 'Failed', variant: 'danger' },
};

/**
 * Read a picked file as base64, stripping the `data:<mime>;base64,` prefix the door
 * does not want. A read failure rejects loudly — never a stale/empty payload.
 */
export function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error(`Could not read ${file.name}`));
    };
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error(`Could not read ${file.name}`));
        return;
      }
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Read a picked file as UTF-8 text, or `null` when its bytes are not UTF-8. A read
 * failure rejects loudly.
 */
export async function readFileUtf8(file: File): Promise<string | null> {
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch (error) {
    throw new Error(`Could not read ${file.name}`, { cause: error });
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}

/**
 * The pre-flight conflict check, run BEFORE any request: a derived id that already
 * exists (upload overwrites) or a name picked twice in the batch blocks the whole
 * batch so nothing is clobbered by accident. Names that are not read hold no id.
 */
export function uploadConflicts(
  outstanding: readonly FileEntry[],
  storedNames: StoredNames,
): string[] {
  const existing = new Set(typeof storedNames === 'string' ? [] : storedNames);
  const seen = new Map<string, number>();
  for (const entry of outstanding) seen.set(entry.id, (seen.get(entry.id) ?? 0) + 1);
  return outstanding
    .filter((entry) => existing.has(entry.id) || (seen.get(entry.id) ?? 0) > 1)
    .map((entry) => entry.id);
}
