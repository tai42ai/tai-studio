/**
 * The Studio-plugin loader. After a credential exists the shell fetches the
 * authed registry, then dynamic-`import()`s each bundle and calls its exported
 * `register(context)` through {@link loadPlugin}, which stages the plugin's
 * contributions (tool panels / pages / settings tabs) and commits them atomically.
 * `loadPlugin` and the registry it commits into live in the served
 * `@tai42/studio-sdk/host` singleton that the shell and this loader share, so a
 * plugin's contributions land in the SAME registry the shell reads. `loadPlugin`
 * runs shell-side; the plugin only receives a closure-bound `context`.
 *
 * Load rules (the loud-error contract):
 *  - a 401 during the registry fetch is a refusal of this pass's key, never a plugin
 *    error card — the pass is forgotten so the next sign-in's pass re-fetches;
 *  - a pass that has loaded nothing belongs to the sign-in it started under and is
 *    forgotten when that sign-in ends; a pass past its first bundle load stands for
 *    the page's life;
 *  - a 403 during the registry fetch is ABSENCE, never a plugin error card — the
 *    registry route is outside this session's capabilities, so the pass completes
 *    empty and a deep-linked plugin page shows its neutral not-available state;
 *  - a pass the projection cannot make is settled empty without a registry read, so
 *    `ready` is reached under every projection;
 *  - a plugin's manifest-listed `.css` assets are injected as SRI'd stylesheet
 *    links BEFORE its JS is imported, so its styles are applied before any
 *    contributed component can render; a stylesheet that fails (fetch error,
 *    integrity rejection) is a plugin load failure — every link already injected
 *    for that plugin is removed, the JS import is skipped, and a loud error card
 *    is recorded. Likewise a JS import or `register` that throws AFTER the links
 *    were injected removes them first, so a failed plugin leaves nothing behind;
 *  - a Studio-plugin API version mismatch, a genuine bundle load failure (fetch
 *    error, integrity rejection), or a broken registry response is recorded
 *    LOUDLY and surfaced as an error card on the affected plugin's page — never a
 *    silent skip;
 *  - a plugin whose load does not end within {@link PLUGIN_LOAD_TIMEOUT_MS} is a loud
 *    plugin load failure like any other, and the pass goes on to the next plugin;
 *  - a core route never starts a pass; a `/plugins/*` route starts one where none stands;
 *    a reader of contributed content, the tool page among them, waits for `ready` and
 *    draws nothing contributed before it.
 */
import type { ApiClient } from '@tai42/api-client';
import { type PluginLoaderState, setPluginHostState } from '@tai42/studio-sdk/host';
import { createStore, type StoreApi } from 'zustand/vanilla';

import { classifyRegistryError, loadOnePlugin } from './plugin-load';

export type { PluginLoaderState };

/** Resolve a bundle URL to a module. Injected so tests drive it without a network. */
export type ImportModule = (url: string) => Promise<unknown>;

/**
 * Inject a plugin stylesheet as an SRI'd `<link rel="stylesheet">` and resolve
 * once it has loaded, with a remover that detaches it. Rejects if the stylesheet
 * fails to fetch or fails its integrity check, and, with the link removed and the
 * signal's reason, if `signal` aborts first. Injected so tests drive it without a
 * network or a real DOM.
 */
export type LoadStylesheet = (
  url: string,
  integrity: string,
  signal: AbortSignal,
) => Promise<() => void>;

export interface PluginLoaderDeps {
  readonly api: Pick<ApiClient, 'listStudioPlugins'>;
  readonly importModule: ImportModule;
  readonly loadStylesheet: LoadStylesheet;
}

