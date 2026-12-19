/**
 * Tests for the OAuth popup flow. The security pins live here: a
 * message is acted on ONLY when origin + source + type all match; any failure is
 * ignored and `completeOAuth` is never called.
 */
import { ApiUnauthorizedError } from '@tai42/api-client';
import { UnauthorizedProvider } from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import {
  failureWithRoll,
  reportHeading,
  ROLL_FAILURE_HEADING,
  ROLL_FAILURE_MESSAGE,
} from '@tai42/test-support';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { act, useState } from 'react';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { FlowAnswer } from './connect-outcome';
import type { PendingAct } from './finish-flow';
import { Notice } from './notice';
import {
  OAUTH_REDIRECT_STORAGE_KEY,
  OAUTH_RESUME_PARAMS,
  type OAuthNotice,
  POPUP_BLOCKED_NO_STATE,
  useOAuthPopup,
  useOAuthRedirectResume,
} from './oauth';
import { UNREADABLE_STASH } from './oauth-callback';
import {
  type FakePopup,
  makeClient,
  makeFakePopup,
  postMessageFrom,
  renderWithProviders,
  signedIn,
  trustedCallback,
} from './test-utils';

/** A starter of the popup flow; `name` tells two starters apart. */
function Harness({
  url,
  name = '',
  onSuccess = () => undefined,
  onFailure = () => undefined,
  pendingAct = null,
  settled = null,
}: {
  url: string;
  name?: string;
  onSuccess?: (answer: FlowAnswer) => void;
  onFailure?: (notice: OAuthNotice) => void;
  pendingAct?: PendingAct | null;
  settled?: OAuthNotice | null;
}): React.ReactNode {
  const oauth = useOAuthPopup({ onSuccess, onFailure, settled });
  return (
    <div>
      <button
        onClick={() => {
          oauth.start(url, pendingAct);
        }}
      >
        {`start${name}`}
      </button>
      <button onClick={oauth.clearNotice}>dismiss</button>
      <div data-testid={`notice${name}`}>
        {oauth.notice ? `${oauth.notice.kind}:${oauth.notice.message}` : ''}
      </div>
      <div data-testid={`pending${name}`}>{String(oauth.pending)}</div>
    </div>
  );
}

function ResumeHarness({
  onSuccess = () => undefined,
  onFailure = () => undefined,
}: {
  onSuccess?: (answer: FlowAnswer, pendingAct: PendingAct | null) => void;
  onFailure?: (notice: OAuthNotice) => void;
}): React.ReactNode {
  const resume = useOAuthRedirectResume({ onSuccess, onFailure });
  return <div data-testid="resuming">{String(resume.resuming)}</div>;
}

function stubOpen(popup: FakePopup | null): void {
  vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.sessionStorage.clear();
});

describe('useOAuthPopup — trusted message', () => {
  it('completes and hands the answer on on a valid message (origin + source + type)', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c1'));
    const onSuccess = vi.fn();
    renderWithProviders(<Harness url="https://provider/auth" onSuccess={onSuccess} />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));
    postMessageFrom(popup, trustedCallback);

    await waitFor(() => {
      expect(completeOAuth).toHaveBeenCalledWith('the-state', 'the-code', undefined, undefined);
    });
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith({
        connectionId: 'c1',
        askHeld: null,
        askClosed: null,
      });
    });
    expect(screen.getByTestId('notice').textContent).toBe('');
    expect(popup.close).toHaveBeenCalled();
  });

  it('reports the reason on a failed result', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi
      .fn()
      .mockResolvedValue({ kind: 'failed', reason: 'token exchange rejected' });
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));
    postMessageFrom(popup, trustedCallback);

    await waitFor(() => {
      expect(screen.getByTestId('notice').textContent).toBe('failed:token exchange rejected');
    });
  });

  it('surfaces a loud error when completeOAuth rejects', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi.fn().mockRejectedValue(new Error('exchange boom'));
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));
    postMessageFrom(popup, trustedCallback);

    await waitFor(() => {
      expect(screen.getByTestId('notice').textContent).toBe('error:exchange boom');
    });
    expect(popup.close).toHaveBeenCalled();
  });

  it('ends the sign-in on a 401 of the completion, and reports it', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const onUnauthorized = vi.fn();
    const completeOAuth = vi.fn().mockRejectedValue(new ApiUnauthorizedError());
    renderWithProviders(
      <UnauthorizedProvider value={onUnauthorized}>
        <Harness url="https://provider/auth" />
      </UnauthorizedProvider>,
      { client: makeClient({ completeOAuth }) },
    );

    fireEvent.click(screen.getByText('start'));
    postMessageFrom(popup, trustedCallback);

    await waitFor(() => {
      expect(screen.getByTestId('notice').textContent).toBe('error:unauthorized');
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('reports cancelled on a cancelled result', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi.fn().mockResolvedValue({ kind: 'cancelled', message: 'user said no' });
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));
    postMessageFrom(popup, { ...trustedCallback, code: null, error: 'access_denied' });

    await waitFor(() => {
      expect(screen.getByTestId('notice').textContent).toBe('cancelled:user said no');
    });
    expect(completeOAuth).toHaveBeenCalledWith('the-state', '', 'access_denied', undefined);
  });
});

