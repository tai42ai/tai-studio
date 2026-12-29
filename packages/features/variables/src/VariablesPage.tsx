/**
 * The Variables page: the variables in the caller's reach, `Add variable…` where their access
 * reaches the create, and the dialogs of the acts a variable's owner is offered.
 */
import { apiRoutes, type VariableList } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  PageHeader,
  type PageProps,
  Skeleton,
  Stack,
  useApi,
  useCanWrite,
  useOpenDialog,
  useWriteLine,
  variablesQuery,
  WriteFailure,
  WriteNotes,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { type VariableDialog, VariableDialogs } from './VariableDialogs';
import { VariablesTable, type VariablesTableProps } from './VariablesTable';

const EMPTY = 'No variables yet. A variable is a value your code tools read by name.';

function Variables({
  query,
  add,
  onAct,
}: {
  readonly query: UseQueryResult<VariableList>;
  /** The button that adds one, or `null` where the caller may not. */
  readonly add: ReactNode;
  readonly onAct: VariablesTableProps['onAct'];
}): ReactNode {
  if (query.isPending) {
    return (
      <div className="tai-stack tai-stack-2" data-testid="variables-loading">
        <Skeleton height={40} />
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  }
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  if (query.data.items.length === 0) return <EmptyState title={EMPTY} action={add ?? undefined} />;
  return <VariablesTable variables={query.data.items} onAct={onAct} />;
}

export function VariablesPage(_props: PageProps<'variables'>): ReactNode {
  const api = useApi();
  const query = useQuery(variablesQuery(api));
  const canCreate = useCanWrite(apiRoutes.post_api_variables.path);
  const dialogs = useOpenDialog<VariableDialog>();
  // What a write leaves once its dialog is gone stands under the header.
  const { ends: lineEnds, line: refusalLine, notes } = useWriteLine(null);
  const open = (dialog: VariableDialog): void => {
    lineEnds.opened();
    dialogs.open(dialog);
  };
  const addButton = (variant: 'primary' | 'secondary'): ReactNode =>
    canCreate ? (
      <Button
        type="button"
        variant={variant}
        onClick={() => {
          open({ act: 'create' });
        }}
      >
        Add variable…
      </Button>
    ) : null;

  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Capabilities" title="Variables" actions={addButton('primary')} />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      {notes === null ? null : <WriteNotes {...notes} />}
      <FailedRefreshBoundary noun="variables" reads={[query]}>
        <Card>
          <Variables query={query} add={addButton('secondary')} onAct={open} />
        </Card>
      </FailedRefreshBoundary>
      <VariableDialogs dialogs={dialogs} lineEnds={lineEnds} />
    </Stack>
  );
}
