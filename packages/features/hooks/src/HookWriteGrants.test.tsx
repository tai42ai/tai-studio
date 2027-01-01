/**
 * The hooks page's writes under the caller's grant: registering a hook, binding a topic verifier
 * and unbinding one, each offered by its own route. A card whose form is not offered keeps its
 * heading over the line that says so, and the reads its form makes are not made.
 */
import { apiRoutes } from '@tai42/api-client';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { HooksPage } from './HooksPage';
import { hook, renderWithProviders, scopedProjection } from './test-utils';

const REGISTER_OUTSIDE =
  'Registering a hook is outside your access — it needs write access to hooks.';
const BIND_OUTSIDE = 'Binding a topic verifier is outside your access — it needs an administrator.';

function renderPage(
  route: { readonly method: string; readonly path: string },
  items = [hook({ name: 'notify-on-event' })],
) {
  const listHookVerifiers = vi.fn().mockResolvedValue(['shared_secret']);
  const listTokensPayload = vi.fn().mockResolvedValue([]);
  renderWithProviders(<HooksPage search={{}} />, {
    client: {
      listHooks: vi.fn().mockResolvedValue({
        items,
        total: items.length,
        topic_verifiers: { 'events.created': { verifier: 'shared_secret', config: {} } },
        trigger_auth: {},
      }),
      listHookVerifiers,
      listTokensPayload,
      listAgents: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listSessions: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    },
    projection: scopedProjection({ routes: [{ path: route.path, methods: [route.method] }] }),
  });
  return { listHookVerifiers, listTokensPayload };
}

const REGISTER = apiRoutes.post_api_hooks;
const BIND = apiRoutes.put_api_hooks_topics_topic_verifier;
const UNBIND = apiRoutes.delete_api_hooks_topics_topic_verifier;

describe('a session that only reads hooks', () => {
  it('sees the hooks, the bindings and both cards, each over its line', async () => {
    const reads = renderPage(apiRoutes.get_api_hooks);
    expect(await screen.findByText('notify-on-event')).toBeInTheDocument();
    expect(screen.getByTestId('topic-verifier-events.created')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Register hook' })).toBeInTheDocument();
    expect(await screen.findByText(REGISTER_OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Register hook' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Bind topic verifier' })).toBeInTheDocument();
    expect(screen.getByText(BIND_OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Bind topic verifier' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Unbind verifier/ })).toBeNull();
    expect(reads.listHookVerifiers).not.toHaveBeenCalled();
    expect(reads.listTokensPayload).not.toHaveBeenCalled();
  });

  it('is not invited to register one by an empty list', async () => {
    renderPage(apiRoutes.get_api_hooks, []);
    expect(await screen.findByText('No hooks registered')).toBeInTheDocument();
    expect(await screen.findByText(REGISTER_OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByText(/^Register a hook below/)).toBeNull();
  });
});

describe('a session admitting one write', () => {
  it('the register route offers the form alone', async () => {
    renderPage(REGISTER, []);
    expect(await screen.findByRole('form', { name: 'Register hook' })).toBeInTheDocument();
    expect(await screen.findByText(/^Register a hook below/)).toBeInTheDocument();
    expect(screen.queryByText(REGISTER_OUTSIDE)).toBeNull();
    expect(screen.getByText(BIND_OUTSIDE)).toBeInTheDocument();
  });

  it('the bind route offers its form alone', async () => {
    renderPage(BIND);
    expect(await screen.findByRole('form', { name: 'Bind topic verifier' })).toBeInTheDocument();
    expect(screen.queryByText(BIND_OUTSIDE)).toBeNull();
    expect(await screen.findByTestId('topic-verifier-events.created')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Unbind verifier/ })).toBeNull();
    expect(screen.getByText(REGISTER_OUTSIDE)).toBeInTheDocument();
  });

  it('the unbind route offers the unbind alone', async () => {
    renderPage(UNBIND);
    expect(
      await screen.findByRole('button', { name: 'Unbind verifier from events.created' }),
    ).toBeInTheDocument();
    expect(screen.getByText(BIND_OUTSIDE)).toBeInTheDocument();
  });
});
