import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { describe, expect, it, vi } from 'vitest';

import { makeSession, renderWithProviders } from '../test-utils';
import type { RowControls } from './timeline';
import { useRowControls } from './use-row-controls';

const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock('@tai42/studio-sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tai42/studio-sdk')>()),
  downloadBlob,
}));

function mount(state: 'idle' | 'closing') {
  const getSessionFile = vi.fn(() => Promise.resolve(new Blob(['a'])));
  const run = vi.fn((_position: number, write: () => Promise<unknown>) => write());
  const acts = { rowControls: { rewind: vi.fn() }, run } as unknown as Parameters<
    typeof useRowControls
  >[1];
  const seen: RowControls[] = [];
  function Probe() {
    seen.push(useRowControls(makeSession({ state }), acts));
    return null;
  }
  const view = renderWithProviders(<Probe />, { client: { getSessionFile } });
  return {
    acts,
    getSessionFile,
    run,
    seen,
    again: () => {
      view.rerender(<Probe />);
    },
  };
}

const last = (seen: readonly RowControls[]): RowControls => {
  const controls = seen.at(-1);
  if (controls === undefined) throw new Error('nothing rendered');
  return controls;
};

describe('useRowControls', () => {
  it("saves a file as its row's act, beside the session's own", async () => {
    const { acts, getSessionFile, run, seen } = mount('idle');
    const controls = last(seen);
    expect(controls).toMatchObject(acts.rowControls);
    controls.download?.(7, '.results/w-1.txt');
    expect(run).toHaveBeenCalledWith(7, expect.any(Function));
    await vi.waitFor(() => {
      expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'w-1.txt');
    });
    expect(getSessionFile).toHaveBeenCalledTimes(1);
  });

  it("hands a save's failure to the act that runs it", async () => {
    const { getSessionFile, run, seen } = mount('idle');
    const failure = new ApiError('the file is gone', 404);
    getSessionFile.mockRejectedValue(failure);
    const caught = deferred<unknown>();
    run.mockImplementation((_position, write) => write().catch(caught.resolve));
    last(seen).download?.(7, 'a.txt');
    await expect(caught.promise).resolves.toBe(failure);
  });

  it('offers no save where the workspace went', () => {
    const { acts, seen } = mount('closing');
    expect(last(seen)).toBe(acts.rowControls);
  });

  it('is one object until an offer changes', () => {
    const { again, seen } = mount('idle');
    again();
    expect(seen.length).toBeGreaterThan(1);
    expect(new Set(seen).size).toBe(1);
  });
});
