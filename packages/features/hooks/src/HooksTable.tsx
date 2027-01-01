/**
 * The registered hooks' table: one {@link HookRow} per hook, each naming its target as every
 * list does — a session target read against the caller's sessions on the rows the caller
 * owns, with the list's line when that read fails — and its topic's server-derived door.
 */
import type { HookList, HookParams, TriggerAuth } from '@tai42/api-client';
import {
  ownSessionRowsQuery,
  SessionTargetsFailure,
  TableFrame,
  TH,
  useApi,
  useSessionTargets,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { HookRow } from './HookRow';

/** A topic's server-derived door; `undefined` when the list omits it. */
function topicDoor(doors: HookList['trigger_auth'], topic: string): TriggerAuth | undefined {
  return Object.hasOwn(doors, topic) ? doors[topic] : undefined;
}

export interface HooksTableProps {
  readonly hooks: HookList;
  /** The hook a deep link points at, if any. */
  readonly highlight: string | undefined;
  /** Whether the caller owns a hook: its session target is read against their sessions. */
  readonly owned: (hook: HookParams) => boolean;
  readonly onEdit: (hook: HookParams) => void;
  readonly onShare: (hook: HookParams) => void;
  readonly onDelete: (name: string) => void;
}

export function HooksTable({
  hooks,
  highlight,
  owned,
  onEdit,
  onShare,
  onDelete,
}: HooksTableProps): ReactNode {
  const api = useApi();
  const sessions = useQuery(ownSessionRowsQuery(api, hooks.items, owned));
  const sessionTargets = useSessionTargets(owned, sessions);
  return (
    <>
      <SessionTargetsFailure failure={sessionTargets.failure} />
      <TableFrame
        label="Hooks"
        columns={[
          'Name',
          'Topic',
          'Target',
          'Runs as',
          'Trigger auth',
          'Gates',
          'Visibility',
          <TH key="actions" aria-label="Actions" />,
        ]}
      >
        {hooks.items.map((hook) => (
          <HookRow
            key={hook.name}
            hook={hook}
            session={sessionTargets.targetOf(hook)}
            door={topicDoor(hooks.trigger_auth, hook.topic)}
            onEdit={onEdit}
            onShare={onShare}
            onDelete={onDelete}
            highlighted={hook.name === highlight}
          />
        ))}
      </TableFrame>
    </>
  );
}
