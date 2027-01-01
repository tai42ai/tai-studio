/**
 * The label the Studio gives each page token, the one name the nav and every link to a
 * page read. Keyed by the token type, so adding a page to {@link PageToken} fails the
 * build here until it gets a label.
 */
import type { RouteToken } from './types';

/** A token of a page inside the shell: every route token but the public `login` and `authorize`. */
export type PageToken = Exclude<RouteToken, 'login' | 'authorize'>;

export const ROUTE_LABELS: Readonly<Record<PageToken, string>> = {
  observability: 'Dashboard',
  tools: 'Tools',
  agents: 'Agents',
  presets: 'Presets',
  'media-formats': 'Media formats',
  variables: 'Variables',
  myThings: 'My things',
  states: 'States',
  interactions: 'Interactions',
  notifications: 'Notifications',
  conversations: 'Conversations',
  connectors: 'Connectors',
  doors: 'Doors',
  publishing: 'Publishing',
  servedEndpoints: 'Served endpoints',
  hooks: 'Hooks',
  storage: 'Storage',
  manifest: 'Manifest',
  members: 'Members',
  settings: 'Settings',
  system: 'System',
  scheduling: 'Scheduling',
  marketplace: 'Marketplace',
};

/** Whether `token` names a page this Studio holds. */
export function isPageToken(token: string): token is PageToken {
  return Object.hasOwn(ROUTE_LABELS, token);
}

/** What the Studio shows for a page token it holds no page for: the token itself, marked. */
export function noPageLabel(token: string): string {
  return `${token} (no page)`;
}
