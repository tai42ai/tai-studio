/**
 * The shell's feature routes: one typed data route per feature page, plus the
 * plugin-page catch-all. Each hangs off the pathless authed layout. Feature packages
 * export the page component + its typed search contract; the shell owns the routing.
 * The routes are built in per-domain groups so each builder stays small; the tree is
 * flat (path-matched, order-independent), so grouping is a code-shape choice only.
 */
import { schemas } from '@tai42/api-client';
import { AgentsPage, appsTab } from '@tai42/feature-agents';
import { ConnectionsPage } from '@tai42/feature-connectors';
import { ConversationsPage } from '@tai42/feature-conversations';
import { DoorsPage } from '@tai42/feature-doors';
import { HooksPage } from '@tai42/feature-hooks';
import { InteractionsPage } from '@tai42/feature-interactions';
import { ManifestPage, ServedEndpointsPage } from '@tai42/feature-manifest';
import { MarketplacePage } from '@tai42/feature-marketplace';
import { MediaFormatsPage } from '@tai42/feature-media-formats';
import { MembersPage } from '@tai42/feature-members';
import { MyThingsPage } from '@tai42/feature-my-things';
import { NotificationsPage } from '@tai42/feature-notifications';
import { ObservabilityPage } from '@tai42/feature-observability';
import { PresetsPage } from '@tai42/feature-presets';
import {
  DeletePublicationDialog,
  NewPublicationDialog,
  PublicationPage,
  PublishingPage,
} from '@tai42/feature-publishing';
import { SchedulingPage } from '@tai42/feature-scheduling';
import { sessionsTab } from '@tai42/feature-sessions';
import { SettingsPage } from '@tai42/feature-settings';
import { StatesPage } from '@tai42/feature-states';
import { StoragePage } from '@tai42/feature-storage';
import { SystemPage } from '@tai42/feature-system';
import { ToolsPage } from '@tai42/feature-tools';
import { VariablesPage } from '@tai42/feature-variables';
import { type RouteSearch, sessionSearch } from '@tai42/studio-sdk';
import { createRoute, redirect, useParams, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import type { PluginLoader } from './plugin-loader';
import { PluginPage } from './plugin-page';
import {
  parseAgentsSearch,
  parseConnectorsSearch,
  parseEnum,
  parseMarketplaceSearch,
  parseNumber,
  parseObservabilitySearch,
  parsePublishingSearch,
  parseTags,
} from './route-search';
import type { AuthedLayoutRoute } from './shell-routes';

/** The Agents page's Apps tab, over the publishing feature's dialogs and page. */
const APPS_TAB = appsTab({ NewPublicationDialog, DeletePublicationDialog, PublicationPage });

/**
 * The authoring surfaces: tools, agents, presets, media formats, variables, states;
 * and what the caller owns.
 */
function buildWorkbenchRoutes(authedLayout: AuthedLayoutRoute) {
  const toolsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/tools',
    validateSearch: (search: Record<string, unknown>): RouteSearch<'tools'> => ({
      tool: typeof search.tool === 'string' ? search.tool : undefined,
      tags: parseTags(search.tags),
      q: typeof search.q === 'string' ? search.q : undefined,
    }),
    component: function ToolsRoute(): ReactNode {
      return <ToolsPage search={useSearch({ from: '/authed/tools' })} />;
    },
  });

  const agentsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/agents',
    validateSearch: parseAgentsSearch,
    component: function AgentsRoute(): ReactNode {
      return (
        <AgentsPage
          search={useSearch({ from: '/authed/agents' })}
          sessions={sessionsTab}
          apps={APPS_TAB}
        />
      );
    },
  });

  // A session's own address, which a channel's link carries: that session's page on
  // the Agents screen's Sessions tab.
  const sessionAddressRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/sessions/$session',
    beforeLoad: ({ params }) => {
      // TanStack's redirect() is a control-flow signal designed to be thrown.
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw redirect({ to: '/agents', search: sessionSearch(params.session), replace: true });
    },
  });

  const presetsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/presets',
    validateSearch: (search: Record<string, unknown>): RouteSearch<'presets'> => ({
      preset: typeof search.preset === 'string' ? search.preset : undefined,
      version: parseNumber(search.version),
      tags: parseTags(search.tags),
      q: typeof search.q === 'string' ? search.q : undefined,
    }),
    component: function PresetsRoute(): ReactNode {
      return <PresetsPage search={useSearch({ from: '/authed/presets' })} />;
    },
  });

  const mediaFormatsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/media-formats',
    component: (): ReactNode => <MediaFormatsPage search={{}} />,
  });

  const variablesRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/variables',
    component: (): ReactNode => <VariablesPage search={{}} />,
  });

  const statesRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/states',
    validateSearch: (search: Record<string, unknown>): RouteSearch<'states'> => ({
      state: typeof search.state === 'string' ? search.state : undefined,
      tab: parseEnum(search.tab, [
        'declaration',
        'templates',
        'records',
        'consumers',
        'history',
      ] as const),
      subject: typeof search.subject === 'string' ? search.subject : undefined,
      target: typeof search.target === 'string' ? search.target : undefined,
      template: typeof search.template === 'string' ? search.template : undefined,
    }),
    component: function StatesRoute(): ReactNode {
      return <StatesPage search={useSearch({ from: '/authed/states' })} />;
    },
  });

  const myThingsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/my-things',
    component: (): ReactNode => <MyThingsPage search={{}} />,
  });

  return [
    toolsRoute,
    agentsRoute,
    sessionAddressRoute,
    presetsRoute,
    mediaFormatsRoute,
    variablesRoute,
    statesRoute,
    myThingsRoute,
  ];
}

