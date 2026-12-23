/** How the agent editor shows an installed skill: its option in the picker and its chip reading. */
import type { InstalledSkill } from '@tai42/api-client';
import type { SearchableSelectOption } from '@tai42/studio-sdk';

import type { DraftInstalledSkill } from './agent-draft';

/** An installed skill's option: its name, then its description where it has one. */
export function installedSkillOption({
  name,
  description,
}: InstalledSkill): SearchableSelectOption {
  return { value: name, label: description === '' ? name : `${name} — ${description}` };
}

/**
 * An installed skill's chip reading: its version — a saved skill's pinned one, a skill chosen in
 * this edit's as the listing gave it then — alone while the installed skills are not loaded, and
 * once they are, marked no longer installed where the listing lacks its item; otherwise a skill
 * chosen in this edit reads the installed version, and a saved one adds the version a save takes
 * where it differs.
 */
export function installedSkillReading(
  skill: DraftInstalledSkill,
  installed: readonly InstalledSkill[] | undefined,
): string {
  const entry = installed?.find((each) => each.name === skill.item);
  const { version } = skill;
  if (installed === undefined) return `installed · v${version}`;
  if (entry === undefined) return `installed · v${version} · no longer installed`;
  if (!skill.pinned) return `installed · v${entry.version}`;
  return entry.version === version
    ? `installed · v${version}`
    : `installed · v${version} · saves as v${entry.version}`;
}