describe("useOAuthPopup — the redirect's iss", () => {
  it('hands the iss of a trusted message to the completion call', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c1'));
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));
    postMessageFrom(popup, { ...trustedCallback, iss: 'https://login.example.com' });

    await waitFor(() => {
      expect(completeOAuth).toHaveBeenCalledWith(
        'the-state',
        'the-code',
        undefined,
        'https://login.example.com',
      );
    });
  });

  it('refuses a message whose iss is not a string, as it refuses a malformed code', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c'));
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));
    postMessageFrom(popup, { ...trustedCallback, iss: 42 });
    postMessageFrom(popup, { ...trustedCallback, code: 42 });

    await Promise.resolve();
    expect(completeOAuth).not.toHaveBeenCalled();
    expect(screen.getByTestId('notice').textContent).toBe('');
  });
});

describe('useOAuthPopup — security pin: untrusted messages are ignored', () => {
  it('ignores a message from the WRONG ORIGIN', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c'));
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));
    postMessageFrom(popup, trustedCallback, 'https://evil.example');

    await Promise.resolve();
    expect(completeOAuth).not.toHaveBeenCalled();
    expect(screen.getByTestId('notice').textContent).toBe('');
  });

  it('ignores a message from the WRONG SOURCE (not our popup)', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c'));
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));
    postMessageFrom({ notThePopup: true }, trustedCallback);

    await Promise.resolve();
    expect(completeOAuth).not.toHaveBeenCalled();
    expect(screen.getByTestId('notice').textContent).toBe('');
  });

  it('ignores a message with the WRONG TYPE', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c'));
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));
    postMessageFrom(popup, { ...trustedCallback, type: 'something:else' });

    await Promise.resolve();
    expect(completeOAuth).not.toHaveBeenCalled();
    expect(screen.getByTestId('notice').textContent).toBe('');
  });
});

