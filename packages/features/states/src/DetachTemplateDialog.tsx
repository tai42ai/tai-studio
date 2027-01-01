/**
 * The danger confirm behind a detach. It lists, as links, every binding that still uses the
 * attachment and holds Detach disabled while the list is non-empty; a refusal at submit that
 * names holders shows them in the same list, with only the refusal's first line as its error.
 * A detach narrows the schema, so over stored records it takes a migration program.
 */
import { apiRoutes, type StateDetached } from '@tai42/api-client';
import {
  ConfirmWriteDialog,
  coversAnyRoute,
  errorMessage,
  HolderPreview,
  type HolderPreviewState,
  isFullProjection,
  previewHolders,
  type RefreshableRead,
  stateTemplateRefereesKey,
  useApi,
  useCapabilities,
  useToldOnceGone,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode } from 'react';

import { MigrationProgramSection } from './MigrationProgramSection';
import { useMigrationProgram } from './useMigrationProgram';

const DETACH = 'detach template';

const DETACH_PREVIEW_ROUTE = apiRoutes.get_api_states_name_attachments_template_referees.path;

const DETACH_PREVIEW_NO_GRANT =
  'Checking what still uses this is outside your access — it needs read access to states.';

/**
 * The holders that would refuse detaching `template` from `state`, read by the open confirm,
 * with the read itself for the confirm's line of a failed re-read.
 */
function useDetachHolders(
  state: string,
  template: string,
): { readonly preview: HolderPreviewState; readonly read: RefreshableRead } {
  const api = useApi();
  const { state: capabilities } = useCapabilities();
  const granted =
    capabilities.status === 'ready' &&
    (isFullProjection(capabilities.projection) ||
      coversAnyRoute(capabilities.projection, [DETACH_PREVIEW_ROUTE]));
  const query = useQuery({
    queryKey: stateTemplateRefereesKey(state, template),
    queryFn: ({ signal }) => api.getStateTemplateReferees(state, template, signal),
    enabled: granted,
  });
  return { preview: detachPreview(), read: query };

  function detachPreview(): HolderPreviewState {
    if (capabilities.status === 'loading') return { status: 'loading' };
    if (capabilities.status === 'failed') return { status: 'error', error: capabilities.error };
    if (!granted) return { status: 'no-grant', message: DETACH_PREVIEW_NO_GRANT };
    if (query.isLoadingError) return { status: 'error', error: query.error };
    if (query.data === undefined) return { status: 'loading' };
    return { status: 'ready', holders: query.data.holders };
  }
}

export interface DetachTemplateDialogProps {
  readonly stateName: string;
  readonly template: string;
  readonly onClose: () => void;
  /** Runs as each attempt starts, before its answer. */
  readonly onAttempt: () => void;
  readonly onDetached: (detached: StateDetached) => void;
  /** The page's write line, told of a refusal once this dialog is gone. */
  readonly writeEnds: WriteLineEnds;
}

export function DetachTemplateDialog({
  stateName,
  template,
  onClose,
  onAttempt,
  onDetached,
  writeEnds,
}: DetachTemplateDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const migration = useMigrationProgram();
  const { preview, read: previewRead } = useDetachHolders(stateName, template);

  const tellOnceGone = useToldOnceGone(writeEnds.failed);
  const detachMutation = useMutation({
    mutationFn: () => migration.run((body) => api.detachStateTemplate(stateName, template, body)),
    onError: (error) => {
      tellOnceGone({ error, scope: DETACH, about: `${DETACH} ${template} from ${stateName}` });
      // The preview went stale (a holder appeared after it); the next open reads afresh.
      void queryClient.invalidateQueries({
        queryKey: stateTemplateRefereesKey(stateName, template),
      });
    },
    onSuccess: onDetached,
  });

  const refusedHolders = detachMutation.isError ? api.holdersFromError(detachMutation.error) : null;
  const holderState: HolderPreviewState =
    refusedHolders !== null ? { status: 'ready', holders: refusedHolders } : preview;
  const hasHolders = previewHolders(holderState).length > 0;
  // A refusal naming holders shows them in the list, so the error keeps only its headline;
  // a migration refusal shows with the program.
  const detachError =
    refusedHolders !== null
      ? (errorMessage(detachMutation.error).split('\n')[0] ?? errorMessage(detachMutation.error))
      : migration.refused !== null
        ? null
        : detachMutation.error;

  return (
    <ConfirmWriteDialog
      title={`Detach '${template}' from '${stateName}'?`}
      refreshNoun={`the holders of '${template}'`}
      refreshReads={[previewRead]}
      confirmLabel="Detach"
      pendingLabel="Detaching"
      confirmVariant="danger"
      cancelDisabled={detachMutation.isPending}
      write={{
        ...detachMutation,
        error: detachError,
        mutate: () => {
          onAttempt();
          writeEnds.opened();
          detachMutation.mutate();
        },
      }}
      scope={DETACH}
      confirmDisabled={hasHolders}
      onClose={() => {
        if (!detachMutation.isPending) onClose();
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
        <p style={{ margin: 0 }}>
          The template&rsquo;s structure, template jq and declarations are removed from this state.
          When the state has records, a migration program says what becomes of their data under the
          attachment path.
        </p>
        <HolderPreview
          state={holderState}
          lead="Still used by — change these bindings first:"
          label={`Holders of ${template}`}
          onNavigate={onClose}
        />
        <MigrationProgramSection migration={migration} input="document" />
      </div>
    </ConfirmWriteDialog>
  );
}
