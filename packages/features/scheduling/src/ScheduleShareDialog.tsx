/** The share dialog of a schedule, over its share and unshare acts; a landed write reloads the list. */
import type { ScheduleListRow } from '@tai42/api-client';
import { principalsQuery, RecordShareDialog, useApi } from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { schedulesKey } from './keys';

export function ScheduleShareDialog({
  schedule,
  onClose,
}: {
  readonly schedule: ScheduleListRow;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const principals = useQuery(principalsQuery(api));
  return (
    <RecordShareDialog
      name={schedule.name}
      sharedWith={schedule.shared_with}
      principals={principals}
      share={(audience) => api.shareRecord('schedule', schedule.name, audience)}
      unshare={() => api.unshareRecord('schedule', schedule.name)}
      onLanded={() => queryClient.invalidateQueries({ queryKey: schedulesKey })}
      onClose={onClose}
    />
  );
}
