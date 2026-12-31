/**
 * The consent page over the real shell: who is sent to sign in, what each answer of the
 * sign-in request's routes shows, and where the browser goes after a decision.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { type HarnessResult, installServer, renderStudio, server, signIn } from './test-harness';

installServer();

const PAGE = '/authorize?request=req-1';
const ROUTE = '*/api/login/oauth/request/req-1';
const REQUEST = {
  client_name: 'Acme Editor',
  redirect_host: 'localhost:4000',
  resource: 'https://studio.example/app/reports',
};
const KEY_REFUSAL = 'An API key cannot authorize an app.';

/** The request's read, answered by each of `answers` in turn, the last one from then on. */
function serveRead(...answers: (() => Response)[]): { reads: () => number } {
  let reads = 0;
  server.use(
    http.get(ROUTE, () => {
      const answer = answers[Math.min(reads, answers.length - 1)];
      reads += 1;
      return answer?.();
    }),
  );
  return { reads: () => reads };
}

const asked = (): Response => HttpResponse.json({ data: REQUEST });
const failure = (error: string, status: number) => (): Response =>
  HttpResponse.json({ error }, { status });

/** One decision's route, answered once `release` is called. */
function heldDecision(decision: 'approve' | 'deny', answer: () => Response): () => void {
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.post(`${ROUTE}/${decision}`, async () => {
      await held;
      return answer();
    }),
  );
  return () => {
    release();
  };
}

const open = (): HarnessResult => renderStudio({ initialPath: PAGE, sessionKey: 'k-person' });

const button = (name: string): HTMLElement => screen.getByRole('button', { name });
const buttonNames = (): string[] =>
  screen.getAllByRole('button').map((control) => control.textContent);

