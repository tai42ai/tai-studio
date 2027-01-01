/**
 * The four access-control mapper confirm dialogs — delete scope, remove last URL,
 * pin public, unpin public — and the host that renders whichever the mapper holds
 * open. Each names the cascade its mutation triggers and surfaces its error inline.
 */
import type { PinRoutePublicBody } from '@tai42/api-client';
import { ConfirmWriteDialog, type HeldDialog, useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { useMapperWrite, useRouteWrite } from './use-mapper-write';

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
  const scope = 'delete scope';
  const mutation = useMapperWrite({
    mutationFn: () => api.removeScope(scopeId),
    rewritesPolicies: true,
    onSuccess: () => {
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: `delete scope ${scopeId}` });
    },
  });
  return (
    <ConfirmWriteDialog
      title="Delete scope"
      confirmLabel="Delete scope"
      pendingLabel="Deleting"
      write={mutation}
      scope={scope}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Delete the scope <strong>{scopeId}</strong>? This unassigns {itemCount}{' '}
        {itemCount === 1 ? 'item' : 'items'} and removes the scope from every API key that
        references it, rewriting each of those keys&rsquo; stored policy.
      </p>
    </ConfirmWriteDialog>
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
  const scope = 'remove last URL';
  const mutation = useMapperWrite({
    mutationFn: () => api.removeUrlFromScope({ url }),
    rewritesPolicies: true,
    onSuccess: () => {
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: `remove ${url} from scope ${scopeId}` });
    },
  });
  return (
    <ConfirmWriteDialog
      title="Remove last URL"
      confirmLabel="Remove URL"
      pendingLabel="Removing"
      write={mutation}
      scope={scope}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Remove <strong>{url}</strong>, the last URL of scope <strong>{scopeId}</strong>? The scope
        then has no URLs, so it is stripped from every API key that references it, rewriting each of
        those keys&rsquo; stored policy.
      </p>
    </ConfirmWriteDialog>
  );
}

export function PinPublicDialog({
  body,
  onFailed,
  onNoted,
  onClose,
}: {
  readonly body: PinRoutePublicBody;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  /** Told the scope the pin left with no url. */
  readonly onNoted: WriteLineEnds['noted'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const scope = 'pin route public';
  const mutation = useRouteWrite({
    mutationFn: () => api.pinRoutePublic(body),
    scope,
    onNoted,
    onSuccess: () => {
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: `pin ${body.url} public` });
    },
  });
  return (
    <ConfirmWriteDialog
      title="Pin route public"
      confirmLabel="Pin public"
      pendingLabel="Pinning"
      write={mutation}
      scope={scope}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Pin <strong>{body.url}</strong> public? At enforcement, every request to it is served
        WITHOUT API-key authentication and without any scope check — anyone who can reach the server
        can call it. This is not a scope; it removes the route from access control entirely.
      </p>
    </ConfirmWriteDialog>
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
  const scope = 'unpin public route';
  const mutation = useMapperWrite({
    mutationFn: () => api.unpinPublicRoute(url),
    rewritesPolicies: false,
    onSuccess: () => {
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: `unpin ${url}` });
    },
  });
  return (
    <ConfirmWriteDialog
      title="Unpin public route"
      confirmLabel="Unpin"
      pendingLabel="Unpinning"
      write={mutation}
      scope={scope}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Unpin <strong>{url}</strong>? It stops being served public and falls back to normal access
        control — a request to it is denied until the route is mapped to a scope.
      </p>
    </ConfirmWriteDialog>
  );
}

/** The confirm the mapper holds open. */
export type MapperDialog =
  | { readonly kind: 'pin'; readonly body: PinRoutePublicBody }
  | { readonly kind: 'unpin'; readonly url: string }
  | { readonly kind: 'last-url'; readonly scopeId: string; readonly url: string }
  | { readonly kind: 'delete'; readonly scopeId: string; readonly itemCount: number };

/** The confirm the mapper holds open, rendered. */
export function MapperConfirmDialog({
  held: { dialog, onFailed, onClose },
  onNoted,
}: {
  readonly held: HeldDialog<MapperDialog>;
  /** Told what a pin's answer notes. */
  readonly onNoted: WriteLineEnds['noted'];
}): ReactNode {
  switch (dialog.kind) {
    case 'pin':
      return (
        <PinPublicDialog
          body={dialog.body}
          onFailed={onFailed}
          onNoted={onNoted}
          onClose={onClose}
        />
      );
    case 'unpin':
      return <UnpinPublicDialog url={dialog.url} onFailed={onFailed} onClose={onClose} />;
    case 'last-url':
      return (
        <RemoveLastUrlDialog
          scopeId={dialog.scopeId}
          url={dialog.url}
          onFailed={onFailed}
          onClose={onClose}
        />
      );
    case 'delete':
      return (
        <DeleteScopeDialog
          scopeId={dialog.scopeId}
          itemCount={dialog.itemCount}
          onFailed={onFailed}
          onClose={onClose}
        />
      );
  }
}
