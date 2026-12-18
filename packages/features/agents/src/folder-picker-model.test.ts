import { describe, expect, it } from 'vitest';

import {
  folderOfPath,
  installedSkillOption,
  installedSkillReading,
  pickerFieldState,
  pickerReadState,
  storedFolders,
} from './folder-picker-model';
import { installedSkill } from './test-utils';

const WORDS = { placeholder: 'Add…', everyAdded: 'All added', noItem: 'Nothing here' };

describe('the folder picker model', () => {
  it("the folders are each file's path before its last segment, once each, less the installed skills' place", () => {
    expect(
      storedFolders([
        'skills/review/SKILL.md',
        'top.md',
        'docs/README.md',
        'skills/review/notes.md',
        '.tai42-skills/helper/1.0.0/SKILL.md',
        '.tai42-skills/index.json',
        '.tai42-skills-notes/a.md',
      ]),
    ).toEqual(['skills/review', 'docs', '.tai42-skills-notes']);
  });

  it('a chosen folder takes its last path segment as its name', () => {
    expect(folderOfPath('skills/review')).toEqual({ name: 'review', source: 'skills/review' });
    expect(folderOfPath('docs')).toEqual({ name: 'docs', source: 'docs' });
  });

  it("an installed skill's option reads its name, then its description where it has one", () => {
    expect(installedSkillOption(installedSkill())).toEqual({
      value: 'helper',
      label: 'helper — Helps with the notes.',
    });
    expect(installedSkillOption(installedSkill({ description: '' }))).toEqual({
      value: 'helper',
      label: 'helper',
    });
  });

  it.each([
    { read: { data: [], isFetching: true, isError: false }, state: 'loaded' },
    { read: { data: undefined, isFetching: true, isError: false }, state: 'loading' },
    { read: { data: undefined, isFetching: true, isError: true }, state: 'loading' },
    { read: { data: undefined, isFetching: false, isError: true }, state: 'failed' },
  ] as const)('a read $read is $state', ({ read, state }) => {
    expect(pickerReadState(read)).toBe(state);
  });

  it.each([
    {
      case: 'an option to add, another read loading',
      groups: [
        { read: 'loaded', items: 1, options: 1 },
        { read: 'loading', items: 0, options: 0 },
      ],
      field: { text: 'Add…', enabled: true },
    },
    {
      case: 'nothing to add, a read failed',
      groups: [
        { read: 'loaded', items: 1, options: 0 },
        { read: 'failed', items: 0, options: 0 },
      ],
      field: { text: 'Add…', enabled: false },
    },
    {
      case: 'every read loaded, every item added',
      groups: [
        { read: 'loaded', items: 1, options: 0 },
        { read: 'loaded', items: 0, options: 0 },
      ],
      field: { text: 'All added', enabled: true },
    },
    {
      case: 'every read loaded, no item',
      groups: [
        { read: 'loaded', items: 0, options: 0 },
        { read: 'loaded', items: 0, options: 0 },
      ],
      field: { text: 'Nothing here', enabled: false },
    },
  ] as const)('the field with $case', ({ groups, field }) => {
    expect(pickerFieldState(groups, WORDS)).toEqual(field);
  });

  it.each([
    { pinned: true, installed: undefined, reading: 'installed · v1.0.0' },
    { pinned: true, installed: [installedSkill()], reading: 'installed · v1.0.0' },
    {
      pinned: true,
      installed: [installedSkill({ version: '1.2.0' })],
      reading: 'installed · v1.0.0 · saves as v1.2.0',
    },
    { pinned: true, installed: [], reading: 'installed · v1.0.0 · no longer installed' },
    { pinned: false, installed: undefined, reading: 'installed · v1.0.0' },
    {
      pinned: false,
      installed: [installedSkill({ version: '1.2.0' })],
      reading: 'installed · v1.2.0',
    },
    { pinned: false, installed: [], reading: 'installed · v1.0.0 · no longer installed' },
  ])(
    'a skill at v1.0.0, pinned $pinned, over $installed reads "$reading"',
    ({ pinned, installed, reading }) => {
      expect(
        installedSkillReading(
          { name: 'helper', item: 'helper', version: '1.0.0', pinned },
          installed,
        ),
      ).toBe(reading);
    },
  );
});
