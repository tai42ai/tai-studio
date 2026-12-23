/**
 * Where a form shows a refused save: under the control of the request-body member the
 * refusal names, while that control is on screen; otherwise under the form.
 */
import { errorMessage } from './errors';

export interface PlacedRefusal {
  /** The on-screen member whose control the refusal shows under; `null` shows it under the form. */
  readonly member: string | null;
  readonly message: string;
}

/**
 * The refusal of a save placed among the members on screen; `null` while there is none.
 * `refused` is the member the refusal names, as the host reads it off the error.
 */
export function placeRefusal(
  error: unknown,
  refused: string | null,
  onScreen: readonly string[],
): PlacedRefusal | null {
  if (error === null || error === undefined) return null;
  return {
    member: refused !== null && onScreen.includes(refused) ? refused : null,
    message: errorMessage(error),
  };
}

/** The refusal's text under `member`'s control, if it names that member; else `undefined`. */
export function refusalUnder(placed: PlacedRefusal | null, member: string): string | undefined {
  return placed?.member === member ? placed.message : undefined;
}
