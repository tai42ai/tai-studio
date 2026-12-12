/**
 * The "Team things…" dialog of a person: "Team things of <name>", a table over one
 * call naming every principal of the person (`GET /api/ownership/team-things`), one
 * page at a time with "Show more" while the server answers a `next`. Each row offers
 * the acts its owner allows the caller; after an act the table reads its pages again
 * from the same cursors, so its rows are the view's. An act's refusal — and the
 * server's text where the act landed and the owner's notice did not — is shown under
 * the table. Nothing of a record's content is read.
 */
import type { TeamThing } from '@tai42/api-client';
import {
  ActionMenu,
  Badge,
  Button,
  Dialog,
  EmptyState,
  errorMessage,
  ErrorState,
  ownsRecord,
  ScrollRegion,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useApi,
  useCapabilities,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { teamThingsKey } from './keys';
import {
  rowActs,
  type TeamThingAct,
  teamThingsEmpty,
  teamThingsLine,
  type TeamThingsSubject,
} from './team-things';
import { TeamThingActDialog } from './TeamThingActDialog';

const ACT_LABEL: Record<TeamThingAct, string> = {
  transfer: 'Transfer…',
  disable: 'Disable',
  enable: 'Enable',
};

interface ActiveAct {
  readonly act: TeamThingAct;
  readonly row: TeamThing;
}

function TeamThingRows({
  rows,
  ownsRow,
  onAct,
}: {
  readonly rows: readonly TeamThing[];
  readonly ownsRow: (row: TeamThing) => boolean;
  readonly onAct: (active: ActiveAct) => void;
}): ReactNode {
  return (
    <ScrollRegion label="Team things">
      <Table data-testid="team-things-table">
        <THead>
          <TR>
            <TH>Name</TH>
            <TH>Kind</TH>
            <TH>Owner</TH>
            <TH>State</TH>
            <TH>Actions</TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((row) => (
            <TR key={`${row.kind}/${row.name}`} data-testid="team-thing-row">
              <TH scope="row">{row.name}</TH>
              <TD>{row.kind}</TD>
              <TD className="tai-mono">{row.owner}</TD>
              <TD>
                <Badge variant={row.enabled ? 'success' : 'warning'}>
                  {row.enabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </TD>
              <TD>
                <ActionMenu
                  label={`Actions for ${row.name}`}
                  items={rowActs(row, ownsRow(row)).map((act) => ({
                    id: act,
                    label: ACT_LABEL[act],
                    danger: act === 'disable',
                    onSelect: () => {
                      onAct({ act, row });
                    },
                  }))}
                />
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

export interface TeamThingsDialogProps {
  readonly subject: TeamThingsSubject;
  readonly onClose: () => void;
}

export function TeamThingsDialog({ subject, onClose }: TeamThingsDialogProps): ReactNode {
  const api = useApi();
  const { state } = useCapabilities();
  const [active, setActive] = useState<ActiveAct | null>(null);
  const view = useInfiniteQuery({
    queryKey: teamThingsKey(subject.owners),
    queryFn: ({ pageParam, signal }) => api.listTeamThings(subject.owners, pageParam, signal),
    initialPageParam: null as Parameters<typeof api.listTeamThings>[1],
    getNextPageParam: (page) => page.next ?? undefined,
    gcTime: 0,
  });
  const act = useMutation({
    mutationFn: ({ act: which, row, to }: ActiveAct & { readonly to: string }) => {
      if (which === 'transfer') return api.transferTeamThing(row.kind, row.name, to);
      if (which === 'disable') return api.disableTeamThing(row.kind, row.name);
      return api.enableTeamThing(row.kind, row.name);
    },
    onSettled: async () => {
      setActive(null);
      await view.refetch();
    },
  });

  let body: ReactNode;
  if (view.isPending) {
    body = <Skeleton height={160} />;
  } else if (view.isLoadingError) {
    body = <ErrorState message={errorMessage(view.error)} onRetry={() => void view.refetch()} />;
  } else {
    const rows = view.data.pages.flatMap((page) => page.items);
    body =
      rows.length === 0 ? (
        <EmptyState title={teamThingsEmpty(subject.name)} />
      ) : (
        <TeamThingRows
          rows={rows}
          ownsRow={(row) => ownsRecord(state, row.owner)}
          onAct={(next) => {
            act.reset();
            setActive(next);
          }}
        />
      );
  }

  return (
    <Dialog
      title={`Team things of ${subject.name}`}
      description={teamThingsLine(subject)}
      refreshReads={[view]}
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {body}
      {view.hasNextPage ? (
        <Button
          type="button"
          disabled={view.isFetchingNextPage}
          onClick={() => void view.fetchNextPage()}
        >
          Show more
        </Button>
      ) : null}
      {view.isFetchNextPageError ? (
        <ErrorState message={errorMessage(view.error)} onRetry={() => void view.fetchNextPage()} />
      ) : null}
      {act.error === null ? null : <WriteFailure error={act.error} scope="Team things" />}
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Close
        </Button>
      </div>
      {active === null ? null : (
        <TeamThingActDialog
          act={active.act}
          row={active.row}
          isPending={act.isPending}
          onConfirm={(to) => {
            act.mutate({ ...active, to });
          }}
          onClose={() => {
            setActive(null);
          }}
        />
      )}
    </Dialog>
  );
}
