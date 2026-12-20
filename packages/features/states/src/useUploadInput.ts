/**
 * An upload door's file input: reads the selection (one `.json` document, optionally one `.jq`
 * file) and hands it to the door's handler, holding the uploading flag meanwhile. Every
 * failure — a bad selection or the handler's — is the loud inline `uploadError`, never
 * swallowed. `onAttempt` runs as each attempt starts, before anything can fail, so the door drops
 * what its last attempt left.
 */
import { errorMessage } from '@tai42/studio-sdk';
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
}: {
  onAttempt: () => void;
  handle: (selection: UploadSelection) => Promise<void>;
}): UploadInput {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const onFile = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    setUploadError(null);
    onAttempt();
    const files = Array.from(event.target.files ?? []);
    // Reset the input so re-selecting the same files re-fires change.
    event.target.value = '';
    if (files.length === 0) return;
    setUploading(true);
    try {
      await handle(await readUploadSelection(files));
    } catch (error) {
      setUploadError(errorMessage(error));
    } finally {
      setUploading(false);
    }
  };

  return { uploadError, uploading, onFile };
}
