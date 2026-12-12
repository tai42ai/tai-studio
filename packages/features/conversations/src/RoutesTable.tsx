/**
 * Level 1 of the monitor: the route picker and the route CRUD surface. Every
 * stored conversation route is a row — its name, the door it listens on (a channel
 * medium, or the authed API), the identity that medium reaches us at, and what a
 * turn on it runs. Selecting a row writes `?route=` and drills into that route's
 * threads.
 *
 * A "Create route" button opens the {@link RouteFormDialog}; each row carries an
 * Edit door (the same dialog, prefilled) and a Delete door behind the house
 * `ConfirmDialog` — route deletion is destructive and authority-changing
 * server-side (it drops the routing row and reclaims the thread indexes it owned).
 *
 * Every server-supplied value renders as escaped React text (a table cell); no
 * route field is ever interpreted as markup.
 */
import { apiRoutes, type ConversationRouteView } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  ownsRecord,
  RecordShareDialog,
  ScrollRegion,
  type ShareRefusal,
  shareRefusalLine,
  Skeleton,
  Table,
  TBody,
  TH,
  THead,
  TR,
  useApi,
  useCanWrite,
  useCapabilities,
  useOpenDialog,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CSSProperties, ReactNode, RefObject } from 'react';

import { DeleteRouteDialog } from './DeleteRouteDialog';
import { conversationRoutesKey } from './keys';
import { failedByKind, ReadFailure, useRegisterConversationRead } from './read-states';
import { RouteFormDialog, type RouteSaveFailure } from './RouteFormDialog';
import { RouteRow } from './RouteRow';
import { useRouteSessionTargets } from './use-route-session-targets';
import { failedOnPage, type WriteLine, type WriteLineEnds } from './write-line';

export { routeRowLabel } from './RouteRow';

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-3)',
  marginBottom: 'var(--tai-space-4)',
};

function RouteShareDialog({
  route,
  onFailed,
  onClose,
}: {
  readonly route: ConversationRouteView;
  readonly onFailed: (refusal: ShareRefusal) => void;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      kind="route"
      name={route.route_name}
      sharedWith={route.shared_with}
      onLanded={() => queryClient.invalidateQueries({ queryKey: conversationRoutesKey })}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}

/** The dialog the routes table holds open. */
type RouteDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly route: ConversationRouteView }
  | { readonly kind: 'share'; readonly route: ConversationRouteView }
  | { readonly kind: 'delete'; readonly name: string };

type RouteDialogs = ReturnType<typeof useOpenDialog<RouteDialog>>;

/** The dialog the routes table holds open, and where a refusal of its write lands: in the
 *  dialog while it is open, on the page's line once it is gone. */
function OpenRouteDialog({
  dialogs,
  line,
}: {
  readonly dialogs: RouteDialogs;
  readonly line: WriteLineEnds;
}): ReactNode {
  const { dialog } = dialogs;
  if (dialog === null) return null;
  const close = (): void => {
    dialogs.close(dialog);
  };
  const failedAfterClose = <F,>(lineOf: (failure: F) => Omit<WriteLine, 'seat'>) =>
    dialogs.failureOfDialogAct(dialog, failedOnPage(line, lineOf));
  switch (dialog.kind) {
    case 'create':
    case 'edit':
      return (
        <RouteFormDialog
          key={dialogs.key}
          {...(dialog.kind === 'edit' ? { initial: dialog.route } : {})}
          onClose={close}
          onFailed={failedAfterClose(({ error, routeName }: RouteSaveFailure) => ({
            scope: 'save route',
            about: `${dialog.kind === 'create' ? 'create' : 'save'} route ${routeName}`,
            error,
          }))}
        />
      );
    case 'share':
      return (
        <RouteShareDialog
          key={dialogs.key}
          route={dialog.route}
          onFailed={failedAfterClose((refusal: ShareRefusal) =>
            shareRefusalLine(refusal, `route ${dialog.route.route_name}`),
          )}
          onClose={close}
        />
      );
    case 'delete':
      return (
        <DeleteRouteDialog
          key={dialogs.key}
          routeName={dialog.name}
          onClose={close}
          onFailed={failedAfterClose((error: unknown) => ({
            scope: 'delete route',
            about: `delete route ${dialog.name}`,
            error,
          }))}
        />
      );
  }
}

