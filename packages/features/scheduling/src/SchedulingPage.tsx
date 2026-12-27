/**
 * Scheduling page. Lists the backend's schedules (`listSchedules`, typed `ScheduleListRow`
 * rows) in a table — Name, Schedule, Status, Target — with an add dialog where the caller may
 * add one, a refresh action and, on a row the caller owns, "Share…" and a delete-with-confirm
 * flow. The Status reads the schedule's `paused` as Active · Paused beside its visibility and,
 * while disabled, Disabled; pausing is the schedule tools' act, not this page's. A row carrying
 * the backend's last scheduling failure shows a warning `Error` badge whose tooltip names it.
 * The server time (`getServerDateTime`), read again with the list on Refresh, is shown so operators
 * can reason about cron timing. A
 * deep link's `schedule` marks that row, or says above the table that no schedule has the name.
 * Each row names its target as every list does (`RecordTarget`), a session target read against
 * the caller's sessions on the rows the caller owns.
 *
 * Two independent honesty states:
 *  - the LIST is served by a backend plugin; when none is installed the endpoint
 *    answers 501, which renders a dedicated "needs a backend plugin" empty state
 *    (NOT a loud error) — detected as `ApiError` with `status === 501`.
 *  - the server clock comes from a separate tool; its own 501 renders a small
 *    "server time unavailable" note, independent of the scheduling backend.
 * Every other failure surfaces loudly through `ErrorState`.
 *
 * SAFETY: a schedule can originate from an untrusted imported backup and carry
 * arbitrary names / tool names / error text, so every cell renders server strings as
 * ESCAPED text through the DS components (React escapes them) — never an HTML sink.
 */
import { type ApiClient, ApiError, apiRoutes, type ScheduleListRow } from '@tai42/api-client';
import {
  AppLink,
  Badge,
  Button,
  Card,
  coversOwnerAct,
  Dialog,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  OutsideAccessNote,
  OwnershipBadges,
  ownSessionRowsQuery,
  ownsRecord,
  PageHeader,
  type PageProps,
  RecordTarget,
  ScrollRegion,
  SessionTargetsFailure,
  type SessionTargetView,
  Skeleton,
  Spinner,
  Table,
  TBody,
  TD,
  TH,
  THead,
  Tooltip,
  TR,
  useApi,
  useCanWrite,
  useCapabilities,
  useOpenDialog,
  useRegisterRefreshableRead,
  useSessionTargets,
  useWriteLine,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef } from 'react';

import { AddScheduleDialog } from './AddScheduleDialog';
import { schedulesKey, serverDateTimeKey } from './keys';
import { ScheduleShareDialog } from './ScheduleShareDialog';

const ADD_INVITE =
  'Add a schedule to reach a tool, an agent or a session on an interval or a cron expression.';

