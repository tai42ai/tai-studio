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
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { DeclareStateDialog } from './DeclarationTab';
import { rowCountKeys, statesListKey } from './keys';
import { TemplateSavedLine } from './MigrationSavedLine';
import { useStateUpload } from './state-upload';
import { StatesTable } from './StatesTable';
import { StatesToolbar } from './StatesToolbar';
import { TemplateReplaceDialog } from './TemplateReplaceDialog';

export function StatesList({
  selected,
  writeEnds,
}: {
  readonly selected: string | undefined;
  /** The page's write line, told of a refused write once what would show it is gone. */
  readonly writeEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();
  const queryClient = useQueryClient();
  // Split mode: a state is open on the detail pane, so the master pane is narrow.
  const compact = selected !== undefined;
  const query = useQuery({
    queryKey: statesListKey,
    queryFn: ({ signal }) => api.listStates(signal),
  });
  useRegisterRefreshableRead(query);
  const refresh = (): void => {
    void query.refetch();
    for (const queryKey of rowCountKeys) void queryClient.invalidateQueries({ queryKey });
  };

  const dialogs = useOpenDialog<{ readonly kind: 'declare' }>();
  const { dialog } = dialogs;
  const openDeclare = (): void => {
    writeEnds.opened();
    dialogs.open({ kind: 'declare' });
  };
  const canPutState = useCanWrite(apiRoutes.put_api_states_name.path, 'PUT');
  // Upload takes a state or a state template, so the write of either one offers it.
  const canPutTemplate = useCanWrite(apiRoutes.put_api_state_templates_name.path, 'PUT');
  const canUpload = canPutState || canPutTemplate;
  const upload = useStateUpload(writeEnds);
  const { pendingReplace } = upload;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
      <StatesToolbar
        canDeclare={canPutState}
        canUpload={canUpload}
        refreshing={query.isFetching}
        uploading={upload.uploading}
        onRefresh={refresh}
        onDeclare={openDeclare}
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
            description={
              canPutState
                ? 'Declare a state to give every door one document per subject.'
                : undefined
            }
            action={
              canPutState ? (
                <Button type="button" variant="primary" onClick={openDeclare}>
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

      {dialog !== null ? (
        <DeclareStateDialog
          key={dialogs.key}
          onClose={() => {
            dialogs.close(dialog);
          }}
          onFailed={dialogs.failureOfDialogAct(dialog, writeEnds.failed)}
          onCreated={(name) => {
            // A person who left the dialog before the answer stays where they are.
            if (dialogs.close(dialog)) navigate('states', { state: name });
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
          writeEnds={writeEnds}
        />
      ) : null}
    </div>
  );
}
