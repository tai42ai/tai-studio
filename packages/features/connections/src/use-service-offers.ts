/**
 * What an installed service's card offers in its menu: "Client credentials", on a
 * connector with an OAuth way, for a session that may set a vendor app; and "Remove", on
 * a server added by its address alone, for a session that may uninstall. The server was
 * added by its address where the marketplace's installed row of the connector's item says so.
 */
import type { ConnectorView, MarketplaceInstalledPlugin } from '@tai42/api-client';
import { apiRoutes } from '@tai42/api-client';
import { type ActionMenuItem, useCanWrite } from '@tai42/studio-sdk';

import type { ScreenDialog } from './screen-dialog';
import type { ReadState } from './use-connections-reads';

export function useServiceOffers(
  installed: ReadState<readonly MarketplaceInstalledPlugin[]>,
  openDialog: (dialog: ScreenDialog) => void,
): (connector: ConnectorView) => readonly ActionMenuItem[] {
  const setClient = apiRoutes.put_api_marketplace_items_item_connectors_connector_vendor_app;
  const canSetClient = useCanWrite(setClient.path, setClient.method);
  const canUninstall = useCanWrite(apiRoutes.post_api_marketplace_uninstall.path);
  const rows = installed.status === 'ready' ? installed.data : [];
  const addedByAddress = new Set(
    rows.filter((row) => row.source === 'address').map((row) => row.ref),
  );
  return (connector) => {
    const items: ActionMenuItem[] = [];
    if (canSetClient && connector.ways.some((way) => way.kind === 'oauth')) {
      items.push({
        id: 'credentials',
        label: 'Client credentials',
        onSelect: () => {
          openDialog({ kind: 'credentials', connector });
        },
      });
    }
    if (canUninstall && addedByAddress.has(connector.item)) {
      items.push({
        id: 'remove',
        label: 'Remove',
        danger: true,
        onSelect: () => {
          openDialog({ kind: 'remove', connector });
        },
      });
    }
    return items;
  };
}
