/**
 * The four access-control mapper confirm dialogs — delete scope, remove last URL,
 * pin public, unpin public — and the host that renders whichever the mapper holds
 * open. Each names the cascade its mutation triggers and surfaces its error inline.
 */
import { ConfirmDialog, useApi, type useOpenDialog, type WriteLineEnds } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { invalidateMapperKeys } from './scope-mapping';

export function DeleteScopeDialog({
  scopeId,
  itemCount,
  onFailed,
  onClose,
}: {
  readonly scopeId: string;
  readonly itemCount: number;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const scope = 'delete scope';
  const mutation = useMutation({
    mutationFn: () => api.removeScope(scopeId),
    onSuccess: () => {
      invalidateMapperKeys(queryClient, true);
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: `delete scope ${scopeId}` });
    },
  });
  return (
    <ConfirmDialog
      title="Delete scope"
      confirmLabel="Delete scope"
      pendingLabel="Deleting"
      isPending={mutation.isPending}
      failure={{ error: mutation.error, scope }}
      onConfirm={() => {
        mutation.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Delete the scope <strong>{scopeId}</strong>? This unassigns {itemCount}{' '}
        {itemCount === 1 ? 'item' : 'items'} and removes the scope from every API key that
        references it, rewriting each of those keys&rsquo; stored policy.
      </p>
    </ConfirmDialog>
  );
}

export function RemoveLastUrlDialog({
  scopeId,
  url,
  onFailed,
  onClose,
}: {
  readonly scopeId: string;
  readonly url: string;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const scope = 'remove last URL';
  const mutation = useMutation({
    mutationFn: () => api.removeUrlFromScope({ url }),
    onSuccess: () => {
      invalidateMapperKeys(queryClient, true);
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: `remove ${url} from scope ${scopeId}` });
    },
  });
  return (
    <ConfirmDialog
      title="Remove last URL"
      confirmLabel="Remove URL"
      pendingLabel="Removing"
      isPending={mutation.isPending}
      failure={{ error: mutation.error, scope }}
      onConfirm={() => {
        mutation.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Remove <strong>{url}</strong>, the last URL of scope <strong>{scopeId}</strong>? The scope
        then has no URLs, so it is stripped from every API key that references it, rewriting each of
        those keys&rsquo; stored policy.
      </p>
    </ConfirmDialog>
  );
}

export function PinPublicDialog({
  url,
  pattern,
  onFailed,
  onClose,
}: {
  readonly url: string;
  readonly pattern?: string;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const scope = 'pin route public';
  const mutation = useMutation({
    mutationFn: () => api.pinRoutePublic(pattern === undefined ? { url } : { url, pattern }),
    onSuccess: () => {
      invalidateMapperKeys(queryClient, false);
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: `pin ${url} public` });
    },
  });
  return (
    <ConfirmDialog
      title="Pin route public"
      confirmLabel="Pin public"
      pendingLabel="Pinning"
      isPending={mutation.isPending}
      failure={{ error: mutation.error, scope }}
      onConfirm={() => {
        mutation.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Pin <strong>{url}</strong> public? At enforcement, every request to it is served WITHOUT
        API-key authentication and without any scope check — anyone who can reach the server can
        call it. This is not a scope; it removes the route from access control entirely.
      </p>
    </ConfirmDialog>
  );
}

export function UnpinPublicDialog({
  url,
  onFailed,
  onClose,
}: {
  readonly url: string;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const scope = 'unpin public route';
  const mutation = useMutation({
    mutationFn: () => api.unpinPublicRoute(url),
    onSuccess: () => {
      invalidateMapperKeys(queryClient, false);
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: `unpin ${url}` });
    },
  });
  return (
    <ConfirmDialog
      title="Unpin public route"
      confirmLabel="Unpin"
      pendingLabel="Unpinning"
      isPending={mutation.isPending}
      failure={{ error: mutation.error, scope }}
      onConfirm={() => {
        mutation.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Unpin <strong>{url}</strong>? It stops being served public and falls back to normal access
        control — a request to it is denied until the route is mapped to a scope.
      </p>
    </ConfirmDialog>
  );
}

/** The confirm the mapper holds open. */
export type MapperDialog =
  | { readonly kind: 'pin'; readonly url: string; readonly pattern?: string }
  | { readonly kind: 'unpin'; readonly url: string }
  | { readonly kind: 'last-url'; readonly scopeId: string; readonly url: string }
  | { readonly kind: 'delete'; readonly scopeId: string; readonly itemCount: number };

/** The confirm the mapper holds open, and where its refusal lands: in the confirm while it is
 *  open, on the page's line once it is gone. */
export function MapperConfirmDialog({
  dialogs,
  lineEnds,
}: {
  readonly dialogs: ReturnType<typeof useOpenDialog<MapperDialog>>;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const { dialog, key } = dialogs;
  if (dialog === null) return null;
  const close = (): void => {
    dialogs.close(dialog);
  };
  const onFailed = dialogs.failureOfDialogAct(dialog, lineEnds.failed);
  switch (dialog.kind) {
    case 'pin':
      return (
        <PinPublicDialog
          key={key}
          url={dialog.url}
          pattern={dialog.pattern}
          onFailed={onFailed}
          onClose={close}
        />
      );
    case 'unpin':
      return <UnpinPublicDialog key={key} url={dialog.url} onFailed={onFailed} onClose={close} />;
    case 'last-url':
      return (
        <RemoveLastUrlDialog
          key={key}
          scopeId={dialog.scopeId}
          url={dialog.url}
          onFailed={onFailed}
          onClose={close}
        />
      );
    case 'delete':
      return (
        <DeleteScopeDialog
          key={key}
          scopeId={dialog.scopeId}
          itemCount={dialog.itemCount}
          onFailed={onFailed}
          onClose={close}
        />
      );
  }
}
