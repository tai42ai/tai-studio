import { describe, expect, it } from 'vitest';

import { folderOfPath, storedFolders } from './stored-folders';

describe('the stored folders', () => {
  it("the folders are every folder above a file, outer before inner, once each, less the installed skills' place", () => {
    expect(
      storedFolders([
        'skills/review/SKILL.md',
        'top.md',
        'kits/review/skills/lint/SKILL.md',
        'docs/README.md',
        'skills/review/notes.md',
        '.tai42-skills/helper/1.0.0/SKILL.md',
        '.tai42-skills/index.json',
        '.tai42-skills-notes/a.md',
      ]),
    ).toEqual([
      'skills',
      'skills/review',
      'kits',
      'kits/review',
      'kits/review/skills',
      'kits/review/skills/lint',
      'docs',
      '.tai42-skills-notes',
    ]);
  });

  it('a chosen folder takes its last path segment as its name', () => {
    expect(folderOfPath('skills/review')).toEqual({ name: 'review', source: 'skills/review' });
    expect(folderOfPath('docs')).toEqual({ name: 'docs', source: 'docs' });
  });
});
