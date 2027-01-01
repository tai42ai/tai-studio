/**
 * MANIFEST tab — the preserved manifest's MCP section and user tools
 * (`GET /api/manifest`), rendered as a collapsible `<JsonTree>`. The view's extension
 * settings render in the Extensions section, so they stay out of this tree. Every
 * value is escaped React text, so a manifest carrying markup is displayed literally
 * and never interpreted.
 */
import { EmptyState, JsonTree, Skeleton } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ReadFailure } from '../ReadFailure';
import { useManifest } from './use-manifest';

export function ManifestTab(): ReactNode {
  const query = useManifest();

  if (query.isPending) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <Skeleton height={20} width="12rem" />
        <Skeleton height={16} />
        <Skeleton height={16} width="80%" />
      </div>
    );
  }

  if (query.isLoadingError) return <ReadFailure query={query} />;

  const { mcp, user_tools } = query.data;
  if (mcp.length === 0 && user_tools.length === 0) {
    return (
      <EmptyState
        title="No MCP servers or user tools"
        description="The manifest declares no MCP servers and no user tools."
      />
    );
  }

  return <JsonTree data={{ mcp, user_tools }} label="Manifest" />;
}
