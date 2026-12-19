import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { deadCredential } from './test-dead-credential';
import { UnauthorizedProvider, useRouteUnauthorized } from './useUnauthorized';

function renderRoute(handler: () => void) {
  const { result } = renderHook(() => useRouteUnauthorized(), {
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <UnauthorizedProvider value={handler}>{children}</UnauthorizedProvider>
    ),
  });
  return result.current;
}

describe('useRouteUnauthorized', () => {
  it('hands a landed write its answer, calling no handler', async () => {
    const handler = vi.fn();
    await expect(renderRoute(handler)(() => Promise.resolve('landed'))).resolves.toBe('landed');
    expect(handler).not.toHaveBeenCalled();
  });

  it("calls the app's handler once on a 401, and still rejects with it", async () => {
    const handler = vi.fn();
    const dead = deadCredential();
    await expect(renderRoute(handler)(() => Promise.reject(dead))).rejects.toBe(dead);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('rejects with any other refusal alone', async () => {
    const handler = vi.fn();
    const refusal = Object.assign(new Error('forbidden'), { name: 'ApiError', status: 403 });
    await expect(renderRoute(handler)(() => Promise.reject(refusal))).rejects.toBe(refusal);
    expect(handler).not.toHaveBeenCalled();
  });

  it('rejects with what the write raises before it sends', async () => {
    const raised = new Error('URL path segment must not be empty');
    await expect(
      renderRoute(vi.fn())(() => {
        throw raised;
      }),
    ).rejects.toBe(raised);
  });

  it('needs no provider: the 401 is the rejection alone', async () => {
    const { result } = renderHook(() => useRouteUnauthorized());
    const dead = deadCredential();
    await expect(result.current(() => Promise.reject(dead))).rejects.toBe(dead);
  });

  describe('where the handler raises', () => {
    const unhandled = vi.fn<(reason: unknown) => void>();
    let runners: NodeJS.UnhandledRejectionListener[] = [];

    // The runner fails a test run on an unhandled rejection; here that rejection is the result.
    beforeEach(() => {
      runners = process.listeners('unhandledRejection');
      process.removeAllListeners('unhandledRejection');
      process.on('unhandledRejection', unhandled);
    });
    afterEach(() => {
      process.removeAllListeners('unhandledRejection');
      for (const listener of runners) process.on('unhandledRejection', listener);
    });

    it("rejects with the write's 401, the handler's error surfacing by itself", async () => {
      const raised = new Error('no router');
      const dead = deadCredential();
      const route = renderRoute(() => {
        throw raised;
      });
      await expect(route(() => Promise.reject(dead))).rejects.toBe(dead);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(unhandled.mock.calls.map(([reason]) => reason)).toEqual([raised]);
    });
  });
});
