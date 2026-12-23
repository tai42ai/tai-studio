/** What the timeline's rows offer: the session's acts, and the workspace's files to save. */
import type { schemas } from '@tai42/api-client';
import { useMemo } from 'react';

import type { SessionActs } from './acts';
import { useSaveFile } from './files';
import { stateRow } from './state/state-table';
import type { RowControls } from './timeline';

/** One object until an offer changes. */
export function useRowControls(
  { id, state, compute }: Pick<schemas.Session, 'id' | 'state' | 'compute'>,
  { rowControls, run }: Pick<SessionActs, 'rowControls' | 'run'>,
): RowControls {
  const save = useSaveFile(id);
  const { downloads } = stateRow(state).files(compute);
  return useMemo(
    () =>
      downloads
        ? {
            ...rowControls,
            download: (position, path) => void run(position, () => save(path)),
          }
        : rowControls,
    [downloads, rowControls, run, save],
  );
}
