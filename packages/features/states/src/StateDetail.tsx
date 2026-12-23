/**
 * The per-state detail pane: the header (name, description, subject-kind badges, and a
 * Delete-state danger action, drawn only for a caller who may delete one) over the five tabs — Declaration, Templates, Records,
 * Consumers, History — driven by `?tab=`. The composite read (`GET /api/states/{name}`) feeds
 * every tab, so a feature that is OFF surfaces once here as the muted `FeatureDisabled`
 * note; a name that does not resolve shows a not-found empty state.
 */
import { apiRoutes, servedConstants } from '@tai42/api-client';
import {
  AppLink,
  ArrowLeftIcon,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  type RouteSearch,
  Skeleton,
  Tabs,
  useApi,
  useAppNavigate,
  useCanWrite,
  useToldOnceGone,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { ConsumersTab } from './ConsumersTab';
import { DeclarationTab } from './DeclarationTab';
import { HistoryTab } from './HistoryTab';
import { stateDetailKey, statesListKey } from './keys';
import { RecordsTab } from './RecordsTab';
import { TemplatesTab } from './TemplatesTab';
import { isMissingStatesRecord, useRegisterStatesRecordRead } from './useRegisterStatesRead';

const PERSON_KIND = servedConstants.PERSON_KIND;

const DELETE = 'delete state';

type StatesTab = NonNullable<RouteSearch<'states'>['tab']>;

export function StateDetail({
  name,
  tab,
  writeEnds,
}: {
  readonly name: string;
  readonly tab: StatesTab | undefined;
  /** The page's write line, told of a refused write once what would show it is gone. */
  readonly writeEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();
  const queryClient = useQueryClient();
  const activeTab: StatesTab = tab ?? 'declaration';

  const query = useQuery({
    queryKey: stateDetailKey(name),
    queryFn: ({ signal }) => api.getState(name, signal),
  });

  const notFound = isMissingStatesRecord(query.error);
  useRegisterStatesRecordRead(query);
  const canDelete = useCanWrite(apiRoutes.delete_api_states_name.path, 'DELETE');

  const tellOnceGone = useToldOnceGone(writeEnds.failed);
  const deleteMutation = useMutation({
    mutationFn: () => api.deleteState(name),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: statesListKey });
    },
    onError: (error) => {
      tellOnceGone({ error, scope: DELETE, about: `${DELETE} ${name}` });
    },
  });

  if (query.isError && isFeatureDisabled(query.error)) {
    return (
      <Card>
        <FeatureDisabled feature="States" message={featureDisabledMessage(query.error)} />
      </Card>
    );
  }
  if (notFound) {
    return (
      <Card>
        <EmptyState
          title={`No state named '${name}'`}
          description="It may have been deleted. Choose another state from the list."
        />
      </Card>
    );
  }
  if (query.isPending) {
    return (
      <Card>
        <Skeleton height={240} />
      </Card>
    );
  }
  if (query.isLoadingError) {
    return (
      <Card>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Card>
    );
  }

  const state = query.data;

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}
      data-testid="state-detail"
    >
      <div>
        <AppLink
          to="states"
          search={{}}
          className="tai-btn tai-btn-ghost"
          aria-label="Back to states"
        >
          <ArrowLeftIcon />
          Back to states
        </AppLink>
      </div>

      <header style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--tai-space-2)',
          }}
        >
          <h2 style={{ margin: 0, fontSize: 'var(--tai-text-lg)' }}>{state.name}</h2>
          {canDelete ? (
            <DeleteStateButton
              name={state.name}
              pending={deleteMutation.isPending}
              error={deleteMutation.error}
              onConfirm={() => {
                writeEnds.opened();
                deleteMutation.mutate(undefined, {
                  // Runs only while this pane stands: a person who left it stays where they are.
                  onSuccess: () => {
                    navigate('states', {});
                  },
                });
              }}
            />
          ) : null}
        </div>
        {state.description !== '' ? (
          <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>{state.description}</p>
        ) : null}
        <div style={{ display: 'flex', gap: 'var(--tai-space-1)', flexWrap: 'wrap' }}>
          {state.subject_kinds.map((kind) => (
            <Badge key={kind} variant={kind === PERSON_KIND ? 'primary' : 'neutral'}>
              {kind}
            </Badge>
          ))}
        </div>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          navigate('states', { state: name, tab: next as StatesTab });
        }}
        items={[
          {
            value: 'declaration',
            label: 'Declaration',
            content: <DeclarationTab state={state} writeEnds={writeEnds} />,
          },
          {
            value: 'templates',
            label: 'Templates',
            content: <TemplatesTab state={state} writeEnds={writeEnds} />,
          },
          { value: 'records', label: 'Records', content: <RecordsTab state={state} /> },
          { value: 'consumers', label: 'Consumers', content: <ConsumersTab state={state} /> },
          { value: 'history', label: 'History', content: <HistoryTab state={state} /> },
        ]}
      />
    </div>
  );
}

/** The Delete-state danger action; a `DeclarationInUseError` (409) renders in-dialog. */
function DeleteStateButton({
  name,
  pending,
  error,
  onConfirm,
}: {
  readonly name: string;
  readonly pending: boolean;
  readonly error: unknown;
  readonly onConfirm: () => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        onClick={() => {
          setOpen(true);
        }}
      >
        Delete state
      </Button>
      {open ? (
        <ConfirmDialog
          title={`Delete state '${name}'?`}
          confirmLabel="Delete"
          pendingLabel="Deleting"
          confirmVariant="danger"
          cancelDisabled={pending}
          isPending={pending}
          failure={{ error, scope: DELETE }}
          onConfirm={onConfirm}
          onClose={() => {
            if (!pending) setOpen(false);
          }}
        >
          Records and attachments are deleted. This can not be undone.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
