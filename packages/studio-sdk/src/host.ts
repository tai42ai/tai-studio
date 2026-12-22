/**
 * @tai42/studio-sdk/host — the HOST-ONLY registry API. `loadPlugin` (the one entry
 * through which a plugin's `register` contributes) and `getContributions` (what the
 * shell reads) live here, apart from the plugin surface, so the served plugin asset
 * carries no way to forge, wipe, or enumerate the registry. Only the host bundle
 * imports this. See README.md, Entry points and the trust boundary.
 */
export { awaitUnlessAborted } from './await-unless-aborted';
export type { PluginSearch } from './navigation/types';
export { contributionCovered } from './plugin/coverage';
export type {
  LoadedPlugin,
  PluginContributionsSnapshot,
  PluginLoaderState,
} from './plugin/host-state';
export {
  getPluginHostState,
  setPluginHostState,
  subscribePluginHost,
  usePluginContributions,
} from './plugin/host-state';
export type { PluginLoadInputs } from './plugin/registry';
export { getContributions, loadPlugin } from './plugin/registry';
export type {
  ChannelConversationRoute,
  HolderLinkContribution,
  HolderLinkTarget,
  NavEntryContribution,
  NavEntrySection,
  PageContribution,
  PluginContext,
  PluginContributions,
  PluginEntry,
  PluginPageParamsSchema,
  PluginPageProps,
  RegisteredHolderLink,
  RegisteredNavEntry,
  RegisteredPage,
  RegisteredRoutePanel,
  RegisteredSettingsTab,
  RequiredCapabilities,
  RoutePanelContribution,
  RoutePanelProps,
  SettingsTabContribution,
  SettingsTabProps,
  ToolPanelContribution,
  ToolPanelProps,
} from './plugin/types';
