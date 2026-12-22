/**
 * Pending saves — the writes and deferred calls runs saved before their reply that have not
 * applied yet. A failed save holds its subjects (every read and run on them is refused) until an
 * operator retries it, after repairing its cause, or discards it; a save held for its turn's
 * reply (awaiting the reply's outcome, or parked with its turn) waits to apply and can be
 * discarded. The card lists the saves newest first under one tab per server filter (opening on
 * the failed ones when there are any), refreshes every 10 s, offers Retry on a failed row and
 * Discard on a failed or held row, each where the caller's grant reaches its route. A discard
 * refused after its confirm is gone is said on the page's write line, which outlives the row.
 */
import { apiRoutes, type PendingSave, type PendingSaveRetried } from '@tai42/api-client';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  errorMessage,
  ErrorState,
  RunIdCell,
  ScrollRegion,
  Skeleton,
  Spinner,
  Table,
  Tabs,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useApi,
  useCanWrite,
  useFocusReturnOnLeave,
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { formatAge } from './formatAge';
import { type PendingSavesFilter, statePendingSavesKey, STATES_KEY_ROOT } from './keys';

/** The element id the Records tab's held-subjects line scrolls to. */
export const PENDING_SAVES_CARD_ID = 'state-pending-saves';

const PAGE_SIZE = 50;
const REFRESH_MS = 10_000;
const ERROR_PREVIEW = 80;

interface PendingSavesTab {
  readonly filter: PendingSavesFilter;
  readonly label: string;
  readonly empty: string;
}

/** The tabs in order: the server filter each reads, its label, and what it reads when empty. */
const TABS: readonly PendingSavesTab[] = [
  { filter: 'failed', label: 'Failed', empty: 'No failed saves.' },
  {
    filter: 'awaiting_outcome',
    label: 'Awaiting reply',
    empty: "No saves are waiting for a reply's outcome.",
  },
  { filter: 'parked', label: 'Parked', empty: 'No saves are held by a parked turn.' },
  {
    filter: 'outstanding',
    label: 'All outstanding',
    empty: 'No pending saves. Every state write has been applied.',
  },
];

function tabOf(filter: PendingSavesFilter): PendingSavesTab {
  const tab = TABS.find((each) => each.filter === filter);
  if (tab === undefined) throw new Error(`PendingSavesCard: no tab reads the filter ${filter}`);
  return tab;
}

/** The statuses the discard door drops: a failed save, or one held for its turn's reply. */
const DISCARDABLE: ReadonlySet<PendingSave['status']> = new Set([
  'failed',
  'awaiting_outcome',
  'parked',
]);

const STATUS_BADGE: Record<
  PendingSave['status'],
  { readonly label: string; readonly variant: string }
> = {
  awaiting_outcome: { label: 'Awaiting reply', variant: 'neutral' },
  parked: { label: 'Parked', variant: 'neutral' },
  pending: { label: 'Pending', variant: 'neutral' },
  calls: { label: 'Calls queued', variant: 'primary' },
  running: { label: 'Calling', variant: 'warning' },
  failed: { label: 'Failed', variant: 'danger' },
};

const MONO = { fontFamily: 'var(--tai-font-mono)' } as const;
const MUTED = { margin: 0, color: 'var(--tai-color-text-muted)' } as const;

function subjectLabel(row: PendingSave['subjects'][number]): string {
  return `${row.state} · ${row.subject.kind}/${row.subject.key}`;
}

