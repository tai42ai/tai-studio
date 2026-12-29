/**
 * What a connector offers in its menu beside its connection's acts: its maker's Edit, Share…
 * and Delete, and "Client credentials…" on a plugin's connector with an OAuth way, for a
 * session that may set them.
 */
import { apiRoutes, type ListedConnector } from '@tai42/api-client';
import {
  type ActionMenuItem,
  coversOwnerAct,
  coversWrite,
  useCapabilities,
} from '@tai42/studio-sdk';

import type { ScreenDialog } from './screen-dialog';
import { type CustomConnector, isCustom } from './services';

/** Whether `connector` signs in with client credentials an administrator sets. */
export function takesClientCredentials(connector: ListedConnector): boolean {
  return (
    connector.source.kind === 'marketplace' && connector.ways.some((way) => way.kind === 'oauth')
  );
}

export function useConnectorOffers(
  openDialog: (dialog: ScreenDialog) => void,
  /** Opens the connector's edit; without it none is offered. */
  onEdit: ((connector: CustomConnector) => void) | null,
): (connector: ListedConnector) => readonly ActionMenuItem[] {
  const { state } = useCapabilities();
  return (connector) => {
    if (isCustom(connector)) {
      const mayAct = (route: Parameters<typeof coversOwnerAct>[2]): boolean =>
        coversOwnerAct(state, connector.source.owner, route);
      const items: ActionMenuItem[] = [];
      if (onEdit !== null && mayAct(apiRoutes.put_api_connectors_connector_id)) {
        items.push({
          id: 'edit',
          label: 'Edit',
          onSelect: () => {
            onEdit(connector);
          },
        });
      }
      if (mayAct(apiRoutes.post_api_connectors_connector_id_share)) {
        items.push({
          id: 'share-connector',
          label: 'Share…',
          onSelect: () => {
            openDialog({ kind: 'share-connector', connector });
          },
        });
      }
      if (mayAct(apiRoutes.delete_api_connectors_connector_id)) {
        items.push({
          id: 'delete',
          label: 'Delete',
          danger: true,
          onSelect: () => {
            openDialog({ kind: 'delete', connector });
          },
        });
      }
      return items;
    }
    const { path, method } = apiRoutes.put_api_connectors_connector_id_vendor_app;
    return takesClientCredentials(connector) && coversWrite(state, path, method)
      ? [
          {
            id: 'credentials',
            label: 'Client credentials…',
            onSelect: () => {
              openDialog({ kind: 'credentials', connector });
            },
          },
        ]
      : [];
  };
}
