/**
 * The open directory of a session's workspace and the files on their way to it, one at a time in
 * pick order. The host holds it, keyed by the session, since the state line says an upload too.
 * Leaving the screen ends the uploads: none runs off a list.
 */
import { errorMessage, readAgain, useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { workspaceFilesKey } from '../../keys';
import type { Placement } from './workspace-path';

type UploadState =
  | { readonly state: 'uploading' }
  | { readonly state: 'done' }
  | { readonly state: 'failed'; readonly error: string };

interface PickedFile extends Placement {
  readonly id: number;
  readonly file: File;
  /** The directory to open once the uploads end; `null` stays where the person is. */
  readonly opens: string | null;
}

export type Upload = PickedFile & UploadState;

export interface WorkspaceFiles {
  /** The open directory. */
  readonly path: string;
  readonly open: (path: string) => void;
  readonly uploads: readonly Upload[];
  readonly uploading: boolean;
  /** Send a pick, whose rows replace the list. */
  readonly upload: (
    files: readonly File[],
    place: (file: File) => Placement,
    opens?: string,
  ) => void;
  readonly retry: (upload: Upload) => void;
}

export function useWorkspaceFiles(sessionId: string): WorkspaceFiles {
  const api = useApi();
  const queryClient = useQueryClient();
  const [path, open] = useState('');
  const [uploads, setUploads] = useState<readonly Upload[]>([]);
  const queue = useRef<PickedFile[]>([]);
  const running = useRef(false);
  const runs = useRef(0);
  const picked = useRef(0);
  const screen = useRef(new AbortController());

  useEffect(() => {
    const controller = new AbortController();
    screen.current = controller;
    return () => {
      controller.abort();
    };
  }, []);

  const put = useMutation({
    mutationFn: ({ to, file }: PickedFile) =>
      api.putSessionFile(sessionId, to, file, screen.current.signal),
  });

  const settled = (file: PickedFile): Promise<UploadState> =>
    put.mutateAsync(file).then(
      () => ({ state: 'done' }),
      (error: unknown) => ({ state: 'failed', error: errorMessage(error) }),
    );

  const run = async (): Promise<void> => {
    const { signal } = screen.current;
    running.current = true;
    runs.current += 1;
    const own = runs.current;
    let opens: string | null = null;
    for (let next = queue.current.shift(); next !== undefined; next = queue.current.shift()) {
      const file = next;
      const state = await settled(file);
      if (signal.aborted) return;
      setUploads((rows) => rows.map((row) => (row.id === file.id ? { ...file, ...state } : row)));
      opens = file.opens;
    }
    running.current = false;
    if (opens !== null) open(opens);
    await readAgain(queryClient, workspaceFilesKey(sessionId));
    // What landed is in the listing now; a run sent meanwhile waits for its own read.
    if (own === runs.current) setUploads((rows) => rows.filter((row) => row.state !== 'done'));
  };

  const send = (files: readonly PickedFile[]): void => {
    queue.current.push(...files);
    if (!running.current) void run();
  };

  return {
    path,
    open,
    uploads,
    uploading: uploads.some((row) => row.state === 'uploading'),
    upload: (files, place, opens) => {
      const rows = files.map((file): PickedFile => {
        picked.current += 1;
        return { ...place(file), id: picked.current, file, opens: opens ?? null };
      });
      if (rows.length === 0) return;
      setUploads(rows.map((row) => ({ ...row, state: 'uploading' })));
      send(rows);
    },
    retry: ({ id, to, shown, file, opens }) => {
      const again: PickedFile = { id, to, shown, file, opens };
      setUploads((rows) =>
        rows.map((row) => (row.id === id ? { ...again, state: 'uploading' } : row)),
      );
      send([again]);
    },
  };
}