/** Render an opaque JSON scalar as text; objects/arrays fall back to compact JSON. */
function display(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/** A compact human summary of a schedule's typed cadence. */
function scheduleSummary(cadence: ScheduleListRow['cadence']): string {
  if (cadence.kind === 'interval') {
    return `Every ${String(cadence.every)}s${cadence.relative ? ' (relative)' : ''}`;
  }
  return `Cron: ${cadence.minute} ${cadence.hour} ${cadence.day_of_month} ${cadence.month_of_year} ${cadence.day_of_week}`;
}

/** The trigger a status badge's tooltip hangs off: a bare button, so it opens on focus too. */
const badgeTriggerStyle = {
  background: 'none',
  border: 'none',
  padding: 0,
  marginLeft: 'var(--tai-space-2)',
  cursor: 'help',
} as const;

/** The warning badge of a row carrying the backend's last scheduling failure. */
function ScheduleErrorBadge({
  error,
}: {
  error: NonNullable<ScheduleListRow['error']>;
}): ReactNode {
  const content = error.at_iso !== null ? `${error.message} — ${error.at_iso}` : error.message;
  return (
    <Tooltip content={content}>
      <button type="button" style={badgeTriggerStyle} data-testid="schedule-error-badge">
        <Badge variant="warning">Error</Badge>
      </button>
    </Tooltip>
  );
}

/** The utc reading of the server clock as a display string, however the tool shaped it. */
function serverClockText(utc: unknown): string {
  if (typeof utc === 'string') return utc;
  if (utc !== null && typeof utc === 'object' && !Array.isArray(utc)) {
    const parts = utc as Record<string, unknown>;
    if (parts.date !== undefined || parts.time !== undefined) {
      return `${display(parts.date)} ${display(parts.time)}`.trim();
    }
  }
  return JSON.stringify(utc);
}

function ServerClock({
  query,
}: {
  readonly query: UseQueryResult<Awaited<ReturnType<ApiClient['getServerDateTime']>>>;
}): ReactNode {
  const unavailable = query.error instanceof ApiError && query.error.status === 501;
  useRegisterRefreshableRead({
    isRefetchError: query.isRefetchError && !unavailable,
    error: query.error,
    refetch: query.refetch,
  });

  if (query.isPending) return <Skeleton height={20} width={220} />;
  if (unavailable) {
    return (
      <span style={{ color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}>
        Server time unavailable.
      </span>
    );
  }
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  return (
    <span style={{ color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}>
      Server time (UTC) at the last refresh:{' '}
      <code style={{ fontFamily: 'var(--tai-font-mono)' }}>{serverClockText(query.data.utc)}</code>
    </span>
  );
}

function DeleteScheduleDialog({
  name,
  onClose,
  onFailed,
}: {
  readonly name: string;
  readonly onClose: () => void;
  /** Told each refusal, for the page's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();

  const remove = useMutation({
    mutationFn: () => api.deleteSchedule(name),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: schedulesKey });
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope: 'delete schedule', about: `delete schedule ${name}` });
    },
  });

  return (
    <Dialog
      title="Delete schedule"
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
        <p style={{ margin: 0 }}>
          Delete the schedule <strong>{name}</strong>? This cannot be undone.
        </p>
        {remove.isError ? <ErrorState message={errorMessage(remove.error)} /> : null}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="danger"
            onClick={() => {
              remove.mutate();
            }}
            pending={remove.isPending}
            pendingLabel="Deleting schedule"
          >
            Delete
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function ScheduleRow({
  item,
  session,
  highlighted,
  onShare,
  onDelete,
}: {
  readonly item: ScheduleListRow;
  /** The session target read against the caller's sessions, on a row the caller owns; else `null`. */
  readonly session: SessionTargetView | null;
  readonly highlighted: boolean;
  readonly onShare: (item: ScheduleListRow) => void;
  readonly onDelete: (name: string) => void;
}): ReactNode {
  const { state } = useCapabilities();
  const canShare = coversOwnerAct(
    state,
    item.owner,
    apiRoutes.post_api_schedules_schedule_name_share,
  );
  const canDelete = coversOwnerAct(state, item.owner, apiRoutes.delete_api_schedules_schedule_name);
  const rowRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (highlighted) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);
  return (
    <TR
      ref={rowRef}
      aria-current={highlighted ? 'true' : undefined}
      style={highlighted ? { background: 'var(--tai-color-accent-tint)' } : undefined}
    >
      <TD className="tai-table-id">{item.name}</TD>
      <TD className="tai-mono">{scheduleSummary(item.cadence)}</TD>
      <TD>
        <span className="tai-row">
          <Badge variant={item.paused ? 'neutral' : 'success'}>
            {item.paused ? 'Paused' : 'Active'}
          </Badge>
          <OwnershipBadges sharedWith={item.shared_with} enabled={item.enabled} />
          {item.error !== null ? <ScheduleErrorBadge error={item.error} /> : null}
        </span>
      </TD>
      <TD>
        <RecordTarget record={item} session={session} />
      </TD>
      <TD>
        <span className="tai-row">
          {canShare ? (
            <Button
              aria-label={`Share schedule ${item.name}`}
              onClick={() => {
                onShare(item);
              }}
            >
              Share…
            </Button>
          ) : null}
          {canDelete ? (
            <Button
              variant="ghost"
              aria-label={`Delete schedule ${item.name}`}
              onClick={() => {
                onDelete(item.name);
              }}
            >
              Delete
            </Button>
          ) : null}
        </span>
      </TD>
    </TR>
  );
}

/** The dialog the table holds open. */
type ScheduleDialog =
  | { readonly kind: 'share'; readonly schedule: ScheduleListRow }
  | { readonly kind: 'delete'; readonly name: string };

function ScheduleTable({
  schedules,
  highlight,
  lineEnds,
}: {
  readonly schedules: readonly ScheduleListRow[];
  readonly highlight: string | undefined;
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const { state } = useCapabilities();
  const owned = (item: ScheduleListRow): boolean => ownsRecord(state, item.owner);
  const sessions = useQuery(ownSessionRowsQuery(api, schedules, owned));
  const sessionTargets = useSessionTargets(owned, sessions);
  const dialogs = useOpenDialog<ScheduleDialog>();
  const { dialog } = dialogs;
  const open = (next: ScheduleDialog): void => {
    lineEnds.opened();
    dialogs.open(next);
  };

  return (
    <Card>
      <SessionTargetsFailure failure={sessionTargets.failure} />
      <ScrollRegion label="Schedules">
        <Table>
          <THead>
            <TR>
              <TH>Name</TH>
              <TH>Schedule</TH>
              <TH>Status</TH>
              <TH>Target</TH>
              <TH>Actions</TH>
            </TR>
          </THead>
          <TBody>
            {schedules.map((item) => (
              <ScheduleRow
                key={item.name}
                item={item}
                session={sessionTargets.targetOf(item)}
                highlighted={item.name === highlight}
                onShare={(schedule) => {
                  open({ kind: 'share', schedule });
                }}
                onDelete={(name) => {
                  open({ kind: 'delete', name });
                }}
              />
            ))}
          </TBody>
        </Table>
      </ScrollRegion>
      {dialog?.kind === 'share' ? (
        <ScheduleShareDialog
          key={dialogs.key}
          schedule={dialog.schedule}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
      {dialog?.kind === 'delete' ? (
        <DeleteScheduleDialog
          key={dialogs.key}
          name={dialog.name}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Card>
  );
}

/** The list as its read stands: loading, no backend, failed, empty, or the table. */
function SchedulesBody({
  query,
  noBackend,
  canAdd,
  highlight,
  lineEnds,
}: {
  readonly query: UseQueryResult<ScheduleListRow[]>;
  readonly noBackend: boolean;
  /** Whether the empty list invites to add a schedule. */
  readonly canAdd: boolean;
  readonly highlight: string | undefined;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  if (query.isPending) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <Skeleton height={32} />
        <Skeleton height={32} />
        <Skeleton height={32} />
      </div>
    );
  }
  if (noBackend) {
    return (
      <Card>
        <EmptyState
          title="Scheduling needs a backend plugin"
          description="No installed backend exposes scheduling tools. Install a scheduling backend plugin to create and manage schedules."
          action={
            <AppLink
              to="marketplace"
              search={{ kind: 'backend' }}
              className="tai-btn tai-btn-secondary"
            >
              Browse marketplace
            </AppLink>
          }
        />
      </Card>
    );
  }
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  if (query.data.length === 0) {
    return (
      <Card>
        <EmptyState title="No schedules yet" description={canAdd ? ADD_INVITE : undefined} />
      </Card>
    );
  }
  return <ScheduleTable schedules={query.data} highlight={highlight} lineEnds={lineEnds} />;
}

export function SchedulingPage({ search }: PageProps<'scheduling'>): ReactNode {
  const api = useApi();
  const query = useQuery({ queryKey: schedulesKey, queryFn: () => api.listSchedules() });
  const clock = useQuery({ queryKey: serverDateTimeKey, queryFn: () => api.getServerDateTime() });
  const refreshing = query.isFetching || clock.isFetching;
  const adding = useOpenDialog<{ readonly kind: 'add' }>();
  const { dialog: addDialog } = adding;
  const canAdd = useCanWrite(apiRoutes.post_api_schedules.path);
  const linkedSchedule = search.schedule;
  const linkedMissing =
    linkedSchedule !== undefined &&
    query.data !== undefined &&
    !query.data.some((item) => item.name === linkedSchedule);

  const noBackend = query.isError && query.error instanceof ApiError && query.error.status === 501;
  // A write the server refused once its dialog is gone stands under the header.
  const { ends: lineEnds, line: refusalLine } = useWriteLine(null);

  return (
    <div className="tai-stack tai-stack-6" data-testid="scheduling-page">
      <PageHeader
        eyebrow="Doors"
        title="Scheduling"
        actions={
          <>
            <Button
              onClick={() => {
                void query.refetch();
                void clock.refetch();
              }}
              disabled={refreshing}
            >
              {refreshing ? <Spinner label="Refreshing" /> : null}
              Refresh
            </Button>
            {canAdd ? (
              <Button
                variant="primary"
                onClick={() => {
                  lineEnds.opened();
                  adding.open({ kind: 'add' });
                }}
              >
                Add schedule
              </Button>
            ) : null}
          </>
        }
      />
      {canAdd ? null : (
        <OutsideAccessNote>
          Adding a schedule is outside your access — it needs write access to schedules.
        </OutsideAccessNote>
      )}
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <FailedRefreshBoundary
        noun="scheduling"
        reads={[
          {
            isRefetchError: query.isRefetchError && !noBackend,
            error: query.error,
            refetch: query.refetch,
          },
        ]}
      >
        <ServerClock query={clock} />

        {linkedMissing ? (
          <p role="status" style={{ margin: 0 }}>
            {`No schedule named '${linkedSchedule}'.`}
          </p>
        ) : null}

        <SchedulesBody
          query={query}
          noBackend={noBackend}
          canAdd={canAdd}
          highlight={linkedSchedule}
          lineEnds={lineEnds}
        />

        {addDialog !== null ? (
          <AddScheduleDialog
            key={adding.key}
            onClose={() => {
              adding.close(addDialog);
            }}
            onFailed={adding.failureOfDialogAct(addDialog, lineEnds.failed)}
          />
        ) : null}
      </FailedRefreshBoundary>
    </div>
  );
}
