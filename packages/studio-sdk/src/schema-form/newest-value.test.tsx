/**
 * A field's newest value and the rows it derives from it: a change emitted before
 * the next render is what the next change reads, a value equal to the field's own keeps
 * its rows, and a value another owner set is matched against them.
 */
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useNewestRows, useNewestValue } from './newest-value';

interface ValueProps {
  readonly value: unknown;
  readonly onChange: (value: unknown) => void;
}

describe('useNewestValue', () => {
  it('reads the prop until the field emits, then what it emitted', () => {
    const { result } = renderHook(
      ({ value, onChange }: ValueProps) => useNewestValue(value, onChange),
      {
        initialProps: { value: 'first', onChange: vi.fn() },
      },
    );
    const newest = result.current;
    expect(newest.read()).toBe('first');
    act(() => {
      newest.emit('second');
      // Before the emission renders: the parent here never takes it.
      expect(newest.read()).toBe('second');
    });
  });

  it('marks a render foreign when the prop is not what the field last emitted', () => {
    const onChange = vi.fn();
    const initialProps: ValueProps = { value: 'first', onChange };
    const renders: boolean[] = [];
    const { result, rerender } = renderHook(
      ({ value, onChange: change }: ValueProps) => {
        const newest = useNewestValue(value, change);
        renders.push(newest.foreign);
        return newest;
      },
      { initialProps },
    );
    const emitted = ['mine'];
    act(() => {
      result.current.emit(emitted);
      rerender({ value: emitted, onChange });
    });
    expect(renders).not.toContain(true);
    rerender({ value: ['theirs'], onChange });
    expect(renders.filter(Boolean)).toHaveLength(1);
    expect(result.current.foreign).toBe(false);
    expect(result.current.read()).toEqual(['theirs']);
  });

  it.each([
    ['an equal copy', ['mine', { a: 1 }], ['mine', { a: 1 }]],
    ['a copy without its undefined member', { a: 1, b: undefined }, { a: 1 }],
  ])('takes %s of what the field emitted as its own', (_name, emitted, copy) => {
    const onChange = vi.fn();
    const initialProps: ValueProps = { value: 'first', onChange };
    const { result, rerender } = renderHook(
      ({ value, onChange: change }: ValueProps) => useNewestValue(value, change),
      { initialProps },
    );
    act(() => {
      result.current.emit(emitted);
      rerender({ value: copy, onChange });
    });
    expect(result.current.foreign).toBe(false);
    expect(result.current.read()).toBe(copy);
  });

  it('emits through the newest onChange', () => {
    const before = vi.fn();
    const after = vi.fn();
    const { result, rerender } = renderHook(
      ({ value, onChange }: ValueProps) => useNewestValue(value, onChange),
      { initialProps: { value: 'first', onChange: before } },
    );
    const { emit } = result.current;
    rerender({ value: 'first', onChange: after });
    act(() => {
      emit('second');
    });
    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledWith('second');
  });
});

describe('useNewestRows', () => {
  const rowsOf = (value: unknown): string[] =>
    Array.isArray(value) ? value.map((item) => `row:${String(item)}`) : [];

  /** The hook under a parent that echoes each emitted value back, as a form's host does. */
  function renderEchoed(initial: unknown) {
    const emitted = vi.fn();
    const view = renderHook(() => {
      const [value, setValue] = useState(initial);
      return useNewestRows(
        value,
        (next) => {
          emitted(next);
          setValue(next);
        },
        rowsOf,
      );
    });
    return { ...view, emitted };
  }

  it('keeps its rows while the parent echoes what the field emitted', () => {
    const { result, emitted } = renderEchoed(['a']);
    const ownRows = ['kept-a', 'kept-b'];
    act(() => {
      result.current.commit(ownRows, ['a', 'b']);
    });
    expect(emitted).toHaveBeenCalledWith(['a', 'b']);
    expect(result.current.rows).toBe(ownRows);
  });

  it('rebuilds its rows from a value another owner set', () => {
    const onChange = vi.fn();
    const initialProps: ValueProps = { value: ['a'], onChange };
    const { result, rerender } = renderHook(
      ({ value, onChange: change }: ValueProps) => useNewestRows(value, change, rowsOf),
      { initialProps },
    );
    rerender({ value: ['x', 'y', 'z'], onChange });
    expect(result.current.rows).toEqual(['row:x', 'row:y', 'row:z']);
    expect(result.current.read()).toEqual({
      value: ['x', 'y', 'z'],
      rows: ['row:x', 'row:y', 'row:z'],
    });
  });

  it('keeps its rows when the parent hands back an equal copy', () => {
    const onChange = vi.fn();
    const initialProps: ValueProps = { value: ['a'], onChange };
    const { result, rerender } = renderHook(
      ({ value, onChange: change }: ValueProps) => useNewestRows(value, change, rowsOf),
      { initialProps },
    );
    const { rows } = result.current;
    rerender({ value: ['a'], onChange });
    expect(result.current.rows).toBe(rows);
  });

  it('hands the rows it holds to the match against a value another owner set', () => {
    const match = vi.fn((value: unknown, held: string[] | undefined) => [
      ...(held ?? []),
      ...rowsOf(value),
    ]);
    const onChange = vi.fn();
    const initialProps: ValueProps = { value: ['a'], onChange };
    const { result, rerender } = renderHook(
      ({ value, onChange: change }: ValueProps) => useNewestRows(value, change, match),
      { initialProps },
    );
    expect(match).toHaveBeenLastCalledWith(['a'], undefined);
    act(() => {
      result.current.commit(['kept'], ['a']);
    });
    rerender({ value: ['x'], onChange });
    expect(match).toHaveBeenLastCalledWith(['x'], ['kept']);
    expect(result.current.rows).toEqual(['kept', 'row:x']);
  });

  it('lands two commits made before one render', () => {
    const { result, emitted } = renderEchoed([]);
    const newest = result.current;
    act(() => {
      const first = newest.read();
      newest.commit([...first.rows, 'r1'], [...(first.value as unknown[]), 1]);
      const second = newest.read();
      newest.commit([...second.rows, 'r2'], [...(second.value as unknown[]), 2]);
    });
    expect(emitted).toHaveBeenLastCalledWith([1, 2]);
    expect(result.current.rows).toEqual(['r1', 'r2']);
    expect(result.current.read()).toEqual({ value: [1, 2], rows: ['r1', 'r2'] });
  });
});
