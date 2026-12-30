/**
 * The attachments section: a table of this state's attached templates (template, path,
 * parameter and declaration counts), as the attachments read answers them, with per-attachment
 * Edit-declarations and Detach actions, plus an `Attach template` button. Detach runs behind
 * {@link DetachTemplateDialog}. Each control is drawn only for the state's owner whose access
 * admits the route it calls; a line says so in place of `Attach template`.
 */
import {
  apiRoutes,
  type StateAttachmentRow,
  type StateDetached,
  type StateDetail,
} from '@tai42/api-client';
import {
  Badge,
  Button,
  coversOwnerAct,
  EditIcon,
  EmptyState,
  errorMessage,
  ErrorState,
  OutsideAccessNote,
  ScrollRegion,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  UnplugIcon,
  useCapabilities,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { DetachTemplateDialog } from './DetachTemplateDialog';

export interface AttachmentsTableProps {
  readonly state: StateDetail;
  /** The read of the state's attachments. */
  readonly attachments: UseQueryResult<StateAttachmentRow[]>;
  readonly onAttach: () => void;
  readonly onEdit: (attachment: StateAttachmentRow) => void;
  /** Runs as each detach starts, before its answer. */
  readonly onDetachAttempt: () => void;
  readonly onDetached: (detached: StateDetached) => void;
  /** The page's write line, told of a refusal once the detach's dialog is gone. */
  readonly writeEnds: WriteLineEnds;
}

/** The attachment rows, each with its Edit-declarations and Detach actions. */
function AttachmentRows({
  owner,
  attachments,
  onEdit,
  onDetach,
}: {
  /** The state's owner. */
  readonly owner: string;
  readonly attachments: readonly StateAttachmentRow[];
  readonly onEdit: (attachment: StateAttachmentRow) => void;
  readonly onDetach: (template: string) => void;
}): ReactNode {
  const { state: access } = useCapabilities();
  const canEdit = coversOwnerAct(
    access,
    owner,
    apiRoutes.patch_api_states_name_attachments_template,
  );
  const canDetach = coversOwnerAct(
    access,
    owner,
    apiRoutes.delete_api_states_name_attachments_template,
  );
  const hasActions = canEdit || canDetach;
  return (
    <Table>
      <THead>
        <TR>
          <TH>Template</TH>
          <TH>Path</TH>
          <TH>Parameters</TH>
          <TH>Declarations</TH>
          {hasActions ? <TH>Actions</TH> : null}
        </TR>
      </THead>
      <TBody>
        {attachments.map((attachment) => (
          <TR key={`${attachment.template}:${attachment.path.join('/')}`}>
            <TD>
              <Badge variant="primary">{attachment.template}</Badge>
            </TD>
            <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>
              {attachment.path.length > 0 ? attachment.path.join(' / ') : '(root)'}
            </TD>
            <TD>{Object.keys(attachment.parameters).length}</TD>
            <TD>{Object.keys(attachment.declarations).length}</TD>
            {hasActions ? (
              <TD>
                <div
                  style={{
                    display: 'flex',
                    gap: 'var(--tai-space-2)',
                    justifyContent: 'flex-end',
                    flexWrap: 'nowrap',
                  }}
                >
                  {canEdit ? (
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label="Edit declarations"
                      title="Edit declarations"
                      onClick={() => {
                        onEdit(attachment);
                      }}
                    >
                      <EditIcon aria-hidden="true" />
                    </Button>
                  ) : null}
                  {canDetach ? (
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label="Detach"
                      title="Detach"
                      style={{ color: 'var(--tai-color-err-text)' }}
                      onClick={() => {
                        onDetach(attachment.template);
                      }}
                    >
                      <UnplugIcon aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              </TD>
            ) : null}
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

export function AttachmentsTable({
  state,
  attachments,
  onAttach,
  onEdit,
  onDetachAttempt,
  onDetached,
  writeEnds,
}: AttachmentsTableProps): ReactNode {
  const [detach, setDetach] = useState<string | null>(null);
  const canAttach = coversOwnerAct(
    useCapabilities().state,
    state.owner,
    apiRoutes.put_api_states_name_attachments_template,
  );
  const attachButton = canAttach ? (
    <Button type="button" variant="primary" onClick={onAttach}>
      Attach template
    </Button>
  ) : undefined;

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--tai-space-2)',
        }}
      >
        <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Attachments</h3>
        {attachButton}
      </div>
      {canAttach ? null : (
        <OutsideAccessNote>Attaching a template is outside your access.</OutsideAccessNote>
      )}
      {attachments.isPending ? (
        <Skeleton height={120} />
      ) : attachments.isLoadingError ? (
        <ErrorState
          message={errorMessage(attachments.error)}
          onRetry={() => void attachments.refetch()}
        />
      ) : attachments.data.length === 0 ? (
        <EmptyState
          title="No templates attached"
          description={
            canAttach
              ? 'Attach a template to add its structure, template jq and declarations to this state.'
              : undefined
          }
          action={attachButton}
        />
      ) : (
        <ScrollRegion label="Attachments">
          <AttachmentRows
            owner={state.owner}
            attachments={attachments.data}
            onEdit={onEdit}
            onDetach={setDetach}
          />
        </ScrollRegion>
      )}

      {detach !== null ? (
        <DetachTemplateDialog
          stateName={state.name}
          template={detach}
          onClose={() => {
            setDetach(null);
          }}
          onAttempt={onDetachAttempt}
          writeEnds={writeEnds}
          onDetached={(detached) => {
            setDetach(null);
            onDetached(detached);
          }}
        />
      ) : null}
    </section>
  );
}
