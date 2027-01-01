/** The state-template catalog: every template in the reader's reach, with an upload door (a template's
 * `.json` document and its optional `.jq` file) and a guarded delete of the caller's own
 * templates (held while any state attaches the template). A caller who may not write a template gets a line saying so in
 * place of the upload door. */
import { apiRoutes, type StateTemplateListItem } from '@tai42/api-client';
import {
  Button,
  ConfirmWriteDialog,
  EmptyState,
  OutsideAccessNote,
  useApi,
  useCanWrite,
  useToldOnceGone,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useId, useRef, useState } from 'react';

import { stateTemplatesKey } from './keys';
import { SectionHead } from './SectionHead';
import { StatesRead } from './StatesRead';
import { TemplateCatalogTable } from './TemplateCatalogTable';
import { TemplateUploadLines, UploadReplaceDialog } from './TemplateUploadOutcome';
import { useTemplateUpload } from './useTemplateUpload';

const DELETE = 'delete template';

export interface TemplateCatalogProps {
  readonly query: UseQueryResult<StateTemplateListItem[]>;
  /** The page's write line, told of a refusal once what would show it is gone. */
  readonly writeEnds: WriteLineEnds;
}

export function TemplateCatalog({ query, writeEnds }: TemplateCatalogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const canUpload = useCanWrite(apiRoutes.put_api_state_templates_name.path, 'PUT');
  const upload = useTemplateUpload(writeEnds);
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
      <SectionHead title="State templates">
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
      </SectionHead>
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
      <TemplateUploadLines upload={upload} />
      <StatesRead query={query} height={120}>
        {(templates) =>
          templates.length === 0 ? (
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
          )
        }
      </StatesRead>

      {deleteName !== null ? (
        <ConfirmWriteDialog
          title={`Delete ${deleteName}?`}
          confirmLabel="Delete template"
          pendingLabel="Deleting"
          confirmVariant="danger"
          cancelDisabled={deleteMutation.isPending}
          write={{
            ...deleteMutation,
            mutate: () => {
              writeEnds.opened();
              deleteMutation.mutate(deleteName);
            },
          }}
          scope={DELETE}
          onClose={() => {
            if (!deleteMutation.isPending) setDeleteName(null);
          }}
        >
          Its document goes with it, and its jq functions where it has a jq file; a program calling
          those functions fails at its next run. This cannot be undone.
        </ConfirmWriteDialog>
      ) : null}

      <UploadReplaceDialog upload={upload} writeEnds={writeEnds} />
    </section>
  );
}