describe('useOAuthPopup — popup lifecycle', () => {
  it('falls back to a full-page redirect when the popup is blocked (window.open null)', () => {
    // jsdom's `location.assign` is a non-configurable no-op that cannot be spied, so the
    // branch is verified by its observable side effect: the return path is stashed for
    // the callback page (and no popup-blocked error is shown, no completion runs here).
    stubOpen(null);
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const completeOAuth = vi.fn();
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));

    expect(setItemSpy).toHaveBeenCalledWith(
      OAUTH_REDIRECT_STORAGE_KEY,
      JSON.stringify({ path: '/', pendingAct: null }),
    );
    expect(screen.getByTestId('notice').textContent).toBe('');
    expect(completeOAuth).not.toHaveBeenCalled();
  });

  it('stashes the pending share beside the return path when the popup is blocked', () => {
    stubOpen(null);
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    renderWithProviders(<Harness url="https://provider/auth" pendingAct={{ kind: 'share' }} />, {
      client: makeClient({ completeOAuth: vi.fn() }),
    });

    fireEvent.click(screen.getByText('start'));

    expect(setItemSpy).toHaveBeenCalledWith(
      OAUTH_REDIRECT_STORAGE_KEY,
      JSON.stringify({ path: '/', pendingAct: { kind: 'share' } }),
    );
  });

  it('with a pending act, refuses to redirect where the browser keeps no page state', () => {
    stubOpen(null);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      assign,
      pathname: '/',
      search: '',
    } as unknown as Location);
    renderWithProviders(<Harness url="https://provider/auth" pendingAct={{ kind: 'share' }} />, {
      client: makeClient({ completeOAuth: vi.fn() }),
    });

    fireEvent.click(screen.getByText('start'));

    expect(screen.getByTestId('notice').textContent).toBe(`error:${POPUP_BLOCKED_NO_STATE}`);
    expect(assign).not.toHaveBeenCalled();
  });

  it('with no pending act, still redirects where the browser keeps no page state', () => {
    stubOpen(null);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      assign,
      pathname: '/',
      search: '',
    } as unknown as Location);
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth: vi.fn() }),
    });

    fireEvent.click(screen.getByText('start'));

    expect(assign).toHaveBeenCalledWith('https://provider/auth');
    expect(screen.getByTestId('notice').textContent).toBe('');
  });

  it('refuses a non-http(s) URL before the redirect fallback when the popup is blocked', () => {
    // The safe-URL guard runs before window.open, so a javascript: URL never reaches
    // either the popup OR the redirect fallback — nothing is stashed.
    stubOpen(null);
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    renderWithProviders(<Harness url="javascript:alert(1)" />, {
      client: makeClient({ completeOAuth: vi.fn() }),
    });

    fireEvent.click(screen.getByText('start'));

    expect(setItemSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('notice').textContent).toContain('error:');
  });

  it('refuses a non-http(s) authorize URL and never opens a window (XSS guard)', () => {
    const openSpy = vi.spyOn(window, 'open');
    const completeOAuth = vi.fn();
    renderWithProviders(<Harness url="javascript:alert(document.cookie)" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));

    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('notice').textContent).toContain('error:');
    expect(screen.getByTestId('notice')).toHaveTextContent(/invalid authorization URL/i);
    expect(completeOAuth).not.toHaveBeenCalled();
  });

  it('treats a popup closed with NO trusted message as cancelled', () => {
    vi.useFakeTimers();
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi.fn();
    renderWithProviders(<Harness url="https://provider/auth" />, {
      client: makeClient({ completeOAuth }),
    });

    fireEvent.click(screen.getByText('start'));
    popup.closed = true;
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(completeOAuth).not.toHaveBeenCalled();
    expect(screen.getByTestId('notice').textContent).toBe('cancelled:Sign-in cancelled.');
  });
});

describe('useOAuthPopup — a flow outlives the component that started it', () => {
  it('completes once and closes its popup where its starter unmounted before the callback', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c1'));
    const onSuccess = vi.fn();
    const { unmount } = renderWithProviders(
      <Harness url="https://provider/auth" onSuccess={onSuccess} />,
      { client: makeClient({ completeOAuth }) },
    );

    fireEvent.click(screen.getByText('start'));
    unmount();
    postMessageFrom(popup, trustedCallback);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith({
        connectionId: 'c1',
        askHeld: null,
        askClosed: null,
      });
    });
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(popup.close).toHaveBeenCalledTimes(1);
  });

  it('hands a completion that fails after its starter unmounted to onFailure', async () => {
    const popup = makeFakePopup();
    stubOpen(popup);
    const completed = deferred<unknown>();
    const onFailure = vi.fn();
    const { unmount } = renderWithProviders(
      <Harness url="https://provider/auth" onFailure={onFailure} />,
      { client: makeClient({ completeOAuth: vi.fn().mockReturnValue(completed.promise) }) },
    );

    fireEvent.click(screen.getByText('start'));
    postMessageFrom(popup, trustedCallback);
    unmount();
    await act(async () => {
      completed.resolve({ kind: 'failed', reason: 'denied' });
      await completed.promise;
    });

    expect(onFailure).toHaveBeenCalledWith({ kind: 'failed', message: 'denied' });
  });

  it('hands a popup closed after its starter unmounted to onFailure as cancelled', () => {
    vi.useFakeTimers();
    const popup = makeFakePopup();
    stubOpen(popup);
    const onFailure = vi.fn();
    const { unmount } = renderWithProviders(
      <Harness url="https://provider/auth" onFailure={onFailure} />,
      { client: makeClient({ completeOAuth: vi.fn() }) },
    );

    fireEvent.click(screen.getByText('start'));
    unmount();
    popup.closed = true;
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(onFailure).toHaveBeenCalledWith({ kind: 'cancelled', message: 'Sign-in cancelled.' });
  });

  it('hands the notice of an authorize URL it refuses to onFailure', () => {
    const onFailure = vi.fn();
    renderWithProviders(<Harness url="javascript:alert(1)" onFailure={onFailure} />, {
      client: makeClient({ completeOAuth: vi.fn() }),
    });

    fireEvent.click(screen.getByText('start'));

    expect(onFailure).toHaveBeenCalledWith(expect.objectContaining({ kind: 'error' }));
  });
});

