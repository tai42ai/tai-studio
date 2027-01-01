/**
 * The Agents page's tabs: which of them the caller's access covers, the one on screen, and what
 * of the address belongs to it.
 */
import { apiRoutes } from '@tai42/api-client';
import { type CapabilityState, coversWrite, type RouteSearch } from '@tai42/studio-sdk';

type AgentsSearch = RouteSearch<'agents'>;

export type AgentsTabId = NonNullable<AgentsSearch['tab']>;

interface PageTab {
  readonly id: AgentsTabId;
  readonly label: string;
  /** The list the tab reads. */
  readonly read: string;
}

const AGENTS_TAB: PageTab = { id: 'agents', label: 'Agents', read: apiRoutes.get_api_agents.path };

const PAGE_TABS: readonly PageTab[] = [
  AGENTS_TAB,
  { id: 'sessions', label: 'Sessions', read: apiRoutes.get_api_sessions.path },
  { id: 'apps', label: 'Apps', read: apiRoutes.get_api_publications.path },
];

/** The address of a tab with nothing chosen on it; the Agents tab is the one it need not name. */
export function tabSearch(tab: AgentsTabId): AgentsSearch {
  return tab === AGENTS_TAB.id ? {} : { tab };
}

export interface TabOnScreen {
  /** The tabs the caller sees; the Agents tab, whose read says the refusal, where none is covered. */
  readonly tabs: readonly PageTab[];
  readonly tab: AgentsTabId;
  /** The address's members where it names the tab on screen; another tab's are not its own. */
  readonly search: AgentsSearch;
}

export function tabOnScreen(access: CapabilityState, search: AgentsSearch): TabOnScreen {
  const covered = PAGE_TABS.filter(({ read }) => coversWrite(access, read, 'GET'));
  const [first = AGENTS_TAB] = covered;
  const tabs = covered.length === 0 ? [first] : covered;
  const named = search.tab ?? AGENTS_TAB.id;
  return tabs.some(({ id }) => id === named)
    ? { tabs, tab: named, search }
    : { tabs, tab: first.id, search: tabSearch(first.id) };
}

/**
 * The item whose page stands in place of the tabs, if the address names one; the empty name is an
 * agent not made yet.
 */
export function openItem(tab: AgentsTabId, search: AgentsSearch): string | undefined {
  switch (tab) {
    case 'agents':
      return search.agent ?? (search.create === true ? '' : undefined);
    case 'sessions':
      return search.session;
    case 'apps':
      return search.app;
  }
}
