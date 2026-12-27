import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useWriteLine } from './useWriteLine';

const refusal = { error: new Error('the store is locked'), scope: 'save', about: 'save mine' };
const notes = { lines: ['first line'], scope: 'save' };

function renderOn(view: string | null) {
  return renderHook(({ at }: { at: string | null }) => useWriteLine(at), {
    initialProps: { at: view },
  });
}

describe('useWriteLine', () => {
  it('holds a refusal on the view the person is on when it lands', () => {
    const { result } = renderOn('mine');
    act(() => {
      result.current.ends.failed(refusal);
    });
    expect(result.current.line).toBe(refusal);
  });

  it("is ended by the next dialog's opening", () => {
    const { result } = renderOn(null);
    act(() => {
      result.current.ends.failed(refusal);
    });
    act(() => {
      result.current.ends.opened();
    });
    expect(result.current.line).toBeNull();
  });

  it('leaves with its view, never back', () => {
    const { result, rerender } = renderOn('mine');
    act(() => {
      result.current.ends.failed(refusal);
    });
    rerender({ at: 'theirs' });
    expect(result.current.line).toBeNull();
    rerender({ at: 'mine' });
    expect(result.current.line).toBeNull();
  });

  it("holds a write's notes until the next dialog's opening", () => {
    const { result } = renderOn('mine');
    act(() => {
      result.current.ends.noted(notes);
    });
    expect(result.current.notes).toBe(notes);
    expect(result.current.line).toBeNull();
    act(() => {
      result.current.ends.opened();
    });
    expect(result.current.notes).toBeNull();
  });

  it('holds the last to land of a refusal and notes, never both', () => {
    const { result } = renderOn('mine');
    act(() => {
      result.current.ends.noted(notes);
    });
    act(() => {
      result.current.ends.failed(refusal);
    });
    expect([result.current.line, result.current.notes]).toEqual([refusal, null]);
    act(() => {
      result.current.ends.noted(notes);
    });
    expect([result.current.line, result.current.notes]).toEqual([null, notes]);
  });
});