function preview(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** The outcome line a retry leaves under its row: what the operator reads after the answer. */
function retryOutcome(result: PendingSaveRetried): { readonly ok: boolean; readonly text: string } {
  if (result.status === 'applied') return { ok: true, text: `Save ${result.id} applied.` };
  if (result.status === 'failed') {
    return {
      ok: false,
      text:
        result.last_error === null
          ? `Save ${result.id} failed again.`
          : `Save ${result.id} failed again: ${result.last_error}`,
    };
  }
  return { ok: true, text: `Save ${result.id} is queued again.` };
}

export function PendingSavesCard({ writeEnds }: { readonly writeEnds: WriteLineEnds }): ReactNode {
  const api = useApi();
  const [chosen, setChosen] = useState<PendingSavesFilter | null>(null);
  // The card opens on the failed saves; with none failed it shows every outstanding save instead.
  const [fallback, setFallback] = useState<PendingSavesFilter>('failed');
  const filter: PendingSavesFilter = chosen ?? fallback;

  const query = useInfiniteQuery({
    queryKey: statePendingSavesKey(filter),
    queryFn: ({ pageParam, signal }) =>
      api.listPendingSaves({ status: filter, page_size: PAGE_SIZE, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    refetchInterval: REFRESH_MS,
  });
  useRegisterRefreshableRead(query);

  const firstPage = query.data?.pages[0];
  const noneFailed = firstPage?.failed === 0 && firstPage.outstanding > 0;
  useEffect(() => {
    if (chosen === null && noneFailed) setFallback('outstanding');
  }, [chosen, noneFailed]);

  const header = <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Pending saves</h3>;
  let body: ReactNode;
  if (query.isPending) {
    body = <Skeleton height={72} />;
  } else if (query.isLoadingError) {
    body = <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  } else if (firstPage === undefined || firstPage.outstanding === 0) {
    body = <p style={MUTED}>No pending saves. Every state write has been applied.</p>;
  } else {
    const rows = query.data.pages.flatMap((page) => page.items);
    const tab = tabOf(filter);
    const list = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
        <PendingSavesTable rows={rows} empty={tab.empty} writeEnds={writeEnds} />
        {query.isFetchNextPageError ? (
          <ErrorState
            message={errorMessage(query.error)}
            onRetry={() => void query.fetchNextPage()}
          />
        ) : query.hasNextPage ? (
          <div>
            <Button
              type="button"
              onClick={() => void query.fetchNextPage()}
              disabled={query.isFetchingNextPage}
            >
              {query.isFetchingNextPage ? <Spinner label="Loading" /> : null}
              Load more
            </Button>
          </div>
        ) : null}
      </div>
    );
    body = (
      <>
        <p style={MUTED} data-testid="pending-saves-summary">
          {firstPage.outstanding} outstanding · {firstPage.failed} failed ·{' '}
          {firstPage.awaiting_outcome} awaiting reply · {firstPage.parked} parked
        </p>
        <Tabs
          value={filter}
          onValueChange={(next) => {
            setChosen(next as PendingSavesFilter);
          }}
          items={TABS.map((each) => ({
            value: each.filter,
            label: `${each.label} (${String(firstPage[each.filter])})`,
            content: filter === each.filter ? list : null,
          }))}
        />
      </>
    );
  }

  return (
    <div id={PENDING_SAVES_CARD_ID}>
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
          {header}
          {body}
        </div>
      </Card>
    </div>
  );
}

function PendingSavesTable({
  rows,
  empty,
  writeEnds,
}: {
  readonly rows: readonly PendingSave[];
  readonly empty: string;
  readonly writeEnds: WriteLineEnds;
}): ReactNode {
  if (rows.length === 0) {
    return <p style={MUTED}>{empty}</p>;
  }
  return (
    <ScrollRegion label="Pending saves">
      <Table>
        <THead>
          <TR>
            <TH>Save</TH>
            <TH>Status</TH>
            <TH>Subjects</TH>
            <TH>Calls</TH>
            <TH>Run</TH>
            <TH>Age</TH>
            <TH>Attempts</TH>
            <TH>Last error</TH>
            <TH>Actions</TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((row) => (
            <PendingSaveRow key={row.id} row={row} writeEnds={writeEnds} />
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

const DISCARD = 'discard pending save';

/** The confirm a save's row holds open. */
interface DiscardDialog {
  readonly kind: 'discard';
}

/**
 * Discarding one save, behind a confirmation that says what is lost: what a failed save has not
 * applied, its subjects released and the records already applied kept; a held save's writes, which
 * no longer apply when its turn's reply arrives or the turn resumes.
 */
function DiscardPendingSave({
  row,
  writeEnds,
  onDiscarded,
}: {
  readonly row: PendingSave;
  readonly writeEnds: WriteLineEnds;
  readonly onDiscarded: () => Promise<void>;
}): ReactNode {
  const api = useApi();
  const dialogs = useOpenDialog<DiscardDialog>();
  const { dialog } = dialogs;
  const discard = useMutation({
    mutationFn: (_from: DiscardDialog) => api.discardPendingSave(row.id),
    onSuccess: async (_discarded, from) => {
      dialogs.close(from);
      await onDiscarded();
    },
    onError: (error, from) => {
      dialogs.failureOfDialogAct(
        from,
        writeEnds.failed,
      )({ error, scope: DISCARD, about: `${DISCARD} ${row.id}` });
    },
  });
  return (
    <>
      <Button
        type="button"
        variant="danger"
        onClick={() => {
          discard.reset();
          writeEnds.opened();
          dialogs.open({ kind: 'discard' });
        }}
      >
        Discard
      </Button>
      {dialog !== null ? (
        <ConfirmDialog
          key={dialogs.key}
          title={`Discard pending save ${row.id}?`}
          confirmLabel="Discard save"
          pendingLabel="Discarding"
          confirmVariant="danger"
          isPending={discard.isPending}
          failure={{ error: discard.error, scope: DISCARD }}
          onConfirm={() => {
            discard.mutate(dialog);
          }}
          onClose={() => {
            dialogs.close(dialog);
          }}
        >
          {row.status === 'failed'
            ? 'What it has not applied is dropped; records already applied stay. The held subjects are released.'
            : 'Its record writes and deferred calls are dropped and will not apply when the reply arrives or the turn resumes.'}
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function PendingSaveRow({
  row,
  writeEnds,
}: {
  readonly row: PendingSave;
  readonly writeEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  // A Retry that leaves gives the focus to its cell, which leaves later with the row.
  const root = useRef<HTMLTableRowElement>(null);
  useFocusReturnOnLeave(root);
  const [line, setLine] = useState<{ readonly ok: boolean; readonly text: string } | null>(null);

  const refresh = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: [STATES_KEY_ROOT] });
  };

  const retry = useMutation({
    mutationFn: () => api.retryPendingSave(row.id),
    onSuccess: async (result) => {
      setLine(retryOutcome(result));
      await refresh();
    },
    onError: (error) => {
      setLine({ ok: false, text: errorMessage(error) });
    },
  });

  const canRetry = useCanWrite(apiRoutes.post_api_state_pending_saves_id_retry.path);
  const canDiscard = useCanWrite(apiRoutes.delete_api_state_pending_saves_id.path, 'DELETE');
  const badge = STATUS_BADGE[row.status];
  const [first, ...more] = row.subjects;
  const calls = row.calls.map((call) => call.target).join(', ');
  return (
    <>
      <TR ref={root}>
        <TD style={MONO}>{row.id}</TD>
        <TD>
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </TD>
        <TD title={row.subjects.map(subjectLabel).join('\n')}>
          {first === undefined ? '—' : subjectLabel(first)}
          {more.length > 0 ? (
            <span style={{ color: 'var(--tai-color-text-muted)' }}> +{more.length} more</span>
          ) : null}
        </TD>
        <TD>{calls === '' ? '—' : calls}</TD>
        <RunIdCell runId={row.run_id} />
        <TD style={{ whiteSpace: 'nowrap' }} title={row.created_at}>
          {formatAge(row.created_at)}
        </TD>
        <TD>{row.attempts}</TD>
        <TD title={row.last_error ?? undefined}>
          {row.last_error === null ? '—' : preview(row.last_error, ERROR_PREVIEW)}
        </TD>
        <TD>
          {DISCARDABLE.has(row.status) ? (
            <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
              {canRetry && row.status === 'failed' ? (
                <Button
                  type="button"
                  variant="secondary"
                  pending={retry.isPending}
                  pendingLabel="Retrying"
                  onClick={() => {
                    setLine(null);
                    retry.mutate();
                  }}
                >
                  Retry
                </Button>
              ) : null}
              {canDiscard ? (
                <DiscardPendingSave row={row} writeEnds={writeEnds} onDiscarded={refresh} />
              ) : null}
            </div>
          ) : null}
        </TD>
      </TR>
      {line === null ? null : (
        <TR>
          <TD colSpan={9}>
            <span
              role={line.ok ? 'status' : 'alert'}
              style={{ color: line.ok ? 'var(--tai-color-ok-text)' : 'var(--tai-color-err-text)' }}
            >
              {line.text}
            </span>
          </TD>
        </TR>
      )}
    </>
  );
}
