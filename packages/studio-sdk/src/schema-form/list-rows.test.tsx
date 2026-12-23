import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { useListRows } from './list-rows';

/** The hook over a host that keeps each list it reports. */
function renderList(initial: readonly string[]) {
  return renderHook(() => {
    const [items, setItems] = useState(initial);
    return { list: useListRows(items, setItems), setItems };
  });
}

type View = ReturnType<typeof renderList>;
const itemsOf = ({ result }: View) => result.current.list.rows.map((row) => row.item);
const idsOf = ({ result }: View) => result.current.list.rows.map((row) => row.id);

function idAt(view: View, position: number): number {
  const id = idsOf(view)[position];
  if (id === undefined) throw new Error(`no row at ${String(position)}`);
  return id;
}

describe('useListRows', () => {
  it('keeps the id of every row left when one is removed', () => {
    const view = renderList(['a', 'b', 'c']);
    const [first, , third] = idsOf(view);
    act(() => {
      view.result.current.list.remove(idAt(view, 1));
    });
    expect(itemsOf(view)).toEqual(['a', 'c']);
    expect(idsOf(view)).toEqual([first, third]);
  });

  it('gives an added row an id no row had', () => {
    const view = renderList(['a', 'b']);
    const before = idsOf(view);
    act(() => {
      view.result.current.list.remove(idAt(view, 1));
    });
    act(() => {
      view.result.current.list.add('c');
    });
    expect(itemsOf(view)).toEqual(['a', 'c']);
    expect(before).not.toContain(idAt(view, 1));
  });

  it('lands two adds made before one render', () => {
    const view = renderList(['a']);
    const { list } = view.result.current;
    act(() => {
      list.add('b');
      list.add('c');
    });
    expect(itemsOf(view)).toEqual(['a', 'b', 'c']);
    expect(new Set(idsOf(view)).size).toBe(3);
  });

  it('lands two removals made before one render, each on its own row', () => {
    const view = renderList(['a', 'b', 'c']);
    const { list } = view.result.current;
    const third = idAt(view, 2);
    act(() => {
      list.remove(idAt(view, 0));
      list.remove(idAt(view, 1));
    });
    expect(itemsOf(view)).toEqual(['c']);
    expect(idsOf(view)).toEqual([third]);
  });

  it('sets the row of an id after an earlier row left in the same render', () => {
    const view = renderList(['a', 'b', 'c']);
    const { list } = view.result.current;
    const last = idAt(view, 2);
    act(() => {
      list.remove(idAt(view, 0));
      list.set(last, 'edited');
    });
    expect(itemsOf(view)).toEqual(['b', 'edited']);
  });

  it('keeps the ids by position under a list another owner set', () => {
    const view = renderList(['a', 'b']);
    const before = idsOf(view);
    act(() => {
      view.result.current.setItems(['x', 'y', 'z']);
    });
    expect(itemsOf(view)).toEqual(['x', 'y', 'z']);
    expect(idsOf(view).slice(0, 2)).toEqual(before);
  });
});
