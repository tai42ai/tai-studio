/**
 * The STATUS surface over the mounted MCP servers: the bound-server table, with a per-server
 * reload.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Badge,
  Button,
  EmptyState,
  errorMessage,
  ErrorState,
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
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import {
  departedServers,
  DepartedVerdicts,
  DepartedVerdictsRow,
  ReloadVerdictRow,
  type ReloadVerdicts,
  useServerReload,
} from './mcp-server-reloads';

/** One bound server's row: its title and its tool count. */
interface ServerRow {
  readonly title: string;
  readonly detail: string;
}

/** One bound server's row; it owns that server's reload write — pending disables this
 *  row's Reload alone, and its verdict shows under this row. */
function BoundServerRow({
  row,
  verdicts,
}: {
  readonly row: ServerRow;
  readonly verdicts: ReloadVerdicts;
}): ReactNode {
  // The per-title reload rides a templated route, so it gates on its template path
  // (a door that can only refuse is never offered).
  const canReload = useCanWrite(apiRoutes.post_api_mcp_status_title_reload.path, 'POST');
  const reload = useServerReload(row.title, 'bound', verdicts);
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
      <ReloadVerdictRow title={row.title} table="bound" verdicts={verdicts} colSpan={4} />
    </>
  );
}

function ServerStatusTable({
  rows,
  departed,
  verdicts,
}: {
  readonly rows: readonly ServerRow[];
  /** The servers reloaded here that have left the table with a verdict to say. */
  readonly departed: readonly string[];
  readonly verdicts: ReloadVerdicts;
}): ReactNode {
  return (
    <ScrollRegion label="MCP servers, table">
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
            <BoundServerRow key={row.title} row={row} verdicts={verdicts} />
          ))}
          <DepartedVerdictsRow titles={departed} verdicts={verdicts} colSpan={4} />
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

export function McpStatusSection({ verdicts }: { readonly verdicts: ReloadVerdicts }): ReactNode {
  const api = useApi();
  const canSaveConfig = useCanWrite(apiRoutes.post_api_mcp_config.path, 'POST');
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

  const departed = departedServers(
    verdicts,
    'bound',
    rows.map((row) => row.title),
  );

  if (rows.length === 0) {
    return (
      <div className="tai-stack tai-stack-3">
        <DepartedVerdicts titles={departed} verdicts={verdicts} />
        <EmptyState
          title="No MCP servers are bound"
          description={`${canSaveConfig ? 'Add a server in the config below, then save. ' : ''}Servers still starting or that fail to bind appear under Unbound servers.`}
        />
      </div>
    );
  }

  return <ServerStatusTable rows={rows} departed={departed} verdicts={verdicts} />;
}
