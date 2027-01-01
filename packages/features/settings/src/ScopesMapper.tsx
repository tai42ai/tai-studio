/**
 * The access-control mapper: the scope ↔ URL surface the policy enforcer reads.
 *
 * Every non-public url→scope mapping (`listScopes`) is inverted into per-scope
 * drop zones; the app's unmapped HTTP routes (`listAuthRoutes` entries whose
 * `mapped` is `null`) and undiscovered sub-MCP mounts (`listSubMcp`) fill one
 * Unassigned bucket; publicly-pinned urls (`listPublicRoutes`) fill a distinguished
 * Public zone. Dragging a chip onto a scope maps it (`addUrlToScope`); dropping on
 * the Public zone pins it (`pinRoutePublic`, behind a confirm). The `DndContext`
 * runs a `PointerSensor` and a `KeyboardSensor` so every assignment is fully
 * keyboard-operable, with screen-reader announcements on drag start/over/end/cancel.
 *
 * Every mutation error renders VERBATIM in the error strip (drag/add-row/remove), under the
 * add-row's pattern where the server refuses that pattern, or inside its confirm dialog
 * (delete-scope/last-url/pin/unpin), and on the page's line once the mapper or that confirm
 * is gone — never swallowed.
 * Every server-supplied string renders as escaped text through the design system.
 */
import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  type AddUrlToScopeBody,
  type PinRoutePublicBody,
  refusedFieldFromError,
} from '@tai42/api-client';
import {
  Card,
  errorMessage,
  ErrorState,
  heldDialog,
  Spinner,
  useApi,
  useOpenDialog,
  useRegisterRefreshableRead,
  useToldOnceGone,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useState } from 'react';

import type { AddRoute } from './AddRouteRow';
import { cardHeaderStyle, headingStyle } from './card-styles';
import { CreateScopeRow } from './CreateScopeRow';
import { authRoutesKey, publicRoutesKey, subMcpKey } from './keys';
import { MapperZones } from './MapperZones';
import { announcements } from './scope-announcements';
import { MapperConfirmDialog, type MapperDialog } from './scope-confirm-dialogs';
import { deriveMapperChips, dispatchDrop, dropFromDragEvent } from './scope-mapping';
import type { ChipData } from './ScopeItemChip';
import { useMapperWrite, useRouteWrite } from './use-mapper-write';

const mapperBodyStyle: CSSProperties = { position: 'relative' };

const overlayStyle: CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'color-mix(in srgb, var(--tai-color-surface) 60%, transparent)',
  zIndex: 1,
};

/** The assign/remove mutations and the drag/remove handlers, bound to the mapper's state. */
function useMapperActions(
  lineEnds: WriteLineEnds,
  setters: {
    readonly onPin: (body: PinRoutePublicBody) => void;
    readonly onLastUrl: (target: { scopeId: string; url: string }) => void;
    readonly onScopePersisted: (scopeId: string) => void;
  },
): {
  readonly anyPending: boolean;
  readonly mutationError: Error | null;
  readonly clearVerdict: () => void;
  readonly assign: AddRoute;
  readonly onDragEnd: (event: DragEndEvent) => void;
  readonly onRemoveScopeChip: (data: ChipData, isLastUrl: boolean) => void;
} {
  const api = useApi();

  const failedOnceGone = useToldOnceGone(lineEnds.failed);

  const assignScope = 'assign URL';
  const assignMutation = useRouteWrite({
    mutationFn: (body: AddUrlToScopeBody) => api.addUrlToScope(body),
    scope: assignScope,
    onNoted: lineEnds.noted,
    onSuccess: (_data, body) => {
      // A first assignment persists a pending scope — drop it from the pending set.
      setters.onScopePersisted(body.scope_id);
    },
    onError: (error, { url, scope_id }) => {
      failedOnceGone({ error, scope: assignScope, about: `assign ${url} to scope ${scope_id}` });
    },
  });
  const removeUrlMutation = useMapperWrite({
    mutationFn: (url: string) => api.removeUrlFromScope({ url }),
    rewritesPolicies: true,
    onError: (error, url) => {
      failedOnceGone({ error, scope: 'remove URL', about: `remove ${url} from its scope` });
    },
  });

  /** An act that writes the strip starts with no verdict of an earlier act, there or on the
   *  page's line. */
  const clearVerdict = (): void => {
    assignMutation.reset();
    removeUrlMutation.reset();
    lineEnds.opened();
  };

  const onDragEnd = (event: DragEndEvent): void => {
    dispatchDrop(dropFromDragEvent(event), {
      assign: (body) => {
        clearVerdict();
        assignMutation.mutate(body);
      },
      pin: (body) => {
        setters.onPin(body);
      },
    });
  };

  const onRemoveScopeChip = (data: ChipData, isLastUrl: boolean): void => {
    if (data.origin.kind !== 'scope') return;
    if (isLastUrl) setters.onLastUrl({ scopeId: data.origin.scopeId, url: data.url });
    else {
      clearVerdict();
      removeUrlMutation.mutate(data.url);
    }
  };

  const anyPending = assignMutation.isPending || removeUrlMutation.isPending;
  const mutationError = assignMutation.error ?? removeUrlMutation.error;
  const assign: AddRoute = (body, { onPatternRefused, ...ends }) => {
    assignMutation.mutate(body, {
      ...ends,
      onError: (error) => {
        if (refusedFieldFromError(error) !== 'pattern') return;
        // The row says it under its pattern, so the strip does not.
        onPatternRefused(errorMessage(error));
        assignMutation.reset();
      },
    });
  };

  return { anyPending, mutationError, clearVerdict, assign, onDragEnd, onRemoveScopeChip };
}

