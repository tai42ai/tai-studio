import type { MouseEvent } from 'react';

/**
 * Whether the click is a plain press of the main button: with a modifier, or another button, it
 * asks the browser for a new tab, a new window or a download.
 */
export function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * Run `act` in place of the browser's own navigation when a link is plainly clicked; a click
 * already handled and one that is not plain are left alone.
 */
export function takePlainClick(event: MouseEvent, act: () => void): void {
  if (event.defaultPrevented || !isPlainClick(event)) return;
  event.preventDefault();
  act();
}
