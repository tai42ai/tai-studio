/**
 * The Templates tab. {@link AttachmentsTable} lists this state's attachments with
 * Edit-declarations and Detach actions and an `Attach template` door; below,
 * {@link TemplateCatalog} lists every template in the reader's reach with an upload door and a
 * guarded delete. Attach / edit run through {@link AttachTemplateDialog} and
 * {@link EditDeclarationsDialog}. An attach or detach closes its dialog, so the records its
 * migration rewrote are reported here, until the next attach, detach or edit starts. A write
 * that lands after its dialog was cancelled is reported and refreshed the same way. A write of
 * this tab refused once its dialog is gone is said on the page's write line.
 */
import type { StateAttachmentRow, StateDetail } from '@tai42/api-client';
import {
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  useApi,
  useOpenDialog,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { AttachmentsTable } from './AttachmentsTable';
import { AttachTemplateDialog } from './AttachTemplateDialog';
import { EditDeclarationsDialog } from './EditDeclarationsDialog';
import { stateAttachmentsKey, stateTemplatesKey } from './keys';
import { type MigrationSaved, MigrationSavedLine } from './MigrationSavedLine';
import { TemplateCatalog } from './TemplateCatalog';
import { useRegisterStatesRead } from './useRegisterStatesRead';
import { useSchemaChangeRefresh } from './useSchemaChangeRefresh';

/** The dialog the tab holds open. */
type TemplatesDialog =
  { readonly kind: 'attach' } | { readonly kind: 'edit'; readonly attachment: StateAttachmentRow };

export function TemplatesTab({
  state,
  writeEnds,
}: {
  readonly state: StateDetail;
  readonly writeEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const refresh = useSchemaChangeRefresh();

  const templatesQuery = useQuery({
    queryKey: stateTemplatesKey,
    queryFn: ({ signal }) => api.listStateTemplates(signal),
  });
  useRegisterStatesRead(templatesQuery);
  const attachmentsQuery = useQuery({
    queryKey: stateAttachmentsKey(state.name),
    queryFn: ({ signal }) => api.listStateAttachments(state.name, signal),
  });
  useRegisterStatesRead(attachmentsQuery);

  const dialogs = useOpenDialog<TemplatesDialog>();
  const { dialog } = dialogs;
  const openDialog = (next: TemplatesDialog): void => {
    writeEnds.opened();
    dialogs.open(next);
  };
  const [changed, setChanged] = useState<MigrationSaved | null>(null);

  const clearChanged = (): void => {
    setChanged(null);
  };

  const off = [templatesQuery.error, attachmentsQuery.error].find(isFeatureDisabled);
  if (off !== undefined) {
    return <FeatureDisabled feature="States" message={featureDisabledMessage(off)} />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-5)' }}>
      <AttachmentsTable
        state={state}
        attachments={attachmentsQuery}
        onAttach={() => {
          openDialog({ kind: 'attach' });
        }}
        onEdit={(attachment) => {
          openDialog({ kind: 'edit', attachment });
        }}
        onDetachAttempt={clearChanged}
        onDetached={(detached) => {
          setChanged(detached);
          void refresh(state.name);
        }}
        writeEnds={writeEnds}
      />
      <MigrationSavedLine saved={changed} />

      <TemplateCatalog
        templates={templatesQuery.data ?? []}
        loading={templatesQuery.isPending}
        error={templatesQuery.isLoadingError ? templatesQuery.error : null}
        onRetry={() => void templatesQuery.refetch()}
        writeEnds={writeEnds}
      />

      {dialog?.kind === 'attach' ? (
        <AttachTemplateDialog
          key={dialogs.key}
          stateName={state.name}
          attachedTemplates={state.attachments.map((a) => a.template)}
          catalog={templatesQuery}
          onClose={() => {
            dialogs.close(dialog);
          }}
          onAttempt={clearChanged}
          onFailed={dialogs.failureOfDialogAct(dialog, writeEnds.failed)}
          onAttached={(attached) => {
            dialogs.close(dialog);
            setChanged(attached);
            void refresh(state.name);
          }}
        />
      ) : null}

      {dialog?.kind === 'edit' ? (
        <EditDeclarationsDialog
          key={dialogs.key}
          stateName={state.name}
          attachment={
            attachmentsQuery.data?.find((a) => a.template === dialog.attachment.template) ??
            dialog.attachment
          }
          attachments={attachmentsQuery}
          onClose={() => {
            dialogs.close(dialog);
          }}
          onAttempt={clearChanged}
          onFailed={dialogs.failureOfDialogAct(dialog, writeEnds.failed)}
          onSaved={() => {
            dialogs.close(dialog);
            void refresh(state.name);
          }}
        />
      ) : null}
    </div>
  );
}
