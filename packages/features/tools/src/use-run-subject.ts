/**
 * The run panel's optional-subject sub-form: the shared subject field state plus the
 * open-gated conversation-targets read, under the run panel's own query-key namespace.
 * The field state, the Target field's read states and the subject builder are the shared
 * SDK sub-form (`useSubjectFields` / `SubjectSection` / `buildSubject`); this hook owns only
 * the panel's targets query, so a plain run (collapsed section) mounts none.
 */
import { useApi, useRegisterRefreshableRead, useSubjectFields } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

/** Subject field state + setters + the targets read; the targets read is gated on
 *  `open` so the panel's default (collapsed) shape mounts no extra query. */
export function useRunSubject() {
  const api = useApi();
  const fields = useSubjectFields();

  const targetsQuery = useQuery({
    queryKey: ['tools', 'run-subject', 'conversation-targets'],
    queryFn: ({ signal }) => api.listConversationRoutes(signal),
    enabled: fields.open,
  });
  useRegisterRefreshableRead(targetsQuery);

  return { ...fields, targets: targetsQuery };
}
