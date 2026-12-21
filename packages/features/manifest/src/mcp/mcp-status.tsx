/**
 * The STATUS surfaces over the mounted MCP servers: the bound-server table (with a
 * per-server reload) and the dedicated unbound-server health section (reload one,
 * reload all, or deregister behind the house confirm).
 */
import type { FailedMcpEntry, FleetReportSummary, McpReloadResult } from '@tai42/api-client';
import {
  apiRoutes,
  failedMcpsFromReport,
  isFleetReportFailure,
  isMcpStarting,
  summarizeFleetResult,
} from '@tai42/api-client';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  errorMessage,
  ErrorState,
  FleetReport,
  mcpFailedKey,
  mcpStatusKey,
  ScrollRegion,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useApi,
  useCanWrite,
  useOpenDialog,
  useRegisterRefreshableRead,
  WriteFailure,
} from '@tai42/studio-sdk';
import type { QueryClient } from '@tanstack/react-query';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useState } from 'react';

/** One bound server's row: its title and its tool count. */
interface ServerRow {
  readonly title: string;
  readonly detail: string;
}

/** Refreshes the mounted status and the unbound roster, each read once: the status key
 *  is a prefix of the roster's, so one invalidation covers both. Both refresh because a
 *  re-attached or newly failed server moves between the two views. */
async function invalidateMcpStatus(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: mcpStatusKey });
}

/** The full-width row under a server's row carrying its reload's verdict — the refused
 *  request, or a broadcast that did not converge — and no row when there is nothing to
 *  show. A single-MCP reload broadcasts to the fleet; any failed propagation surfaces
 *  honestly (nothing on a converged reload). */
function ReloadVerdictRow({
  error,
  result,
  scope,
  colSpan,
}: {
  readonly error: Error | null;
  readonly result: McpReloadResult | undefined;
  readonly scope: string;
  readonly colSpan: number;
}): ReactNode {
  if (error !== null) {
    return (
      <TR>
        <TD colSpan={colSpan}>
          <ErrorState message={errorMessage(error)} />
        </TD>
      </TR>
    );
  }
  if (result === undefined) return null;
  const summary = summarizeFleetResult(result);
  if (!isFleetReportFailure(summary)) return null;
  return (
    <TR>
      <TD colSpan={colSpan}>
        <FleetReport summary={summary} action="reload" scope={scope} />
      </TD>
    </TR>
  );
}

/** One bound server's row; it owns that server's reload write — pending disables this
 *  row's Reload alone, and its verdict shows under this row. */
function BoundServerRow({ row }: { readonly row: ServerRow }): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  // The per-title reload rides a templated route, so it gates on its template path
  // (a door that can only refuse is never offered).
  const canReload = useCanWrite(apiRoutes.post_api_mcp_status_title_reload.path, 'POST');
  const reload = useMutation({
    mutationFn: () => api.reloadMcp(row.title),
    onSuccess: () => invalidateMcpStatus(queryClient),
  });
  const pending = reload.isPending;
  return (
    <>
      <TR>
        <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>{row.title}</TD>
        <TD>
          <Badge variant="success">bound</Badge>
        </TD>
        <TD>{row.detail}</TD>
        <TD>
          {canReload ? (
            <Button
              type="button"
              onClick={() => {
                reload.mutate();
              }}
              pending={pending}
              pendingLabel={`Reloading ${row.title}`}
            >
              Reload
            </Button>
          ) : null}
        </TD>
      </TR>
      <ReloadVerdictRow
        error={reload.error}
        result={reload.data}
        scope="reload bound server"
        colSpan={4}
      />
    </>
  );
}

