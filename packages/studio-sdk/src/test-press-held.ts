/** Test helper for a button its own act or answer holds. */
import type { UserEvent } from '@testing-library/user-event';
import { expect } from 'vitest';

/**
 * Presses Enter on a button that is held and still has the focus. The caller asserts that
 * nothing went again.
 */
export async function pressHeld(user: UserEvent, button: HTMLElement): Promise<void> {
  expect(button).toHaveAttribute('aria-disabled', 'true');
  // jsdom leaves the focus on a natively disabled control, where a browser drops it.
  expect(button).toBeEnabled();
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
}
