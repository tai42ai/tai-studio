/**
 * Tests for the host's route-panel slot on a route's drill-in: a neutral synthetic
 * panel registered for a synthetic channel renders for that channel's routes only, and
 * nothing renders for an api-door route, another channel, a plugin pass that is not
 * ready, or a capability the caller lacks. A throwing panel is contained in the SDK's
 * error card; the catalogue's own failure is surfaced. The panel is registered through
 * the host's real `loadPlugin`, as a plugin bundle registers it.
 */
import type { RoutePanelProps } from '@tai42/studio-sdk';
import { loadPlugin, type PluginLoaderState, setPluginHostState } from '@tai42/studio-sdk/host';
import { __resetContributions, __resetPluginHostState } from '@tai42/studio-sdk/testing';
import { refocusWindow } from '@tai42/test-support';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { conversationRoutesKey } from './keys';
import { RoutePanels } from './RoutePanels';
import {
  fullProjection,
  makeRoute,
  renderWithProviders,
  scopedProjection,
  type StubApiClient,
} from './test-utils';

function hostState(status: PluginLoaderState['status']): PluginLoaderState {
  return { status, loaded: [], plugins: [], errors: {}, registryError: null };
}

function SyntheticPanel({ pluginId, route }: RoutePanelProps): ReactNode {
  return (
    <p>
      synthetic panel of {pluginId} for {route.route_name} at {route.our_identity}
    </p>
  );
}

/** A panel holding what the person typed in it. */
function TypingPanel({ route }: RoutePanelProps): ReactNode {
  const [text, setText] = useState('');
  return (
    <label>
      Words of {route.route_name}
      <input
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
    </label>
  );
}

function ThrowingPanel(): ReactNode {
  throw new Error('panel blew up');
}

async function registerPanel(
  component: (props: RoutePanelProps) => ReactNode = SyntheticPanel,
  requiredCapabilities?: { routes: string[] },
): Promise<void> {
  await loadPlugin(
    'synthetic_plugin',
    (ctx) => {
      ctx.registerRoutePanel({
        channel: 'synthetic',
        title: 'Synthetic gate',
        component,
        ...(requiredCapabilities === undefined ? {} : { requiredCapabilities }),
      });
    },
    { mounts: {}, declaredRoutePanels: ['synthetic'] },
  );
}

const syntheticRoute = makeRoute({
  route_name: 'relay',
  door: 'channel:synthetic',
  our_identity: 'relay-ident',
});

function clientWith(routes: unknown[]): StubApiClient {
  return {
    listConversationRoutes: vi.fn().mockResolvedValue({ items: routes, total: routes.length }),
  };
}

afterEach(() => {
  __resetContributions();
  __resetPluginHostState();
});

