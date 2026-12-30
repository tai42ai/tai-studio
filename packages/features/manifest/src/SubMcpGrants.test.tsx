/**
 * The served endpoints' writes under the caller's grant: creating a sub-MCP and deleting one, each
 * offered by its own route. Without the create the card keeps its heading over the line that says
 * so, and the tools its form offers are not read.
 */
import { apiRoutes } from '@tai42/api-client';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ServedEndpointsPage } from './ServedEndpointsPage';
import { renderWithProviders, scopedProjection } from './test-utils';

const OUTSIDE =
  'Creating a sub-MCP is outside your access — it needs write access to served endpoints.';
const ALPHA = {
  tools: ['echo'],
  transport: 'http',
  mount_url: '/mounted/alpha',
  endpoint_url: '/mounted/alpha',
  access_pattern: '^/mounted/alpha/.*$',
};

function renderPage(
  route: { readonly method: string; readonly path: string },
  mounts: Record<string, typeof ALPHA> = { alpha: ALPHA },
) {
  const listTools = vi.fn().mockResolvedValue(['echo']);
  renderWithProviders(<ServedEndpointsPage search={{}} />, {
    client: { listSubMcp: vi.fn().mockResolvedValue(mounts), listTools },
    projection: scopedProjection({ routes: [{ path: route.path, methods: [route.method] }] }),
  });
  return { listTools };
}

describe('the sub-MCP writes', () => {
  it('a reader sees the servers and the create card over its line, with no delete', async () => {
    const { listTools } = renderPage(apiRoutes.get_api_sub_mcp);
    expect(await screen.findByText('alpha')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Create a sub-MCP' })).toBeInTheDocument();
    expect(await screen.findByText(OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create sub-MCP' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(listTools).not.toHaveBeenCalled();
  });

  it('a reader of an empty list is not invited to create one', async () => {
    renderPage(apiRoutes.get_api_sub_mcp, {});
    expect(await screen.findByText('No sub-MCP servers')).toBeInTheDocument();
    expect(await screen.findByText(OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByText(/^Create one below/)).toBeNull();
  });

  it('a session admitting the create route is offered the form alone', async () => {
    renderPage(apiRoutes.post_api_sub_mcp);
    expect(await screen.findByRole('button', { name: 'Create sub-MCP' })).toBeInTheDocument();
    expect(await screen.findByText('alpha')).toBeInTheDocument();
    expect(screen.queryByText(OUTSIDE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('a session admitting the delete route is offered the delete alone', async () => {
    renderPage(apiRoutes.delete_api_sub_mcp_slug);
    expect(await screen.findByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.getByText(OUTSIDE)).toBeInTheDocument();
  });
});
