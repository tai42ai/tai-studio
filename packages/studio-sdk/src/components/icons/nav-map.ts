/**
 * The canonical route-token → icon mapping. Exhaustive over {@link RouteToken}
 * (bar `login`, which is not a listed destination), so adding a route fails the
 * build here until it has a mark.
 */
import type { RouteToken } from '../../navigation/types';
import type { IconComponent } from './icon-frame';
import {
  AgentsIcon,
  ConnectorsIcon,
  ConversationsIcon,
  DashboardIcon,
  DatabaseIcon,
  DoorsIcon,
  HooksIcon,
  InteractionsIcon,
  ManifestIcon,
  MarketplaceIcon,
  MembersIcon,
  MyThingsIcon,
  NotificationsIcon,
  PresetsIcon,
  SchedulingIcon,
  ServedEndpointsIcon,
  SessionsIcon,
  SettingsIcon,
  StorageIcon,
  SystemIcon,
  ToolsIcon,
  VariablesIcon,
} from './nav-marks';

/**
 * The canonical mark for every navigable route token. `login` is excluded: it is
 * not a destination the navigation surfaces list. Keyed by the token type, so
 * adding a route to {@link RouteToken} fails the build here until it gets a mark.
 */
export const NAV_ICONS: Readonly<Record<Exclude<RouteToken, 'login'>, IconComponent>> = {
  observability: DashboardIcon,
  tools: ToolsIcon,
  agents: AgentsIcon,
  sessions: SessionsIcon,
  presets: PresetsIcon,
  variables: VariablesIcon,
  myThings: MyThingsIcon,
  states: DatabaseIcon,
  connectors: ConnectorsIcon,
  doors: DoorsIcon,
  servedEndpoints: ServedEndpointsIcon,
  hooks: HooksIcon,
  storage: StorageIcon,
  scheduling: SchedulingIcon,
  interactions: InteractionsIcon,
  notifications: NotificationsIcon,
  conversations: ConversationsIcon,
  marketplace: MarketplaceIcon,
  manifest: ManifestIcon,
  members: MembersIcon,
  settings: SettingsIcon,
  system: SystemIcon,
};
