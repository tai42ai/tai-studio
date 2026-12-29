/**
 * The save of a connector's client credentials as it ends: gone through, or refused. The save
 * tells its view's end from the act itself, so the end runs whatever became of the dialog that
 * started it.
 */
import type { ActEnd } from '@tai42/studio-sdk';

/** The save, as the reports of its write name it. */
export const CREDENTIALS_WRITE = 'client credentials';

/** A save the server refused; `service` is the connector's name. */
export interface CredentialsRefusal {
  readonly kind: 'credentials-refused';
  readonly service: string;
  readonly error: unknown;
}

/** The end of a save. */
export type CredentialsSaveEnd = ActEnd<void, CredentialsRefusal>;

/**
 * Tells `end` how the save on `service` whose `answer` is awaited ended. An end that raises
 * rejects the promise returned and leaves `answer` the server's.
 */
export function tellCredentialsSaveEnd(
  end: CredentialsSaveEnd,
  service: string,
  answer: Promise<unknown>,
): Promise<void> {
  return answer.then(
    () => {
      end.onDone();
    },
    (error: unknown) => {
      end.onFailed({ kind: 'credentials-refused', service, error });
    },
  );
}
