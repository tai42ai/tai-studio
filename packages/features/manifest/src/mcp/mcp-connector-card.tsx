/**
 * The servers the connectors in the caller's reach mount, beside the manifest's entries: each a
 * read-only card linking to its connector, an installed connector's with the pick of its tools.
 * A custom connector's pick is its maker's, on the connector's own page.
 */
import {
  apiRoutes,
  type McpAdvertisedTools,
  type McpToolFilter,
  summarizeFleetFanout,
} from '@tai42/api-client';
import {
  AppLink,
  Badge,
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FleetOutcomeReport,
  mcpAdvertisedToolsKey,
  Skeleton,
  useApi,
  useCanWrite,
  useRegisterDirty,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { hashKey, useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useId, useState } from 'react';

import { type ConnectorServer, connectorServersOf, useConnectorsRead } from './mcp-connectors';
import { SaveFailure } from './mcp-save-failure';
import {
  type McpStatusRead,
  type ServerTools,
  unlistedNote,
  useServerTools,
} from './mcp-server-tools';
import { invalidateMcpStatus } from './mcp-status-refresh';
import { ToolListEditor } from './mcp-tool-list-editor';

/** The two lists of `title`'s stored pick under edit, and their save. */
function PickEditor({
  title,
  stored,
  serverTools,
}: {
  readonly title: string;
  readonly stored: McpToolFilter;
  readonly serverTools: ServerTools;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<McpToolFilter | null>(null);
  const shown = draft ?? stored;
  const dirty =
    hashKey([shown.include, shown.exclude]) !== hashKey([stored.include, stored.exclude]);
  useRegisterDirty(dirty);
  const save = useMutation({
    mutationFn: (pick: McpToolFilter) => api.setMcpToolFilter(title, pick),
    onSuccess: async (_result, sent) => {
      queryClient.setQueryData<McpAdvertisedTools>(mcpAdvertisedToolsKey(title), (read) =>
        read === undefined
          ? read
          : { ...read, include: [...sent.include], exclude: [...sent.exclude] },
      );
      await invalidateMcpStatus(queryClient);
      // An edit made since the press is kept.
      setDraft((current) => (current === sent ? null : current));
    },
  });
  const scope = `tools of ${title}`;
  const idPrefix = `mcp-connector-${title}`;
  return (
    <div className="tai-stack">
      <ToolListEditor
        legend="Included tools"
        description="Bind only these tools from this server. An empty list binds every tool that is not excluded."
        values={shown.include}
        serverTools={serverTools}
        list="include"
        idPrefix={`${idPrefix}-include`}
        onChange={(include) => {
          setDraft({ ...shown, include });
        }}
      />
      <ToolListEditor
        legend="Excluded tools"
        description="Suppress these tools from this server."
        values={shown.exclude}
        serverTools={serverTools}
        list="exclude"
        idPrefix={`${idPrefix}-exclude`}
        onChange={(exclude) => {
          setDraft({ ...shown, exclude });
        }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-3)' }}>
        <Button
          type="button"
          variant="primary"
          disabled={!dirty}
          pending={save.isPending}
          pendingLabel="Saving tools"
          onClick={() => {
            save.mutate(shown);
          }}
        >
          Save tools
        </Button>
        <span role="status">
          {save.isSuccess && !dirty ? <Badge variant="success">Saved</Badge> : null}
        </span>
      </div>
      {save.isSuccess ? (
        <FleetOutcomeReport
          summary={summarizeFleetFanout(save.data)}
          recycle={save.data.recycle}
          scope={scope}
        />
      ) : null}
      {save.isError ? <SaveFailure error={save.error} scope={scope} /> : null}
    </div>
  );
}

function Note({ children }: { readonly children: string }): ReactNode {
  return (
    <p className="tai-muted" style={{ margin: 0, fontSize: 'var(--tai-text-sm)' }}>
      {children}
    </p>
  );
}

/** The pick of a server that is bound, once its tools and its stored lists are read. */
function BoundServerPick({
  title,
  status,
}: {
  readonly title: string;
  readonly status: McpStatusRead;
}): ReactNode {
  const serverTools = useServerTools(status, title);
  if (serverTools.stored !== undefined) {
    return <PickEditor title={title} stored={serverTools.stored} serverTools={serverTools} />;
  }
  if (serverTools.unlisted !== null) return <Note>{unlistedNote(serverTools.unlisted)}</Note>;
  const { query } = serverTools;
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  return <Skeleton height={72} />;
}

/** The pick of `title`'s tools, or why there is none to edit: a server with no tools listed yet
 *  says its recorded reason. A failed status read is said where the status is shown. */
function ServerPick({
  title,
  status,
}: {
  readonly title: string;
  readonly status: McpStatusRead;
}): ReactNode {
  if (status.data === undefined) return status.isPending ? <Skeleton height={72} /> : null;
  if (title in status.data.bound) return <BoundServerPick title={title} status={status} />;
  const failure = status.data.failed.find((row) => row.title === title);
  if (failure === undefined) return <Note>{unlistedNote('not_loaded')}</Note>;
  return (
    <Note>{failure.category === 'starting' ? unlistedNote('starting') : failure.message}</Note>
  );
}

function ConnectorServerCard({
  connector,
  server,
  status,
}: ConnectorServer & { readonly status: McpStatusRead }): ReactNode {
  const nameId = useId();
  const { path, method } = apiRoutes.put_api_mcp_config_entries_title_tool_filter;
  const canPick = useCanWrite(path, method) && connector.source.kind === 'marketplace';
  return (
    <Card style={{ background: 'var(--tai-color-surface)' }}>
      <div role="group" aria-labelledby={nameId} className="tai-stack tai-stack-3">
        <div id={nameId} className="tai-stack tai-stack-1">
          <AppLink to="connectors" search={{ connector: connector.id }} className="tai-link">
            Connector {connector.display_name}
          </AppLink>
          {connector.sub_services.length > 1 ? <span>{server.display_name}</span> : null}
          <code style={{ fontFamily: 'var(--tai-font-mono)' }}>{server.title}</code>
        </div>
        {canPick ? <ServerPick title={server.title} status={status} /> : null}
      </div>
    </Card>
  );
}

export function ConnectorServers({ status }: { readonly status: McpStatusRead }): ReactNode {
  const connectors = useConnectorsRead();
  useRegisterRefreshableRead(connectors);
  if (connectors.isPending) return <Skeleton height={72} />;
  if (connectors.isLoadingError) {
    return (
      <ErrorState
        message={errorMessage(connectors.error)}
        onRetry={() => void connectors.refetch()}
      />
    );
  }
  const servers = connectorServersOf(connectors.data.connectors);
  if (servers.length === 0) return <EmptyState title="No connector servers" />;
  return (
    <div className="tai-stack tai-stack-3">
      {servers.map(({ connector, server }) => (
        <ConnectorServerCard
          key={server.title}
          connector={connector}
          server={server}
          status={status}
        />
      ))}
    </div>
  );
}
