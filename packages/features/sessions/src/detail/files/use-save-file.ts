import { downloadBlob, useApi } from '@tai42/studio-sdk';
import { useCallback } from 'react';

import { fileName } from './workspace-path';

/**
 * Saves the workspace's file at a path under its own name; raises what the server refuses. One
 * function for one session.
 */
export function useSaveFile(sessionId: string): (path: string) => Promise<void> {
  const api = useApi();
  return useCallback(
    async (path) => {
      downloadBlob(await api.getSessionFile(sessionId, path), fileName(path));
    },
    [api, sessionId],
  );
}
