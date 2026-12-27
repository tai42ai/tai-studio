/**
 * Sign-out leaves the page, so an armed unsaved-changes guard is asked first and a veto
 * keeps the session. Then it revokes the server-side session BEFORE clearing the local
 * credential (the revoke needs it), and clears UNCONDITIONALLY, once the server answers or
 * {@link LOGOUT_WAIT_MS} pass, so a dead server never traps the user signed in. A 404 is
 * the expected answer for a plain API key (nothing to revoke) and stays quiet; any other
 * failure may mean a real accounts session did NOT revoke — so it surfaces loudly
 * (console.error) AND threads a one-shot notice onto the /login screen the sign-out
 * redirects to. A result carrying `end_session_url` sends the whole page to the identity
 * provider's end-session URL after the local credential is cleared; the provider returns
 * the browser to `/login`.
 */
import { ApiError } from '@tai42/api-client';
import { useApi, useAuth, useNavigationGate } from '@tai42/studio-sdk';
import { useRouter } from '@tanstack/react-router';
import { useCallback } from 'react';

import { PATH } from './routes';
import { SIGN_OUT_NOTICE_KEY } from './sign-out-notice';

/** How long sign-out waits for the server's answer. */
const LOGOUT_WAIT_MS = 5_000;

/** The server's answer, or a rejection once the wait is over. */
async function withinWait<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('The server did not answer the sign-out in time.'));
    }, LOGOUT_WAIT_MS);
  });
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
}

export function useSignOut(): () => void {
  const { logout } = useAuth();
  const router = useRouter();
  const api = useApi();
  const gate = useNavigationGate();
  return useCallback(() => {
    async function run(): Promise<void> {
      if (!(await gate(PATH.login))) return;
      let endSessionUrl: string | null = null;
      try {
        endSessionUrl = (await withinWait(api.logout())).end_session_url;
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) {
          console.error(error);
          try {
            globalThis.sessionStorage.setItem(SIGN_OUT_NOTICE_KEY, '1');
          } catch {
            // Storage unavailable — the console.error above stays the loud signal.
          }
        }
      } finally {
        logout();
      }
      if (endSessionUrl === null) return;
      // The page is left first: its armed guard would raise the browser's own prompt,
      // a second question about changes the person already discarded.
      await router.navigate({ to: PATH.login, replace: true });
      globalThis.location.assign(endSessionUrl);
    }
    void run();
  }, [api, gate, logout, router]);
}
