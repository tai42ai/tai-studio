/**
 * The attachments section: a table of this state's attached templates (template, path,
 * parameter and declaration counts) with per-attachment Edit-declarations and Detach
 * actions, plus an `Attach template` button. Detach runs behind {@link DetachTemplateDialog}.
 * Each control is drawn only when the caller's access admits the route it calls; a line says so
 * in place of `Attach template`.
 */
import {
  apiRoutes,
  type StateAttachment,
  type StateDetached,
  type StateDetail,
} from '@tai42/api-client';
import {
  Badge,
  Button,
  EditIcon,
  EmptyState,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  UnplugIcon,
  useCanWrite,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { DetachTemplateDialog } from './DetachTemplateDialog';
import { OutsideAccessNote } from './OutsideAccessNote';

export interface AttachmentsTableProps {
  readonly state: StateDetail;
  readonly onAttach: () => void;
  readonly onEdit: (attachment: StateAttachment) => void;
  /** Runs as each detach starts, before its answer. */
  readonly onDetachAttempt: () => void;
  readonly onDetached: (detached: StateDetached) => void;
  /** The page's write line, told of a refusal once the detach's dialog is gone. */
  readonly writeEnds: WriteLineEnds;
}

/** The attachment rows, each with its Edit-declarations and Detach actions. */
function AttachmentRows({
  attachments,
  onEdit,
  onDetach,
}: {
  readonly attachments: StateDetail['attachments'];
  readonly onEdit: (attachment: StateAttachment) => void;
  readonly onDetach: (template: string) => void;
}): ReactNode {
  const attachmentPath = apiRoutes.patch_api_states_name_attachments_template.path;
  const canEdit = useCanWrite(attachmentPath, 'PATCH');
  const canDetach = useCanWrite(attachmentPath, 'DELETE');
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
  onAttach,
  onEdit,
  onDetachAttempt,
  onDetached,
  writeEnds,
}: AttachmentsTableProps): ReactNode {
  const [detach, setDetach] = useState<string | null>(null);
  const canAttach = useCanWrite(apiRoutes.put_api_states_name_attachments_template.path, 'PUT');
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
      {state.attachments.length === 0 ? (
        <EmptyState
          title="No templates attached"
          description="Attach a template to add its structure, template jq and declarations to this state."
          action={attachButton}
        />
      ) : (
        // Wide content scrolls INSIDE the card rather than clipping the split-view pane.
        <div style={{ overflowX: 'auto' }}>
          <AttachmentRows attachments={state.attachments} onEdit={onEdit} onDetach={setDetach} />
        </div>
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
