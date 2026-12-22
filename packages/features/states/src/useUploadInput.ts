/**
 * An upload door's file input: reads the selection (one `.json` document, optionally one `.jq`
 * file) and hands it to the door's handler, holding the uploading flag meanwhile. Every
 * failure — a bad selection or the handler's — is the loud inline `uploadError`, and the page's
 * write line once the door is gone, never swallowed. A refusal the door asks about itself is no
 * `uploadError`, and is the write line's too once there is no door to ask. `onAttempt` runs as each attempt starts,
 * before anything can fail, so the door drops what its last attempt left.
 */
import { errorMessage, useToldOnceGone, type WriteLineEnds } from '@tai42/studio-sdk';
import { type ChangeEvent, useState } from 'react';

import { readUploadSelection, type UploadSelection } from './readUploadSelection';

export interface UploadInput {
  readonly uploadError: string | null;
  readonly uploading: boolean;
  readonly onFile: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
}

export function useUploadInput({
  onAttempt,
  handle,
  writeEnds,
}: {
  onAttempt: () => void;
  /** Answers the refusal the door now asks the person about, `null` where the upload landed. */
  handle: (selection: UploadSelection) => Promise<Error | null>;
  writeEnds: WriteLineEnds;
}): UploadInput {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const tellOnceGone = useToldOnceGone(writeEnds.failed);
  const [uploading, setUploading] = useState(false);

  const onFile = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    setUploadError(null);
    onAttempt();
    const files = Array.from(event.target.files ?? []);
    // Reset the input so re-selecting the same files re-fires change.
    event.target.value = '';
    if (files.length === 0) return;
    writeEnds.opened();
    setUploading(true);
    const refused = (error: unknown): void => {
      tellOnceGone({
        error,
        scope: 'upload',
        about: `upload ${files.map((file) => file.name).join(', ')}`,
      });
    };
    try {
      const asked = await handle(await readUploadSelection(files));
      if (asked !== null) refused(asked);
    } catch (error) {
      setUploadError(errorMessage(error));
      refused(error);
    } finally {
      setUploading(false);
    }
  };

  return { uploadError, uploading, onFile };
}
