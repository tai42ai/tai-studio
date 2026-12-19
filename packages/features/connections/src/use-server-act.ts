/**
 * The acts on servers — the add, the removal, the save of client credentials — as they end:
 * one that goes through, one the server refused, and one that went through but whose reload
 * did not reach every worker. Each act tells its view's end from the act itself, so the end
 * runs whatever became of the dialog that started it.
 */
import type { MarketplaceInstallResult } from '@tai42/api-client';
import type { ActEnd } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { refreshServers } from './refresh-connection';
import { reloadOutcome } from './reload-outcome';

type Reload = MarketplaceInstallResult['reload'];

/** An act that adds or removes a server, as the reports of its write name it. */
export type ServerChange = 'add server' | 'remove server';

/** An act on a server, as the reports of its write name it. */
export type ServerAct = ServerChange | 'client credentials';

/** What an act on a server leaves to say; `service` is the server's name. */
export type ServerActFailure =
  | {
      readonly kind: 'refused';
      readonly act: ServerAct;
      readonly service: string;
      readonly error: unknown;
    }
  | {
      readonly kind: 'reload-short';
      readonly act: ServerChange;
      readonly service: string;
      readonly reload: Reload;
    };

export type ServerActEnd = ActEnd<void, ServerActFailure>;

/**
 * Tells `end` how the act whose `answer` is awaited ended, `shortOf` giving what an act that
 * went through still leaves to say. An end that raises rejects the promise returned and leaves
 * `answer` the server's.
 */
export function tellServerActEnd<R>(
  end: ServerActEnd,
  { act, service }: { readonly act: ServerAct; readonly service: string },
  answer: Promise<R>,
  shortOf: (result: R) => ServerActFailure | null = () => null,
): Promise<void> {
  return answer.then(
    (result) => {
      const short = shortOf(result);
      if (short === null) end.onDone();
      else end.onFailed(short);
    },
    (error: unknown) => {
      end.onFailed({ kind: 'refused', act, service, error });
    },
  );
}

/** The add or the removal of a server; its answer's `reload` is null where none ran. */
export function useServerChange<R extends { readonly reload: Reload | null }, V = void>({
  act,
  service,
  change,
  end,
}: {
  readonly act: ServerChange;
  readonly service: string;
  readonly change: (body: V) => Promise<R>;
  readonly end: ServerActEnd;
}) {
  const queryClient = useQueryClient();
  return useMutation<R, Error, V>({
    mutationFn: (body) => {
      const answer = change(body);
      void tellServerActEnd(end, { act, service }, answer, ({ reload }) =>
        reload === null || reloadOutcome(reload).settled
          ? null
          : { kind: 'reload-short', act, service, reload },
      );
      return answer;
    },
    onSuccess: () => {
      refreshServers(queryClient);
    },
  });
}