describe('the consent page', () => {
  // jsdom cannot navigate, so `location` is a stub whose `assign` records each call.
  let assign: Mock<(url: string) => void>;
  beforeEach(() => {
    assign = vi.fn();
    const { href, origin, pathname, search, hash } = globalThis.location;
    vi.stubGlobal('location', { href, origin, pathname, search, hash, assign });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends a signed-out person to sign in and takes them back', async () => {
    const { reads } = serveRead(asked);
    const { studio } = renderStudio({ initialPath: PAGE });

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
    expect(studio.router.state.location.search).toEqual({ redirect: PAGE });
    expect(reads()).toBe(0);

    await signIn('k-person');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Authorize Acme Editor' }),
    ).toBeInTheDocument();
    expect(studio.router.state.location.href).toBe(PAGE);
  });

  it('says it is loading while the request is read, then asks', async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(ROUTE, async () => {
        await held;
        return asked();
      }),
    );
    open();

    expect(await screen.findByText('Loading the sign-in request…')).toBeInTheDocument();
    release();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Authorize Acme Editor' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Acme Editor wants to connect to this deployment as you.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'It will use the endpoint /app/reports. After you authorize, your browser returns to localhost:4000.',
      ),
    ).toBeInTheDocument();
    expect(buttonNames()).toEqual(['Authorize', 'Cancel']);
    expect(button('Authorize')).toHaveClass('tai-btn-primary');
    expect(button('Cancel')).toHaveClass('tai-btn-secondary');
  });

  it('reaches Authorize, then Cancel, by Tab, with nothing focused on load', async () => {
    serveRead(asked);
    const user = userEvent.setup();
    open();
    await screen.findByRole('button', { name: 'Authorize' });

    expect(document.body).toHaveFocus();
    await user.tab();
    expect(button('Authorize')).toHaveFocus();
    await user.tab();
    expect(button('Cancel')).toHaveFocus();
  });

  it.each([
    ['approve', 'Authorize', 'Authorizing…', 'Cancel'],
    ['deny', 'Cancel', 'Cancelling…', 'Authorize'],
  ] as const)(
    'holds both buttons while %s is out, then sends the browser on',
    async (decision, pressed, inFlight, other) => {
      serveRead(asked);
      const target = `http://localhost:4000/callback?${decision}`;
      const release = heldDecision(decision, () =>
        HttpResponse.json({ data: { redirect_to: target } }),
      );
      const user = userEvent.setup();
      open();

      await user.click(await screen.findByRole('button', { name: pressed }));
      expect(await screen.findByRole('button', { name: inFlight })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      expect(button(other)).toBeDisabled();
      expect(
        screen.getByRole('heading', { level: 1, name: 'Authorize Acme Editor' }),
      ).toBeInTheDocument();
      expect(assign).not.toHaveBeenCalled();

      release();
      expect(await screen.findByText('Returning to Acme Editor…')).toBeInTheDocument();
      expect(assign.mock.calls).toEqual([[target]]);
      expect(screen.queryByRole('button')).toBeNull();
    },
  );

  it('does not read the request again when the window takes the focus back', async () => {
    const { reads } = serveRead(asked, failure('unknown request', 404));
    open();
    await screen.findByRole('button', { name: 'Authorize' });

    window.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(reads()).toBe(1);
    expect(button('Authorize')).toBeInTheDocument();
  });

  async function expectEnded(): Promise<void> {
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This sign-in request has ended' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('It expired or was already answered. Go back to the app and sign in again.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getAllByRole('link')).toEqual([
      screen.getByRole('link', { name: 'Go to the Studio' }),
    ]);
  }

  it('says the request has ended on a 404 read, and leads to the Studio', async () => {
    serveRead(failure('unknown request', 404));
    const user = userEvent.setup();
    const { studio } = open();

    await expectEnded();
    await user.tab();
    const home = screen.getByRole('link', { name: 'Go to the Studio' });
    expect(home).toHaveFocus();
    await user.click(home);
    // The sign-in is kept: the landing route goes on to the first page.
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/observability');
    });
  });

  it('says the request has ended on a 404 decision', async () => {
    serveRead(asked);
    server.use(http.post(`${ROUTE}/approve`, failure('unknown request', 404)));
    const user = userEvent.setup();
    open();

    await user.click(await screen.findByRole('button', { name: 'Authorize' }));
    await expectEnded();
    expect(assign).not.toHaveBeenCalled();
  });

  it.each(['/authorize', '/authorize?request='])(
    'says the request has ended at %s, with no call made',
    async (path) => {
      const called = vi.fn();
      server.use(
        http.get('*/api/login/oauth/*', () => {
          called();
          return asked();
        }),
      );
      renderStudio({ initialPath: path, sessionKey: 'k-person' });

      await expectEnded();
      expect(called).not.toHaveBeenCalled();
    },
  );

  async function expectRefused(message: string): Promise<void> {
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: "You can't authorize apps with this sign-in",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(
      screen.getByText('Sign out, then sign in with an account that may use this deployment.'),
    ).toBeInTheDocument();
    expect(buttonNames()).toEqual(['Sign out']);
  }

  it('shows a refused read with its message and Sign out alone', async () => {
    serveRead(failure(KEY_REFUSAL, 403));
    open();
    await expectRefused(KEY_REFUSAL);
  });

  it.each([
    ['approve', 'Authorize'],
    ['deny', 'Cancel'],
  ])('shows a refused %s with its message and Sign out alone', async (decision, pressed) => {
    serveRead(asked);
    server.use(http.post(`${ROUTE}/${decision}`, failure('Forbidden', 403)));
    const user = userEvent.setup();
    open();

    await user.click(await screen.findByRole('button', { name: pressed }));
    await expectRefused('Forbidden');
  });

  it('signs out to the sign-in page with this page as its return, the logout refused', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    serveRead(failure('Forbidden', 403));
    server.use(http.post('*/api/auth/logout', failure('Forbidden', 403)));
    const user = userEvent.setup();
    const { studio } = open();

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
    expect(studio.router.state.location.search).toEqual({ redirect: PAGE });
    expect(globalThis.sessionStorage.getItem('tai-studio.apiKey')).toBeNull();
    spy.mockRestore();
  });

  it('sends a person whose credential is dead to sign in, with this page as the return', async () => {
    serveRead(failure('unauthorized', 401));
    const { studio } = open();

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
    expect(studio.router.state.location.search).toEqual({ redirect: PAGE });
  });

  it.each([
    ['a 5xx', failure('the store is down', 503), 'the store is down'],
    // The words of a failed fetch are the runtime's own.
    ['a network error', () => HttpResponse.error(), /failed to fetch|fetch failed/i],
  ])('shows %s at the read with its message, and Retry reads again', async (_name, fail, text) => {
    const { reads } = serveRead(fail, asked);
    const user = userEvent.setup();
    open();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong');
    expect(alert).toHaveTextContent(text);
    expect(screen.getByRole('heading', { level: 1, name: 'Authorize' })).toBeInTheDocument();
    expect(buttonNames()).toEqual(['Retry']);

    await user.click(button('Retry'));
    expect(await screen.findByRole('button', { name: 'Authorize' })).toBeInTheDocument();
    expect(reads()).toBe(2);
  });

  it('shows a failed decision above the enabled buttons, which decide again', async () => {
    serveRead(asked);
    server.use(
      http.post(`${ROUTE}/approve`, failure('the store is down', 503), { once: true }),
      http.post(`${ROUTE}/approve`, () =>
        HttpResponse.json({ data: { redirect_to: 'http://localhost:4000/callback' } }),
      ),
    );
    const user = userEvent.setup();
    open();

    await user.click(await screen.findByRole('button', { name: 'Authorize' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('the store is down');
    expect(within(alert).queryByRole('button')).toBeNull();
    expect(
      alert.compareDocumentPosition(button('Authorize')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(buttonNames()).toEqual(['Authorize', 'Cancel']);
    expect(button('Authorize')).not.toHaveAttribute('aria-disabled');
    expect(button('Cancel')).toBeEnabled();

    await user.click(button('Authorize'));
    await waitFor(() => {
      expect(assign.mock.calls).toEqual([['http://localhost:4000/callback']]);
    });
  });
});
