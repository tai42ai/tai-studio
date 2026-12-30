/**
 * The tools a connector's servers list, by the names they are served under. The maker of a
 * custom connector picks which of them it offers, each saved as it is changed; everyone else
 * reads which it leaves out.
 */
import { apiRoutes, type ConnectorDetail, type ConnectorToolView } from '@tai42/api-client';
import {
  Checkbox,
  coversOwnerAct,
  readAgain,
  useApi,
  useCapabilities,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useId } from 'react';

import { DetailCard } from './detail-card';
import { connectorKey, connectorsKey } from './keys';
import { isCustom } from './services';

/** One change of the pick: the tool it is of, and every tool left out once it is saved. */
interface Pick {
  readonly tool: string;
  readonly excluded: readonly string[];
}

function usePickTools(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ excluded }: Pick) => api.editConnector(id, { exclude_tools: [...excluded] }),
    onSuccess: ({ connector }) => {
      queryClient.setQueryData<ConnectorDetail>(
        connectorKey(id),
        (detail) => detail && { ...detail, ...connector },
      );
      void readAgain(queryClient, connectorsKey);
    },
  });
}

function ToolName({
  tool,
  id,
}: {
  readonly tool: ConnectorToolView;
  readonly id?: string;
}): ReactNode {
  return (
    <code id={id} className="tai-mono" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
      {tool.served_name}
    </code>
  );
}

function Skipped({ tool }: { readonly tool: ConnectorToolView }): ReactNode {
  return tool.skipped === null ? null : (
    <span className="tai-muted">{`— skipped: ${tool.skipped}`}</span>
  );
}

function ToolRows({
  tools,
  children,
}: {
  readonly tools: readonly ConnectorToolView[];
  readonly children: (tool: ConnectorToolView) => ReactNode;
}): ReactNode {
  return (
    <ul className="tai-stack tai-stack-2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {tools.map((tool) => (
        <li key={`${tool.sub_service} ${tool.served_name}`}>{children(tool)}</li>
      ))}
    </ul>
  );
}

function PickedTools({ connector }: { readonly connector: ConnectorDetail }): ReactNode {
  const pick = usePickTools(connector.id);
  const baseId = useId();
  const nameId = (tool: ConnectorToolView): string => `${baseId}-${tool.served_name}`;
  const stored = connector.exclude_tools ?? [];
  const excluded = pick.isPending ? pick.variables.excluded : stored;
  return (
    <>
      <ToolRows tools={connector.tools}>
        {(tool) => (
          <div className="tai-stack tai-stack-1">
            <div className="tai-row">
              <ToolName tool={tool} id={nameId(tool)} />
              <Checkbox
                label="Offered"
                aria-describedby={nameId(tool)}
                checked={!excluded.includes(tool.name)}
                aria-disabled={pick.isPending}
                onCheckedChange={(offered) => {
                  pick.mutate({
                    tool: tool.served_name,
                    excluded: offered
                      ? stored.filter((name) => name !== tool.name)
                      : [...stored, tool.name],
                  });
                }}
              />
              <Skipped tool={tool} />
            </div>
            {pick.error !== null && pick.variables.tool === tool.served_name ? (
              <WriteFailure error={pick.error} scope="tools" />
            ) : null}
          </div>
        )}
      </ToolRows>
      <p className="tai-muted" style={{ margin: 0 }}>
        Unchecked tools are not offered to any agent.
      </p>
    </>
  );
}

export function ConnectorToolsCard({
  connector,
}: {
  readonly connector: ConnectorDetail;
}): ReactNode {
  const { state } = useCapabilities();
  let body: ReactNode;
  if (connector.tools.length === 0) {
    body = <p style={{ margin: 0 }}>No tools listed yet.</p>;
  } else if (
    isCustom(connector) &&
    coversOwnerAct(state, connector.source.owner, apiRoutes.put_api_connectors_connector_id)
  ) {
    body = <PickedTools connector={connector} />;
  } else {
    body = (
      <ToolRows tools={connector.tools}>
        {(tool) => (
          <div className="tai-row">
            <ToolName tool={tool} />
            {tool.offered ? null : <span className="tai-muted">— not offered</span>}
            <Skipped tool={tool} />
          </div>
        )}
      </ToolRows>
    );
  }
  return <DetailCard title="Tools">{body}</DetailCard>;
}
