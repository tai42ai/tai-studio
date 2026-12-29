/** The state-template catalog: every template in the reader's reach, with an upload door (a template's
 * `.json` document and its optional `.jq` file) and a guarded delete of the caller's own
 * templates (held while any state attaches the template). A caller who may not write a template gets a line saying so in
 * place of the upload door. */
import { apiRoutes, type StateTemplateListItem } from '@tai42/api-client';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  errorMessage,
  ErrorState,
  OutsideAccessNote,
  Skeleton,
  useApi,
  useCanWrite,
  useToldOnceGone,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useId, useRef, useState } from 'react';

import { stateTemplatesKey } from './keys';
import { TemplateSavedLine } from './MigrationSavedLine';
import { TemplateCatalogTable } from './TemplateCatalogTable';
import { TemplateReplaceDialog } from './TemplateReplaceDialog';
import { useTemplateUpload } from './useTemplateUpload';

const DELETE = 'delete template';

export interface TemplateCatalogProps {
  readonly templates: readonly StateTemplateListItem[];
  readonly loading: boolean;
  /** The opening read's failure, `null` once the catalog has been read. */
  readonly error: unknown;
  readonly onRetry: () => void;
  /** The page's write line, told of a refusal once what would show it is gone. */
  readonly writeEnds: WriteLineEnds;
}

export function TemplateCatalog({
  templates,
  loading,
  error,
  onRetry,
  writeEnds,
}: TemplateCatalogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const canUpload = useCanWrite(apiRoutes.put_api_state_templates_name.path, 'PUT');
  const upload = useTemplateUpload(writeEnds);
  const { pendingReplace } = upload;
  const [deleteName, setDeleteName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const hintId = useId();

  const tellOnceGone = useToldOnceGone(writeEnds.failed);
  const deleteMutation = useMutation({
    mutationFn: (name: string) => api.deleteStateTemplate(name),
    onSuccess: () => {
      setDeleteName(null);
      void queryClient.invalidateQueries({ queryKey: stateTemplatesKey });
    },
    onError: (error, name) => {
      tellOnceGone({ error, scope: DELETE, about: `${DELETE} ${name}` });
    },
  });

  const openDelete = (name: string): void => {
    // A confirm opens with no refusal of an earlier delete.
    deleteMutation.reset();
    setDeleteName(name);
  };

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
        <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>State templates</h3>
        {canUpload ? (
          <>
            <Button
              type="button"
              onClick={() => fileRef.current?.click()}
              pending={upload.uploading}
              pendingLabel="Uploading"
              aria-describedby={hintId}
            >
              Upload template
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.jq"
              multiple
              style={{ display: 'none' }}
              aria-hidden="true"
              tabIndex={-1}
              data-testid="template-upload-input"
              onChange={(event) => void upload.onFile(event)}
            />
          </>
        ) : null}
      </div>
      {canUpload ? (
        <p
          id={hintId}
          style={{
            margin: 0,
            fontSize: 'var(--tai-text-sm)',
            color: 'var(--tai-color-text-muted)',
          }}
        >
          Upload takes a .json template document; select its .jq file with it to upload both.
        </p>
      ) : (
        <OutsideAccessNote>Uploading a template is outside your access.</OutsideAccessNote>
      )}
      {upload.uploadError !== null ? (
        <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
          {upload.uploadError}
        </p>
      ) : null}
      <TemplateSavedLine saved={upload.installed} />
      {loading ? (
        <Skeleton height={120} />
      ) : error !== null && error !== undefined ? (
        <ErrorState message={errorMessage(error)} onRetry={onRetry} />
      ) : templates.length === 0 ? (
        <EmptyState
          title="No templates yet"
          description={
            canUpload
              ? 'Upload a template document to give states a declared structure, template jq and declarations.'
              : undefined
          }
        />
      ) : (
        <TemplateCatalogTable templates={templates} onDelete={openDelete} />
      )}

      {deleteName !== null ? (
        <ConfirmDialog
          title={`Delete ${deleteName}?`}
          confirmLabel="Delete template"
          pendingLabel="Deleting"
          confirmVariant="danger"
          cancelDisabled={deleteMutation.isPending}
          isPending={deleteMutation.isPending}
          failure={{ error: deleteMutation.error, scope: DELETE }}
          onConfirm={() => {
            writeEnds.opened();
            deleteMutation.mutate(deleteName);
          }}
          onClose={() => {
            if (!deleteMutation.isPending) setDeleteName(null);
          }}
        >
          Its document goes with it, and its jq functions where it has a jq file; a program calling
          those functions fails at its next run. This cannot be undone.
        </ConfirmDialog>
      ) : null}

      {pendingReplace !== null ? (
        <TemplateReplaceDialog
          pending={pendingReplace}
          onClose={() => {
            upload.setPendingReplace(null);
          }}
          onReplace={(jq, migration) => upload.replaceTemplate(pendingReplace, jq, migration)}
          writeEnds={writeEnds}
        />
      ) : null}
    </section>
  );
}