export function ScopesMapper({
  scopes,
  readOnly,
  publicId,
  lineEnds,
}: {
  readonly scopes: Record<string, string>;
  readonly readOnly: boolean;
  /** The deployment's public marker, served on the caller's projection — never a scope. */
  readonly publicId: string;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();

  const routesQuery = useQuery({
    queryKey: authRoutesKey,
    queryFn: ({ signal }) => api.listAuthRoutes(signal),
  });
  const publicQuery = useQuery({
    queryKey: publicRoutesKey,
    queryFn: ({ signal }) => api.listPublicRoutes(signal),
  });
  const subMcpQuery = useQuery({
    queryKey: subMcpKey,
    queryFn: ({ signal }) => api.listSubMcp(signal),
  });

  const [pendingScopes, setPendingScopes] = useState<string[]>([]);
  const dialogs = useOpenDialog<MapperDialog>();
  const held = heldDialog(dialogs, lineEnds.failed);
  const openDialog = (next: MapperDialog): void => {
    lineEnds.opened();
    dialogs.open(next);
  };

  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor));
  const actions = useMapperActions(lineEnds, {
    onPin: (body) => {
      openDialog({ kind: 'pin', body });
    },
    onLastUrl: (target) => {
      openDialog({ kind: 'last-url', ...target });
    },
    onScopePersisted: (scopeId) => {
      setPendingScopes((current) => current.filter((id) => id !== scopeId));
    },
  });

  useRegisterRefreshableRead(routesQuery);
  useRegisterRefreshableRead(publicQuery);
  useRegisterRefreshableRead(subMcpQuery);

  // A failed re-read keeps the mapper and its pending edits; the screen's line says it.
  if (routesQuery.isLoadingError || publicQuery.isLoadingError || subMcpQuery.isLoadingError) {
    const error = routesQuery.isLoadingError
      ? routesQuery.error
      : publicQuery.isLoadingError
        ? publicQuery.error
        : subMcpQuery.error;
    return (
      <Card>
        <div style={cardHeaderStyle}>
          <h3 style={headingStyle}>Access control</h3>
        </div>
        <ErrorState
          message={errorMessage(error)}
          onRetry={() => {
            void routesQuery.refetch();
            void publicQuery.refetch();
            void subMcpQuery.refetch();
          }}
        />
      </Card>
    );
  }
  if (routesQuery.isPending || publicQuery.isPending || subMcpQuery.isPending) {
    return (
      <Card>
        <Spinner label="Loading access control" />
      </Card>
    );
  }

  const mounts = subMcpQuery.data;
  const chips = deriveMapperChips(scopes, routesQuery.data, publicQuery.data, mounts, publicId);
  const allScopeIds = new Set([...chips.realScopeIds, ...pendingScopes]);
  allScopeIds.delete(publicId);

  const interactive = !readOnly && !actions.anyPending;

  return (
    <Card>
      <div style={cardHeaderStyle}>
        <h3 style={headingStyle}>Access control</h3>
      </div>

      {actions.mutationError !== null ? (
        <div style={{ marginBottom: 'var(--tai-space-3)' }}>
          <ErrorState message={errorMessage(actions.mutationError)} />
        </div>
      ) : null}

      {readOnly ? null : (
        <CreateScopeRow
          existingIds={allScopeIds}
          publicId={publicId}
          onCreate={(scopeId) => {
            setPendingScopes((current) => [...current, scopeId]);
          }}
        />
      )}

      <div style={mapperBodyStyle}>
        {actions.anyPending ? (
          <div style={overlayStyle}>
            <Spinner label="Saving" />
          </div>
        ) : null}

        <DndContext
          sensors={sensors}
          accessibility={{ announcements }}
          onDragEnd={actions.onDragEnd}
        >
          <MapperZones
            chips={chips}
            mounts={mounts}
            pendingScopes={pendingScopes}
            interactive={interactive}
            readOnly={readOnly}
            onAssign={actions.assign}
            onSubmitStart={actions.clearVerdict}
            onRemoveScopeChip={actions.onRemoveScopeChip}
            onDeleteScope={(scopeId, itemCount) => {
              openDialog({ kind: 'delete', scopeId, itemCount });
            }}
            onDiscardPending={(scopeId) => {
              setPendingScopes((current) => current.filter((id) => id !== scopeId));
            }}
            onUnpin={(url) => {
              openDialog({ kind: 'unpin', url });
            }}
          />
        </DndContext>
      </div>

      {held === null ? null : (
        <MapperConfirmDialog key={held.key} held={held} onNoted={lineEnds.noted} />
      )}
    </Card>
  );
}
