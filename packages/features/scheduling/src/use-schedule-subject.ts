/**
 * The add-schedule dialog's optional-subject sub-form: the shared subject field state
 * plus the open-gated conversation-targets read, under the scheduling query-key
 * namespace. The field state, the target-option mapping and the subject builder are the
 * shared SDK sub-form (`useSubjectFields` / `toSubjectTargetOptions` / `buildSubject`);
 * this hook owns only the dialog's targets query, so a collapsed dialog mounts none.
 */
import { toSubjectTargetOptions, useApi, useSubjectFields } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

/** Subject field state + setters + the target options; the targets read is gated on
 *  `open` so the dialog's default (collapsed) shape mounts no extra query. */
export function useScheduleSubject() {
  const api = useApi();
  const fields = useSubjectFields();

  const targetsQuery = useQuery({
    queryKey: ['schedules', 'conversation-targets'],
    queryFn: ({ signal }) => api.listConversationRoutes(signal),
    enabled: fields.open,
  });

  return {
    ...fields,
    targetOptions: toSubjectTargetOptions(targetsQuery.data?.items ?? []),
    /** The targets read, for the dialog's line of a failed re-read. */
    read: targetsQuery,
  };
}
