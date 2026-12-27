/**
 * The hold of a login page opened by a sign-in link, an invite link or an SSO return: it
 * waits for a sign-in made ON the page. A key remembered on the device does not enter while the
 * exchange is out, after it was refused, or before the invite is accepted, so the person
 * never goes on under the older identity unawares.
 */
import { useState } from 'react';

import { readClaimToken } from './login-methods';

export function useAwaitedSignIn({
  ssoCode,
  inviteToken,
}: {
  ssoCode?: string;
  inviteToken?: string;
}): {
  readonly awaitsSignIn: boolean;
  /** Release the hold: a sign-in on the page went through. */
  readonly onSignedIn: () => void;
} {
  // Read on the first render, before the exchanges strip the code and the token.
  const [awaitsSignIn, setAwaitsSignIn] = useState(
    () =>
      (ssoCode !== undefined && ssoCode !== '') ||
      (inviteToken !== undefined && inviteToken !== '') ||
      readClaimToken() !== null,
  );
  const onSignedIn = (): void => {
    setAwaitsSignIn(false);
  };
  return { awaitsSignIn, onSignedIn };
}
