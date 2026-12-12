/** The stub query and navigation harness the agent and channel picker tests share. */
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';

import { NavigationProvider } from '../navigation/context';
import type { NavigationContextValue, RouteSearch, RouteToken } from '../navigation/types';
import { FailedRefreshBoundary } from './failed-refresh-notice';

export interface StubQuery<T> {
  readonly data: T | undefined;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly isLoadingError: boolean;
  readonly isRefetchError: boolean;
  readonly error: unknown;
  readonly refetch: () => Promise<unknown>;
}

/** A read in the state `overrides` give; an error over no data is the opening read's, else a re-read's. */
export function stubQuery<T>(overrides: Partial<StubQuery<T>>): StubQuery<T> {
  const data = overrides.data;
  const isError = overrides.isError ?? false;
  return {
    data,
    isPending: false,
    isError,
    isLoadingError: isError && data === undefined,
    isRefetchError: isError && data !== undefined,
    error: null,
    refetch: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

export const pendingRead = { isPending: true } as const;
export const forbiddenRead = { isError: true, error: { status: 403 } } as const;

function navigation(): NavigationContextValue {
  return {
    navigate: vi.fn(),
    resolvePath: <T extends RouteToken>(token: T, search?: RouteSearch<T>) => {
      const qs = search ? new URLSearchParams(search as Record<string, string>).toString() : '';
      return `/${token}${qs ? `?${qs}` : ''}`;
    },
    navigatePlugin: vi.fn(),
    resolvePluginPath: vi.fn(() => '/plugins'),
  };
}

export function renderWithNavigation(ui: ReactNode): ReturnType<typeof render> {
  return render(
    <NavigationProvider value={navigation()}>
      <FailedRefreshBoundary noun="this form">{ui}</FailedRefreshBoundary>
    </NavigationProvider>,
  );
}