export interface PluginLoader {
  /** The zustand store the shell subscribes to for loud plugin state. */
  readonly store: StoreApi<PluginLoaderState>;
  /**
   * Run the load pass once per page load, its in-flight promise shared by the eager
   * post-login effect and the `/plugins/*` route. A pass that has loaded nothing is
   * forgotten by {@link PluginLoader.forgetUnloadedPass} and by a registry 401; once
   * a bundle load has begun it stands.
   */
  readonly ensureLoaded: () => Promise<void>;
  /**
   * The projection will not read the registry: where no pass stands, the pass is settled
   * empty, so every reader of the contributions sees it decided. `ensureLoaded` still
   * reads the registry when a door asks.
   */
  readonly settleWithoutPass: () => void;
  /**
   * The sign-in ended: a pass that has loaded nothing (its registry read never
   * made, still out, refused, absent, failed or empty) is forgotten, its answer, if still
   * out, commits nothing, and the next `ensureLoaded` reads the registry again; a pass past
   * its first bundle load stands, since a committed contribution cannot be withdrawn.
   */
  readonly forgetUnloadedPass: () => void;
}

const INITIAL: PluginLoaderState = {
  status: 'idle',
  loaded: [],
  plugins: [],
  errors: {},
  registryError: null,
};

export function createPluginLoader(deps: PluginLoaderDeps): PluginLoader {
  const store = createStore<PluginLoaderState>(() => INITIAL);
  let inFlight: Promise<void> | null = null;
  // The pass that may still be forgotten. A pass stands from its first bundle load,
  // because the registry commits what cannot be withdrawn.
  let unloaded: { forgotten: boolean } | null = null;

  // The loader stays the single driver of load-pass state; the SDK host-state
  // store is a mirror of it that feature pages subscribe to (they cannot import
  // this app shell). Seed it with the initial state and forward every transition.
  setPluginHostState(store.getState());
  store.subscribe((state) => {
    setPluginHostState(state);
  });

  const forgetUnloadedPass = (): void => {
    if (unloaded === null) return;
    unloaded.forgotten = true;
    unloaded = null;
    inFlight = null;
    store.setState(INITIAL);
  };

  const run = async (pass: { forgotten: boolean }): Promise<void> => {
    store.setState({ ...INITIAL, status: 'loading' });

    let manifests;
    try {
      manifests = await deps.api.listStudioPlugins();
    } catch (error) {
      if (pass.forgotten) return;
      const disposition = classifyRegistryError(error);
      if (disposition.kind === 'unauthorized') {
        // The registry refused this pass's key: the sign-in it was made under has ended,
        // so the next sign-in's call reads the registry again.
        forgetUnloadedPass();
        return;
      }
      // A 403 (absence) completes the pass empty; any other failure completes it
      // "done" but carries the error so `/plugins/*` renders it, not a blank gate.
      const registryError = disposition.kind === 'error' ? disposition.message : null;
      store.setState({ ...INITIAL, status: 'ready', registryError });
      return;
    }
    if (pass.forgotten) return;
    if (manifests.length > 0) unloaded = null;

    const loaded: string[] = [];
    const plugins: { name: string; version: string }[] = [];
    const errors: Record<string, string> = {};
    for (const manifest of manifests) {
      const result = await loadOnePlugin(manifest, deps.importModule, deps.loadStylesheet);
      if (result.ok) {
        loaded.push(manifest.name);
        // Record identity (name + version) so host chrome can attribute a
        // contribution to its plugin (the nav provenance badge).
        plugins.push({ name: manifest.name, version: result.version });
      } else {
        errors[manifest.name] = result.message;
      }
    }

    store.setState({ status: 'ready', loaded, plugins, errors, registryError: null });
  };

  const settleWithoutPass = (): void => {
    if (inFlight !== null || store.getState().status !== 'idle') return;
    unloaded = { forgotten: false };
    store.setState({ ...INITIAL, status: 'ready' });
  };

  const ensureLoaded = (): Promise<void> => {
    if (inFlight === null) {
      const pass = { forgotten: false };
      unloaded = pass;
      inFlight = run(pass);
    }
    return inFlight;
  };

  return { store, ensureLoaded, settleWithoutPass, forgetUnloadedPass };
}