/** The activity surfaces: interactions, notifications, conversations, observability. */
function buildActivityRoutes(authedLayout: AuthedLayoutRoute) {
  const interactionsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/interactions',
    component: (): ReactNode => <InteractionsPage search={{}} />,
  });

  const notificationsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/notifications',
    component: (): ReactNode => <NotificationsPage search={{}} />,
  });

  const conversationsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/conversations',
    validateSearch: (search: Record<string, unknown>): RouteSearch<'conversations'> => ({
      route: typeof search.route === 'string' ? search.route : undefined,
      thread: typeof search.thread === 'string' ? search.thread : undefined,
      // Derived from the delivery-status SCHEMA (the single typed source), so a new
      // backend status widens this shared URL parameter automatically — never a stale
      // hand-copied literal list that would silently drop it.
      status: parseEnum(search.status, schemas.conversationDeliveryStatus.options),
      address: typeof search.address === 'string' ? search.address : undefined,
      q: typeof search.q === 'string' ? search.q : undefined,
      config: typeof search.config === 'string' ? search.config : undefined,
    }),
    component: function ConversationsRoute(): ReactNode {
      return <ConversationsPage search={useSearch({ from: '/authed/conversations' })} />;
    },
  });

  const observabilityRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/observability',
    validateSearch: parseObservabilitySearch,
    component: function ObservabilityRoute(): ReactNode {
      return <ObservabilityPage search={useSearch({ from: '/authed/observability' })} />;
    },
  });

  return [interactionsRoute, notificationsRoute, conversationsRoute, observabilityRoute];
}

