/** The editor's view of a read its door makes: the failure it says, and its Retry. */

/**
 * A read the door makes for the editor: whether its opening failed and why. Its failure is
 * said with the server's text, and with Retry where the door can read it again.
 */
export interface BindingOpeningRead {
  /** The opening read failed: nothing is known. */
  readonly isLoadingError: boolean;
  readonly error: unknown;
  /** Read it again; absent where the door reads it once. */
  readonly refetch?: () => Promise<unknown>;
}

/** The Retry of a failed read, where the door can read it again. */
export function retryOf(read: BindingOpeningRead): (() => void) | undefined {
  const { refetch } = read;
  return refetch === undefined ? undefined : () => void refetch();
}
