/**
 * Auth flow: the credential screen, the returnTo pin, the in-memory
 * default, the sessionStorage opt-in, the 401→/login redirect, and the invariant
 * that localStorage is NEVER written.
 */
import { ApiUnauthorizedError } from '@tai42/api-client';
import { type PluginContext, STUDIO_PLUGIN_API_VERSION } from '@tai42/studio-sdk';
import { __resetContributions } from '@tai42/studio-sdk/testing';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { installServer, renderStudio, server } from './test-harness';

installServer();

beforeEach(() => {
  __resetContributions();
});

const okPlugins = http.get('*/api/plugins', () => HttpResponse.json({ data: [] }));
const okTools = http.get('*/api/tools', () => HttpResponse.json({ data: [] }));
// The tools page additionally reads the per-tool tag map on mount; an empty map
// keeps the flat list (no grouping) while satisfying the strict unhandled-request guard.
const okToolTags = http.get('*/api/tools/tags', () => HttpResponse.json({ data: [] }));

async function signIn(key: string): Promise<void> {
  const user = userEvent.setup();
  const input = await screen.findByLabelText('API key');
  await user.type(input, key);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('auth flow', () => {
  it('in-memory default: an unauthenticated data route redirects to /login capturing returnTo', async () => {
    const { studio } = renderStudio({ initialPath: '/tools' });

    await screen.findByLabelText('API key');
    expect(studio.router.state.location.pathname).toBe('/login');
    expect(studio.router.state.location.search).toEqual({ redirect: '/tools' });
  });

  it('paste-key success lands on the captured returnTo', async () => {
    server.use(okPlugins, okTools, okToolTags);
    const { studio } = renderStudio({ initialPath: '/tools' });

    await signIn('secret-key');

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });
  });

  it('a 401 from a data route routes back to /login', async () => {
    server.use(
      okPlugins,
      http.get('*/api/tools', () => HttpResponse.json({ error: 'unauthorized' }, { status: 401 })),
      okToolTags,
    );
    const { studio } = renderStudio({ initialPath: '/tools', sessionKey: 'expired-key' });

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
  });

  it('a 401 to a client call made outside the query cache routes back to /login', async () => {
    server.use(okPlugins, okTools, okToolTags);
    const { studio } = renderStudio({ initialPath: '/tools', sessionKey: 'expired-key' });
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });

    // A route no query of the page reads, so the bare call alone answers 401.
    server.use(
      http.get('*/api/auth/principals', () =>
        HttpResponse.json({ error: 'unauthorized' }, { status: 401 }),
      ),
    );
    await act(async () => {
      await expect(studio.apiClient.listPrincipals()).rejects.toBeInstanceOf(ApiUnauthorizedError);
    });

    await screen.findByLabelText('API key');
    expect(studio.router.state.location.pathname).toBe('/login');
    expect(studio.router.state.location.search).toEqual({ redirect: '/tools' });
  });

  it('a late 401 to an earlier key leaves the newer sign-in alone', async () => {
    const unauthorized = () => HttpResponse.json({ error: 'unauthorized' }, { status: 401 });
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tagKeys: (string | null)[] = [];
    server.use(
      okPlugins,
      http.get('*/api/tools', ({ request }) =>
        request.headers.get('x-api-key') === 'old-key'
          ? unauthorized()
          : HttpResponse.json({ data: [] }),
      ),
      http.get('*/api/tools/tags', async ({ request }) => {
        const key = request.headers.get('x-api-key');
        tagKeys.push(key);
        if (key !== 'old-key') return HttpResponse.json({ data: [] });
        await held;
        return unauthorized();
      }),
    );
    const { studio } = renderStudio({ initialPath: '/tools', sessionKey: 'old-key' });
    const lateCall = studio.apiClient.listToolTags();
    await signIn('new-key');
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });

    await act(async () => {
      release();
      await expect(lateCall).rejects.toBeInstanceOf(ApiUnauthorizedError);
    });

    await act(async () => {
      await studio.apiClient.listToolTags();
    });
    expect(tagKeys.at(-1)).toBe('new-key');
    expect(studio.router.state.location.pathname).toBe('/tools');
  });

  it('signing in replaces /login in history, so Back never returns to the credential screen', async () => {
    server.use(okPlugins, okTools, okToolTags);
    const { studio } = renderStudio({ initialPath: '/tools' });

    await signIn('secret-key');

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });
    // The guard's redirect replaced `/tools` with `/login`; the post-sign-in
    // navigation replaces `/login` with the destination. A push would leave
    // `/login` one step back, and Back would land there only to be sent forward.
    expect(studio.router.history.length).toBe(1);
    expect(studio.router.history.canGoBack()).toBe(false);
  });

  it('a 401 replaces the failing route with /login, so Back never re-enters the redirect', async () => {
    server.use(
      okPlugins,
      http.get('*/api/tools', () => HttpResponse.json({ error: 'unauthorized' }, { status: 401 })),
      okToolTags,
    );
    const { studio } = renderStudio({ initialPath: '/tools', sessionKey: 'expired-key' });

    await screen.findByLabelText('API key');
    expect(studio.router.state.location.pathname).toBe('/login');
    expect(studio.router.state.location.search).toEqual({ redirect: '/tools' });
    // A push would leave the guarded `/tools` one step back; with the credential
    // cleared, Back would hit the guard and be redirected straight to `/login` again.
    expect(studio.router.history.length).toBe(1);
    expect(studio.router.history.canGoBack()).toBe(false);
  });

  it('sessionStorage opt-in survives a reload (a fresh shell reads the credential)', async () => {
    server.use(okPlugins, okTools, okToolTags);
    // A prior "remember" opt-in persisted the key; a fresh shell instance mounts.
    const { studio } = renderStudio({ initialPath: '/tools', sessionKey: 'remembered-key' });

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });
    expect(screen.queryByLabelText('API key')).toBeNull();
  });

  it('NEVER writes localStorage — even with "remember on this device" checked', async () => {
    server.use(okPlugins, okTools, okToolTags);
    // Install a fully-spied localStorage so the invariant is asserted deterministically
    // (this runtime does not otherwise expose a global localStorage).
    const setItem = vi.fn();
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        setItem,
        getItem: () => null,
        removeItem: () => undefined,
        clear: () => undefined,
        key: () => null,
        length: 0,
      },
    });

    try {
      const user = userEvent.setup();
      renderStudio({ initialPath: '/tools' });

      const input = await screen.findByLabelText('API key');
      await user.type(input, 'remember-me-key');
      await user.click(screen.getByLabelText(/Remember on this device/));
      await user.click(screen.getByRole('button', { name: 'Sign in' }));

      await waitFor(() => {
        expect(globalThis.sessionStorage.getItem('tai-studio.apiKey')).toBe('remember-me-key');
      });
      expect(setItem).not.toHaveBeenCalled();
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });

  it('returnTo pin: a cold deep link redirects to /login and returns there after auth', async () => {
    server.use(
      http.get('*/api/plugins', () =>
        HttpResponse.json({
          data: [
            {
              name: 'acme',
              version: '1.0.0',
              api_version: STUDIO_PLUGIN_API_VERSION,
              mounts: {},
              entry: 'index.js',
              integrity: { 'index.js': 'sha384-abc' },
              contributions: { tool_panels: {}, pages: ['dashboard'], settings_tabs: [] },
            },
          ],
        }),
      ),
    );

    const importModule = vi.fn((_url: string) =>
      Promise.resolve({
        register: (ctx: PluginContext) => {
          ctx.registerPage({
            path: 'dashboard',
            title: 'Dashboard',
            component: () => <div>acme dashboard</div>,
          });
        },
      }),
    );

    const { studio } = renderStudio({
      initialPath: '/plugins/acme/dashboard',
      importModule,
    });

    // Cold deep link → bounced to /login with the requested location as returnTo.
    await screen.findByLabelText('API key');
    expect(studio.router.state.location.pathname).toBe('/login');
    expect(studio.router.state.location.search).toEqual({ redirect: '/plugins/acme/dashboard' });

    await signIn('deep-link-key');

    // …and after auth the operator lands back on the originally-requested page.
    expect(await screen.findByText('acme dashboard')).toBeInTheDocument();
    expect(studio.router.state.location.pathname).toBe('/plugins/acme/dashboard');
  });
});
