import { describe, expect, it } from 'vitest';

import {
  fileName,
  joinPath,
  pathSegments,
  placeContents,
  placeFile,
  placeFolder,
} from './workspace-path';

const inFolder = (path: string): File =>
  Object.defineProperty(new File(['a'], fileName(path)), 'webkitRelativePath', { value: path });

describe('a path under the workspace', () => {
  it('joins a name to a directory, the root being the empty path', () => {
    expect(joinPath('', 'a.md')).toBe('a.md');
    expect(joinPath('notes/old', 'a.md')).toBe('notes/old/a.md');
  });

  it('names its file', () => {
    expect(fileName('a.md')).toBe('a.md');
    expect(fileName('notes/old/a.md')).toBe('a.md');
  });

  it('is walked from the workspace', () => {
    expect(pathSegments('')).toEqual([{ name: '/workspace', path: '' }]);
    expect(pathSegments('notes/old')).toEqual([
      { name: '/workspace', path: '' },
      { name: 'notes', path: 'notes' },
      { name: 'old', path: 'notes/old' },
    ]);
  });
});

describe('a picked file', () => {
  it('lands under its name in the directory', () => {
    const file = new File(['a'], 'a.md');
    expect(placeFile('')(file)).toEqual({ to: 'a.md', shown: 'a.md' });
    expect(placeFile('docs')(file)).toEqual({ to: 'docs/a.md', shown: 'a.md' });
  });

  it('of a folder lands under the folder’s own name', () => {
    const file = inFolder('notes/deep/a.md');
    expect(placeFolder('docs')(file)).toEqual({
      to: 'docs/notes/deep/a.md',
      shown: 'notes/deep/a.md',
    });
  });

  it('of a folder’s contents lands without the folder’s name, its row showing all of the path', () => {
    const file = inFolder('mine/review/SKILL.md');
    expect(placeContents('.claude/skills')(file)).toEqual({
      to: '.claude/skills/review/SKILL.md',
      shown: '.claude/skills/review/SKILL.md',
    });
  });
});
