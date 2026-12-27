/**
 * Shared fixtures for the install-UI tests: a one-channel route item, its preview, an
 * install receipt, a store-off refusal and a render helper that mounts the tree under
 * an `ApiProvider` with a fake client carrying the calls a test stubs and the readers of
 * the listing refusals.
 */
import type {
  ApiClient,
  MarketplaceInstallPreview,
  MarketplaceInstallResult,
  MarketplaceItem,
  MarketplacePluginDetail,
} from '@tai42/api-client';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';

import { renderWithRefusalReaders } from '../test-listing-refusals';
import type { RouteItem } from './route-items';

export type FakeApiClient = Partial<ApiClient>;

export const noop = (): void => undefined;

/** Render `ui` with `client` as the `useApi()` client. */
export function renderWithApi(ui: ReactElement, client: FakeApiClient): RenderResult {
  return renderWithRefusalReaders(ui, client);
}

/** A pending promise, for exercising a still-loading branch. */
export function pending<T>(): Promise<T> {
  return new Promise<T>(() => undefined);
}

export function routeItems(): RouteItem[] {
  return [
    {
      name: 'web',
      kind: 'channel',
      routes: {
        base: 'channels/web',
        paths: [
          { path: '/inbound', methods: ['POST'], public: true },
          { path: '/status', methods: ['GET'], public: false },
        ],
      },
    },
  ];
}

export function previewFixture(
  overrides: Partial<MarketplaceInstallPreview> = {},
): MarketplaceInstallPreview {
  return {
    ref: 'acme/relay',
    version: '1.0.0',
    items: [
      {
        item: 'web',
        kind: 'channel',
        base: 'channels/web',
        default_base: 'channels/web',
        routes: [
          {
            path: '/inbound',
            full_path: '/api/channels/web/inbound',
            methods: ['POST'],
            public: true,
          },
          {
            path: '/status',
            full_path: '/api/channels/web/status',
            methods: ['GET'],
            public: false,
          },
        ],
      },
    ],
    collisions: [],
    public_routes: [],
    new_public_routes: [],
    requires_public_acceptance: false,
    required_env: [],
    missing_env: [],
    delivery: 'package',
    ...overrides,
  };
}

/** A preview's item mounted at `base`: one POST route, `/inbound`, that is not public. */
export function previewItem(
  item: string,
  defaultBase: string,
  base = defaultBase,
): MarketplaceInstallPreview['items'][number] {
  return {
    item,
    kind: 'channel',
    base,
    default_base: defaultBase,
    routes: [
      { path: '/inbound', full_path: `/api/${base}/inbound`, methods: ['POST'], public: false },
    ],
  };
}

/** A packaged listing whose version published last is `version`, with `items`. */
export function listingDetail({
  version = '1.0.0',
  items = [],
}: {
  version?: string;
  items?: readonly (Pick<MarketplaceItem, 'kind' | 'name'> & Partial<MarketplaceItem>)[];
} = {}): MarketplacePluginDetail {
  return {
    namespace: 'acme',
    name: 'relay',
    display_name: 'Relay',
    icon_url: null,
    package: 'acme-relay',
    source: 'pypi',
    description: 'A relay.',
    readme_md: null,
    license: 'Apache-2.0',
    homepage_url: null,
    repository_url: null,
    categories: [],
    tags: [],
    trust_tier: 'community',
    pricing: 'free',
    premium: false,
    downloads: 0,
    latest: {
      version,
      contract_range: '>=1.0',
      status: 'published',
      published_at: '2026-07-01T00:00:00Z',
      delivery: 'package',
      items: items.map((item) => ({
        description: '',
        tags: [],
        group: null,
        required_env: [],
        connector: null,
        ...item,
      })),
    },
    versions: [],
  };
}

export function installReceipt(ref = 'acme/relay'): MarketplaceInstallResult {
  return {
    ref,
    version: '1.0.0',
    notes: [],
    advisories: [],
    routes: [],
    package: null,
    pip_output: null,
    reload: {
      span_release_error: null,
      status: 'reloaded',
      env_keys: 0,
      recycle: null,
      awaiting_respawn: [],
      roll_deferred: false,
      roll_deferred_to: null,
      fanout: {
        mode: 'local-only',
        note: 'only this worker reloaded',
      },
    },
  };
}

/** The refusal a server without a marketplace store answers an install call with. */
export function storeOffError(): Error {
  return Object.assign(new Error('No marketplace store is configured on this server.'), {
    status: 501,
    code: 'marketplace-not-configured',
  });
}

/** A client reader giving `failure` a reply that carries a recycle roll report. */
export const rollOnFailure = (failure: unknown) => ({
  failedReplyRoll: (error: unknown) =>
    error === failure
      ? {
          summary: {
            status: 'converged' as const,
            note: null,
            failures: [],
            error: null,
            awaiting: [{ name: 'serve-a', keys: ['TAI_KEY'], reading: 'unstated' as const }],
            restartsPending: [],
            reloadsUnconfirmed: [],
            spanReleaseError: null,
          },
          recycle: null,
        }
      : null,
});
