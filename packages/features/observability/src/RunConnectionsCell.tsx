/**
 * The Connections cell of a run: how many connections it used, how many of them shared,
 * and each setting it fell back to. The connection ids are the cell's tooltip.
 */
import type { Run } from '@tai42/api-client';
import { EMPTY_PLACEHOLDER, TD } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** The wording of a setting a sign-in fell back to. */
export function settingText(name: string): string {
  return `setting ${name}`;
}

export function RunConnectionsCell({
  connections,
}: {
  readonly connections: Run['connections'];
}): ReactNode {
  const settings: string[] = [];
  const ids: string[] = [];
  let used = 0;
  let shared = 0;
  for (const item of connections ?? []) {
    if (!item.known) {
      // An entry of another shape counts as a connection whose id cannot be read.
      used += 1;
    } else if ('setting' in item.entry) {
      settings.push(settingText(item.entry.setting));
    } else {
      used += 1;
      ids.push(item.entry.connection_id);
      if (item.entry.shared) shared += 1;
    }
  }
  const count = shared > 0 ? `${String(used)} (${String(shared)} shared)` : String(used);
  const parts = used > 0 ? [count, ...settings] : settings;
  return (
    <TD style={{ whiteSpace: 'nowrap' }} title={ids.length > 0 ? ids.join(', ') : undefined}>
      {parts.length > 0 ? parts.join(', ') : EMPTY_PLACEHOLDER}
    </TD>
  );
}
