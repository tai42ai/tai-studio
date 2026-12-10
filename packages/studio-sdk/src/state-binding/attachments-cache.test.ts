import type { StateAttach } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import { stateAttachmentsKey, stateDetailKey } from '../query-keys';
import { invalidateBoundStateAttachments } from './attachments-cache';

function attach(state: string): StateAttach {
  return {
    state,
    templates: ['tally'],
    subject_expr: null,
    scope_expr: null,
    input_injections: [],
    updates: [],
  };
}

describe('invalidateBoundStateAttachments', () => {
  it("refreshes each bound state's attachments and composite read once", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);

    await invalidateBoundStateAttachments(
      { invalidateQueries },
      { states: [attach('counters'), attach('notes'), attach('counters')] },
    );

    expect(invalidateQueries.mock.calls).toEqual([
      [{ queryKey: stateAttachmentsKey('counters') }],
      [{ queryKey: stateDetailKey('counters') }],
      [{ queryKey: stateAttachmentsKey('notes') }],
      [{ queryKey: stateDetailKey('notes') }],
    ]);
  });

  it('refreshes nothing for a save without a binding', async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);

    await invalidateBoundStateAttachments({ invalidateQueries }, null);

    expect(invalidateQueries).not.toHaveBeenCalled();
  });
});
