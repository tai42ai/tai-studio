import { describe, expect, it } from 'vitest';

import { installedSkillOption, installedSkillReading } from './installed-skill-display';
import { installedSkill } from './test-utils';

describe("an installed skill's display", () => {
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
