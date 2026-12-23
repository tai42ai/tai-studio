/** The share dialog of a schedule, over its share and unshare acts; a landed write reloads the list. */
import type { ScheduleListRow } from '@tai42/api-client';
import { RecordShareDialog, shareRefusalLine, useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { schedulesKey } from './keys';

export function ScheduleShareDialog({
  schedule,
  onFailed,
  onClose,
}: {
  readonly schedule: ScheduleListRow;
  /** Told every refused share and unshare. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      name={schedule.name}
      sharedWith={schedule.shared_with}
      share={(audience) => api.shareSchedule(schedule.name, { with: audience })}
      unshare={() => api.unshareSchedule(schedule.name)}
      onLanded={() => queryClient.invalidateQueries({ queryKey: schedulesKey })}
      onFailed={(refusal) => {
        onFailed(shareRefusalLine(refusal, `schedule ${schedule.name}`));
      }}
      onClose={onClose}
    />
  );
}
