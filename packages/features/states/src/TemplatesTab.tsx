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
import { useSchemaChangeRefresh } from './useSchemaChangeRefresh';

export function TemplatesTab({ state }: { readonly state: StateDetail }): ReactNode {
  const api = useApi();
  const refresh = useSchemaChangeRefresh();

  const templatesQuery = useQuery({
    queryKey: stateTemplatesKey,
    queryFn: ({ signal }) => api.listStateTemplates(signal),
  });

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

  const templates = templatesQuery.data ?? [];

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
        templates={templates}
        loading={templatesQuery.isPending}
        error={templatesQuery.error}
      />

      {attachOpen ? (
        <AttachTemplateDialog
          stateName={state.name}
          schema={state.effective_schema ?? {}}
          attachedTemplates={state.attachments.map((a) => a.template)}
          templates={templates}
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
          template={templates.find((t) => t.name === editAttachment.template)}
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
