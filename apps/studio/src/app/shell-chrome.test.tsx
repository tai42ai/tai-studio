/**
 * Shell chrome behaviors: the globally-mounted interactions badge gates on the projection (never
 * opens a stream the server would deny), and sign-out revokes the server session before
 * clearing local auth (quiet on the expected 404, loud on a real failure or no answer in time),
 * then sends the browser to the identity provider's end-session URL when the logout result
 * carries one.
 */
import type { ApiClient } from '@tai42/api-client';
import type { PluginContext } from '@tai42/studio-sdk';
import { DirtyGuardBoundary, STUDIO_PLUGIN_API_VERSION, useRegisterDirty } from '@tai42/studio-sdk';
import { __resetContributions, __resetPluginHostState } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { meHandler, okChannels, okPlugins, scoped } from './test-capabilities-support';
import { installServer, renderStudio, server } from './test-harness';

installServer();

beforeEach(() => {
  __resetContributions();
  __resetPluginHostState();
});

describe('interactions badge gating', () => {
  const okTools = http.get('*/api/tools', () => HttpResponse.json({ data: ['echo'] }));
  const okToolTags = http.get('*/api/tools/tags', () => HttpResponse.json({ data: [] }));

  /** An inert interactions stream whose open can be observed. */
  function streamSpy(): Mock<ApiClient['streamInteractions']> {
    async function* empty(): AsyncGenerator<never> {
      // no frames
    }
    return vi.fn<ApiClient['streamInteractions']>(() => Promise.resolve(empty()));
  }

  it('a scoped session WITHOUT interactions access never opens the SSE', async () => {
    server.use(meHandler(scoped(['/api/tools'])), okTools, okToolTags);
    const streamInteractions = streamSpy();
    renderStudio({ initialPath: '/tools', sessionKey: 'k-cap', streamInteractions });

    // The scoped nav has rendered (Tools is covered) — the badge would have mounted
    // by now had it not been gated.
    await screen.findByRole('link', { name: 'Tools' });
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Settings' })).toBeInTheDocument();
    });
    expect(streamInteractions).not.toHaveBeenCalled();
    expect(screen.queryByTestId('interactions-badge')).toBeNull();
  });

  it('a session WITH interactions access mounts the badge and opens the SSE', async () => {
    server.use(meHandler(scoped(['/api/tools', '/api/interactions'])), okTools, okToolTags);
    const streamInteractions = streamSpy();
    renderStudio({ initialPath: '/tools', sessionKey: 'k-cap', streamInteractions });

    await screen.findByRole('link', { name: 'Tools' });
    await waitFor(() => {
      expect(streamInteractions).toHaveBeenCalled();
    });
  });
});

