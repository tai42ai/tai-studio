/**
 * The per-state detail pane: the header (name, whom it is shared with, description,
 * subject-kind badges, and its owner's `Share…` and Delete-state danger action) over the five
 * tabs — Declaration, Templates, Records, Consumers, History — driven by `?tab=`. The composite read (`GET /api/states/{name}`) feeds
 * every tab, so a feature that is OFF surfaces once here as the muted `FeatureDisabled`
 * note; a name that does not resolve shows a not-found empty state.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Button,
  type ConfirmedWrite,
  ConfirmWriteDialog,
  coversOwnerAct,
  type RouteSearch,
  Tabs,
  useApi,
  useAppNavigate,
  useCapabilities,
  useToldOnceGone,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { ConsumersTab } from './ConsumersTab';
import { DeclarationTab } from './DeclarationTab';
import { HistoryTab } from './HistoryTab';
import { stateDetailKey, statesListKey } from './keys';
import { RecordHeader } from './RecordHeader';
import { RecordPane } from './RecordPane';
import { RecordsTab } from './RecordsTab';
import { SubjectKindBadges } from './SubjectKindBadges';
import { TemplatesTab } from './TemplatesTab';
import { useRegisterStatesRecordRead } from './useRegisterStatesRead';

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

  useRegisterStatesRecordRead(query);
  const { state: access } = useCapabilities();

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

  return (
    <RecordPane noun="state" name={name} query={query} testId="state-detail">
      {(state) => (
        <>
          <RecordHeader
            kind="state"
            name={state.name}
            description={state.description}
            record={state}
            writeEnds={writeEnds}
            acts={
              coversOwnerAct(access, state.owner, apiRoutes.delete_api_states_name) ? (
                <DeleteStateButton
                  name={state.name}
                  write={{
                    ...deleteMutation,
                    mutate: () => {
                      writeEnds.opened();
                      deleteMutation.mutate(undefined, {
                        // Runs only while this pane stands: a person who left it stays where they are.
                        onSuccess: () => {
                          navigate('states', {});
                        },
                      });
                    },
                  }}
                />
              ) : null
            }
          >
            <div style={{ display: 'flex', gap: 'var(--tai-space-1)', flexWrap: 'wrap' }}>
              <SubjectKindBadges kinds={state.subject_kinds} />
            </div>
          </RecordHeader>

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
        </>
      )}
    </RecordPane>
  );
}

/** The Delete-state danger action; a `DeclarationInUseError` (409) renders in-dialog. */
function DeleteStateButton({
  name,
  write,
}: {
  readonly name: string;
  readonly write: ConfirmedWrite;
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
        <ConfirmWriteDialog
          title={`Delete state '${name}'?`}
          confirmLabel="Delete"
          pendingLabel="Deleting"
          confirmVariant="danger"
          cancelDisabled={write.isPending}
          write={write}
          scope={DELETE}
          onClose={() => {
            if (!write.isPending) setOpen(false);
          }}
        >
          Records and attachments are deleted. This can not be undone.
        </ConfirmWriteDialog>
      ) : null}
    </>
  );
}
