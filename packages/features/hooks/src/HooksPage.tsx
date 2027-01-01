/**
 * Hooks page: the surface for lifecycle hooks registered on the skeleton. A
 * topic filter drives the list query (its value is part of the query key, so
 * typing a topic refetches); below it the registered-hooks table and a register
 * form. A deep link's `hook` clears the topic filter and marks that hook's row.
 *
 * All server state flows through TanStack Query with loud loading / empty /
 * error surfaces owned by {@link HooksList} and {@link RegisterHookCard}.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Card,
  coversAnyRoute,
  FailedRefreshBoundary,
  Field,
  isFullProjection,
  PageHeader,
  type PageProps,
  Stack,
  TextInput,
  useCapabilities,
  useWriteLine,
  WriteFailure,
} from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { HooksList } from './HooksList';
import { RegisterHookCard } from './RegisterHookCard';
import { TopicVerifierCard } from './TopicVerifierCard';
import { TriggerLinksList } from './TriggerLinksList';

/** The trigger-links CRUD read/write surface, matched by prefix for section
 * VISIBILITY: a full (admin / gate-off) projection or a hooks-granted (read or
 * write) non-admin whose projection reaches these routes sees the section; an
 * ungranted caller does not. Fails closed until the projection is ready. */
const TRIGGER_LINKS_ROUTE = apiRoutes.get_api_hooks_trigger_links.path;

export function HooksPage({ search }: PageProps<'hooks'>): ReactNode {
  const [topic, setTopic] = useState('');
  // A linked hook is looked up in the unfiltered list, so a filter never hides it.
  const linkedHook = search.hook;
  const [shownLink, setShownLink] = useState(linkedHook);
  if (linkedHook !== shownLink) {
    setShownLink(linkedHook);
    if (linkedHook !== undefined) setTopic('');
  }
  const { state } = useCapabilities();
  // A write the server refused once its dialog is gone stands under the header.
  const { ends: lineEnds, line: refusalLine } = useWriteLine(null);

  const triggerLinksVisible =
    state.status === 'ready' &&
    (isFullProjection(state.projection) || coversAnyRoute(state.projection, [TRIGGER_LINKS_ROUTE]));

  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Doors" title="Hooks" />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <FailedRefreshBoundary noun="hooks">
        <Card>
          <Field
            label="Filter by topic"
            description="Show only hooks on this topic. Blank lists every hook."
          >
            <TextInput
              value={topic}
              placeholder="e.g. events.created"
              onChange={(event) => {
                setTopic(event.target.value);
              }}
            />
          </Field>
        </Card>

        <HooksList topic={topic} highlight={linkedHook} lineEnds={lineEnds} />
        {triggerLinksVisible ? <TriggerLinksList lineEnds={lineEnds} /> : null}
        <TopicVerifierCard />
        <RegisterHookCard />
      </FailedRefreshBoundary>
    </Stack>
  );
}
