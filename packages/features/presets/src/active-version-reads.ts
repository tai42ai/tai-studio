import { toolsListKey } from '@tai42/studio-sdk';
import type { QueryClient } from '@tanstack/react-query';

import { presetDetailKey, presetsListKey, presetVersionsKey } from './keys';

/** Invalidate the reads a change of preset `name`'s active version leaves stale. */
export async function invalidateActiveVersionReads(
  queryClient: QueryClient,
  name: string,
): Promise<void> {
  await Promise.all(
    [presetsListKey, presetDetailKey(name), presetVersionsKey(name), toolsListKey].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}