/** The integration surfaces: connectors, doors, publishing, served endpoints, hooks, storage, manifest. */
function buildIntegrationRoutes(authedLayout: AuthedLayoutRoute) {
  const connectorsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/connectors',
    validateSearch: parseConnectorsSearch,
    component: function ConnectorsRoute(): ReactNode {
      return <ConnectionsPage search={useSearch({ from: '/authed/connectors' })} />;
    },
  });
  // A connector's own address, which a session's connect ask links to with `connect` and the
  // ask: that connector on the Connectors screen.
  const connectorAddressRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/connectors/$connectorId',
    validateSearch: parseConnectorsSearch,
    beforeLoad: ({ params, search }) => {
      // TanStack's redirect() is a control-flow signal designed to be thrown.
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw redirect({
        to: '/connectors',
        search: { ...search, connector: params.connectorId },
        replace: true,
      });
    },
  });

  const doorsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/doors',
    component: (): ReactNode => <DoorsPage search={{}} />,
  });

  const publishingRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/publishing',
    validateSearch: parsePublishingSearch,
    component: function PublishingRoute(): ReactNode {
      return <PublishingPage search={useSearch({ from: '/authed/publishing' })} />;
    },
  });

  const servedEndpointsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/served-endpoints',
    component: (): ReactNode => <ServedEndpointsPage search={{}} />,
  });

  const hooksRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/hooks',
    validateSearch: (search: Record<string, unknown>): RouteSearch<'hooks'> => ({
      hook: typeof search.hook === 'string' ? search.hook : undefined,
    }),
    component: function HooksRoute(): ReactNode {
      return <HooksPage search={useSearch({ from: '/authed/hooks' })} />;
    },
  });

  const storageRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/storage',
    validateSearch: (search: Record<string, unknown>): RouteSearch<'storage'> => ({
      q: typeof search.q === 'string' ? search.q : undefined,
      id: typeof search.id === 'string' ? search.id : undefined,
    }),
    component: function StorageRoute(): ReactNode {
      return <StoragePage search={useSearch({ from: '/authed/storage' })} />;
    },
  });

  const manifestRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/manifest',
    component: (): ReactNode => <ManifestPage search={{}} />,
  });

  return [
    connectorsRoute,
    connectorAddressRoute,
    doorsRoute,
    publishingRoute,
    servedEndpointsRoute,
    hooksRoute,
    storageRoute,
    manifestRoute,
  ];
}

/** The administration surfaces + the runtime plugin-page catch-all. */
function buildAdminRoutes(authedLayout: AuthedLayoutRoute, plugins: PluginLoader) {
  const membersRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/members',
    component: (): ReactNode => <MembersPage search={{}} />,
  });

  const settingsRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/settings',
    component: (): ReactNode => <SettingsPage search={{}} />,
  });

  const systemRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/system',
    component: (): ReactNode => <SystemPage search={{}} />,
  });

  const schedulingRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/scheduling',
    validateSearch: (search: Record<string, unknown>): RouteSearch<'scheduling'> => ({
      schedule: typeof search.schedule === 'string' ? search.schedule : undefined,
    }),
    component: function SchedulingRoute(): ReactNode {
      return <SchedulingPage search={useSearch({ from: '/authed/scheduling' })} />;
    },
  });

  const marketplaceRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/marketplace',
    validateSearch: parseMarketplaceSearch,
    component: function MarketplaceRoute(): ReactNode {
      return <MarketplacePage search={useSearch({ from: '/authed/marketplace' })} />;
    },
  });

  const pluginRoute = createRoute({
    getParentRoute: () => authedLayout,
    path: '/plugins/$pluginId/$',
    // The load pass's second door, beside the eager post-login effect: it starts a pass
    // where none stands, so a deep link under a projection the eager door skips still gets
    // its answer. The page draws by the pass's status and waits on no loader; core routes
    // never start a pass.
    loader: () => {
      void plugins.ensureLoaded();
    },
    component: function PluginRoute(): ReactNode {
      const { pluginId, _splat } = useParams({ from: '/authed/plugins/$pluginId/$' });
      return <PluginPage loader={plugins} pluginId={pluginId} path={_splat ?? ''} />;
    },
  });

  return [membersRoute, settingsRoute, systemRoute, schedulingRoute, marketplaceRoute, pluginRoute];
}

export function buildFeatureRoutes(authedLayout: AuthedLayoutRoute, plugins: PluginLoader) {
  return [
    ...buildWorkbenchRoutes(authedLayout),
    ...buildActivityRoutes(authedLayout),
    ...buildIntegrationRoutes(authedLayout),
    ...buildAdminRoutes(authedLayout, plugins),
  ];
}
