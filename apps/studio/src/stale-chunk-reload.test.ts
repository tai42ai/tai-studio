import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

/**
 * These tests exercise the global stale-chunk recovery in isolation. Each test
 * re-imports the module fresh (to reset its in-memory guard) and unregisters the
 * window listeners it installed afterwards, so no cross-test bleed.
 */

const RELOAD_AT_KEY = 'tai-stale-chunk-reload-at';

let reloadSpy: ReturnType<typeof vi.fn>;
/** Listeners the module registered this test, captured so we can remove them. */
let registered: [string, EventListenerOrEventListenerObject][];
/** The spy that captures those listeners. */
let addEventListenerSpy: MockInstance<typeof window.addEventListener>;
/** jsdom's own sessionStorage descriptor, restored after a test overrides it. */
const originalSessionStorage = Object.getOwnPropertyDescriptor(window, 'sessionStorage');

/** Load a pristine module instance and install it, tracking the listeners it adds. */
async function install(): Promise<void> {
  vi.resetModules();
  const { installStaleChunkReload } = await import('./stale-chunk-reload');
  installStaleChunkReload();
}

/** Dispatch Vite's cancelable preload-error event with an Error payload. */
function dispatchPreloadError(
  message = 'Failed to fetch dynamically imported module /a.js',
): Event {
  const event = new Event('vite:preloadError', { cancelable: true });
  Object.assign(event, { payload: new Error(message) });
  window.dispatchEvent(event);
  return event;
}

/** Dispatch an unhandledrejection carrying `reason` (message-string or Error). */
function dispatchRejection(reason: unknown): Event {
  const event = new Event('unhandledrejection', { cancelable: true });
  Object.assign(event, { reason });
  window.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  registered = [];
  window.sessionStorage.clear();
  reloadSpy = vi.fn();
  // jsdom's location.reload is read-only, so stub the whole location object.
  vi.stubGlobal('location', { reload: reloadSpy });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  // Capture every listener the module installs so afterEach can remove it, and
  // prevent accumulation across the suite's repeated install() calls.
  const original = window.addEventListener.bind(window);
  addEventListenerSpy = vi
    .spyOn(window, 'addEventListener')
    .mockImplementation((type, listener, options) => {
      registered.push([type, listener]);
      original(type, listener, options);
    });
});

afterEach(() => {
  addEventListenerSpy.mockRestore();
  for (const [type, listener] of registered) window.removeEventListener(type, listener);
  // Restore jsdom's real sessionStorage if a test overrode it.
  if (originalSessionStorage !== undefined) {
    Object.defineProperty(window, 'sessionStorage', originalSessionStorage);
  }
  window.sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('installStaleChunkReload', () => {
  it('reloads once and prevents Vite from re-throwing on vite:preloadError', async () => {
    await install();
    const event = dispatchPreloadError();
    expect(event.defaultPrevented).toBe(true);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    'Failed to fetch dynamically imported module: https://host/chunk-abc.js', // Chrome
    'error loading dynamically imported module', // Firefox
    'Importing a module script failed.', // Safari
  ])('reloads on a matching unhandledrejection: %s', async (message) => {
    await install();
    const event = dispatchRejection(new Error(message));
    expect(event.defaultPrevented).toBe(true);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('does NOT reload on an unrelated unhandledrejection', async () => {
    await install();
    const event = dispatchRejection(new TypeError('x is not a function'));
    expect(event.defaultPrevented).toBe(false);
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  it('reloads only ONCE for a second qualifying event inside the 60s window', async () => {
    await install();
    dispatchPreloadError();
    dispatchRejection(new Error('Failed to fetch dynamically imported module /b.js'));
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('lets a guard-blocked second failure SURFACE — no preventDefault, no silent swallow', async () => {
    // The genuinely-broken-deploy path: the recovery reload already happened, and the
    // chunk STILL fails. The guard must block the reload AND leave the error visible —
    // an unsuppressed preloadError re-throws (Vite), an unsuppressed rejection stays
    // unhandled — never a silently broken page.
    await install();
    const first = dispatchPreloadError();
    expect(first.defaultPrevented).toBe(true);

    const blockedPreload = dispatchPreloadError(
      'Failed to fetch dynamically imported module /c.js',
    );
    const blockedRejection = dispatchRejection(
      new Error('Failed to fetch dynamically imported module /d.js'),
    );
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(blockedPreload.defaultPrevented).toBe(false);
    expect(blockedRejection.defaultPrevented).toBe(false);
  });

  it('does not reload when sessionStorage throws on read: the guard cannot remember, so the failure surfaces', async () => {
    // A browser that refuses storage for the site (cookies blocked) throws on access.
    // A reload would start a new page life that remembers nothing and reload again.
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      get: () => {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });

    await install();
    const preload = dispatchPreloadError();
    const rejection = dispatchRejection(
      new Error('Failed to fetch dynamically imported module /b.js'),
    );
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(preload.defaultPrevented).toBe(false);
    expect(rejection.defaultPrevented).toBe(false);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('not reloading after vite:preloadError'),
    );
  });

  it('does not reload when sessionStorage refuses the write', async () => {
    const refusing = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
      clear: () => undefined,
    };
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: refusing });

    await install();
    const event = dispatchPreloadError();
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('reloads again once the stored timestamp is older than the 60s window', async () => {
    window.sessionStorage.setItem(RELOAD_AT_KEY, String(Date.now() - 61_000));
    await install();
    dispatchPreloadError();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });
});

describe('recoverFromImportFailure', () => {
  it('reloads once for a caught import failure, then leaves the next one to its caller', async () => {
    vi.resetModules();
    const { recoverFromImportFailure } = await import('./stale-chunk-reload');
    const gone = new TypeError('Failed to fetch dynamically imported module: /plugin/page-old.js');
    expect(recoverFromImportFailure('a failed page', gone)).toBe(true);
    expect(recoverFromImportFailure('a failed page', gone)).toBe(false);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });
});
