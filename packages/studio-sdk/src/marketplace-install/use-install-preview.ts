/**
 * The install preview (`POST /api/marketplace/install/preview`) as a plain fetch state
 * machine through `useApi`: the SDK holds no query context, so each request gets its
 * own `AbortController`, aborted when the request changes and on unmount. No retry,
 * no cache.
 */
import type { ApiClient, MarketplaceInstallPreview } from '@tai42/api-client';
import { useEffect, useState } from 'react';

import { useApi } from '../hooks/useApi';

/** What a preview is asked for. */
export interface InstallPreviewRequest {
  readonly ref: string;
  readonly version: string | null;
  readonly route_mounts?: Record<string, string>;
}

export type InstallPreviewState =
  | { readonly status: 'loading'; readonly previous: MarketplaceInstallPreview | null }
  | { readonly status: 'ready'; readonly preview: MarketplaceInstallPreview }
  | { readonly status: 'failed'; readonly error: unknown };

/** A state, and the client and serialized request it stands for. */
interface HeldPreview {
  readonly api: ApiClient;
  readonly requestKey: string;
  readonly state: InstallPreviewState;
}

/** The loading state that follows `state`: it keeps the last ready preview, and a failure clears it. */
function loadingAfter(state: InstallPreviewState): InstallPreviewState {
  if (state.status === 'loading') return state;
  return { status: 'loading', previous: state.status === 'ready' ? state.preview : null };
}

/**
 * Fire the preview whenever the serialized request changes. While a re-preview
 * loads, `previous` keeps the last ready preview so the form does not blank on every
 * edit; a failure clears it. `ready` and `failed` are always of the request as given:
 * a changed one reads `loading` from its first render on.
 */
export function useInstallPreview(request: InstallPreviewRequest): {
  readonly state: InstallPreviewState;
} {
  const api = useApi();
  const requestKey = JSON.stringify(request);
  const [held, setHeld] = useState<HeldPreview>({
    api,
    requestKey,
    state: { status: 'loading', previous: null },
  });
  const current = held.api === api && held.requestKey === requestKey;
  const state = current ? held.state : loadingAfter(held.state);
  if (!current) setHeld({ api, requestKey, state });

  useEffect(() => {
    const body = JSON.parse(requestKey) as InstallPreviewRequest;
    const controller = new AbortController();
    api
      .previewMarketplaceInstall(
        {
          ref: body.ref,
          version: body.version ?? undefined,
          ...(body.route_mounts !== undefined ? { route_mounts: body.route_mounts } : {}),
        },
        controller.signal,
      )
      .then(
        (preview) => {
          if (!controller.signal.aborted) {
            setHeld({ api, requestKey, state: { status: 'ready', preview } });
          }
        },
        (error: unknown) => {
          if (!controller.signal.aborted) {
            setHeld({ api, requestKey, state: { status: 'failed', error } });
          }
        },
      );
    return () => {
      controller.abort();
    };
  }, [api, requestKey]);

  return { state };
}
