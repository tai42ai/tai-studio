import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDraftEntries } from './mcp-draft-entries';

const titled = (title: string, command = 'run') => ({ title, config: { command } });

function renderEntries(...initial: unknown[]) {
  const { result } = renderHook(() => useDraftEntries(initial));
  return {
    entries: () => result.current.items.map((item) => item.entry),
    ids: () => result.current.items.map((item) => item.id),
    savedTitles: () => result.current.items.map((item) => item.savedTitle),
    run: (step: (draft: ReturnType<typeof useDraftEntries>) => void) => {
      act(() => {
        step(result.current);
      });
    },
  };
}

describe('useDraftEntries', () => {
  it('keeps each id with its entry through a change, a removal and an addition', () => {
    const { entries, ids, run } = renderEntries(titled('one'), titled('two'));
    const [one, two] = ids();
    if (one === undefined || two === undefined) throw new Error('two entries expected');
    run((draft) => {
      draft.change(two, titled('renamed'));
    });
    run((draft) => {
      draft.remove(one);
    });
    run((draft) => {
      draft.add(titled('three'));
    });
    expect(entries()).toEqual([titled('renamed'), titled('three')]);
    expect(ids()[0]).toBe(two);
    expect([one, two]).not.toContain(ids()[1]);
  });

  it('follows the entries read again by title: one gone, one moved, one new', () => {
    const { entries, ids, run } = renderEntries(titled('one'), titled('two'), titled('three'));
    const held = ids();
    const next = [titled('three', 'other'), titled('new'), titled('one')];
    run((draft) => {
      draft.follow(next);
    });
    expect(entries()).toEqual(next);
    expect(ids()[0]).toBe(held[2]);
    expect(held).not.toContain(ids()[1]);
    expect(ids()[2]).toBe(held[0]);
  });

  it('gives each held id to one entry where a title is doubled', () => {
    const { ids, run } = renderEntries(titled('same'), titled('same'));
    const held = ids();
    run((draft) => {
      draft.follow([titled('same'), titled('same'), titled('same')]);
    });
    expect(ids().slice(0, 2)).toEqual(held);
    expect(new Set(ids()).size).toBe(3);
  });

  it('replaces the entries under ids that are all new', () => {
    const { entries, ids, run } = renderEntries(titled('one'), titled('two'));
    const held = ids();
    run((draft) => {
      draft.replace([titled('one'), titled('two')], []);
    });
    expect(entries()).toEqual([titled('one'), titled('two')]);
    expect(ids().some((id) => held.includes(id))).toBe(false);
  });

  it('keeps the saved title of an entry whose title is typed on, and gives an added one none', () => {
    const { ids, run, savedTitles } = renderEntries(titled('one'));
    const [one] = ids();
    if (one === undefined) throw new Error('one entry expected');
    run((draft) => {
      draft.change(one, titled('other'));
      draft.add(titled('one'));
    });
    expect(savedTitles()).toEqual(['one', undefined]);
    run((draft) => {
      draft.follow([titled('other'), titled('one')]);
    });
    expect(savedTitles()).toEqual(['other', 'one']);
  });

  it('gives a saved title to the first replaced entry that carries it', () => {
    const { run, savedTitles } = renderEntries(titled('one'));
    run((draft) => {
      draft.replace([titled('new'), titled('one'), titled('one')], [titled('one')]);
    });
    expect(savedTitles()).toEqual([undefined, 'one', undefined]);
  });
});