export function RoutesTable({
  listRef,
  line,
}: {
  readonly listRef: RefObject<HTMLDivElement | null>;
  /** The page's write line: a write that ends after its dialog is gone says so there. */
  readonly line: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const routes = useQuery({
    queryKey: conversationRoutesKey,
    queryFn: ({ signal }) => api.listConversationRoutes(signal),
  });
  useRegisterConversationRead(routes);

  // Create and edit ride the one UPSERT door (`POST /api/conversations/{route_name}`);
  // delete rides the `DELETE` on the same path. Both gate on the template path with
  // their method, which the projection lists when the caller's grant admits it
  // (projection ⊆ gate). The read table below is unaffected; only the write controls gate.
  const { state } = useCapabilities();
  const owned = (route: ConversationRouteView): boolean => ownsRecord(state, route.owner);
  const sessionTargets = useRouteSessionTargets(routes.data?.items ?? [], owned);

  const canWrite = useCanWrite(apiRoutes.post_api_conversations_route_name.path, 'POST');
  const canDelete = useCanWrite(apiRoutes.delete_api_conversations_route_name.path, 'DELETE');

  const dialogs = useOpenDialog<RouteDialog>();
  const open = (next: RouteDialog): void => {
    line.started();
    dialogs.open(next);
  };

  let body: ReactNode;
  if (routes.isPending) {
    body = <Skeleton height={160} />;
  } else if (routes.isLoadingError || failedByKind(routes)) {
    body = (
      <ReadFailure
        error={routes.error}
        onRetry={() => void routes.refetch()}
        forbiddenDescription="Reading the conversation routing table needs authority over it."
        notFoundDescription="The conversation routing table is not reachable on this deployment."
      />
    );
  } else if (routes.data.items.length === 0) {
    body = (
      <EmptyState
        title="No conversation routes"
        description="A route binds an inbound door — a channel medium or the authed API — to the agent or tool that answers it. Create one to start monitoring conversations."
      />
    );
  } else {
    body = (
      <>
        {sessionTargets.failure === null ? null : (
          <ErrorState
            message={`Your sessions could not be read, so a session target's state is not shown: ${errorMessage(sessionTargets.failure.error)}`}
            onRetry={sessionTargets.failure.retry}
          />
        )}
        <ScrollRegion label="Conversation routes">
          <Table data-testid="conversation-routes-table">
            <THead>
              <TR>
                <TH>Route</TH>
                <TH>Door</TH>
                <TH>Identity</TH>
                <TH>Target</TH>
                <TH>Overlap</TH>
                <TH>Visibility</TH>
                <TH aria-label="Actions" />
              </TR>
            </THead>
            <TBody>
              {routes.data.items.map((route) => (
                <RouteRow
                  key={route.route_name}
                  route={route}
                  session={sessionTargets.targetOf(route)}
                  owned={owned(route)}
                  canWrite={canWrite}
                  canDelete={canDelete}
                  onEdit={() => {
                    open({ kind: 'edit', route });
                  }}
                  onShare={() => {
                    open({ kind: 'share', route });
                  }}
                  onDelete={() => {
                    open({ kind: 'delete', name: route.route_name });
                  }}
                />
              ))}
            </TBody>
          </Table>
        </ScrollRegion>
      </>
    );
  }

  return (
    // Focusable, unreachable by Tab: where focus lands on the way back from a route
    // whose row is no longer listed. Unnamed on purpose.
    <div ref={listRef} tabIndex={-1} data-testid="conversation-routes-list">
      <Card>
        <div style={headerStyle}>
          <h2 style={{ margin: 0, fontSize: 'var(--tai-text-lg)' }}>Conversation routes</h2>
          {canWrite ? (
            <Button
              variant="primary"
              onClick={() => {
                open({ kind: 'create' });
              }}
            >
              Create route
            </Button>
          ) : null}
        </div>
        {body}
      </Card>
      <OpenRouteDialog dialogs={dialogs} line={line} />
    </div>
  );
}
