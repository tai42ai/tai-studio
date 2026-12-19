/**
 * The acts on servers — the add, the removal, the save of client credentials — as they end:
 * one that goes through, one the server refused, and one that went through but whose reload
 * did not reach every worker. Each act tells its view's end from the act itself, so the end
 * runs whatever became of the dialog that started it.
 */
import type { MarketplaceInstallResult } from '@tai42/api-client';
import type { ActEnd, ActFailure } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { refreshServers } from './refresh-connection';
import { unsettledReload } from './reload-outcome';

type Reload = MarketplaceInstallResult['reload'];

/** An act that adds or removes a server, as the reports of its write name it. */
export type ServerChange = 'add server' | 'remove server';

/** An act on a server, as the reports of its write name it. */
export type ServerAct = ServerChange | 'client credentials';

/** An act on a server the server refused; `service` is the server's name. */
export interface ServerActRefusal {
  readonly kind: 'refused';
  readonly act: ServerAct;
  readonly service: string;
  readonly error: unknown;
}

/** A change that went through whose reload did not reach every worker. */
export interface ReloadShort {
  readonly kind: 'reload-short';
  readonly act: ServerChange;
  readonly service: string;
  readonly reload: Reload;
}

/** What an act on a server leaves to say, as the page's line holds it. */
export type ServerActSaid = ServerActRefusal | ReloadShort;

/** The ends of an act on a server: the act's own, and its reload's where one ran and fell short. */
export interface ServerActEnds {
  readonly act: ActEnd<void, ServerActRefusal>;
  readonly reload: ActFailure<ReloadShort>;
}

/**
 * Tells `ends` how the act whose `answer` is awaited ended: its act went through or was refused, and,
 * after one that went through, its reload where `shortOf` says it fell short. An end that raises rejects
 * the promise returned and leaves `answer` the server's.
 */
export function tellServerActEnd<R>(
  ends: ServerActEnds,
  { act, service }: { readonly act: ServerAct; readonly service: string },
  answer: Promise<R>,
  shortOf: (result: R) => ReloadShort | null = () => null,
): Promise<void> {
  return answer.then(
    (result) => {
      ends.act.onDone();
      const short = shortOf(result);
      if (short !== null) ends.reload.onFailed(short);
    },
    (error: unknown) => {
      ends.act.onFailed({ kind: 'refused', act, service, error });
    },
  );
}

/** The add or the removal of a server; its answer's `reload` is null where none ran. */
export function useServerChange<R extends { readonly reload: Reload | null }, V = void>({
  act,
  service,
  change,
  ends,
}: {
  readonly act: ServerChange;
  readonly service: string;
  readonly change: (body: V) => Promise<R>;
  readonly ends: ServerActEnds;
}) {
  const queryClient = useQueryClient();
  return useMutation<R, Error, V>({
    mutationFn: (body) => {
      const answer = change(body);
      void tellServerActEnd(ends, { act, service }, answer, ({ reload }) => {
        const unsettled = unsettledReload(reload);
        return unsettled === null
          ? null
          : { kind: 'reload-short', act, service, reload: unsettled };
      });
      return answer;
    },
    onSuccess: () => {
      refreshServers(queryClient);
    },
  });
}
