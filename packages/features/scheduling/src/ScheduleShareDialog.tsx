/** The share dialog of a schedule, over its share and unshare acts; a landed write reloads the list. */
import type { ScheduleListRow } from '@tai42/api-client';
import { RecordShareDialog } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { schedulesKey } from './keys';

export function ScheduleShareDialog({
  schedule,
  onClose,
}: {
  readonly schedule: ScheduleListRow;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      kind="schedule"
      name={schedule.name}
      sharedWith={schedule.shared_with}
      onLanded={() => queryClient.invalidateQueries({ queryKey: schedulesKey })}
      onClose={onClose}
    />
  );
}
