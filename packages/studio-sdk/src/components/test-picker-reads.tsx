/** The stub read a picker test hands its picker, and the line of a failed re-read every picker host draws. */
import { render, type RenderResult } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';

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

/** Renders `ui`, and every rerender of it, inside the line of a failed re-read its host draws, named `noun`. */
export function renderInRefreshBoundary(ui: ReactNode, noun = 'this form'): RenderResult {
  return render(ui, {
    wrapper: ({ children }) => (
      <FailedRefreshBoundary noun={noun}>{children}</FailedRefreshBoundary>
    ),
  });
}
