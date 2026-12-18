/** The share dialog of a schedule, over its share and unshare acts; a landed write reloads the list. */
import type { ScheduleListRow } from '@tai42/api-client';
import { RecordShareDialog, type ShareRefusal, useApi } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { schedulesKey } from './keys';

export function ScheduleShareDialog({
  schedule,
  onFailed,
  onClose,
}: {
  readonly schedule: ScheduleListRow;
  readonly onFailed: (refusal: ShareRefusal) => void;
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
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}
