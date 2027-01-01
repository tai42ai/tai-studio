/**
 * The canonical route-token → icon mapping. Exhaustive over {@link PageToken},
 * so adding a page fails the build here until it has a mark.
 */
import type { PageToken } from '../../navigation/route-labels';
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
  MediaFormatsIcon,
  MembersIcon,
  MyThingsIcon,
  NotificationsIcon,
  PresetsIcon,
  PublishingIcon,
  SchedulingIcon,
  ServedEndpointsIcon,
  SettingsIcon,
  StorageIcon,
  SystemIcon,
  ToolsIcon,
  VariablesIcon,
} from './nav-marks';

/**
 * The canonical mark for every page the navigation surfaces list. Keyed by the token
 * type, so adding a page to {@link PageToken} fails the build here until it gets a mark.
 */
export const NAV_ICONS: Readonly<Record<PageToken, IconComponent>> = {
  observability: DashboardIcon,
  tools: ToolsIcon,
  agents: AgentsIcon,
  presets: PresetsIcon,
  'media-formats': MediaFormatsIcon,
  variables: VariablesIcon,
  myThings: MyThingsIcon,
  states: DatabaseIcon,
  connectors: ConnectorsIcon,
  doors: DoorsIcon,
  publishing: PublishingIcon,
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
