/**
 * The browser back/forward and full-unload arm of the navigation guard. While any
 * guard is armed it intercepts a `popstate` that leaves the page — canceling the move by
 * re-pushing the committed entry before the router reads where the browser stands,
 * consulting the guards once, and replaying the move on approval — and installs a
 * `beforeunload` prompt. It attaches the listeners only while armed, mirroring the
 * registry's armed state into React.
 */
import type { RefObject } from 'react';
import { useEffect, useState } from 'react';

import type { NavigationGuardRegistry } from './guard-registry';
import type { CommittedEntry } from './guarded-navigation';

/**
 * Whether the browser moved to or from a fragment of the page at `href`, which leaves nothing.
 * A link to the fragment it already stands on is such a move too.
 */
function movedWithinPage(href: string): boolean {
  const { pathname, search, hash } = window.location;
  const committed = new URL(href, window.location.href);
  const samePage = committed.pathname === pathname && committed.search === search;
  return samePage && (committed.hash !== '' || hash !== '');
}

export function useBackForwardGuard(
  registry: NavigationGuardRegistry,
  committedRef: RefObject<CommittedEntry | null>,
): void {
  // Mirror the registry's armed state into React so the browser listeners attach only
  // while at least one guard is armed.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    setArmed(registry.hasArmedGuards());
    return registry.subscribe(() => {
      setArmed(registry.hasArmedGuards());
    });
  }, [registry]);

  useEffect(() => {
    if (!armed) return;

    // The protected entry (URL + state); a back/forward landing elsewhere is first
    // canceled back to here while the guard is consulted.
    committedRef.current = { href: window.location.href, state: window.history.state };
    // Set while replaying a guard-approved back/forward, so its `popstate` passes
    // through instead of being re-intercepted.
    let bypass = false;
    // Latched while a decision is pending, so a second Back mid-decision keeps canceling
    // without starting a concurrent `registry.run()` — one gesture, one dialog.
    let pending = false;

    const onPopState = () => {
      if (bypass) {
        bypass = false;
        committedRef.current = { href: window.location.href, state: window.history.state };
        return;
      }
      if (!registry.hasArmedGuards()) {
        committedRef.current = { href: window.location.href, state: window.history.state };
        return;
      }
      const committed = committedRef.current;
      if (committed === null) return;
      if (movedWithinPage(committed.href)) {
        committedRef.current = { href: window.location.href, state: window.history.state };
        return;
      }
      // Cancel the browser's move by pushing the committed entry on top of wherever it
      // landed. popstate exposes no direction/distance and the router owns
      // `history.state`, so restore can only push, not delete. A vetoed forward thus
      // strands a stub entry — an accepted limit the next pushState truncates.
      window.history.pushState(committed.state, '', committed.href);
      if (pending) return;
      pending = true;
      void registry.run().then((allowed) => {
        pending = false;
        if (!allowed) return;
        bypass = true;
        // The restore push truncates whatever stood ahead of it, so however often the move
        // was canceled its destination is one step behind.
        window.history.go(-1);
      });
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Browsers below the floor (Chrome 108) gate the prompt on a set `returnValue`,
      // not `preventDefault` alone; the string is ignored. Typed deprecated, still required.
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- required beforeunload trigger for the supported browser range.
      event.returnValue = '';
    };

    // Capture runs before the router's own listener, which was added first and does not
    // capture: by its turn the committed entry stands again, so the page stays mounted.
    window.addEventListener('popstate', onPopState, { capture: true });
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      committedRef.current = null;
      window.removeEventListener('popstate', onPopState, { capture: true });
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [armed, registry, committedRef]);
}
