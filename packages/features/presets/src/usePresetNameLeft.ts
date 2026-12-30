/**
 * What the browser holds of a preset's name once a rename or a delete let it go: the
 * lists, the tool overlay and every picker's display names are read again, and the
 * name's own caches are dropped — they can carry credential-bearing kwargs, and a
 * preset later made under the name must not flash them.
 */
import { toolMetaKey, toolsListKey, useReloadToolDisplayNames } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';

import { presetDetailKey, presetRefereesKey, presetsListKey, presetVersionsKey } from './keys';

export function usePresetNameLeft(name: string): () => void {
  const queryClient = useQueryClient();
  const reloadDisplayNames = useReloadToolDisplayNames();
  return () => {
    void queryClient.invalidateQueries({ queryKey: presetsListKey });
    void queryClient.invalidateQueries({ queryKey: toolsListKey });
    void queryClient.invalidateQueries({ queryKey: toolMetaKey });
    reloadDisplayNames();
    queryClient.removeQueries({ queryKey: presetDetailKey(name) });
    queryClient.removeQueries({ queryKey: presetVersionsKey(name) });
    queryClient.removeQueries({ queryKey: presetRefereesKey(name) });
  };
}
