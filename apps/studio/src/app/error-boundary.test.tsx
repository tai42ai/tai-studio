/**
 * The route error surface: a plugin page whose lazily loaded file is gone takes the
 * shell's one recovery reload, and past it the error stays on the page.
 */
import type { PluginContext } from '@tai42/studio-sdk';
import { STUDIO_PLUGIN_API_VERSION } from '@tai42/studio-sdk';
import { __resetContributions, __resetPluginHostState } from '@tai42/studio-sdk/testing';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { lazy } from 'react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { okChannels } from './test-capabilities-support';
import { installServer, renderStudio, server } from './test-harness';

installServer();

const GONE = 'Failed to fetch dynamically imported module: https://studio.example/page-old.js';

let reload: Mock<() => void>;

beforeEach(() => {
  __resetContributions();
  __resetPluginHostState();
  reload = vi.fn();
  const { href, origin, pathname, search, hash } = globalThis.location;
  vi.stubGlobal('location', { href, origin, pathname, search, hash, reload });
  // React logs every caught error; the recovery logs its reload.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Open a plugin page whose lazily loaded component rejects with `message`. */
function openPageFailingWith(message: string): void {
  const manifest = {
    name: 'acme',
    version: '1.0.0',
    api_version: STUDIO_PLUGIN_API_VERSION,
    mounts: {},
    entry: 'index.js',
    integrity: { 'index.js': 'sha384-abc' },
    contributions: { tool_panels: {}, pages: ['demo'], settings_tabs: [] },
  };
  server.use(
    http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest] })),
    okChannels,
  );
  const register = (ctx: PluginContext): void => {
    ctx.registerPage({
      path: 'demo',
      title: 'Demo',
      component: lazy(() => Promise.reject(new TypeError(message))),
    });
  };
  renderStudio({
    initialPath: '/plugins/acme/demo',
    sessionKey: 'k-stale',
    importModule: () => Promise.resolve({ register }),
  });
}

describe('RouteErrorComponent', () => {
  it('reloads once for a plugin page whose file is gone, then shows the error', async () => {
    openPageFailingWith(GONE);
    await waitFor(() => {
      expect(reload).toHaveBeenCalledTimes(1);
    });

    // The reloaded page meets the same failure.
    cleanup();
    __resetContributions();
    __resetPluginHostState();
    openPageFailingWith(GONE);
    expect(await screen.findByText(GONE)).toBeInTheDocument();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('shows any other error of a page without a reload', async () => {
    openPageFailingWith('the page broke');
    expect(await screen.findByText('the page broke')).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });
});
