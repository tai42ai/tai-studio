/**
 * `TeamThingsDialog` — the "Team things…" dialog of a person or a service principal: "Team
 * things of <name>", a table over one call naming every principal of the subject
 * (`GET /api/ownership/team-things`), one page at a time with "Show more" while the server
 * answers a `next`. Each row offers the acts its owner allows the caller; after an act the
 * table reads its pages again from the same cursors, so its rows are the view's. An act's
 * refusal — and the server's text where the act landed and the owner's notice did not — is
 * shown under the table. Nothing of a record's content is read.
 *
 * It is PRESENTATIONAL over its two reads: the host makes the view's pages
 * (`teamThingsQuery`) and the directory the transfer's picker shows (`membersQuery`) on its
 * query client and hands them in; the three acts are the dialog's own over the API client.
 */
import type { TeamThing, TeamThingPage } from '@tai42/api-client';
import { type ReactNode, useState } from 'react';

import { errorMessage } from '../errors';
import { useApi } from '../hooks/useApi';
import { ownsRecord, useCapabilities } from '../hooks/useCapabilities';
import { useRouteUnauthorized } from '../hooks/useUnauthorized';
import { ActionMenu } from './action-menu';
import { Badge } from './badge';
import { Dialog } from './dialog';
import type { RefreshableRead } from './failed-refresh-notice';
import type { DirectoryRead } from './person-picker';
import { Button, EmptyState, ErrorState, Skeleton } from './primitives';
import { ScrollRegion } from './scroll-region';
import { Table, TBody, TD, TH, THead, TR } from './table';
import { TeamThingActDialog } from './team-thing-act-dialog';
import {
  rowActs,
  type TeamThingAct,
  teamThingsEmpty,
  teamThingsLine,
  type TeamThingsSubject,
} from './team-things';
import { WriteFailure } from './write-failure';

/** The view's pages as the dialog reads them; a TanStack infinite query result satisfies it. */
export interface TeamThingsViewRead extends RefreshableRead {
  readonly data: { readonly pages: readonly TeamThingPage[] } | undefined;
  readonly isError: boolean;
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  /** The view holds pages and its read of the next one failed. */
  readonly isFetchNextPageError: boolean;
  readonly fetchNextPage: () => Promise<unknown>;
}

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
  readonly view: TeamThingsViewRead;
  readonly directory: DirectoryRead;
  readonly onClose: () => void;
}

export function TeamThingsDialog({
  subject,
  view,
  directory,
  onClose,
}: TeamThingsDialogProps): ReactNode {
  const api = useApi();
  const routeUnauthorized = useRouteUnauthorized();
  const { state } = useCapabilities();
  const [active, setActive] = useState<ActiveAct | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  const runAct = async ({ act: which, row }: ActiveAct, to: string): Promise<void> => {
    setIsPending(true);
    try {
      await routeUnauthorized<unknown>(() => {
        if (which === 'transfer') return api.transferTeamThing(row.kind, row.name, { to });
        if (which === 'disable') return api.disableTeamThing(row.kind, row.name);
        return api.enableTeamThing(row.kind, row.name);
      });
    } catch (error) {
      setFailure(error);
    } finally {
      setIsPending(false);
      setActive(null);
      await view.refetch();
    }
  };

  let body: ReactNode;
  if (view.data === undefined) {
    body = view.isError ? (
      <ErrorState message={errorMessage(view.error)} onRetry={() => void view.refetch()} />
    ) : (
      <Skeleton height={160} />
    );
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
            setFailure(null);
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
      {failure === null ? null : <WriteFailure error={failure} scope="Team things" />}
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Close
        </Button>
      </div>
      {active === null ? null : (
        <TeamThingActDialog
          act={active.act}
          row={active.row}
          told={subject.told}
          directory={directory}
          isPending={isPending}
          onConfirm={(to) => {
            void runAct(active, to);
          }}
          onClose={() => {
            setActive(null);
          }}
        />
      )}
    </Dialog>
  );
}
