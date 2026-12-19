/**
 * The one install / update call path (`POST /api/marketplace/install` or
 * `/update`), as a plain state machine through `useApi`. The ref is closed over;
 * the caller supplies the rest of the body.
 */
import type {
  MarketplaceInstallBody,
  MarketplaceInstallResult,
  MarketplaceUpdateBody,
} from '@tai42/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useApi } from '../hooks/useApi';
import { useRouteUnauthorized } from '../hooks/useUnauthorized';

export type InstallActionState =
  | { readonly status: 'idle' }
  | { readonly status: 'pending' }
  | { readonly status: 'done'; readonly result: MarketplaceInstallResult }
  | { readonly status: 'failed'; readonly error: unknown };

/** `Body` is the verb's route body less the closed-over `ref`. */
export interface InstallAction<Body> {
  readonly state: InstallActionState;
  /** Resolves with the receipt; rejects with the server error after recording `failed`. */
  readonly run: (body: Body) => Promise<MarketplaceInstallResult>;
  /** Back to `idle`. */
  readonly reset: () => void;
}

/** The fields both routes' bodies have, less `ref`. */
export type SharedInstallBody = Pick<
  MarketplaceInstallBody,
  Exclude<keyof MarketplaceInstallBody & keyof MarketplaceUpdateBody, 'ref'>
>;

export function useInstallAction(
  refValue: string,
  verb: 'Install',
): InstallAction<Omit<MarketplaceInstallBody, 'ref'>>;
export function useInstallAction(
  refValue: string,
  verb: 'Update',
): InstallAction<Omit<MarketplaceUpdateBody, 'ref'>>;
/** A verb known only at run time. */
export function useInstallAction(
  refValue: string,
  verb: 'Install' | 'Update',
): InstallAction<SharedInstallBody>;
export function useInstallAction(
  refValue: string,
  verb: 'Install' | 'Update',
): InstallAction<SharedInstallBody> {
  const api = useApi();
  const routeUnauthorized = useRouteUnauthorized();
  const [state, setState] = useState<InstallActionState>({ status: 'idle' });
  // A reply landing after unmount must not set state.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const run = useCallback(
    async (body: SharedInstallBody): Promise<MarketplaceInstallResult> => {
      setState({ status: 'pending' });
      try {
        const result = await routeUnauthorized(() =>
          verb === 'Install'
            ? api.installMarketplacePlugin({ ref: refValue, ...body })
            : api.updateMarketplacePlugin({ ref: refValue, ...body }),
        );
        if (mountedRef.current) setState({ status: 'done', result });
        return result;
      } catch (error: unknown) {
        if (mountedRef.current) setState({ status: 'failed', error });
        throw error;
      }
    },
    [api, refValue, routeUnauthorized, verb],
  );

  const reset = useCallback(() => {
    setState({ status: 'idle' });
  }, []);

  return { state, run, reset };
}
