/**
 * The single place shell route TOKENS bind to real paths. Features and the
 * shell navigate by opaque {@link RouteToken}; only this map knows the path a
 * token resolves to, so a route rename is a one-line change here and a compile
 * break at any call site that used a now-removed token.
 */
import {
  type NavEntrySection,
  type PageToken,
  ROUTE_LABELS,
  type RouteToken,
} from '@tai42/studio-sdk';

/**
 * Token → path. Every {@link RouteToken} in the SDK contract has an entry.
 */
export const PATH: Record<RouteToken, string> = {
  login: '/login',
  authorize: '/authorize',
  tools: '/tools',
  agents: '/agents',
  presets: '/presets',
  'media-formats': '/media-formats',
  variables: '/variables',
  myThings: '/my-things',
  states: '/states',
  interactions: '/interactions',
  notifications: '/notifications',
  conversations: '/conversations',
  connectors: '/connectors',
  doors: '/doors',
  publishing: '/publishing',
  servedEndpoints: '/served-endpoints',
  hooks: '/hooks',
  storage: '/storage',
  manifest: '/manifest',
  members: '/members',
  settings: '/settings',
  system: '/system',
  scheduling: '/scheduling',
  observability: '/observability',
  marketplace: '/marketplace',
};

/**
 * The standalone lead nav row, shown above the labeled sections with no section
 * header of its own. Its {@link ROUTE_LABELS} label is already "Dashboard".
 */
export const DASHBOARD_TOKEN = 'observability' as const satisfies RouteToken;

/**
 * The primary nav's grouped structure and its ORDER: the pages each section lists, in
 * the sequence they render in. The Doors group lists the Doors page here; the pages after
 * it come from the door registry at load: every page a door names that
 * no section lists, so every page appears in the nav once.
 */
export const NAV_SECTIONS = [
  {
    label: 'Capabilities',
    tokens: ['tools', 'agents', 'presets', 'media-formats', 'variables', 'myThings'],
  },
  { label: 'Connections', tokens: ['connectors'] },
  { label: 'Doors', tokens: ['doors'] },
  { label: 'Activity', tokens: ['interactions', 'notifications', 'states'] },
  {
    label: 'Administration',
    tokens: ['members', 'settings', 'storage', 'marketplace', 'manifest', 'system'],
  },
] as const satisfies readonly {
  readonly label: NavEntrySection;
  readonly tokens: readonly RouteToken[];
}[];

/** The section the door registry adds its pages to. */
export const DOORS_SECTION_LABEL = 'Doors' satisfies NavEntrySection;

/** The Doors page: a session reaches it exactly when it reaches the door registry. */
export const DOORS_TOKEN = 'doors' as const satisfies RouteToken;

/** A page the shell mounts inside its signed-in layout. */
export type FeatureToken = PageToken;

/** The pages the nav lists without the door registry, in nav order: Dashboard, then each section's. */
const LISTED_IN_ORDER: readonly FeatureToken[] = [
  DASHBOARD_TOKEN,
  ...NAV_SECTIONS.flatMap((section) => section.tokens),
];

/** The pages the nav lists without the door registry. */
export const LISTED_TOKENS: ReadonlySet<string> = new Set<string>(LISTED_IN_ORDER);

/**
 * The feature routes the shell mounts, each backed by its `@tai42/feature-*` page: the
 * listed pages in nav order (Dashboard first), then the pages only the door registry
 * places.
 */
export const FEATURE_TOKENS: readonly FeatureToken[] = [
  ...LISTED_IN_ORDER,
  ...(Object.keys(ROUTE_LABELS) as FeatureToken[]).filter((token) => !LISTED_TOKENS.has(token)),
];
