/**
 * The unbound MCP servers: the dedicated health section over the servers no worker bound —
 * reload one, reload all, or deregister behind the house confirm.
 */
import type { FailedMcpEntry } from '@tai42/api-client';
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
  errorMessage,
  ErrorState,
  FleetReport,
  mcpFailedKey,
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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { DeregisterConfirmDialog, type DeregisterShortfall } from './deregister-server-dialog';
import {
  departedServers,
  DepartedVerdicts,
  DepartedVerdictsRow,
  ReloadVerdictRow,
  type ReloadVerdicts,
  useServerReload,
} from './mcp-server-reloads';
import { invalidateMcpStatus } from './mcp-status-refresh';

const verdictStyle = { marginTop: 'var(--tai-space-3)' } as const;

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
  verdicts,
  onDeregister,
}: {
  readonly entry: FailedMcpEntry;
  readonly verdicts: ReloadVerdicts;
  readonly onDeregister: (title: string) => void;
}): ReactNode {
  const reload = useServerReload(entry.title, 'unbound', verdicts);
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
      <ReloadVerdictRow title={entry.title} table="unbound" verdicts={verdicts} colSpan={3} />
    </>
  );
}

/** The unbound-server table: one gated row per skipped server, each owning its reload;
 *  Deregister goes back to the section that owns the confirm. */
function UnboundServersTable({
  unbound,
  departed,
  verdicts,
  onDeregister,
}: {
  readonly unbound: readonly FailedMcpEntry[];
  /** The servers reloaded here that have left the table with a verdict to say. */
  readonly departed: readonly string[];
  readonly verdicts: ReloadVerdicts;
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
            <UnboundServerRow
              key={entry.title}
              entry={entry}
              verdicts={verdicts}
              onDeregister={onDeregister}
            />
          ))}
          <DepartedVerdictsRow titles={departed} verdicts={verdicts} colSpan={3} />
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

const RELOAD_ALL = 'reload all unbound';

/** The verdict of the last reload-all: its refusal, said only over the rows it was to reload,
 *  or what its workers reported. */
function ReloadAllVerdict({
  verdict,
  hasRows,
}: {
  readonly verdict: ReloadVerdicts['all'];
  readonly hasRows: boolean;
}): ReactNode {
  if (verdict === null || (verdict.kind === 'refused' && !hasRows)) return null;
  return (
    <div style={verdictStyle}>
      {verdict.kind === 'refused' ? (
        <WriteFailure error={verdict.error} scope={RELOAD_ALL} about={`${RELOAD_ALL} servers`} />
      ) : (
        <FleetReport summary={verdict.summary} action="reload" scope={RELOAD_ALL} />
      )}
    </div>
  );
}

/** What a deregister whose confirm was gone fell short of, naming its server. */
type LeftShortfall = DeregisterShortfall & { readonly title: string };

function ShortfallNotice({ shortfall }: { readonly shortfall: LeftShortfall | null }): ReactNode {
  if (shortfall === null) return null;
  const scope = `deregister ${shortfall.title}`;
  return (
    <div style={verdictStyle}>
      {shortfall.kind === 'refused' ? (
        <WriteFailure error={shortfall.error} scope="deregister" about={scope} />
      ) : (
        <FleetReport summary={shortfall.report} action="deregister" scope={scope} />
      )}
    </div>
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
 * nothing, unless a deregister confirm is open or a remediation is left to say.
 */
export function UnboundServersSection({
  verdicts,
}: {
  readonly verdicts: ReloadVerdicts;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const dialogs = useOpenDialog<{ readonly title: string }>();
  const { dialog } = dialogs;
  const [shortfall, setShortfall] = useState<LeftShortfall | null>(null);
  // Reload-all rides a CONCRETE, method-expressible route, so it gates exactly on
  // `POST /api/mcp-status/reload-failed` (projection ⊆ gate); the per-row Reload and
  // Deregister gates live in `UnboundServerRow` on their own dynamic doors.
  const canReloadAll = useCanWrite(apiRoutes.post_api_mcp_status_reload_failed.path, 'POST');

  const query = useQuery({
    queryKey: mcpFailedKey,
    queryFn: ({ signal }) => api.listFailedMcps(signal),
  });

  const reloadAll = useMutation({
    mutationFn: (_titles: readonly string[]) => api.reloadFailedMcps(),
    onMutate: (titles) => {
      verdicts.forget(titles);
      verdicts.setAll(null);
    },
    onSuccess: (result) => {
      const summary = summarizeFleetResult(result);
      if (isFleetReportFailure(summary)) verdicts.setAll({ kind: 'unconverged', summary });
      return invalidateMcpStatus(queryClient);
    },
    onError: (error) => {
      verdicts.setAll({ kind: 'refused', error });
    },
  });

  useRegisterRefreshableRead(query);
  if (query.isPending) return <Skeleton height={72} />;
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }

  const unbound = failedMcpsFromReport(query.data);
  const titles = unbound.map((entry) => entry.title);
  const departed = departedServers(verdicts, 'unbound', titles);
  const leftToSay =
    shortfall !== null || departed.length > 0 || verdicts.all?.kind === 'unconverged';
  const hasRows = unbound.length > 0;
  if (!hasRows && !leftToSay && dialog === null) return null;

  const openDeregister = (title: string): void => {
    setShortfall(null);
    verdicts.endRefusedAll();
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
        {canReloadAll && hasRows ? (
          <Button
            type="button"
            onClick={() => {
              reloadAll.mutate(titles);
            }}
            pending={reloadAll.isPending}
            pendingLabel="Reloading all unbound servers"
          >
            Reload all unbound
          </Button>
        ) : null}
      </div>
      {hasRows ? (
        <UnboundServersTable
          unbound={unbound}
          departed={departed}
          verdicts={verdicts}
          onDeregister={openDeregister}
        />
      ) : (
        <DepartedVerdicts titles={departed} verdicts={verdicts} />
      )}
      <ReloadAllVerdict verdict={verdicts.all} hasRows={hasRows} />
      <ShortfallNotice shortfall={shortfall} />
      {dialog !== null ? (
        <DeregisterConfirmDialog
          key={dialogs.key}
          target={dialog.title}
          onFellShort={dialogs.failureOfDialogAct(dialog, (fell: DeregisterShortfall) => {
            setShortfall({ ...fell, title: dialog.title });
          })}
          onLanded={() => {
            verdicts.forget([dialog.title]);
          }}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Card>
  );
}
