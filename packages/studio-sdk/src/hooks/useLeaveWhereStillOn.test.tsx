import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useLeaveWhereStillOn } from './useLeaveWhereStillOn';

interface Place {
  readonly route: string;
  readonly thread: string;
}

const samePlace = (now: Place, named: Place): boolean =>
  now.route === named.route && now.thread === named.thread;

describe('useLeaveWhereStillOn', () => {
  it('leaves where the route still names what the ending leaves', () => {
    const leave = vi.fn();
    const { result } = renderHook(() => useLeaveWhereStillOn<string>('a', leave));
    result.current('a');
    expect(leave).toHaveBeenCalledExactlyOnceWith('a');
  });

  it('stays where the route names another', () => {
    const leave = vi.fn();
    const { result, rerender } = renderHook(
      ({ now }: { now: string | null }) => useLeaveWhereStillOn<string>(now, leave),
      { initialProps: { now: 'a' } },
    );
    const leaveFor = result.current;
    rerender({ now: 'b' });
    leaveFor('a');
    expect(leave).not.toHaveBeenCalled();
  });

  it('stays once the page is gone', () => {
    const leave = vi.fn();
    const { result, unmount } = renderHook(() => useLeaveWhereStillOn<string>('a', leave));
    const leaveFor = result.current;
    unmount();
    leaveFor('a');
    expect(leave).not.toHaveBeenCalled();
  });

  it('says whether it left', () => {
    const leave = vi.fn();
    const { result, rerender } = renderHook(
      ({ now }: { now: string | null }) => useLeaveWhereStillOn<string>(now, leave),
      { initialProps: { now: 'a' } },
    );
    expect(result.current('a')).toBe(true);
    rerender({ now: 'b' });
    expect(result.current('a')).toBe(false);
    expect(result.current(null)).toBe(false);
  });

  it('compares a composite identity part by part', () => {
    const leave = vi.fn();
    const { result } = renderHook(() =>
      useLeaveWhereStillOn<Place>({ route: 'r', thread: 't' }, leave, samePlace),
    );
    result.current({ route: 'r', thread: 'other' });
    expect(leave).not.toHaveBeenCalled();
    result.current({ route: 'r', thread: 't' });
    expect(leave).toHaveBeenCalledExactlyOnceWith({ route: 'r', thread: 't' });
  });
});
