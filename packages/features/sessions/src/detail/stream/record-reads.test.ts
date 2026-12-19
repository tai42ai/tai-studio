/** Which events have the record read again, and the bound on those reads. */
import { sessionEvent } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import { changesRecord, coalesceReads } from './record-reads';
import { collectUnhandled, heldReads } from './test-utils';

const raw = (event: string) => ({ known: false, raw: { event, data: '{}' } }) as const;

const settled = async (): Promise<void> => {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

describe('changesRecord', () => {
  it('excludes the seven content events and no other event of the vocabulary', () => {
    const names = sessionEvent.options.map((option) => option.shape.event.value);
    expect(names.filter((name) => !changesRecord(raw(name))).sort()).toEqual([
      'bridge.call',
      'bridge.result',
      'message.delta',
      'message.final',
      'reasoning.delta',
      'tool.call',
      'tool.result',
    ]);
  });

  it('takes an event the vocabulary does not hold', () => {
    expect(changesRecord(raw('session.renamed'))).toBe(true);
  });
});

describe('coalesceReads', () => {
  it('reads at once, and once more after the read in flight however many are requested', async () => {
    const { read, land } = heldReads();
    const { request } = coalesceReads(read);
    request();
    expect(read).toHaveBeenCalledTimes(1);
    request();
    request();
    request();
    expect(read).toHaveBeenCalledTimes(1);
    land();
    await settled();
    expect(read).toHaveBeenCalledTimes(2);
    land();
    await settled();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('reads again for a request made after the last read landed', async () => {
    const { read, land } = heldReads();
    const { request } = coalesceReads(read);
    request();
    land();
    await settled();
    request();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('drops the waiting read when stopped', async () => {
    const { read, land } = heldReads();
    const { request, stop } = coalesceReads(read);
    request();
    request();
    stop();
    land();
    await settled();
    expect(read).toHaveBeenCalledTimes(1);
  });

  describe('a read that raises', () => {
    const unhandled = collectUnhandled();
    const raised = new Error('the read failed');

    it('surfaces, and the waiting read is still made', async () => {
      const { read, fail } = heldReads();
      const { request } = coalesceReads(read);
      request();
      request();
      fail(raised);
      expect(await unhandled()).toEqual([raised]);
      expect(read).toHaveBeenCalledTimes(2);
    });

    it('surfaces where it throws before it answers, and leaves the next request free', async () => {
      const read = vi.fn<() => Promise<void>>(() => {
        throw raised;
      });
      const { request } = coalesceReads(read);
      request();
      request();
      expect(await unhandled()).toEqual([raised, raised]);
      expect(read).toHaveBeenCalledTimes(2);
    });
  });
});
