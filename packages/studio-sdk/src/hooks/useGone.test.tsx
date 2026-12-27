import { renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';

import { useGone } from './useGone';

describe('useGone', () => {
  it('answers false while its component stands, and true once it is gone', () => {
    const { result, unmount } = renderHook(() => useGone(), { wrapper: StrictMode });
    expect(result.current()).toBe(false);
    unmount();
    expect(result.current()).toBe(true);
  });
});
