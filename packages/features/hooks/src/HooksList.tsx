/**
 * The registered-hooks list. Reads `api.listHooks` through TanStack Query, keyed on
 * the active `topic` filter so the query refetches whenever the filter changes
 * (empty = list all). Each row of its table ({@link HooksTable}) has an Edit door
 * ({@link EditHookDialog}) and a Delete door ({@link DeleteHookDialog}). The
 * per-topic verifier bindings render below as {@link TopicVerifiers}. A deep link's
 * `highlight` marks that hook's row, or says above the table that no hook has the name.
 *
 * Server state is surfaced loudly: loading → `Skeleton`, empty → `EmptyState`, and
 * any failed request → an always-visible `ErrorState` — never a silent empty render.
 */
import type { HookParams } from '@tai42/api-client';
import {
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  ownsRecord,
  type ShareRefusal,
  shareRefusalLine,
  Skeleton,
  useApi,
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
import { TopicVerifiers } from './TopicVerifiers';

/** The dialog the list holds open. */
type HookDialog =
  | { readonly kind: 'edit'; readonly hook: HookParams }
  | { readonly kind: 'share'; readonly hook: HookParams }
  | { readonly kind: 'delete'; readonly name: string };

/** The dialog the list holds open, and where a refusal of its write lands: in the dialog
 *  while it is open, on the page's line once it is gone. */
function OpenHookDialog({
  dialogs,
  lineEnds,
}: {
  readonly dialogs: ReturnType<typeof useOpenDialog<HookDialog>>;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const { dialog, key } = dialogs;
  if (dialog === null) return null;
  const close = (): void => {
    dialogs.close(dialog);
  };
  const failedAfterClose = (scope: string, about: string) =>
    dialogs.failureOfDialogAct(dialog, (error: unknown) => {
      lineEnds.failed({ error, scope, about });
    });
  switch (dialog.kind) {
    case 'edit':
      return (
        <EditHookDialog
          key={key}
          hook={dialog.hook}
          onFailed={failedAfterClose('save hook', `save hook ${dialog.hook.name}`)}
          onClose={close}
        />
      );
    case 'share':
      return (
        <HooksShareDialog
          key={key}
          kind="hook"
          name={dialog.hook.name}
          sharedWith={dialog.hook.shared_with}
          onFailed={dialogs.failureOfDialogAct(dialog, (refusal: ShareRefusal) => {
            lineEnds.failed(shareRefusalLine(refusal, `hook ${dialog.hook.name}`));
          })}
          onClose={close}
        />
      );
    case 'delete':
      return (
        <DeleteHookDialog
          key={key}
          name={dialog.name}
          onFailed={failedAfterClose('delete hook', `delete hook ${dialog.name}`)}
          onClose={close}
        />
      );
  }
}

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
  const open = (next: HookDialog): void => {
    lineEnds.opened();
    dialogs.open(next);
  };
  const { state } = useCapabilities();
  const owned = (hook: HookParams): boolean => ownsRecord(state, hook.owner);

  const trimmedTopic = topic.trim();
  const query = useQuery({
    queryKey: hooksListKey(trimmedTopic),
    queryFn: ({ signal }) => api.listHooks(trimmedTopic === '' ? undefined : trimmedTopic, signal),
  });
  useRegisterRefreshableRead(query);

  let body: ReactNode;
  if (query.isPending) {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <Skeleton height={40} />
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  } else if (query.isLoadingError) {
    body = <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  } else if (query.data.items.length === 0) {
    body = (
      <EmptyState
        title="No hooks registered"
        description="Register a hook below to reach a tool, an agent or a session when a topic is published."
      />
    );
  } else {
    body = (
      <HooksTable
        hooks={query.data}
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
  }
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
      {body}
      <TopicVerifiers verifiers={query.data?.topic_verifiers ?? {}} lineEnds={lineEnds} />
      <OpenHookDialog dialogs={dialogs} lineEnds={lineEnds} />
    </Card>
  );
}
