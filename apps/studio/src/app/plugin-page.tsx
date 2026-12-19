/**
 * The `/plugins/$pluginId/$` surface. Studio-plugin pages are NOT part of the
 * compile-time route tree — they resolve at runtime from the registry the plugin
 * bundles populated at import time. The page draws the content skeleton until a load
 * pass stands and resolves against what that pass committed, again when a later pass
 * completes. A plugin route starts a pass where none stands, so a cold deep link
 * paints the skeleton, then the page, never a not-found card for a page the pass has
 * not yet committed.
 *
 * Loud-error contract: a plugin whose bundle failed (version mismatch / load
 * error) or a broken registry renders an error card, never a blank page; a request
 * for a plugin/path with no registered page renders a loud "not found" card.
 *
 * The route boundary passes `/plugins/*` through untouched, so this page owns its
 * own capability gate. It mirrors the {@link RouteCapabilityBoundary} state machine:
 * a loading projection shows the boundary's content skeleton (never the page, whose
 * reads would 403), a failed projection renders nothing (fail closed — the nav's
 * ErrorState is the loud surface), and only a ready projection reaches the
 * registry/plugin-error checks and the page's own contribution gate.
 */
import type { RegisteredPage } from '@tai42/studio-sdk';
import {
  EmptyState,
  ErrorState,
  FailedRefreshBoundary,
  refreshNounOfTitle,
  useCapabilities,
} from '@tai42/studio-sdk';
import { getContributions } from '@tai42/studio-sdk/host';
import { useLocation } from '@tanstack/react-router';
import { type ReactNode, useMemo } from 'react';
import { useStore } from 'zustand';

import type { PluginLoader } from './plugin-loader';
import { type PluginPageResolution, resolvePluginPage } from './plugin-page-resolve';
import { ContentSkeleton } from './route-capability-boundary';
import { contributionCovered } from './token-requirements';

export function PluginPage({
  loader,
  pluginId,
  path,
}: {
  loader: PluginLoader;
  pluginId: string;
  path: string;
}): ReactNode {
  const registryError = useStore(loader.store, (s) => s.registryError);
  const errors = useStore(loader.store, (s) => s.errors);
  const status = useStore(loader.store, (s) => s.status);
  const { state } = useCapabilities();
  // The RAW search of the current location. The plugin catch-all route declares no
  // `validateSearch` (TanStack's is compile-time per-route and cannot see a runtime
  // contribution's schema), so validation happens HERE against the matched page's
  // own schema — this is the unvalidated bag it validates.
  const rawSearch = useLocation({ select: (location) => location.search }) as Record<
    string,
    unknown
  >;
  // This plugin's own per-history-entry state slot, read from `history.state` under the
  // `studioPluginEntryState` namespace and narrowed to the RENDERED plugin's key — one
  // plugin never sees another's slot. Absent (no channel used, or an unexpected shape)
  // reads as `undefined`, which the page treats as "no checkpoint" (see the
  // FAILURE-DIVERGENCE note on PluginPageProps.entryState). The select returns the
  // stable slot reference, so it does not churn renders.
  const entryState = useLocation({
    select: (location) => {
      const state = location.state as { studioPluginEntryState?: Record<string, unknown> };
      return state.studioPluginEntryState?.[pluginId];
    },
  });

  const resolution = useMemo<PluginPageResolution | null>(() => {
    // Contributions are what the standing pass committed. The pass's status is a key, so
    // a later pass's commit (the earlier one forgotten at its sign-in's end) resolves
    // again. Resolution is LONGEST-registered-prefix-wins; a page with no params schema
    // matches only its exact path (the pre-deep-link behavior).
    if (status !== 'ready') return null;
    const pages: readonly RegisteredPage[] = getContributions().pages.filter(
      (page) => page.pluginId === pluginId,
    );
    return resolvePluginPage(pages, path, rawSearch);
  }, [status, pluginId, path, rawSearch]);
  // Mirror the route boundary's capability state machine before touching any
  // plugin data: while the projection is LOADING, or no load pass stands complete, show
  // the same content skeleton the boundary uses (never the page), and on a FAILED
  // projection render nothing (fail closed — the shell nav's ErrorState is the loud,
  // single surface). Only a ready projection over a completed pass reaches the
  // registry/plugin-error checks and the contribution gate.
  if (state.status === 'loading' || resolution === null) return <ContentSkeleton />;
  if (state.status === 'failed') return null;

  if (registryError !== null) {
    return (
      <ErrorState message={`The Studio-plugin registry could not be loaded: ${registryError}`} />
    );
  }

  const pluginError = errors[pluginId];
  if (pluginError !== undefined) {
    return <ErrorState message={`Studio plugin “${pluginId}” failed to load: ${pluginError}`} />;
  }

  if (resolution.status === 'not-found') {
    return (
      <EmptyState
        title="Page not found"
        description={`No Studio-plugin page is registered at “${pluginId}/${path}”.`}
      />
    );
  }

  // A page matched by prefix but its sub-path or search failed the contribution's own
  // schema: render a LOUD error card, never a blank or half-populated view. The schema
  // parser's throw carries the reason.
  if (resolution.status === 'invalid') {
    return (
      <ErrorState message={`The link to “${pluginId}/${path}” is not valid: ${resolution.error}`} />
    );
  }

  const match = resolution.page;

  // A page is gated by its declared `requiredCapabilities` the same way its nav
  // entry is (absent ⇒ full projection only). A scoped session that does not cover
  // it sees a clear "not available" state, never the page — the server stays the
  // authority for the page's own data doors. The projection is `ready` here (loading
  // and failed returned above).
  if (!contributionCovered(state.projection, match.requiredCapabilities)) {
    return (
      <EmptyState
        title="Not available"
        description={`The Studio-plugin page “${pluginId}/${path}” is outside your session’s capabilities.`}
      />
    );
  }

  // Forward the validated sub-path `params` and `search` (present only when the page
  // declared a schema; a schemaless page receives neither, unchanged), plus this
  // plugin's own `entryState` slot (undefined when the channel was never used).
  // Every plugin page is a screen whose reads' failed re-reads its one line says.
  const PageComponent = match.component;
  return (
    <FailedRefreshBoundary noun={refreshNounOfTitle(match.title)}>
      <PageComponent
        pluginId={pluginId}
        params={resolution.params}
        search={resolution.search}
        entryState={entryState}
      />
    </FailedRefreshBoundary>
  );
}