function ServerStatusTable({ rows }: { rows: readonly ServerRow[] }): ReactNode {
  return (
    <ScrollRegion label="MCP servers">
      <Table>
        <THead>
          <TR>
            <TH>Server</TH>
            <TH>Status</TH>
            <TH>Detail</TH>
            <TH>
              <span className="tai-visually-hidden">Actions</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((row) => (
            <BoundServerRow key={row.title} row={row} />
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

export function McpStatusSection(): ReactNode {
  const api = useApi();
  const query = useQuery({
    queryKey: mcpStatusKey,
    queryFn: ({ signal }) => api.getMcpStatus(signal),
  });

  useRegisterRefreshableRead(query);
  if (query.isPending) return <Skeleton height={72} />;
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }

  // The MOUNTED table lists the servers that BOUND successfully; the ones the
  // viability check skipped live in the dedicated unbound-servers health section
  // below (with their own remediation), so a failure is never buried in a status row.
  const rows: ServerRow[] = Object.entries(query.data.bound).map(([title, tools]) => ({
    title,
    detail: `${String(tools.length)} tool${tools.length === 1 ? '' : 's'}`,
  }));

  if (rows.length === 0) {
    return (
      <EmptyState
        title="No MCP servers are bound"
        description="Add a server in the config below, then save. Servers still starting or that fail to bind appear under Unbound servers."
      />
    );
  }

  return <ServerStatusTable rows={rows} />;
}

/** The unbound row's secondary message line: the existing muted style (via
 *  `tai-muted`), held to a single ellipsised line — the full redacted message rides the
 *  element's `title` tooltip. */
const unboundMessageStyle = {
  marginTop: 'var(--tai-space-1)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: 'var(--tai-text-sm)',
} as const;

/** The Server column fills the row's free width up to the Status column: `width: 100%`
 *  makes it greedy so Status and the actions stay snug at the right, and `maxWidth: 0`
 *  stops the single-line message from widening the column past that fill — it ellipsises
 *  at the Status edge instead of at a fraction of the row. Applied to the header cell
 *  and the body cell together so the `Server | Status` column boundary stays aligned. */
const unboundServerHeaderStyle = { width: '100%' } as const;
const unboundServerCellStyle = { width: '100%', maxWidth: 0 } as const;

/** One unbound-server row: its title, coarse status, and the per-server remediation
 *  (Reload re-probes it; Deregister — a destructive detach — asks the house confirm).
 *  A server start still in progress ({@link isMcpStarting}) is not a failure: its
 *  category and status draw in the neutral tint, a failure's in the danger tint. Both
 *  keep Reload and Deregister — a reload re-checks a start, a deregister drops it.
 *  Each affordance is gated on its OWN door: a caller whose projection cannot reach
 *  `<verb> path` is never shown a control that can only 403 on submit (projection ⊆
 *  gate). The per-server routes are templated (`/api/mcp-status/{title}/…`) and gate on
 *  their template paths with their methods. The row owns its reload write and shows the
 *  reload's verdict under the row; Deregister goes back to the section's confirm. */
function UnboundServerRow({
  entry,
  onDeregister,
}: {
  readonly entry: FailedMcpEntry;
  readonly onDeregister: (title: string) => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const reload = useMutation({
    mutationFn: () => api.reloadMcp(entry.title),
    onSuccess: () => invalidateMcpStatus(queryClient),
  });
  const canReload = useCanWrite(apiRoutes.post_api_mcp_status_title_reload.path, 'POST');
  const canDeregister = useCanWrite(apiRoutes.post_api_mcp_status_title_deregister.path, 'POST');
  const tint = isMcpStarting(entry) ? 'neutral' : 'danger';
  return (
    <>
      <TR>
        <TD style={unboundServerCellStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-2)' }}>
            <span style={{ fontFamily: 'var(--tai-font-mono)' }}>{entry.title}</span>
            {/* The coarse, credential-free category (`preset_store` / `auth` /
              `unreachable` / `starting` / `error`) in the row's tint; absent on a server
              that omits it, which leaves the row unchanged. */}
            {entry.category !== undefined ? <Badge variant={tint}>{entry.category}</Badge> : null}
          </div>
          {/* The record's redacted message (a failure's cause, or a start's progress) as a
            single muted, ellipsised secondary line (full text in the `title` tooltip); no
            line when the server omits it. */}
          {entry.message !== undefined ? (
            <div className="tai-muted" style={unboundMessageStyle} title={entry.message}>
              {entry.message}
            </div>
          ) : null}
        </TD>
        <TD>
          <Badge variant={tint}>{entry.status}</Badge>
        </TD>
        <TD>
          <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
            {canReload ? (
              <Button
                type="button"
                onClick={() => {
                  reload.mutate();
                }}
                pending={reload.isPending}
                pendingLabel={`Reloading ${entry.title}`}
              >
                Reload
              </Button>
            ) : null}
            {canDeregister ? (
              <Button
                type="button"
                variant="danger"
                aria-label={`Deregister ${entry.title}`}
                onClick={() => {
                  onDeregister(entry.title);
                }}
              >
                Deregister
              </Button>
            ) : null}
          </div>
        </TD>
      </TR>
      <ReloadVerdictRow
        error={reload.error}
        result={reload.data}
        scope="reload unbound server"
        colSpan={3}
      />
    </>
  );
}

/** The unbound-server table: one gated row per skipped server, each owning its reload;
 *  Deregister goes back to the section that owns the confirm. */
function UnboundServersTable({
  unbound,
  onDeregister,
}: {
  readonly unbound: readonly FailedMcpEntry[];
  readonly onDeregister: (title: string) => void;
}): ReactNode {
  return (
    <ScrollRegion label="Unbound MCP servers">
      <Table>
        <THead>
          <TR>
            <TH style={unboundServerHeaderStyle}>Server</TH>
            <TH>Status</TH>
            <TH>
              <span className="tai-visually-hidden">Actions</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {unbound.map((entry) => (
            <UnboundServerRow key={entry.title} entry={entry} onDeregister={onDeregister} />
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

/** A deregister that fell short: refused, or landed on a fleet that did not converge on it. */
type DeregisterShortfall =
  | { readonly kind: 'refused'; readonly error: unknown }
  | { readonly kind: 'unconverged'; readonly report: FleetReportSummary };

/** The deregister confirm: a destructive detach behind the house confirm. On a
 *  non-converged fan-out the honest report stays IN the dialog so the operator sees
 *  the stranded worker in context and closes explicitly; a converged detach closes it. */
function DeregisterConfirmDialog({
  target,
  onFellShort,
  onClose,
}: {
  readonly target: string;
  /** Told each shortfall, for the section's seat once the dialog is gone. */
  readonly onFellShort: (shortfall: DeregisterShortfall) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const [report, setReport] = useState<FleetReportSummary | null>(null);
  const deregister = useMutation({
    mutationFn: () => api.deregisterMcp(target),
    onSuccess: async (result) => {
      await invalidateMcpStatus(queryClient);
      const summary = summarizeFleetResult(result);
      if (!isFleetReportFailure(summary)) {
        onClose();
        return;
      }
      setReport(summary);
      onFellShort({ kind: 'unconverged', report: summary });
    },
    onError: (error) => {
      onFellShort({ kind: 'refused', error });
    },
  });
  return (
    <ConfirmDialog
      title="Deregister MCP server"
      confirmLabel="Deregister"
      pendingLabel={`Deregistering ${target}`}
      onConfirm={() => {
        deregister.mutate();
      }}
      onClose={onClose}
      isPending={deregister.isPending}
      failure={{ error: deregister.error, scope: 'deregister' }}
    >
      <p style={{ margin: 0 }}>
        Detach <strong style={{ fontFamily: 'var(--tai-font-mono)' }}>{target}</strong> and its
        tools from the live registry? This leaves the manifest entry in place — reload it once the
        server is healthy to re-attach.
      </p>
      {report !== null ? (
        <div style={{ marginTop: 'var(--tai-space-3)' }}>
          <FleetReport summary={report} action="deregister" scope="deregister" />
        </div>
      ) : null}
    </ConfirmDialog>
  );
}

/**
 * The unbound-MCP health section: the servers the viability check skipped — failed, or
 * with a start still in progress — read from the fleet-wide `GET /api/mcp-status/failed`
 * door (a server unbound on ANY worker is listed). Each row carries Reload (re-probe one)
 * and Deregister (detach one's tools, a destructive op behind the house confirm); a
 * Reload-all-unbound button re-probes the whole roster. Every remediation invalidates
 * both the unbound roster and the mounted status, since a re-attached server moves
 * between the two views. An empty roster is a quiet healthy state — the section renders
 * nothing.
 */
export function UnboundServersSection(): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const dialogs = useOpenDialog<{ readonly title: string }>();
  const { dialog } = dialogs;
  const [shortfall, setShortfall] = useState<
    (DeregisterShortfall & { readonly title: string }) | null
  >(null);
  // Reload-all rides a CONCRETE, method-expressible route, so it gates exactly on
  // `POST /api/mcp-status/reload-failed` (projection ⊆ gate); the per-row Reload and
  // Deregister gates live in `UnboundServerRow` on their own dynamic doors.
  const canReloadAll = useCanWrite(apiRoutes.post_api_mcp_status_reload_failed.path, 'POST');

  const query = useQuery({
    queryKey: mcpFailedKey,
    queryFn: ({ signal }) => api.listFailedMcps(signal),
  });

  const reloadAll = useMutation({
    mutationFn: () => api.reloadFailedMcps(),
    onSuccess: () => invalidateMcpStatus(queryClient),
  });

  useRegisterRefreshableRead(query);
  if (query.isPending) return <Skeleton height={72} />;
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }

  const unbound = failedMcpsFromReport(query.data);
  if (unbound.length === 0) return null;

  const openDeregister = (title: string): void => {
    setShortfall(null);
    dialogs.open({ title });
  };

  return (
    <Card>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--tai-space-3)',
          marginBottom: 'var(--tai-space-3)',
        }}
      >
        <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Unbound servers</h3>
        {canReloadAll ? (
          <Button
            type="button"
            onClick={() => {
              reloadAll.mutate();
            }}
            pending={reloadAll.isPending}
            pendingLabel="Reloading all unbound servers"
          >
            Reload all unbound
          </Button>
        ) : null}
      </div>
      <UnboundServersTable unbound={unbound} onDeregister={openDeregister} />
      {reloadAll.isError ? (
        <div style={{ marginTop: 'var(--tai-space-3)' }}>
          <ErrorState message={errorMessage(reloadAll.error)} />
        </div>
      ) : null}
      {reloadAll.isSuccess ? (
        <div style={{ marginTop: 'var(--tai-space-3)' }}>
          <FleetReport
            summary={summarizeFleetResult(reloadAll.data)}
            action="reload"
            scope="reload all unbound"
          />
        </div>
      ) : null}
      {shortfall !== null ? (
        <div style={{ marginTop: 'var(--tai-space-3)' }}>
          {shortfall.kind === 'refused' ? (
            <WriteFailure
              error={shortfall.error}
              scope="deregister"
              about={`deregister ${shortfall.title}`}
            />
          ) : (
            <FleetReport
              summary={shortfall.report}
              action="deregister"
              scope={`deregister ${shortfall.title}`}
            />
          )}
        </div>
      ) : null}
      {dialog !== null ? (
        <DeregisterConfirmDialog
          key={dialogs.key}
          target={dialog.title}
          onFellShort={dialogs.failureOfDialogAct(dialog, (fell: DeregisterShortfall) => {
            setShortfall({ ...fell, title: dialog.title });
          })}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Card>
  );
}
