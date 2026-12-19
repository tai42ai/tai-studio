/**
 * `useOnUnauthorized` — the app's "the credential is dead, route to login" handler,
 * provided through an SDK-owned context so shared hooks can reach it without a
 * runtime dependency on the shell or the router.
 *
 * The default is a no-op, so a consumer rendered without a provider (a test, or a
 * plugin in isolation) still works — it just does not route. The shell wires the
 * real handler (the same one the api-client's 401 path drives) so a 401 raised
 * OUTSIDE TanStack Query — notably the raw interactions SSE fetch — lands on the
 * one login-routing path instead of being retried against a known-bad key.
 */
import { createContext, useCallback, useContext } from 'react';

import { isUnauthorizedError } from '../errors';

const UnauthorizedContext = createContext<() => void>(() => undefined);

export const UnauthorizedProvider = UnauthorizedContext.Provider;

export function useOnUnauthorized(): () => void {
  return useContext(UnauthorizedContext);
}

/** Run one client call and settle as it does, its 401 also handed to the app's handler. */
export type RouteUnauthorized = <T>(call: () => Promise<T>) => Promise<T>;

/**
 * The runner of a client call made outside TanStack Query: a 401 ends the sign-in through the
 * app's handler, as the shell's query and mutation caches do for theirs. The caller still gets
 * the rejection; a raise of the handler surfaces by itself, as an unhandled rejection.
 */
export function useRouteUnauthorized(): RouteUnauthorized {
  const onUnauthorized = useOnUnauthorized();
  return useCallback(
    async <T>(call: () => Promise<T>): Promise<T> => {
      try {
        return await call();
      } catch (error: unknown) {
        if (isUnauthorizedError(error)) void Promise.resolve().then(onUnauthorized);
        throw error;
      }
    },
    [onUnauthorized],
  );
}
