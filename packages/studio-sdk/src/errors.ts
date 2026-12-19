/**
 * Normalize an unknown thrown/rejected value (a TanStack Query `error`, a
 * rejected mutation, a zod/`ApiError`) into a human-readable string for the loud
 * `ErrorState` / `Field` surfaces. This only turns a caught value into
 * displayable text — it never swallows the failure; the caller decides where to
 * show it, and the message is always shown, never blank.
 */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'An unexpected error occurred.';
}

/**
 * The HTTP status a rejected call carries: an object's numeric `status`, else `undefined`.
 * Duck-typed, so it reads an `ApiError` and any error shaped like one.
 */
export function errorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const { status } = error as { status?: unknown };
  return typeof status === 'number' ? status : undefined;
}

/**
 * True when `error` says the stored credential is dead: the API client's 401. Matched by name,
 * as this package does not import the client at runtime.
 */
export function isUnauthorizedError(error: unknown): boolean {
  return error instanceof Error && error.name === 'ApiUnauthorizedError';
}

/**
 * True when `error` is a refusal for want of a grant: it carries a numeric HTTP `status` of
 * `403`, as an `ApiError` does.
 */
export function isForbiddenError(error: unknown): boolean {
  return errorStatus(error) === 403;
}
