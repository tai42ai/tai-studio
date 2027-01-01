/**
 * The Agents page: the tabs "Agents", "Sessions" and "Apps" under one header, each shown where the
 * caller's access covers its list, and the page of one item in place of them all while the address
 * names one. The shell hands in the two tabs whose content other features own. The page holds one
 * line for a write the server refused once its dialog or its form is gone, said under the header
 * of the view the person is on when it ends.
 */
import {
  type HandedTab,
  PageHeader,
  type PageProps,
  Stack,
  Tabs,
  useAppNavigate,
  useCapabilities,
  useWriteLine,
  WriteFailure,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { agentsTab } from './agents-tab';
import { type AgentsTabId, openItem, tabOnScreen, tabSearch } from './page-tabs';
import { useTitleFocus } from './title-focus';

export interface AgentsPageProps extends PageProps<'agents'> {
  readonly sessions: HandedTab;
  readonly apps: HandedTab;
}

/** The agents page. Shell-mounted. */
export function AgentsPage({ search: address, sessions, apps }: AgentsPageProps): ReactNode {
  const navigate = useAppNavigate();
  const { state: access } = useCapabilities();
  const { tabs, tab, search } = tabOnScreen(access, address);
  const item = openItem(tab, search);
  const view = item === undefined ? tab : `${tab}/${item}`;
  const titleRef = useTitleFocus(view);
  const { ends, line: refusalLine } = useWriteLine(view);
  const handed: Record<AgentsTabId, HandedTab> = { agents: agentsTab, sessions, apps };
  const { Description, Actions, Page } = handed[tab];

  if (item !== undefined) {
    return <Page search={search} ends={ends} titleRef={titleRef} refusalLine={refusalLine} />;
  }
  return (
    <Stack gap={6}>
      <PageHeader
        eyebrow="Capabilities"
        title="Agents"
        titleRef={titleRef}
        description={<Description />}
        actions={<Actions search={search} ends={ends} />}
      />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <Tabs
        value={tab}
        onValueChange={(next) => {
          navigate('agents', tabSearch(next as AgentsTabId));
        }}
        items={tabs.map(({ id, label }) => {
          const { Content } = handed[id];
          return { value: id, label, content: <Content search={search} ends={ends} /> };
        })}
      />
    </Stack>
  );
}
