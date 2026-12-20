/**
 * The Templates tab. {@link AttachmentsTable} lists this state's attachments with
 * Edit-declarations and Detach actions and an `Attach template` door; below,
 * {@link TemplateCatalog} lists every platform template with an upload door and a
 * guarded delete. Attach / edit run through {@link AttachTemplateDialog} and
 * {@link EditDeclarationsDialog}. An attach or detach closes its dialog, so the records its
 * migration rewrote are reported here, until the next attach, detach or edit starts.
 */
import type { StateAttachment, StateDetail } from '@tai42/api-client';
import {
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { AttachmentsTable } from './AttachmentsTable';
import { AttachTemplateDialog } from './AttachTemplateDialog';
import { EditDeclarationsDialog } from './EditDeclarationsDialog';
import { stateTemplatesKey } from './keys';
import { type MigrationSaved, MigrationSavedLine } from './MigrationSavedLine';
import { TemplateCatalog } from './TemplateCatalog';
import { useRegisterStatesRead } from './useRegisterStatesRead';
import { useSchemaChangeRefresh } from './useSchemaChangeRefresh';

export function TemplatesTab({ state }: { readonly state: StateDetail }): ReactNode {
  const api = useApi();
  const refresh = useSchemaChangeRefresh();

  const templatesQuery = useQuery({
    queryKey: stateTemplatesKey,
    queryFn: ({ signal }) => api.listStateTemplates(signal),
  });
  useRegisterStatesRead(templatesQuery);

  const [attachOpen, setAttachOpen] = useState(false);
  const [editAttachment, setEditAttachment] = useState<StateAttachment | null>(null);
  const [changed, setChanged] = useState<MigrationSaved | null>(null);

  const clearChanged = (): void => {
    setChanged(null);
  };

  if (templatesQuery.isError && isFeatureDisabled(templatesQuery.error)) {
    return (
      <FeatureDisabled feature="States" message={featureDisabledMessage(templatesQuery.error)} />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-5)' }}>
      <AttachmentsTable
        state={state}
        onAttach={() => {
          setAttachOpen(true);
        }}
        onEdit={setEditAttachment}
        onDetachAttempt={clearChanged}
        onDetached={(detached) => {
          setChanged(detached);
          void refresh(state.name);
        }}
      />
      <MigrationSavedLine saved={changed} />

      <TemplateCatalog
        templates={templatesQuery.data ?? []}
        loading={templatesQuery.isPending}
        error={templatesQuery.isLoadingError ? templatesQuery.error : null}
        onRetry={() => void templatesQuery.refetch()}
      />

      {attachOpen ? (
        <AttachTemplateDialog
          stateName={state.name}
          schema={state.effective_schema ?? {}}
          attachedTemplates={state.attachments.map((a) => a.template)}
          catalog={templatesQuery}
          onClose={() => {
            setAttachOpen(false);
          }}
          onAttempt={clearChanged}
          onAttached={(attached) => {
            setAttachOpen(false);
            setChanged(attached);
            void refresh(state.name);
          }}
        />
      ) : null}

      {editAttachment !== null ? (
        <EditDeclarationsDialog
          stateName={state.name}
          attachment={editAttachment}
          catalog={templatesQuery}
          onClose={() => {
            setEditAttachment(null);
          }}
          onAttempt={clearChanged}
          onSaved={() => {
            setEditAttachment(null);
            void refresh(state.name);
          }}
        />
      ) : null}
    </div>
  );
}
