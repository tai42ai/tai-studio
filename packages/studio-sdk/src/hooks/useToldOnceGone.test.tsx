import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useToldOnceGone } from './useToldOnceGone';

describe('useToldOnceGone', () => {
  it('tells nothing while its component stands, and everything once it is gone', () => {
    const tell = vi.fn();
    const { result, unmount } = renderHook(() => useToldOnceGone(tell));
    result.current('said here');
    expect(tell).not.toHaveBeenCalled();
    unmount();
    result.current('said there');
    expect(tell.mock.calls).toEqual([['said there']]);
  });
});
