/**
 * The states master table (left pane). One row per declared state, opening `?state=`
 * to drive the detail pane. `Declare state` opens the create form; `Upload` reads a
 * `.json` state or state-template document (a template optionally with its `.jq` file) and
 * PUTs it by its `kind` (a template name clash prompts the danger Replace confirm — see
 * {@link useStateUpload}). Loading and read
 * errors surface loudly; an empty list offers the declare door. Declare state and Upload are
 * drawn only for a caller who may write what they send.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  Skeleton,
  useApi,
  useAppNavigate,
  useCanWrite,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { DeclareStateDialog } from './DeclarationTab';
import { statesListKey } from './keys';
import { TemplateSavedLine } from './MigrationSavedLine';
import { useStateUpload } from './state-upload';
import { StatesTable } from './StatesTable';
import { StatesToolbar } from './StatesToolbar';
import { TemplateReplaceDialog } from './TemplateReplaceDialog';

export function StatesList({ selected }: { readonly selected: string | undefined }): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();
  // Split mode: a state is open on the detail pane, so the master pane is narrow.
  const compact = selected !== undefined;
  const query = useQuery({
    queryKey: statesListKey,
    queryFn: ({ signal }) => api.listStates(signal),
  });
  useRegisterRefreshableRead(query);

  const [createOpen, setCreateOpen] = useState(false);
  const canPutState = useCanWrite(apiRoutes.put_api_states_name.path, 'PUT');
  // Upload takes a state or a state template, so the write of either one offers it.
  const canPutTemplate = useCanWrite(apiRoutes.put_api_state_templates_name.path, 'PUT');
  const canUpload = canPutState || canPutTemplate;
  const upload = useStateUpload();
  const { pendingReplace } = upload;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
      <StatesToolbar
        canDeclare={canPutState}
        canUpload={canUpload}
        refreshing={query.isFetching}
        uploading={upload.uploading}
        onRefresh={() => void query.refetch()}
        onDeclare={() => {
          setCreateOpen(true);
        }}
        onFile={(event) => void upload.onFile(event)}
      />

      {upload.uploadError !== null ? (
        <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
          {upload.uploadError}
        </p>
      ) : null}
      <TemplateSavedLine saved={upload.installed} />

      {query.isPending ? (
        <Skeleton height={200} />
      ) : query.isLoadingError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : query.data.length === 0 ? (
        <Card>
          <EmptyState
            title="No states declared"
            description="Declare a state to give every door one document per subject."
            action={
              canPutState ? (
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => {
                    setCreateOpen(true);
                  }}
                >
                  Declare state
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Card>
          <StatesTable states={query.data} selected={selected} compact={compact} />
        </Card>
      )}

      {createOpen ? (
        <DeclareStateDialog
          onClose={() => {
            setCreateOpen(false);
          }}
          onCreated={(name) => {
            setCreateOpen(false);
            navigate('states', { state: name });
          }}
        />
      ) : null}

      {pendingReplace !== null ? (
        <TemplateReplaceDialog
          pending={pendingReplace}
          onClose={() => {
            upload.setPendingReplace(null);
          }}
          onReplace={(jq, migration) => upload.replaceTemplate(pendingReplace, jq, migration)}
        />
      ) : null}
    </div>
  );
}
