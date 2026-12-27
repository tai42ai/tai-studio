import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useOwedCompletion } from './useOwedCompletion';

/** An act's reread, and the end of it. */
function reread(): { readonly fresh: Promise<void>; readonly end: () => Promise<void> } {
  let resolve!: () => void;
  const fresh = new Promise<void>((settle) => {
    resolve = settle;
  });
  const end = (): Promise<void> =>
    act(async () => {
      resolve();
      await fresh;
    });
  return { fresh, end };
}

describe('useOwedCompletion', () => {
  it("says an act's text once its reads are fresh, not before", async () => {
    const { result } = renderHook(() => useOwedCompletion());
    const reads = reread();
    act(() => {
      result.current.say('owed', reads.fresh);
    });
    expect(result.current.line.text).toBeNull();
    await reads.end();
    expect(result.current.line.text).toBe('owed');
  });

  it('keeps the text of the act told last where the reads of an earlier one end later', async () => {
    const { result } = renderHook(() => useOwedCompletion());
    const first = reread();
    const second = reread();
    act(() => {
      result.current.say('first', first.fresh);
      result.current.say('second', second.fresh);
    });
    await second.end();
    expect(result.current.line.text).toBe('second');
    await first.end();
    expect(result.current.line.text).toBe('second');
  });

  it('says an earlier act whose reads end later where the latest act is said elsewhere', async () => {
    const { result } = renderHook(() => useOwedCompletion());
    const earlier = reread();
    const elsewhere = reread();
    act(() => {
      result.current.say('earlier', earlier.fresh);
      result.current.say('elsewhere', elsewhere.fresh, () => false);
    });
    await elsewhere.end();
    expect(result.current.line.text).toBeNull();
    await earlier.end();
    expect(result.current.line.text).toBe('earlier');
  });

  it('leaves a standing text as it is where a later act is said elsewhere', async () => {
    const { result } = renderHook(() => useOwedCompletion());
    const standing = reread();
    const elsewhere = reread();
    act(() => {
      result.current.say('standing', standing.fresh);
    });
    await standing.end();
    act(() => {
      result.current.say('elsewhere', elsewhere.fresh, () => false);
    });
    await elsewhere.end();
    expect(result.current.line.text).toBe('standing');
  });

  it('ends the text on Dismiss', async () => {
    const { result } = renderHook(() => useOwedCompletion());
    const reads = reread();
    act(() => {
      result.current.say('owed', reads.fresh);
    });
    await reads.end();
    act(() => {
      result.current.line.onDismiss();
    });
    expect(result.current.line.text).toBeNull();
  });

  it('says no earlier act whose reads end after the text of a later one was dismissed', async () => {
    const { result } = renderHook(() => useOwedCompletion());
    const earlier = reread();
    const later = reread();
    act(() => {
      result.current.say('earlier', earlier.fresh);
      result.current.say('later', later.fresh);
    });
    await later.end();
    act(() => {
      result.current.line.onDismiss();
    });
    await earlier.end();
    expect(result.current.line.text).toBeNull();
  });
});
