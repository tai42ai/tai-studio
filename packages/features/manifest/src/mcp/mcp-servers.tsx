/**
 * The "MCP servers" block of the Manifest screen: mounted status, the unbound-server
 * health section, the manifest `mcp` config editor and the servers the connectors mount.
 */
import { AppLink, Card, DirtyGuardBoundary } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { McpConfigSection } from './mcp-config-editor';
import { ConnectorServers } from './mcp-connector-card';
import { useReloadVerdicts } from './mcp-server-reloads';
import { McpStatusSection } from './mcp-status';
import { useMcpStatus } from './mcp-status-refresh';
import { UnboundServersSection } from './unbound-servers';

/**
 * Every sourced MCP server: mounted status, the manifest `mcp` config (hand-authored and
 * marketplace-installed entries) and the connectors' servers.
 */
export function McpServersSection(): ReactNode {
  const verdicts = useReloadVerdicts();
  const status = useMcpStatus();
  return (
    // The config editor arms its dirty guard against this boundary (`useRegisterDirty`),
    // so leaving the page — or closing the tab — with unsaved MCP edits confirms first.
    <DirtyGuardBoundary>
      <section aria-labelledby="manifest-mcp-servers-heading">
        <h2 id="manifest-mcp-servers-heading" className="tai-section-title">
          MCP servers
        </h2>
        <p className="tai-muted" style={{ margin: '0 0 var(--tai-space-4)' }}>
          A server for yourself or your team is a{' '}
          <AppLink to="connectors" className="tai-link">
            custom connector
          </AppLink>
          .
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-6)' }}>
          <Card>
            <h3 style={{ margin: '0 0 var(--tai-space-3)', fontSize: 'var(--tai-text-md)' }}>
              Mounted servers
            </h3>
            <McpStatusSection verdicts={verdicts} />
          </Card>
          <UnboundServersSection verdicts={verdicts} />
          <Card>
            <h3 style={{ margin: '0 0 var(--tai-space-3)', fontSize: 'var(--tai-text-md)' }}>
              Configuration
            </h3>
            <McpConfigSection />
          </Card>
          <Card>
            <h3 style={{ margin: '0 0 var(--tai-space-3)', fontSize: 'var(--tai-text-md)' }}>
              Connector servers
            </h3>
            <ConnectorServers status={status} />
          </Card>
        </div>
      </section>
    </DirtyGuardBoundary>
  );
}
