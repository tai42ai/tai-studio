/**
 * The deployment's static OAuth callback page, its script run over a stand-in window: a
 * sign-in goes to the opener that awaits it, else to the page its own stash names, else to
 * the Connectors screen.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://studio.example.com';
const here = dirname(fileURLToPath(import.meta.url));
const script = readFileSync(resolve(here, '../public/oauth-callback.js'), 'utf8');

/** The callback page's opener; `awaits` is whether a sign-in of its page still awaits a callback. */
function openerOf({ awaits, origin = ORIGIN }: { awaits: boolean; origin?: string }) {
  const target = new EventTarget();
  if (awaits) {
    target.addEventListener('tai:oauth:awaited', (event) => {
      event.preventDefault();
    });
  }
  return {
    closed: false,
    location: { origin },
    CustomEvent,
    dispatchEvent: (event: Event) => target.dispatchEvent(event),
    postMessage: vi.fn(),
  };
}

/** Run the page on `search`, as `opener` opened it, with `stash` in its session storage. */
function runCallback({
  search = '?code=cd&state=st',
  opener = null,
  stash = null,
}: {
  search?: string;
  opener?: ReturnType<typeof openerOf> | null;
  stash?: unknown;
} = {}) {
  if (stash !== null) {
    window.sessionStorage.setItem('tai:oauth:redirect-return', JSON.stringify(stash));
  }
  const replace = vi.fn();
  const close = vi.fn();
  runInNewContext(script, {
    window: {
      location: { origin: ORIGIN, search, replace },
      opener,
      close,
      sessionStorage: window.sessionStorage,
    },
    document,
    URL,
    URLSearchParams,
  });
  return { replace, close, status: document.getElementById('status')?.textContent };
}

const FORWARDED = 'tai_oauth_state=st&tai_oauth_code=cd';

beforeEach(() => {
  document.body.innerHTML = '<main id="status">Completing sign-in…</main>';
});

afterEach(() => {
  document.body.innerHTML = '';
  window.sessionStorage.clear();
});

describe('the OAuth callback page in a popup', () => {
  it('hands the result to an opener that awaits it, and closes', () => {
    const opener = openerOf({ awaits: true });
    const { replace, close } = runCallback({ opener });
    expect(opener.postMessage).toHaveBeenCalledExactlyOnceWith(
      { type: 'tai:oauth:callback', code: 'cd', state: 'st', error: null, iss: null, extras: null },
      ORIGIN,
    );
    expect(close).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it('hands on every other parameter of the redirect as it came', () => {
    const opener = openerOf({ awaits: true });
    runCallback({ search: '?state=st&iss=https%3A%2F%2Flogin&install=42&plan=a+b', opener });
    expect(opener.postMessage).toHaveBeenCalledExactlyOnceWith(
      {
        type: 'tai:oauth:callback',
        code: null,
        state: 'st',
        error: null,
        iss: 'https://login',
        extras: { install: '42', plan: 'a b' },
      },
      ORIGIN,
    );
  });

  it('returns to the page its copy of the stash names where its opener awaits none', () => {
    const { replace } = runCallback({
      opener: openerOf({ awaits: false }),
      stash: {
        path: '/connectors?connector=acme_files',
        state: 'st',
        flow: { connector: 'acme_files', ask: null, pendingAct: { kind: 'share' } },
      },
    });
    expect(replace).toHaveBeenCalledExactlyOnceWith(
      `/connectors?connector=acme_files&${FORWARDED}`,
    );
  });

  it('forwards the result to the Connectors screen where its opener awaits none, and stays open', () => {
    const opener = openerOf({ awaits: false });
    const { replace, close } = runCallback({ opener });
    expect(replace).toHaveBeenCalledExactlyOnceWith(`/connectors?${FORWARDED}`);
    expect(opener.postMessage).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('refuses an opener of another origin', () => {
    const opener = openerOf({ awaits: true, origin: 'https://evil.example' });
    const { replace, status } = runCallback({ opener });
    expect(opener.postMessage).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(status).toMatch(/unexpected origin/);
  });
});

describe('the OAuth callback page with no opener', () => {
  const flow = { connector: 'acme_files', ask: null, pendingAct: { kind: 'share' } };

  it('returns to the page its own stash names', () => {
    const { replace } = runCallback({
      stash: { path: '/connectors?connector=acme_files&connect=1', state: 'st', flow },
    });
    expect(replace).toHaveBeenCalledExactlyOnceWith(
      `/connectors?connector=acme_files&connect=1&${FORWARDED}`,
    );
  });

  it("goes to the Connectors screen where the stash is another sign-in's", () => {
    const { replace } = runCallback({
      stash: {
        path: '/connectors?connector=acme_files&connect=1',
        state: 'left-unfinished',
        flow,
      },
    });
    expect(replace).toHaveBeenCalledExactlyOnceWith(`/connectors?${FORWARDED}`);
  });

  it('goes to the Connectors screen where nothing is stashed', () => {
    const { replace } = runCallback();
    expect(replace).toHaveBeenCalledExactlyOnceWith(`/connectors?${FORWARDED}`);
  });

  it('forwards every other parameter of the redirect as it came', () => {
    const { replace } = runCallback({ search: '?code=cd&state=st&install=42&plan=a+b' });
    const [target] = replace.mock.calls[0] as [string];
    const forwarded = new URL(target, ORIGIN).searchParams;
    expect(JSON.parse(forwarded.get('tai_oauth_extras') ?? '')).toEqual({
      install: '42',
      plan: 'a b',
    });
  });

  it('says the sign-in could not be completed where the stash is no record', () => {
    const { replace, status } = runCallback({ stash: 'not a record' });
    expect(replace).not.toHaveBeenCalled();
    expect(status).toMatch(/could not be completed/);
  });
});
