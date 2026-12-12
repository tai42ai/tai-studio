import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useLandedOn } from './useLandedOn';

interface Place {
  readonly route: string;
  readonly thread: string;
}

const samePlace = (a: Place, b: Place): boolean => a.route === b.route && a.thread === b.thread;

function renderOn(view: string | null) {
  return renderHook(({ at }: { at: string | null }) => useLandedOn<string | null, string>(at), {
    initialProps: { at: view },
  });
}

describe('useLandedOn', () => {
  it('lands on the view the person is on when it lands', () => {
    const { result, rerender } = renderOn('a');
    rerender({ at: 'b' });
    act(() => {
      result.current.land('refused');
    });
    expect(result.current.on).toBe('refused');
    rerender({ at: 'a' });
    expect(result.current.on).toBeNull();
  });

  it('is shown on its view and dropped once the view moves, never back', () => {
    const { result, rerender } = renderOn(null);
    act(() => {
      result.current.land('refused');
    });
    expect(result.current.on).toBe('refused');
    rerender({ at: 'conn-1' });
    expect(result.current.on).toBeNull();
    rerender({ at: null });
    expect(result.current.on).toBeNull();
  });

  it('lands on the view an ending moves the person to, shown once they are there', () => {
    const { result, rerender } = renderOn('conn-1');
    act(() => {
      result.current.landOn(null, 'vendor grant live');
    });
    expect(result.current.on).toBeNull();
    rerender({ at: null });
    expect(result.current.on).toBe('vendor grant live');
  });

  it('is replaced by the next landing, and ended by a landing of nothing', () => {
    const { result } = renderOn(null);
    act(() => {
      result.current.land('first');
    });
    act(() => {
      result.current.land('second');
    });
    expect(result.current.on).toBe('second');
    act(() => {
      result.current.land(null);
    });
    expect(result.current.on).toBeNull();
  });

  it('says whether the person is on a view', () => {
    const { result, rerender } = renderOn('a');
    expect(result.current.isOn('a')).toBe(true);
    rerender({ at: 'b' });
    expect(result.current.isOn('a')).toBe(false);
    expect(result.current.isOn('b')).toBe(true);
  });

  it('compares a composite view part by part', () => {
    const { result, rerender } = renderHook(
      ({ at }: { at: Place }) => useLandedOn<Place, string>(at, samePlace),
      { initialProps: { at: { route: 'r', thread: 't' } } },
    );
    act(() => {
      result.current.land('refused');
    });
    rerender({ at: { route: 'r', thread: 't' } });
    expect(result.current.on).toBe('refused');
    expect(result.current.isOn({ route: 'r', thread: 't' })).toBe(true);
    rerender({ at: { route: 'r', thread: 'other' } });
    expect(result.current.on).toBeNull();
  });
});