describe('RoutePanels', () => {
  it('renders the panel contributed for the route channel, in a region named by its title', async () => {
    await registerPanel();
    setPluginHostState(hostState('ready'));
    renderWithProviders(<RoutePanels route="relay" />, {
      client: clientWith([syntheticRoute]),
      projection: fullProjection(),
    });
    const region = await screen.findByRole('region', { name: 'Synthetic gate' });
    expect(region).toHaveTextContent(
      'synthetic panel of synthetic_plugin for relay at relay-ident',
    );
  });

  const hidden: { name: string; route: ReturnType<typeof makeRoute> }[] = [
    {
      name: 'an api-door route',
      route: makeRoute({ route_name: 'relay', door: 'api:conversations-messages' }),
    },
    { name: 'another channel', route: makeRoute({ route_name: 'relay', door: 'channel:other' }) },
  ];
  for (const { name, route } of hidden) {
    it(`renders nothing for ${name}`, async () => {
      await registerPanel();
      setPluginHostState(hostState('ready'));
      const { queryClient } = renderWithProviders(<RoutePanels route="relay" />, {
        client: clientWith([route]),
        projection: fullProjection(),
      });
      await waitFor(() => {
        expect(queryClient.getQueryData(conversationRoutesKey)).toBeDefined();
      });
      expect(screen.queryByRole('region', { name: 'Synthetic gate' })).not.toBeInTheDocument();
    });
  }

  it('renders nothing while the plugin pass is not ready', async () => {
    await registerPanel();
    setPluginHostState(hostState('loading'));
    const { queryClient } = renderWithProviders(<RoutePanels route="relay" />, {
      client: clientWith([syntheticRoute]),
      projection: fullProjection(),
    });
    await waitFor(() => {
      expect(queryClient.getQueryData(conversationRoutesKey)).toBeDefined();
    });
    expect(screen.queryByRole('region', { name: 'Synthetic gate' })).not.toBeInTheDocument();
  });

  it('renders nothing for a caller whose projection misses the panel capability', async () => {
    await registerPanel(SyntheticPanel, { routes: ['/api/synthetic/gates'] });
    setPluginHostState(hostState('ready'));
    const { queryClient } = renderWithProviders(<RoutePanels route="relay" />, {
      client: clientWith([syntheticRoute]),
      projection: scopedProjection({ routes: [{ path: '/api/other', methods: ['GET'] }] }),
    });
    await waitFor(() => {
      expect(queryClient.getQueryData(conversationRoutesKey)).toBeDefined();
    });
    expect(screen.queryByRole('region', { name: 'Synthetic gate' })).not.toBeInTheDocument();
  });

  it('renders the panel for a scoped caller that reaches its capability', async () => {
    await registerPanel(SyntheticPanel, { routes: ['/api/synthetic/gates'] });
    setPluginHostState(hostState('ready'));
    renderWithProviders(<RoutePanels route="relay" />, {
      client: clientWith([syntheticRoute]),
      projection: scopedProjection({
        routes: [{ path: '/api/synthetic/gates/relay-ident', methods: ['GET'] }],
      }),
    });
    expect(await screen.findByRole('region', { name: 'Synthetic gate' })).toBeInTheDocument();
  });

  it('starts empty on another route of its channel, whatever was typed on the one before', async () => {
    setPluginHostState(hostState('ready'));
    await registerPanel(TypingPanel);
    const { rerender } = renderWithProviders(<RoutePanels route="relay" />, {
      client: clientWith([syntheticRoute, { ...syntheticRoute, route_name: 'alerts' }]),
      projection: fullProjection(),
    });
    fireEvent.change(await screen.findByLabelText('Words of relay'), {
      target: { value: 'for relay' },
    });
    rerender(<RoutePanels route="alerts" />);
    expect(await screen.findByLabelText('Words of alerts')).toHaveValue('');
  });

  it('contains a throwing panel in the error card named by its title', async () => {
    await registerPanel(ThrowingPanel);
    setPluginHostState(hostState('ready'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderWithProviders(<RoutePanels route="relay" />, {
      client: clientWith([syntheticRoute]),
      projection: fullProjection(),
    });
    expect(await screen.findByText('Synthetic gate: panel blew up')).toBeInTheDocument();
  });

  it.each([
    { on: 'its channel', door: 'channel:synthetic' },
    { on: "another plugin's channel", door: 'channel:second' },
  ])('leaves a panel that threw behind on another route of $on', async ({ door }) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setPluginHostState(hostState('ready'));
    await registerPanel((props) => {
      if (props.route.route_name === 'relay') throw new Error('panel blew up');
      return <SyntheticPanel {...props} />;
    });
    await loadPlugin(
      'second_plugin',
      (ctx) => {
        ctx.registerRoutePanel({
          channel: 'second',
          title: 'Second gate',
          component: SyntheticPanel,
        });
      },
      { mounts: {}, declaredRoutePanels: ['second'] },
    );
    const { rerender } = renderWithProviders(<RoutePanels route="relay" />, {
      client: clientWith([syntheticRoute, { ...syntheticRoute, route_name: 'alerts', door }]),
      projection: fullProjection(),
    });
    expect(await screen.findByText('Synthetic gate: panel blew up')).toBeInTheDocument();
    rerender(<RoutePanels route="alerts" />);
    expect(await screen.findByText(/for alerts at relay-ident/)).toBeInTheDocument();
    expect(screen.queryByText(/panel blew up/)).toBeNull();
  });

  it("keeps the panel over a failed re-read of the catalogue, said on the screen's line", async () => {
    await registerPanel();
    setPluginHostState(hostState('ready'));
    renderWithProviders(<RoutePanels route="relay" />, {
      client: {
        listConversationRoutes: vi
          .fn()
          .mockResolvedValueOnce({ items: [syntheticRoute], total: 1 })
          .mockRejectedValue(new Error('catalogue down')),
      },
      projection: fullProjection(),
    });
    const region = await screen.findByRole('region', { name: 'Synthetic gate' });
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh conversations: catalogue down'),
    ).toBeInTheDocument();
    expect(region).toBeInTheDocument();
  });

  it('surfaces the route catalogue failure as an error card with a retry', async () => {
    setPluginHostState(hostState('ready'));
    renderWithProviders(<RoutePanels route="relay" />, {
      client: { listConversationRoutes: vi.fn().mockRejectedValue(new Error('catalogue down')) },
      projection: fullProjection(),
    });
    expect(await screen.findByText('catalogue down')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });
});
