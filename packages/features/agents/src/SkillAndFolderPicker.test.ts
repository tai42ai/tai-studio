import { describe, expect, it, vi } from 'vitest';

import {
  addChosenOption,
  optionValue,
  type SkillAndFolderPickerGroup,
} from './SkillAndFolderPicker';

function group(onAdd: (value: string) => void): SkillAndFolderPickerGroup {
  return {
    label: 'Your folders',
    read: 'loaded',
    error: null,
    retry: () => undefined,
    loadingLine: 'Loading your folders…',
    failedLine: 'Your stored files could not be loaded',
    items: 1,
    options: [{ value: 'docs/a:b', label: 'docs/a:b' }],
    onAdd,
  };
}

describe('the skill-and-folder picker', () => {
  it('adds a chosen option through the group its value names, the value whole', () => {
    const first = vi.fn();
    const second = vi.fn();
    addChosenOption([group(first), group(second)], optionValue(1, 'docs/a:b'));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith('docs/a:b');
  });

  it.each(['2:docs', 'docs'])('raises on a chosen value %s naming no group', (chosen) => {
    const onAdd = vi.fn();
    expect(() => {
      addChosenOption([group(onAdd)], chosen);
    }).toThrow(`The chosen option ${chosen} names no group of the picker.`);
    expect(onAdd).not.toHaveBeenCalled();
  });
});