describe('useOAuthPopup — one flow per window', () => {
  /** Two starters, A and B, of the window's one named popup. */
  function renderTwoStarters(
    completeOAuth: Mock,
    a: { onSuccess?: (answer: FlowAnswer) => void; onFailure?: (notice: OAuthNotice) => void },
    b: {
      url?: string;
      onSuccess?: (answer: FlowAnswer) => void;
      pendingAct?: PendingAct | null;
    },
  ): FakePopup {
    const popup = makeFakePopup();
    stubOpen(popup);
    renderWithProviders(
      <>
        <Harness url="https://provider/a" name="A" {...a} />
        <Harness url="https://provider/b" name="B" {...b} />
      </>,
      { client: makeClient({ completeOAuth }) },
    );
    return popup;
  }

  it("ends the live flow as cancelled when another starts, and completes the popup's callback once, for the new flow", async () => {
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c1'));
    const a = { onSuccess: vi.fn(), onFailure: vi.fn() };
    const b = { onSuccess: vi.fn() };
    const popup = renderTwoStarters(completeOAuth, a, b);

    fireEvent.click(screen.getByText('startA'));
    fireEvent.click(screen.getByText('startB'));

    expect(screen.getByTestId('noticeA').textContent).toBe('cancelled:Sign-in cancelled.');
    expect(screen.getByTestId('pendingA').textContent).toBe('false');
    expect(screen.getByTestId('pendingB').textContent).toBe('true');
    expect(a.onFailure).toHaveBeenCalledWith({ kind: 'cancelled', message: 'Sign-in cancelled.' });

    postMessageFrom(popup, trustedCallback);
    await waitFor(() => {
      expect(b.onSuccess).toHaveBeenCalledTimes(1);
    });
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(a.onSuccess).not.toHaveBeenCalled();
  });

  it('leaves a completion already running to settle its own flow, and the popup to the new one', async () => {
    const completed = deferred<unknown>();
    const a = { onSuccess: vi.fn(), onFailure: vi.fn() };
    const popup = renderTwoStarters(vi.fn().mockReturnValueOnce(completed.promise), a, {});

    fireEvent.click(screen.getByText('startA'));
    postMessageFrom(popup, trustedCallback);
    fireEvent.click(screen.getByText('startB'));
    await act(async () => {
      completed.resolve(signedIn('c1'));
      await completed.promise;
    });

    expect(a.onSuccess).toHaveBeenCalledTimes(1);
    expect(a.onFailure).not.toHaveBeenCalled();
    expect(popup.close).not.toHaveBeenCalled();
    expect(screen.getByTestId('pendingB').textContent).toBe('true');
  });

  /** B's start, which refuses, then A's popup posting its callback: A's flow completes it. */
  async function refuseBThenAnswerA(
    popup: FakePopup,
    completeOAuth: Mock,
    a: { onSuccess: Mock; onFailure: Mock },
  ): Promise<void> {
    fireEvent.click(screen.getByText('startB'));
    expect(screen.getByTestId('noticeB').textContent).toMatch(/^error:/);
    expect(screen.getByTestId('noticeA').textContent).toBe('');
    expect(screen.getByTestId('pendingA').textContent).toBe('true');
    expect(a.onFailure).not.toHaveBeenCalled();

    postMessageFrom(popup, trustedCallback);
    await waitFor(() => {
      expect(a.onSuccess).toHaveBeenCalledTimes(1);
    });
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(popup.close).toHaveBeenCalledTimes(1);
  }

  it('leaves the live flow as it is where the next start refuses its authorize URL', async () => {
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c1'));
    const a = { onSuccess: vi.fn(), onFailure: vi.fn() };
    const popup = renderTwoStarters(completeOAuth, a, { url: 'javascript:alert(1)' });

    fireEvent.click(screen.getByText('startA'));
    await refuseBThenAnswerA(popup, completeOAuth, a);
  });

  it("leaves the live flow as it is where the next start's popup is blocked and the browser keeps no page state", async () => {
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c1'));
    const a = { onSuccess: vi.fn(), onFailure: vi.fn() };
    const popup = renderTwoStarters(completeOAuth, a, { pendingAct: { kind: 'share' } });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });

    fireEvent.click(screen.getByText('startA'));
    stubOpen(null);
    await refuseBThenAnswerA(popup, completeOAuth, a);

    expect(screen.getByTestId('noticeB').textContent).toBe(`error:${POPUP_BLOCKED_NO_STATE}`);
  });
});

