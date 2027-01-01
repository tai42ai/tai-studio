/** Opening a select box and picking from it, by the names a person reads. */
import { screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

/** The one act of a `userEvent` session used here. */
interface Clicks {
  readonly click: (element: Element) => Promise<void>;
}

/**
 * Opens a named combobox once it is enabled: one over a pending read is disabled, and a click on
 * it opens no listbox.
 */
export async function openSelect(user: Clicks, name: RegExp | string): Promise<HTMLElement> {
  const combobox = await screen.findByRole('combobox', { name });
  await waitFor(() => {
    expect(combobox.matches(':disabled')).toBe(false);
  });
  await user.click(combobox);
  return combobox;
}

/** Opens a named combobox and picks the named option. */
export async function pickOption(
  user: Clicks,
  name: RegExp | string,
  option: RegExp | string,
): Promise<void> {
  await openSelect(user, name);
  await user.click(await screen.findByRole('option', { name: option }));
}
