/** A tool's row as the server lists it, for a test to set the facts it is about. */
import type { ToolTagEntry } from '@tai42/api-client';

/** The row of the tool `name` (`listToolTags`): nobody owns it, and it declares nothing. */
export function toolTagRow(name: string, overrides: Partial<ToolTagEntry> = {}): ToolTagEntry {
  return {
    name,
    owner: null,
    description: null,
    tags: [],
    badges: [],
    hidden: false,
    schedulable: false,
    ...overrides,
  };
}
