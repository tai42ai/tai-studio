/**
 * The SSO hand-back: the server-side login callback route 302s to `/login?sso=<code>` after
 * minting a session server-side; exchange the one-time code for a token here, then
 * strip the param, keeping the `redirect` it arrived with. A `useRef` latch runs the
 * exchange exactly once — strict-mode's double effect invoke would otherwise consume the
 * single-use code twice and fail.
 */
import { ApiLoginFailedError } from '@tai42/api-client';
import { useApi, useAuth } from '@tai42/studio-sdk';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useRef } from 'react';

import { GENERIC_ERROR } from './login-methods';

export function useSsoExchange({
  ssoCode,
  remember,
  onError,
  onSignedIn,
}: {
  ssoCode?: string;
  /** The live "remember on this device" state, read AT EXCHANGE COMPLETION so a toggle
   * made while the exchange POST was in flight is honored. */
  remember: boolean;
  onError: (message: string) => void;
  /** Called once the exchanged session is the credential. */
  onSignedIn: () => void;
}): void {
  const api = useApi();
  const { login } = useAuth();
  const navigate = useNavigate();
  const { redirect } = useSearch({ from: '/login' });
  const ssoExchanged = useRef(false);
  // An event of its own, so it reads `remember` as it stands when the exchange completes.
  const signIn = useEffectEvent((token: string) => {
    login(token, remember);
    onSignedIn();
  });
  const exchange = useEffectEvent(async (code: string) => {
    try {
      const result = await api.exchangeSsoCode(code);
      signIn(result.token);
    } catch (error) {
      if (error instanceof ApiLoginFailedError) onError(error.message);
      else {
        onError(GENERIC_ERROR);
        console.error(error);
      }
    } finally {
      // Drop `sso` (single-use, now consumed) while keeping the `redirect` of the
      // hand-back, the page a sign-in goes on to.
      void navigate({ to: '/login', search: { redirect }, replace: true });
    }
  });
  useEffect(() => {
    if (ssoCode === undefined || ssoCode === '' || ssoExchanged.current) return;
    ssoExchanged.current = true;
    void exchange(ssoCode);
  }, [ssoCode]);
}
