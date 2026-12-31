/**
 * The metadata-driven login renderer: it consumes `GET /api/login/methods` and
 * renders the deployment's sign-in methods (form + button shapes) around the
 * permanent key-paste fallback.
 */
import { __resetContributions } from '@tai42/studio-sdk/testing';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FULL_PROJECTION, installServer, renderStudio, server } from './test-harness';
import { capturingTools, methods, okPlugins, okToolTags, passwordForm } from './test-login-support';

installServer();

beforeEach(() => {
  __resetContributions();
});

describe('login renderer', () => {
  it('renders a form method, POSTs a FLAT body, and signs in with the minted token', async () => {
    const user = userEvent.setup();
    const tools = capturingTools();
    let body: unknown;
    server.use(
      methods({ needs_setup: false, claim_fragment_key: 'claim', methods: [passwordForm] }),
      http.post('*/api/login/password', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ data: { token: 'tai-sess-x', user_id: 'u1' } });
      }),
      okPlugins,
      tools.handler,
      okToolTags,
    );
    const { studio } = renderStudio({ initialPath: '/tools' });

    await user.type(await screen.findByLabelText('Email'), 'a@b.co');
    await user.type(screen.getByLabelText('Password'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });
    expect(body).toEqual({ email: 'a@b.co', password: 'pw' });
    // The minted session token rides the exact key-paste pipeline (x-api-key). The Tools
    // page mounts once its capability projection resolves, so await its first read.
    await waitFor(() => {
      expect(tools.header()).toBe('tai-sess-x');
    });
  });

  it('renders a button method as an anchor with an <img> data-URI icon (never injected SVG)', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1v1H0z"/></svg>';
    server.use(
      methods({
        needs_setup: false,
        claim_fragment_key: 'claim',
        methods: [
          {
            shape: 'button',
            id: 'sso',
            label: 'Continue with SSO',
            icon: svg,
            href: '/api/login/sso/start',
          },
        ],
      }),
    );
    renderStudio({ initialPath: '/login' });

    const link = await screen.findByRole('link', { name: /Continue with SSO/ });
    expect(link).toHaveAttribute('href', '/api/login/sso/start?redirect=%2F');
    const img = link.querySelector('img');
    expect(img?.getAttribute('src')?.startsWith('data:image/svg+xml')).toBe(true);
    // The SVG markup never became live DOM.
    expect(document.querySelector('svg')).toBeNull();
    expect(document.querySelector('path')).toBeNull();
  });

  it('renders an inline error card (not a request) for a method with an off-origin target', async () => {
    server.use(
      methods({
        needs_setup: false,
        claim_fragment_key: 'claim',
        methods: [
          { shape: 'button', id: 'evil', label: 'Off-origin', href: 'https://evil.test/api/x' },
        ],
      }),
    );
    renderStudio({ initialPath: '/login' });

    expect(
      await screen.findByText(/method "evil" declares an invalid target/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Off-origin' })).toBeNull();
  });

  it('empty methods render the key-paste form expanded (today’s screen)', async () => {
    const user = userEvent.setup();
    const tools = capturingTools();
    // The harness default handler already serves empty methods.
    server.use(okPlugins, tools.handler, okToolTags);
    const { studio } = renderStudio({ initialPath: '/tools' });

    const input = await screen.findByLabelText('API key');
    await user.type(input, 'paste-key');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });
    // The key verifies, then signs in; the Tools page reads it one async hop later.
    await waitFor(() => {
      expect(tools.header()).toBe('paste-key');
    });
  });

  it('collapses key-paste behind a toggle when methods exist, then signs in with a pasted key', async () => {
    const user = userEvent.setup();
    const tools = capturingTools();
    server.use(
      methods({
        needs_setup: false,
        claim_fragment_key: 'claim',
        methods: [
          {
            shape: 'button',
            id: 'sso',
            label: 'Continue with SSO',
            href: '/api/login/sso/start',
          },
        ],
      }),
      okPlugins,
      tools.handler,
      okToolTags,
    );
    const { studio } = renderStudio({ initialPath: '/tools' });

    // With a method present the key-paste input is hidden behind the toggle.
    await screen.findByRole('link', { name: 'Continue with SSO' });
    expect(screen.queryByLabelText('API key')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Use an API key instead' }));
    await user.type(await screen.findByLabelText('API key'), 'toggle-key');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });
    await waitFor(() => {
      expect(tools.header()).toBe('toggle-key');
    });
  });

  it('refuses a wrong pasted key inline and never navigates (verified before accepted)', async () => {
    const user = userEvent.setup();
    // The default empty-methods screen renders the key-paste form expanded. The
    // key IS the session credential, so a refused key answers 401 on the identity
    // probe and must surface inline rather than be accepted into a dead end.
    server.use(
      http.get('*/api/auth/me', () => HttpResponse.json({ error: 'bad key' }, { status: 401 })),
    );
    const { studio } = renderStudio({ initialPath: '/tools' });

    await user.type(await screen.findByLabelText('API key'), 'wrong-key');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('That API key was not accepted');
    // Never accepted: no navigation off /login (the returnTo pin intact), and the
    // key never reached the in-memory/sessionStorage store.
    expect(studio.router.state.location.pathname).toBe('/login');
    expect(studio.router.state.location.search).toEqual({ redirect: '/tools' });
    expect(globalThis.sessionStorage.getItem('tai-studio.apiKey')).toBeNull();
  });

  it('a key-paste verification failure (500) shows a generic message AND logs the original', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    server.use(
      http.get('*/api/auth/me', () => HttpResponse.json({ error: 'boom' }, { status: 500 })),
    );
    const { studio } = renderStudio({ initialPath: '/tools' });

    await user.type(await screen.findByLabelText('API key'), 'some-key');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong signing in');
    // The original diagnostic is logged, never swallowed, and the operator stays put.
    expect(spy).toHaveBeenCalled();
    expect(studio.router.state.location.pathname).toBe('/login');
    spy.mockRestore();
  });

  it('needs_setup:false renders the sign-in forms and no setup entry', async () => {
    server.use(
      methods({ needs_setup: false, claim_fragment_key: 'claim', methods: [passwordForm] }),
    );
    renderStudio({ initialPath: '/login' });

    await screen.findByRole('heading', { name: 'Sign in' });
    expect(screen.queryByRole('heading', { name: 'Set up this deployment' })).toBeNull();
    expect(screen.queryByLabelText('Setup token')).toBeNull();
  });

  it('invite mode renders the invite form only with ?invite and merges invite_token into the body', async () => {
    const user = userEvent.setup();
    const inviteForm = {
      shape: 'form',
      id: 'invite',
      title: 'Accept invite',
      purpose: 'invite',
      fields: [{ name: 'password', label: 'Password', secret: true }],
      submit_path: '/api/login/accept-invite',
    };
    const tools = capturingTools();
    let body: unknown;
    server.use(
      methods({ needs_setup: false, claim_fragment_key: 'claim', methods: [inviteForm] }),
      http.post('*/api/login/accept-invite', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ data: { token: 'tai-sess-inv', user_id: 'invitee' } });
      }),
      okPlugins,
      tools.handler,
      okToolTags,
    );
    const { studio } = renderStudio({ initialPath: '/login?invite=tok1' });

    await user.type(await screen.findByLabelText('Password'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Accept invite' }));

    // No redirect was requested, so the login default returnTo is `/`, and the
    // landing route replace-navigates the full projection to the Dashboard.
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/observability');
    });
    expect(body).toEqual({ password: 'pw', invite_token: 'tok1' });
  });

  it('holds a remembered key on an invite link, then enters as the invited person', async () => {
    const tools = capturingTools();
    server.use(
      methods({
        needs_setup: false,
        claim_fragment_key: 'claim',
        methods: [
          {
            shape: 'form',
            id: 'invite',
            title: 'Accept invite',
            purpose: 'invite',
            fields: [{ name: 'password', label: 'New password', secret: true, autocomplete: '' }],
            submit_path: '/api/login/accept-invite',
          },
        ],
      }),
      http.post('*/api/login/accept-invite', () =>
        HttpResponse.json({ data: { token: 'tai-sess-inv', user_id: 'invitee' } }),
      ),
      okPlugins,
      tools.handler,
      okToolTags,
    );
    const user = userEvent.setup();
    const { studio } = renderStudio({
      initialPath: '/login?invite=tok1&redirect=%2Ftools',
      sessionKey: 'remembered-key',
    });

    await user.type(await screen.findByLabelText('New password'), 'pw');
    expect(studio.router.state.location.pathname).toBe('/login');
    await user.click(screen.getByRole('button', { name: 'Accept invite' }));
    await waitFor(() => {
      expect(tools.header()).toBe('tai-sess-inv');
    });
    expect(studio.router.state.location.pathname).toBe('/tools');
  });

  it('enters with an accepted key though the invite was refused while the key was checked', async () => {
    let answerKey = (): void => undefined;
    const keyChecked = new Promise<void>((resolve) => {
      answerKey = resolve;
    });
    const probed = vi.fn();
    const tools = capturingTools();
    server.use(
      methods({
        needs_setup: false,
        claim_fragment_key: 'claim',
        methods: [
          {
            shape: 'form',
            id: 'invite',
            title: 'Accept invite',
            purpose: 'invite',
            fields: [{ name: 'password', label: 'New password', secret: true, autocomplete: '' }],
            submit_path: '/api/login/accept-invite',
          },
        ],
      }),
      http.post('*/api/login/accept-invite', () =>
        HttpResponse.json({ error: 'refused' }, { status: 400 }),
      ),
      http.get('*/api/auth/me', async () => {
        probed();
        await keyChecked;
        return HttpResponse.json({ data: FULL_PROJECTION });
      }),
      okPlugins,
      tools.handler,
      okToolTags,
    );
    const user = userEvent.setup();
    const { studio } = renderStudio({ initialPath: '/login?invite=tok1&redirect=%2Ftools' });

    await user.type(await screen.findByLabelText('New password'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Use an API key instead' }));
    await user.type(screen.getByLabelText('API key'), 'good-key');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(probed).toHaveBeenCalled();
    });
    await user.click(screen.getByRole('button', { name: 'Accept invite' }));
    await screen.findByRole('alert');
    answerKey();
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });
  });

  it('hides an invite form when the login URL carries no invite token', async () => {
    const inviteForm = {
      shape: 'form',
      id: 'invite',
      title: 'Accept invite',
      purpose: 'invite',
      fields: [{ name: 'password', label: 'Password', secret: true }],
      submit_path: '/api/login/accept-invite',
    };
    server.use(
      methods({
        needs_setup: false,
        claim_fragment_key: 'claim',
        methods: [passwordForm, inviteForm],
      }),
    );
    renderStudio({ initialPath: '/login' });

    await screen.findByRole('heading', { name: 'Sign in' });
    expect(screen.queryByRole('heading', { name: 'Accept invite' })).toBeNull();
  });

  it('a login-submit 401 renders inline and never redirect-loops', async () => {
    const user = userEvent.setup();
    server.use(
      methods({ needs_setup: false, claim_fragment_key: 'claim', methods: [passwordForm] }),
      http.post('*/api/login/password', () =>
        HttpResponse.json({ error: 'bad creds' }, { status: 401 }),
      ),
    );
    const { studio } = renderStudio({ initialPath: '/tools' });

    await user.type(await screen.findByLabelText('Email'), 'a@b.co');
    await user.type(screen.getByLabelText('Password'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Sign-in failed — check your credentials.');
    // Still on /login with the returnTo pin preserved — no logout-navigate churn.
    expect(studio.router.state.location.pathname).toBe('/login');
    expect(studio.router.state.location.search).toEqual({ redirect: '/tools' });
  });

  it('passes a 429 rate-limit message through to the inline error surface', async () => {
    const user = userEvent.setup();
    server.use(
      methods({ needs_setup: false, claim_fragment_key: 'claim', methods: [passwordForm] }),
      http.post('*/api/login/password', () =>
        HttpResponse.json(
          { error: 'Too many attempts — try again in 15 minutes' },
          { status: 429 },
        ),
      ),
    );
    renderStudio({ initialPath: '/tools' });

    await user.type(await screen.findByLabelText('Email'), 'a@b.co');
    await user.type(screen.getByLabelText('Password'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByText('Too many attempts — try again in 15 minutes'),
    ).toBeInTheDocument();
  });

  it('a form-submit non-login-failure (500) shows a generic message AND logs the original', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    server.use(
      methods({ needs_setup: false, claim_fragment_key: 'claim', methods: [passwordForm] }),
      http.post('*/api/login/password', () =>
        HttpResponse.json({ error: 'boom' }, { status: 500 }),
      ),
    );
    const { studio } = renderStudio({ initialPath: '/tools' });

    await user.type(await screen.findByLabelText('Email'), 'a@b.co');
    await user.type(screen.getByLabelText('Password'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong signing in');
    // The original diagnostic is logged, never swallowed…
    expect(spy).toHaveBeenCalled();
    // …and the user stays on /login with the returnTo pin intact.
    expect(studio.router.state.location.pathname).toBe('/login');
    expect(studio.router.state.location.search).toEqual({ redirect: '/tools' });
    spy.mockRestore();
  });

  it('a methods-discovery failure shows a loud notice and the expanded key-paste still signs in', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    const tools = capturingTools();
    server.use(
      http.get('*/api/login/methods', () => HttpResponse.json({ error: 'boom' }, { status: 500 })),
      okPlugins,
      tools.handler,
      okToolTags,
    );
    const { studio } = renderStudio({ initialPath: '/tools' });

    expect(await screen.findByText(/Could not load sign-in methods/)).toBeInTheDocument();
    // The original diagnostic is logged, never swallowed.
    expect(spy).toHaveBeenCalled();

    await user.type(await screen.findByLabelText('API key'), 'fallback-key');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });
    await waitFor(() => {
      expect(tools.header()).toBe('fallback-key');
    });
    spy.mockRestore();
  });
});
