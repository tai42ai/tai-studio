/**
 * `useAccountEnd` — what ending an account would do (`GET /api/auth/principals/{user_id}/end`),
 * read over every principal of the account and answered as one: what it owns gathered per
 * kind, and everything of it others use.
 */
import type { OwnedNames, PrincipalEnd } from '@tai42/api-client';
import { useCallback } from 'react';

import { useApi } from './useApi';
import { type ClientRead, useClientRead } from './useClientRead';

function joinedEnd(ends: readonly PrincipalEnd[]): PrincipalEnd {
  const owns = new Map<string, OwnedNames>();
  for (const group of ends.flatMap((end) => end.owns)) {
    const names = owns.get(group.kind)?.names ?? [];
    owns.set(group.kind, { ...group, names: [...names, ...group.names] });
  }
  return { owns: [...owns.values()], used_by_others: ends.flatMap((end) => end.used_by_others) };
}

/** `principals` keeps its identity while it names the same account. */
export function useAccountEnd(principals: readonly string[]): ClientRead<PrincipalEnd> {
  const api = useApi();
  return useClientRead(
    useCallback(
      async (signal: AbortSignal) =>
        joinedEnd(await Promise.all(principals.map((id) => api.getPrincipalEnd(id, signal)))),
      [api, principals],
    ),
  );
}
