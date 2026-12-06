import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useFollowCopy } from './useFollowCopy';

interface Copy {
  readonly value: string;
}

describe('useFollowCopy', () => {
  it('takes a copy that moved by value while the form does not hold', () => {
    const take = vi.fn();
    const { result, rerender } = renderHook(
      ({ copy }: { copy: Copy }) => useFollowCopy(copy, () => false, take),
      { initialProps: { copy: { value: 'a' } } },
    );
    expect(result.current).toEqual({ value: 'a' });
    rerender({ copy: { value: 'a' } });
    expect(take).not.toHaveBeenCalled();
    rerender({ copy: { value: 'b' } });
    expect(take).toHaveBeenCalledTimes(1);
    expect(take).toHaveBeenCalledWith({ value: 'b' });
    expect(result.current).toEqual({ value: 'b' });
  });

  it('keeps the copy it took while the form holds against it, and takes the newer one once it stops', () => {
    const take = vi.fn();
    let holding = true;
    const holds = vi.fn((taken: Copy) => holding && taken.value === 'a');
    const { result, rerender } = renderHook(
      ({ copy }: { copy: Copy }) => useFollowCopy(copy, holds, take),
      { initialProps: { copy: { value: 'a' } } },
    );
    rerender({ copy: { value: 'b' } });
    expect(take).not.toHaveBeenCalled();
    expect(holds).toHaveBeenCalledWith({ value: 'a' });
    expect(result.current).toEqual({ value: 'a' });
    holding = false;
    rerender({ copy: { value: 'b' } });
    expect(take).toHaveBeenCalledWith({ value: 'b' });
    expect(result.current).toEqual({ value: 'b' });
  });
});
