/**
 * `TeamThingsDialog` — the "Team things…" dialog of a person or a service principal: "Team
 * things of <name>", a table over one call naming every principal of the subject
 * (`GET /api/ownership/team-things`), one page at a time with "Show more" while the server
 * answers a `next`. Each row offers the acts its owner allows the caller; after an act the
 * table reads its pages again from the same cursors, so its rows are the view's. An act's
 * refusal is shown under the table, naming its record, and told to the host too, which says it
 * once the dialog is gone; the server's text where a transfer landed and the owner's notice did
 * not stands there, once the table is read again, until it is dismissed or a newer one replaces
 * it. Nothing of a record's content is read.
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
import { useOpenDialog } from '../hooks/useOpenDialog';
import { useWriteLine, type WriteLineEnds } from '../hooks/useWriteLine';
import { ActionMenu } from './action-menu';
import { Badge } from './badge';
import { Dialog } from './dialog';
import type { RefreshableRead } from './failed-refresh-notice';
import { OwedCompletionLine } from './owed-completion-line';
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

/** The name of the view's acts in a failure's report. */
const VIEW_SCOPE = 'Team things';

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
  /** Told every refused act. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function TeamThingsDialog({
  subject,
  view,
  directory,
  onFailed,
  onClose,
}: TeamThingsDialogProps): ReactNode {
  const api = useApi();
  const { state } = useCapabilities();
  const acts = useOpenDialog<ActiveAct>();
  const { dialog: active } = acts;
  const { ends, line: refusalLine } = useWriteLine(null);
  const [owed, setOwed] = useState<string | null>(null);

  const runAct = async ({ act: which, row }: ActiveAct, to: string): Promise<void> => {
    let completion: string | null = null;
    try {
      if (which === 'transfer') await api.transferTeamThing(row.kind, row.name, { to });
      else if (which === 'disable') await api.disableTeamThing(row.kind, row.name);
      else await api.enableTeamThing(row.kind, row.name);
    } catch (error) {
      if (which === 'transfer' && api.isCompletionOwedError(error)) {
        completion = errorMessage(error);
      } else {
        const refusal = { error, scope: VIEW_SCOPE, about: `${which} ${row.name} (${row.kind})` };
        ends.failed(refusal);
        onFailed(refusal);
      }
    }
    const reread = view.refetch();
    if (completion === null) return;
    const text = completion;
    // Said once the re-read has settled, so beside the rows as they stand after the act.
    const say = (): void => {
      setOwed(text);
    };
    void reread.then(say, say);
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
            ends.opened();
            acts.open(next);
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
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <OwedCompletionLine
        text={owed}
        onDismiss={() => {
          setOwed(null);
        }}
      />
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Close
        </Button>
      </div>
      {active === null ? null : (
        <TeamThingActDialog
          key={acts.key}
          act={active.act}
          row={active.row}
          told={subject.told}
          directory={directory}
          onConfirm={(to) => runAct(active, to)}
          onClose={() => {
            acts.close(active);
          }}
        />
      )}
    </Dialog>
  );
}
