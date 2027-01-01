/**
 * Helpers shared by the workspace's tests. A test-only package: ESLint lets a feature or the
 * shell app reach it from test code alone, and it is never built or published.
 */
import { type ApiClient, ApiError, createApiClient } from '@tai42/api-client';
import { focusManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, type Mock, onTestFinished, vi } from 'vitest';

export { connectionView, connectorView } from './connector-records';
export { sandboxProfile } from './sandbox-records';
export { openSelect, pickOption } from './select-controls';
export { toolTagRow } from './tool-records';

const {
  holdersFromError,
  storedPresetFaultFromError,
  stateMigrationRefusalFromError,
  isMcpStartingError,
  isMcpNotLoadedError,
  isReloadingError,
  isWorkerLeavingError,
  isCompletionOwedError,
  failedReplyRoll,
} = createApiClient({ getToken: () => null });

/**
 * The refusal readers of a real client. A stub client carries them, so a refused write reads
 * exactly as it reads with the served client.
 */
export const refusalReaders: Pick<
  ApiClient,
  | 'holdersFromError'
  | 'storedPresetFaultFromError'
  | 'stateMigrationRefusalFromError'
  | 'isMcpStartingError'
  | 'isMcpNotLoadedError'
  | 'isReloadingError'
  | 'isWorkerLeavingError'
  | 'isCompletionOwedError'
  | 'failedReplyRoll'
> = {
  holdersFromError,
  storedPresetFaultFromError,
  stateMigrationRefusalFromError,
  isMcpStartingError,
  isMcpNotLoadedError,
  isReloadingError,
  isWorkerLeavingError,
  isCompletionOwedError,
  failedReplyRoll,
};

/** What the operator reads of {@link failureWithRoll}: its message, and the roll's heading. */
export const ROLL_FAILURE_MESSAGE = 'Internal Server Error';
export const ROLL_FAILURE_HEADING = '1 worker has settings it has not applied';

/**
 * A write's failed reply carrying a recycle roll: the masked body, whose worker awaiting a
 * respawn has no broadcast row and no roll line.
 */
export function failureWithRoll(status = 500): ApiError {
  return new ApiError(ROLL_FAILURE_MESSAGE, status, undefined, undefined, {
    error: ROLL_FAILURE_MESSAGE,
    error_id: 'err-1',
    recycle: null,
    awaiting_respawn: [{ name: 'serve-a', keys: ['TAI_KEY'] }],
    roll_deferred: false,
    roll_deferred_to: null,
  });
}

/**
 * Matches the report heading whose whole text, its scope included, reads `text`. The scope sits in
 * its own element, so the heading is read from its text content.
 */
export const reportHeading =
  (text: string) =>
  (_content: string, element: Element | null): boolean =>
    element?.tagName === 'STRONG' && element.textContent === text;

/** Clicks the dialog's Cancel and waits for it to close. */
export async function cancelDialog(dialog: HTMLElement): Promise<void> {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

/**
 * Waits for a button to be held, by its own act running or by that act's answer, and presses it
 * again: it takes no press, and it is still where the keyboard is. The caller asserts that
 * nothing went again.
 */
export async function pressHeld(button: HTMLElement): Promise<void> {
  await waitFor(() => {
    expect(button.matches('[aria-disabled="true"]')).toBe(true);
  });
  // jsdom leaves the focus on a natively disabled control, where a browser drops it.
  expect(button.matches(':disabled')).toBe(false);
  expect(document.activeElement).toBe(button);
  fireEvent.click(button);
}

/**
 * The window loses and regains focus, so every stale read re-reads. The focus it sets holds
 * until the test ends, which hands it back to the document's own.
 */
export function refocusWindow(): void {
  onTestFinished(() => {
    focusManager.setFocused(undefined);
  });
  act(() => {
    focusManager.setFocused(false);
  });
  act(() => {
    focusManager.setFocused(true);
  });
}

/**
 * Let a re-read whose stub already answered reach the screen: one macrotask for its promise
 * chain to land in the cache, one for the cache's notification to render.
 */
export async function settleReads(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** A stubbed write in flight until the test answers it, its answer's effects settled. */
export interface HeldWrite {
  readonly write: Mock<(...args: unknown[]) => Promise<never>>;
  readonly land: (answer?: unknown) => Promise<void>;
  readonly refuse: (error: Error) => Promise<void>;
}

/** A write that answers only when the test lands or refuses it. */
export function heldWrite(): HeldWrite {
  let answer: { resolve: (value: never) => void; reject: (error: Error) => void } | null = null;
  const write = vi.fn(
    (..._args: unknown[]) =>
      new Promise<never>((resolve, reject) => {
        answer = { resolve, reject };
      }),
  );
  const inFlight = () => {
    if (answer === null) throw new Error('the held write was never called');
    return answer;
  };
  return {
    write,
    land: async (value) => {
      inFlight().resolve(value as never);
      await settleReads();
    },
    refuse: async (error) => {
      inFlight().reject(error);
      await settleReads();
    },
  };
}

/** The Enter that accepts a composed word, in each order a browser sends it. */
export const COMPOSITION_ENTERS = [
  ['within the composition', { isComposing: true }],
  // Safari's order: the key comes after `compositionend`.
  ['after it', { isComposing: false, keyCode: 229 }],
] as const;

/** The page's line for a test that renders a view without its page. */
export const unheldLineEnds = {
  opened: (): void => undefined,
  failed: (): void => undefined,
  noted: (): void => undefined,
};

/** The answer of a change that landed with its completion owed, saying `message`. */
export function completionOwed(message: string): ApiError {
  return new ApiError(message, 503, undefined, undefined, {
    error: message,
    completion_owed: true,
  });
}

/** Put `address` on the browser's history over another entry, so Back has a page to go to. */
export function standOn(address: string): void {
  window.history.pushState({}, '', '/before');
  window.history.pushState({}, '', address);
}

/** Press the browser's Back; resolves once the page has answered it. */
export async function goBack(): Promise<void> {
  await act(async () => {
    const moved = new Promise((resolve) => {
      window.addEventListener('popstate', resolve, { once: true });
    });
    window.history.back();
    await moved;
  });
  await settleReads();
}
