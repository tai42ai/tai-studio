/**
 * The route delete's confirm: deleting a route drops its routing row and reclaims the
 * thread indexes it owned, so it asks first.
 */
import type { ReactNode } from 'react';

import { DeleteDialog, type DeleteDialogEnds } from './DeleteDialog';
import { conversationRoutesKey } from './keys';

export function DeleteRouteDialog({
  routeName,
  ...ends
}: DeleteDialogEnds & { readonly routeName: string }): ReactNode {
  return (
    <DeleteDialog
      noun="route"
      remove={(api) => api.deleteConversationRoute(routeName)}
      listKey={conversationRoutesKey}
      {...ends}
    >
      Delete the route <strong>{routeName}</strong>? This drops the routing row and forgets the
      threads it owned. It cannot be undone.
    </DeleteDialog>
  );
}
