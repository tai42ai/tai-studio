/**
 * The plugin route-panel slot on a route's drill-in. A channel plugin contributes a
 * panel for its channel's routes (`registerRoutePanel`); this host names no channel.
 *
 * `RouteThreads` hands only the route NAME, so the slot looks the route up in the shared
 * route catalogue (the route picker's query, same cache key) to learn its door and
 * channel. It renders nothing until that read resolves to a `channel`-door row whose
 * channel has a committed panel the caller's projection covers. The slot is empty until
 * the plugin pass is `ready`, and it re-renders off the host-state store once the pass
 * commits. A throwing panel is contained in the SDK's error card, named by the panel's
 * title. The card and the panel are keyed by the route: a crash, like what the panel
 * holds, belongs to that route alone.
 */
import { doorChannel, isChannelRoute } from '@tai42/api-client';
import {
  Card,
  ErrorBoundary,
  errorMessage,
  ErrorState,
  useApi,
  useCapabilities,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { contributionCovered, usePluginContributions } from '@tai42/studio-sdk/host';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { conversationRoutesQuery } from './routes-query';

export function RoutePanels({ route }: { readonly route: string }): ReactNode {
  const api = useApi();
  const { state } = useCapabilities();
  const { status, contributions } = usePluginContributions();
  const routes = useQuery(conversationRoutesQuery(api));
  useRegisterRefreshableRead(routes);

  // On the drill-in this slot is the reader that surfaces the route catalogue's failure: the
  // route picker is unmounted here, and the transcript, which shares the read, draws no React
  // action without it. The error walls the slot when nothing was read, and shows on the
  // screen's line over a catalogue already read.
  if (routes.isLoadingError) {
    return (
      <Card>
        <ErrorState message={errorMessage(routes.error)} onRetry={() => void routes.refetch()} />
      </Card>
    );
  }

  const row = routes.data?.items.find((item) => item.route_name === route);
  if (row === undefined || !isChannelRoute(row) || status !== 'ready' || state.status !== 'ready')
    return null;
  const panel = contributions.routePanels.get(doorChannel(row.door) ?? '');
  if (panel === undefined || !contributionCovered(state.projection, panel.requiredCapabilities)) {
    return null;
  }
  const Panel = panel.component;
  return (
    <section aria-label={panel.title}>
      <ErrorBoundary key={route} label={panel.title}>
        <Panel pluginId={panel.pluginId} route={row} />
      </ErrorBoundary>
    </section>
  );
}
