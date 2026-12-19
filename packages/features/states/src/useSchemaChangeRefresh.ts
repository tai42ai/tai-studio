/**
 * The one refresh every door that changes a state's effective schema runs when its change
 * lands: the declaration save, attach, detach, edit of an attachment's declarations, and the
 * uploads. It resolves once the views on screen hold the new answers.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { schemaChangeKeys } from './keys';

/** Refresh the views of `state`, or of every state when the change reaches all that attach a template. */
export type SchemaChangeRefresh = (state?: string) => Promise<void>;

export function useSchemaChangeRefresh(): SchemaChangeRefresh {
  const queryClient = useQueryClient();
  return useCallback(
    async (state) => {
      await Promise.all(
        schemaChangeKeys(state).map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
    [queryClient],
  );
}