describe('sign-out', () => {
  function logoutHandler(
    status: number,
    body: Record<string, unknown>,
  ): { handler: ReturnType<typeof http.post>; calls: () => number } {
    let calls = 0;
    const handler = http.post('*/api/auth/logout', () => {
      calls += 1;
      return HttpResponse.json(body, { status });
    });
    return { handler, calls: () => calls };
  }

  const END_SESSION_URL =
    'https://issuer.example/logout?id_token_hint=t&post_logout_redirect_uri=https%3A%2F%2Fstudio.example%2Flogin';

  // jsdom cannot navigate, so `location` is replaced by a stub carrying the real URL
  // parts and an `assign` that records each call together with the session key
  // remembered at that moment.
  let assign: Mock<(url: string) => void>;
  let keyAtAssign: (string | null)[];
  beforeEach(() => {
    keyAtAssign = [];
    assign = vi.fn((_url: string) => {
      keyAtAssign.push(globalThis.sessionStorage.getItem('tai-studio.apiKey'));
    });
    const { href, origin, pathname, search, hash } = globalThis.location;
    vi.stubGlobal('location', { href, origin, pathname, search, hash, assign });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('revokes server-side then clears local auth on a 200 {revoked}', async () => {
    const logout = logoutHandler(200, { data: { revoked: true } });
    server.use(logout.handler, okPlugins, okChannels);
    const user = userEvent.setup();
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
    expect(logout.calls()).toBe(1);
    // Local credential cleared: the remembered session key is gone.
    expect(globalThis.sessionStorage.getItem('tai-studio.apiKey')).toBeNull();
    // No end-session URL: the browser stays on the Studio's own login screen.
    expect(assign).not.toHaveBeenCalled();
  });

  it('sends the browser to the end-session URL after clearing local auth', async () => {
    const logout = logoutHandler(200, {
      data: { revoked: true, end_session_url: END_SESSION_URL },
    });
    server.use(logout.handler, okPlugins, okChannels);
    const user = userEvent.setup();
    renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith(END_SESSION_URL);
    });
    expect(assign).toHaveBeenCalledTimes(1);
    expect(logout.calls()).toBe(1);
    // The local credential was already gone when the page left.
    expect(keyAtAssign).toEqual([null]);
  });

  it('the landing sign-out escape (access failed to load) revokes server-side too', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const logout = logoutHandler(200, { data: { revoked: true } });
    server.use(
      http.get('*/api/auth/me', () => HttpResponse.json({ error: 'boom' }, { status: 500 })),
      logout.handler,
      okPlugins,
      okChannels,
    );
    const user = userEvent.setup();
    const { studio } = renderStudio({ initialPath: '/', sessionKey: 'k-cap' });

    const message = await screen.findByText(
      /Your access could not be loaded\. Retry to reload, or sign out/,
    );
    const landing = message.closest('.tai-stack');
    if (!(landing instanceof HTMLElement)) throw new Error('landing error stack not found');
    await user.click(within(landing).getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
    expect(logout.calls()).toBe(1);
    expect(globalThis.sessionStorage.getItem('tai-studio.apiKey')).toBeNull();
    expect(assign).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('the landing sign-out escape sends the browser to the end-session URL too', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const logout = logoutHandler(200, {
      data: { revoked: true, end_session_url: END_SESSION_URL },
    });
    server.use(
      http.get('*/api/auth/me', () => HttpResponse.json({ error: 'boom' }, { status: 500 })),
      logout.handler,
      okPlugins,
      okChannels,
    );
    const user = userEvent.setup();
    renderStudio({ initialPath: '/', sessionKey: 'k-cap' });

    const message = await screen.findByText(
      /Your access could not be loaded\. Retry to reload, or sign out/,
    );
    const landing = message.closest('.tai-stack');
    if (!(landing instanceof HTMLElement)) throw new Error('landing error stack not found');
    await user.click(within(landing).getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith(END_SESSION_URL);
    });
    expect(logout.calls()).toBe(1);
    expect(keyAtAssign).toEqual([null]);
    spy.mockRestore();
  });

  it('stays QUIET on the expected 404 (a plain key has no session) and still clears', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const logout = logoutHandler(404, { error: 'no session to revoke' });
    server.use(logout.handler, okPlugins, okChannels);
    const user = userEvent.setup();
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
    expect(logout.calls()).toBe(1);
    // A 404 is expected, not a failure — never a loud log.
    expect(spy).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('surfaces a real (5xx) revoke failure LOUDLY, but still clears local auth', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const logout = logoutHandler(500, { error: 'revoke exploded' });
    server.use(logout.handler, okPlugins, okChannels);
    const user = userEvent.setup();
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
    // The diagnostic is logged (a real session may not have revoked), never swallowed.
    expect(spy).toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('surfaces a non-blocking one-shot notice on the login screen after a failed revoke', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const logout = logoutHandler(500, { error: 'revoke exploded' });
    server.use(logout.handler, okPlugins, okChannels);
    const user = userEvent.setup();
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
    // The login screen shows the inline, non-blocking sign-out notice…
    const notice = await screen.findByText(/the server session may still be active/i);
    expect(notice).toBeInTheDocument();
    expect(notice).toHaveAttribute('role', 'status');
    // …and it is one-shot: the flag has been read and cleared.
    expect(globalThis.sessionStorage.getItem('tai-studio.signout-notice')).toBeNull();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('signs out with the notice when the server never answers', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let asked = 0;
    server.use(
      http.post('*/api/auth/logout', () => {
        asked += 1;
        return new Promise<Response>(() => undefined);
      }),
      okPlugins,
      okChannels,
    );
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });
    const button = await screen.findByRole('button', { name: 'Sign out' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    try {
      fireEvent.click(button);
      await waitFor(() => {
        expect(asked).toBe(1);
      });
      await vi.advanceTimersByTimeAsync(4_000);
      expect(studio.router.state.location.pathname).toBe('/interactions');
      await vi.advanceTimersByTimeAsync(1_000);
    } finally {
      vi.useRealTimers();
    }

    expect(await screen.findByText(/the server session may still be active/i)).toBeInTheDocument();
    expect(studio.router.state.location.pathname).toBe('/login');
    expect(globalThis.sessionStorage.getItem('tai-studio.apiKey')).toBeNull();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  describe('over unsaved changes', () => {
    function DirtyForm() {
      useRegisterDirty(true);
      return <div>half-written form</div>;
    }

    async function pressSignOut(
      logout: ReturnType<typeof logoutHandler>,
    ): Promise<ReturnType<typeof renderStudio>> {
      const manifest = {
        name: 'acme',
        version: '1.0.0',
        api_version: STUDIO_PLUGIN_API_VERSION,
        mounts: {},
        entry: 'index.js',
        integrity: { 'index.js': 'sha384-abc' },
        contributions: { tool_panels: {}, pages: ['form'], settings_tabs: [] },
      };
      server.use(
        logout.handler,
        http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest] })),
        okChannels,
      );
      const register = (ctx: PluginContext): void => {
        ctx.registerPage({
          path: 'form',
          title: 'Form',
          component: () => (
            <DirtyGuardBoundary>
              <DirtyForm />
            </DirtyGuardBoundary>
          ),
        });
      };
      const view = renderStudio({
        initialPath: '/plugins/acme/form',
        sessionKey: 'k-cap',
        importModule: () => Promise.resolve({ register }),
      });
      await screen.findByText('half-written form');
      await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      return view;
    }

    it('asks first, and staying sends nothing and keeps the session', async () => {
      const logout = logoutHandler(200, { data: { revoked: true } });
      const { studio } = await pressSignOut(logout);

      const dialog = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' });
      await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(logout.calls()).toBe(0);
      expect(studio.router.state.location.pathname).toBe('/plugins/acme/form');
      expect(globalThis.sessionStorage.getItem('tai-studio.apiKey')).toBe('k-cap');
      expect(screen.getByText('half-written form')).toBeInTheDocument();
    });

    it('signs out once the changes are discarded, and the browser asks no second time', async () => {
      const logout = logoutHandler(200, {
        data: { revoked: true, end_session_url: END_SESSION_URL },
      });
      let promptedAtAssign: boolean | undefined;
      assign.mockImplementation(() => {
        promptedAtAssign = !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
      });
      await pressSignOut(logout);

      const dialog = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' });
      await userEvent.click(within(dialog).getByRole('button', { name: 'Discard changes' }));

      await waitFor(() => {
        expect(assign).toHaveBeenCalledWith(END_SESSION_URL);
      });
      expect(logout.calls()).toBe(1);
      expect(promptedAtAssign).toBe(false);
    });
  });

  it('shows no sign-out notice on the login screen when the revoke succeeded', async () => {
    const logout = logoutHandler(200, { data: { revoked: true } });
    server.use(logout.handler, okPlugins, okChannels);
    const user = userEvent.setup();
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
    // A clean sign-out leaves no notice behind.
    await screen.findByRole('heading', { name: 'Sign in to the Studio' });
    expect(screen.queryByText(/the server session may still be active/i)).toBeNull();
  });
});