describe('useOAuthPopup — a flow that settled before it mounted', () => {
  const settled: OAuthNotice = { kind: 'failed', message: 'denied' };

  it('shows the settled outcome as its notice from the first render', () => {
    renderWithProviders(<Harness url="https://provider/auth" settled={settled} />, {
      client: makeClient({}),
    });
    expect(screen.getByTestId('notice').textContent).toBe('failed:denied');
  });

  it('clears the settled outcome when a new flow starts', () => {
    stubOpen(makeFakePopup());
    renderWithProviders(<Harness url="https://provider/auth" settled={settled} />, {
      client: makeClient({}),
    });
    fireEvent.click(screen.getByText('start'));
    expect(screen.getByTestId('notice').textContent).toBe('');
  });

  it('clears the settled outcome on its dismiss', () => {
    renderWithProviders(<Harness url="https://provider/auth" settled={settled} />, {
      client: makeClient({}),
    });
    fireEvent.click(screen.getByText('dismiss'));
    expect(screen.getByTestId('notice').textContent).toBe('');
  });
});

describe('useOAuthRedirectResume — completing a redirect flow', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('completes the exchange from the forwarded params, strips them from the URL, and ends resuming', async () => {
    window.history.replaceState(
      null,
      '',
      `/connections?connection=c1&${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const completeOAuth = vi
      .fn()
      .mockResolvedValue({ ...signedIn('c1'), ask_held: 'pick a number first' });
    const onSuccess = vi.fn();
    renderWithProviders(<ResumeHarness onSuccess={onSuccess} />, {
      client: makeClient({ completeOAuth }),
    });

    await waitFor(() => {
      expect(completeOAuth).toHaveBeenCalledWith('st', 'cd', undefined, undefined);
    });
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(
        { connectionId: 'c1', askHeld: 'pick a number first', askClosed: null },
        null,
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId('resuming').textContent).toBe('false');
    });
    // The single-use params are stripped so a reload cannot re-fire the state; the
    // unrelated `connection` param is preserved.
    expect(window.location.search).not.toContain(OAUTH_RESUME_PARAMS.state);
    expect(window.location.search).toContain('connection=c1');
  });

  it('ends the sign-in on a 401 of the completion, and reports it', async () => {
    window.history.replaceState(
      null,
      '',
      `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const onUnauthorized = vi.fn();
    const onFailure = vi.fn();
    const refusal = new ApiUnauthorizedError();
    renderWithProviders(
      <UnauthorizedProvider value={onUnauthorized}>
        <ResumeHarness onFailure={onFailure} />
      </UnauthorizedProvider>,
      { client: makeClient({ completeOAuth: vi.fn().mockRejectedValue(refusal) }) },
    );

    await waitFor(() => {
      expect(onFailure).toHaveBeenCalledWith({
        kind: 'error',
        message: 'unauthorized',
        cause: refusal,
      });
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('hands back the stashed pending act with the answer and clears the stash', async () => {
    window.sessionStorage.setItem(
      OAUTH_REDIRECT_STORAGE_KEY,
      JSON.stringify({ path: '/connections', pendingAct: { kind: 'share' } }),
    );
    window.history.replaceState(
      null,
      '',
      `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c1'));
    const onSuccess = vi.fn();
    renderWithProviders(<ResumeHarness onSuccess={onSuccess} />, {
      client: makeClient({ completeOAuth }),
    });

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(
        { connectionId: 'c1', askHeld: null, askClosed: null },
        { kind: 'share' },
      );
    });
    expect(window.sessionStorage.getItem(OAUTH_REDIRECT_STORAGE_KEY)).toBeNull();
  });

  it('hands a forwarded iss to the completion call and strips it from the URL', async () => {
    window.history.replaceState(
      null,
      '',
      `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd&${OAUTH_RESUME_PARAMS.iss}=${encodeURIComponent('https://login.example.com')}`,
    );
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('c1'));
    renderWithProviders(<ResumeHarness />, { client: makeClient({ completeOAuth }) });

    await waitFor(() => {
      expect(completeOAuth).toHaveBeenCalledWith(
        'st',
        'cd',
        undefined,
        'https://login.example.com',
      );
    });
    expect(window.location.search).not.toContain(OAUTH_RESUME_PARAMS.iss);
  });

  it('is a no-op on a page without the forwarded params', async () => {
    window.history.replaceState(null, '', '/connections');
    const completeOAuth = vi.fn();
    renderWithProviders(<ResumeHarness />, { client: makeClient({ completeOAuth }) });

    await Promise.resolve();
    expect(completeOAuth).not.toHaveBeenCalled();
    expect(screen.getByTestId('resuming').textContent).toBe('false');
  });

  it.each([
    [
      'its sign-in failed',
      () => Promise.resolve({ kind: 'failed', reason: 'token exchange rejected' } as const),
      { kind: 'failed', message: 'token exchange rejected' },
    ],
    [
      'its sign-in was cancelled',
      () => Promise.resolve({ kind: 'cancelled', message: 'user said no' } as const),
      { kind: 'cancelled', message: 'user said no' },
    ],
    [
      'its completion is refused',
      () => Promise.reject(new Error('resume boom')),
      { kind: 'error', message: 'resume boom' },
    ],
  ] as const)(
    'reports the notice once and ends resuming where %s',
    async (_name, completion, notice) => {
      window.history.replaceState(
        null,
        '',
        `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
      );
      const onFailure = vi.fn();
      const onSuccess = vi.fn();
      renderWithProviders(<ResumeHarness onSuccess={onSuccess} onFailure={onFailure} />, {
        client: makeClient({ completeOAuth: vi.fn(completion) }),
      });
      expect(screen.getByTestId('resuming').textContent).toBe('true');

      await waitFor(() => {
        expect(screen.getByTestId('resuming').textContent).toBe('false');
      });
      expect(onFailure).toHaveBeenCalledTimes(1);
      expect(onFailure).toHaveBeenCalledWith(expect.objectContaining(notice));
      expect(onSuccess).not.toHaveBeenCalled();
    },
  );

  it('reports the notice once and ends resuming where its stash cannot be read', async () => {
    window.sessionStorage.setItem(OAUTH_REDIRECT_STORAGE_KEY, 'not json');
    window.history.replaceState(
      null,
      '',
      `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const completeOAuth = vi.fn();
    const onFailure = vi.fn();
    renderWithProviders(<ResumeHarness onFailure={onFailure} />, {
      client: makeClient({ completeOAuth }),
    });

    await waitFor(() => {
      expect(screen.getByTestId('resuming').textContent).toBe('false');
    });
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error', message: UNREADABLE_STASH }),
    );
    expect(completeOAuth).not.toHaveBeenCalled();
  });
});

function ResumeNoticeHarness(): React.ReactNode {
  const [notice, setNotice] = useState<OAuthNotice | null>(null);
  useOAuthRedirectResume({ onSuccess: () => undefined, onFailure: setNotice });
  return notice === null ? null : (
    <Notice notice={notice} onDismiss={vi.fn()} scope="OAuth consent" />
  );
}

describe('a failed sign-in completion that carries a recycle roll', () => {
  it('shows the roll in the notice', async () => {
    window.history.replaceState(
      null,
      '',
      `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const completeOAuth = vi.fn().mockRejectedValue(failureWithRoll());
    renderWithProviders(<ResumeNoticeHarness />, { client: makeClient({ completeOAuth }) });

    expect(
      await screen.findByText(reportHeading(`${ROLL_FAILURE_HEADING} — OAuth consent`)),
    ).toBeInTheDocument();
    expect(screen.getByText(ROLL_FAILURE_MESSAGE)).toBeInTheDocument();
  });
});
