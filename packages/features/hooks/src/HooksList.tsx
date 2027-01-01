/**
 * The registered-hooks list. Reads `api.listHooks` through TanStack Query, keyed on
 * the active `topic` filter so the query refetches whenever the filter changes
 * (empty = list all). Each row of its table ({@link HooksTable}) has an Edit door
 * ({@link EditHookDialog}) and a Delete door ({@link DeleteHookDialog}). The
 * per-topic verifier bindings render below as {@link TopicVerifiers}. A deep link's
 * `highlight` marks that hook's row, or says above the table that no hook has the name.
 *
 * Server state is surfaced loudly: loading → `Skeleton`, empty → `EmptyState` (under a topic
 * filter it says that nothing matches, since other topics may have hooks), and any failed
 * request → an always-visible `ErrorState` — never a silent empty render.
 */
import { apiRoutes, type HookList, type HookParams } from '@tai42/api-client';
import {
  Card,
  EmptyState,
  type HeldDialog,
  heldDialog,
  ownsRecord,
  useApi,
  useCanWrite,
  useCapabilities,
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { DeleteHookDialog } from './DeleteHookDialog';
import { EditHookDialog } from './EditHookDialog';
import { HooksShareDialog } from './HooksShareDialog';
import { HooksTable } from './HooksTable';
import { hooksListKey } from './keys';
import { ListRead } from './ListRead';
import { TopicVerifiers } from './TopicVerifiers';

/** The dialog the list holds open. */
type HookDialog =
  | { readonly kind: 'edit'; readonly hook: HookParams }
  | { readonly kind: 'share'; readonly hook: HookParams }
  | { readonly kind: 'delete'; readonly name: string };

/** The dialog the list holds open. */
function OpenHookDialog({
  held: { dialog, onFailed, onClose },
}: {
  readonly held: HeldDialog<HookDialog>;
}): ReactNode {
  switch (dialog.kind) {
    case 'edit':
      return <EditHookDialog hook={dialog.hook} onFailed={onFailed} onClose={onClose} />;
    case 'share':
      return (
        <HooksShareDialog
          kind="hook"
          name={dialog.hook.name}
          sharedWith={dialog.hook.shared_with}
          onFailed={onFailed}
          onClose={onClose}
        />
      );
    case 'delete':
      return <DeleteHookDialog name={dialog.name} onFailed={onFailed} onClose={onClose} />;
  }
}

const REGISTER_INVITE =
  'Register a hook below to reach a tool, an agent or a session when a topic is published.';

export function HooksList({
  topic,
  highlight,
  lineEnds,
}: {
  readonly topic: string;
  /** The hook a deep link points at, if any. */
  readonly highlight?: string;
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();

  const dialogs = useOpenDialog<HookDialog>();
  const held = heldDialog(dialogs, lineEnds.failed);
  const open = (next: HookDialog): void => {
    lineEnds.opened();
    dialogs.open(next);
  };
  const { state } = useCapabilities();
  const canRegister = useCanWrite(apiRoutes.post_api_hooks.path);
  const owned = (hook: HookParams): boolean => ownsRecord(state, hook.owner);

  const trimmedTopic = topic.trim();
  const query = useQuery({
    queryKey: hooksListKey(trimmedTopic),
    queryFn: ({ signal }) => api.listHooks(trimmedTopic === '' ? undefined : trimmedTopic, signal),
  });
  useRegisterRefreshableRead(query);

  const rows = (hooks: HookList): ReactNode => {
    if (hooks.items.length === 0) {
      return trimmedTopic === '' ? (
        <EmptyState
          title="No hooks registered"
          description={canRegister ? REGISTER_INVITE : undefined}
        />
      ) : (
        <EmptyState title="No hooks match this topic" />
      );
    }
    return (
      <HooksTable
        hooks={hooks}
        highlight={highlight}
        owned={owned}
        onEdit={(edited) => {
          open({ kind: 'edit', hook: edited });
        }}
        onShare={(shared) => {
          open({ kind: 'share', hook: shared });
        }}
        onDelete={(name) => {
          open({ kind: 'delete', name });
        }}
      />
    );
  };

  // Only the unfiltered list can say a name is absent; a topic filter may hide it.
  const highlightMissing =
    highlight !== undefined &&
    trimmedTopic === '' &&
    query.data !== undefined &&
    !query.data.items.some((hook) => hook.name === highlight);

  return (
    <Card>
      <h2 style={{ margin: '0 0 var(--tai-space-4)', fontSize: 'var(--tai-text-lg)' }}>
        Registered hooks
      </h2>
      {highlightMissing ? (
        <p role="status" style={{ margin: '0 0 var(--tai-space-3)' }}>
          {`No hook named '${highlight}'.`}
        </p>
      ) : null}
      <ListRead query={query}>{rows}</ListRead>
      <TopicVerifiers verifiers={query.data?.topic_verifiers ?? {}} lineEnds={lineEnds} />
      {held === null ? null : <OpenHookDialog key={held.key} held={held} />}
    </Card>
  );
}
