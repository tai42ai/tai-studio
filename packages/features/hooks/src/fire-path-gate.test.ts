/** The fire-path submit gate reads the execution-key picker's own predicate. */
import type { TokensPayload } from '@tai42/api-client';
import {
  canHoldExecutionKey,
  type ExecutionKeyBinding,
  type ExecutionKeyQuery,
} from '@tai42/studio-sdk';
import { describe, expect, it, vi } from 'vitest';

import { fireGateUnsatisfiable } from './fire-path-gate';

function query(overrides: Partial<ExecutionKeyQuery>): ExecutionKeyQuery {
  return {
    data: undefined,
    isPending: false,
    isError: false,
    isLoadingError: false,
    isRefetchError: false,
    error: null,
    refetch: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

const KEYS = [{ user_id: 'svc' }] as unknown as TokensPayload;
const QUERIES: [string, ExecutionKeyQuery][] = [
  ['pending', query({ isPending: true })],
  ['refused', query({ isError: true, isLoadingError: true, error: { status: 403 } })],
  ['loaded', query({ data: KEYS })],
  ['loaded empty', query({ data: [] })],
];
const BINDINGS: [string, ExecutionKeyBinding][] = [
  ['pending', { mode: 'pending' }],
  ['unchecked', { mode: 'unchecked' }],
  ['checked key', { mode: 'checked', own: { userId: 'me', principal: 'p-me', kind: 'key' } }],
  [
    'checked account',
    { mode: 'checked', own: { userId: 'me', principal: 'p-me', kind: 'account' } },
  ],
];

describe('fireGateUnsatisfiable', () => {
  for (const [queryName, keys] of QUERIES) {
    for (const [bindingName, binding] of BINDINGS) {
      for (const value of ['', 'svc']) {
        it(`a ${queryName} list under a ${bindingName} binding, value "${value}"`, () => {
          expect(fireGateUnsatisfiable(keys, binding, value)).toBe(
            !canHoldExecutionKey(keys, binding, value),
          );
        });
      }
    }
  }
});
