/** Marketplace search, address look-up, install, update, vendor-app and advisory sub-client. */
import type { z } from 'zod';

import { apiRoutes, buildPath } from '../generated/api-routes';
import type {
  marketplaceInstall,
  marketplaceInstallPreviewRequest,
  marketplaceUninstall,
  marketplaceUpdate,
  vendorAppRequest,
} from '../schemas';
import * as s from '../schemas';
import type { Transport } from './transport';

/**
 * The marketplace search filter (GET `/api/marketplace/search` query params).
 * `tags` is sent as REPEATED `tags` params, one per value; `page` is supplied
 * per-request by the infinite query, never from the URL. `tier`, `namespace`,
 * `contract`, and `page_size` are accepted by the route but the v1 UI sends none
 * of them (every v1 row is official/tai42; the page size stays the server
 * default) — they exist for contract completeness.
 */
export interface MarketplaceSearchQuery {
  readonly q?: string;
  readonly kind?: string;
  readonly category?: string;
  readonly tags?: string[];
  readonly namespace?: string;
  readonly tier?: string;
  readonly contract?: string;
  readonly sort?: 'downloads' | 'updated' | 'name' | 'relevance';
  readonly page?: number;
  readonly page_size?: number;
}

/** The install's body: a plugin by its `ref` (`namespace/name`), or an MCP server by its `address`. */
export type MarketplaceInstallBody = z.input<typeof marketplaceInstall>;

/** The install preview's body. */
export type MarketplaceInstallPreviewBody = z.input<typeof marketplaceInstallPreviewRequest>;

/** The update's body: an installed plugin by its `ref`. */
export type MarketplaceUpdateBody = z.input<typeof marketplaceUpdate>;

/** The uninstall's body. */
export type MarketplaceUninstallBody = z.input<typeof marketplaceUninstall>;

/** The vendor app's body; its `client_secret` is never read back. */
export type VendorAppBody = z.input<typeof vendorAppRequest>;

/** The deployment's own registration at the vendor, for a connector an installed item ships. */
function vendorAppMethods({ req }: Transport) {
  const vendorAppPath = (
    route:
      | typeof apiRoutes.get_api_marketplace_items_item_connectors_connector_vendor_app
      | typeof apiRoutes.put_api_marketplace_items_item_connectors_connector_vendor_app
      | typeof apiRoutes.delete_api_marketplace_items_item_connectors_connector_vendor_app
      | typeof apiRoutes.get_api_marketplace_items_item_connectors_connector_vendor_app_discovery,
    item: string,
    connector: string,
  ) => buildPath(route.path, { item, connector });
  return {
    getVendorApp: (item: string, connector: string, signal?: AbortSignal) =>
      req(
        vendorAppPath(
          apiRoutes.get_api_marketplace_items_item_connectors_connector_vendor_app,
          item,
          connector,
        ),
        s.vendorApp,
        { signal },
      ),
    setVendorApp: (item: string, connector: string, body: VendorAppBody) =>
      req(
        vendorAppPath(
          apiRoutes.put_api_marketplace_items_item_connectors_connector_vendor_app,
          item,
          connector,
        ),
        s.vendorApp,
        { method: 'PUT', body },
      ),
    // Answers the vendor app it removed.
    deleteVendorApp: (item: string, connector: string) =>
      req(
        vendorAppPath(
          apiRoutes.delete_api_marketplace_items_item_connectors_connector_vendor_app,
          item,
          connector,
        ),
        s.vendorApp,
        { method: 'DELETE' },
      ),
    getVendorAppDiscovery: (item: string, connector: string, signal?: AbortSignal) =>
      req(
        vendorAppPath(
          apiRoutes.get_api_marketplace_items_item_connectors_connector_vendor_app_discovery,
          item,
          connector,
        ),
        s.vendorAppDiscovery,
        { signal },
      ),
  };
}

export function marketplaceClient(t: Transport) {
  const { req } = t;
  return {
    // Browse/search proxy the registry through the app (one origin, one auth);
    // install/uninstall/update mutate the RUNNING app (pip install + manifest
    // patch + reload) and return synchronous receipts.
    searchMarketplace: (query: MarketplaceSearchQuery = {}, signal?: AbortSignal) =>
      req(apiRoutes.get_api_marketplace_search.path, s.marketplaceSearchPage, {
        query: {
          q: query.q,
          kind: query.kind,
          category: query.category,
          tags: query.tags,
          namespace: query.namespace,
          tier: query.tier,
          contract: query.contract,
          sort: query.sort,
          page: query.page,
          page_size: query.page_size,
        },
        signal,
      }),
    getMarketplacePlugin: (namespace: string, name: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_marketplace_plugins_ns_name.path, { ns: namespace, name }),
        s.marketplacePluginDetail,
        { signal },
      ),
    listMarketplaceCategories: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_marketplace_categories.path, s.marketplaceCategories, { signal }),
    listMarketplaceKinds: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_marketplace_kinds.path, s.marketplaceKinds, { signal }),
    listInstalledMarketplacePlugins: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_marketplace_installed.path, s.marketplaceInstalled, { signal }),
    // Looks an MCP server up by its address before any install; persists nothing.
    lookUpMarketplaceAddress: (address: string, signal?: AbortSignal) =>
      req(apiRoutes.post_api_marketplace_discover.path, s.discoveredServer, {
        method: 'POST',
        body: { address },
        signal,
      }),
    // Preview resolves the spec and computes routes/collisions/public rows with
    // NO side effects, so the install dialog can show absolute paths, block on a
    // collision, and surface the public routes before the operator commits.
    previewMarketplaceInstall: (body: MarketplaceInstallPreviewBody, signal?: AbortSignal) =>
      req(apiRoutes.post_api_marketplace_install_preview.path, s.marketplaceInstallPreview, {
        method: 'POST',
        body,
        signal,
      }),
    installMarketplacePlugin: (body: MarketplaceInstallBody) =>
      req(apiRoutes.post_api_marketplace_install.path, s.marketplaceInstallResult, {
        method: 'POST',
        body,
      }),
    uninstallMarketplacePlugin: (body: MarketplaceUninstallBody) =>
      req(apiRoutes.post_api_marketplace_uninstall.path, s.marketplaceUninstallResult, {
        method: 'POST',
        body,
      }),
    updateMarketplacePlugin: (body: MarketplaceUpdateBody) =>
      req(apiRoutes.post_api_marketplace_update.path, s.marketplaceInstallResult, {
        method: 'POST',
        body,
      }),
    // Upgrade EVERY installed plugin to its newest compatible version in one
    // pass; the response is the per-plugin outcome readout.
    upgradeAllMarketplacePlugins: () =>
      req(apiRoutes.post_api_marketplace_upgrade_all.path, s.marketplaceUpgradeAllResult, {
        method: 'POST',
      }),
    getMarketplaceAdvisories: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_marketplace_advisories.path, s.marketplaceAdvisories, { signal }),
    ...vendorAppMethods(t),
  };
}
