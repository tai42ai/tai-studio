/**
 * The line a schema change leaves when its migration rewrote records: how many, and the version.
 * A state's own change names the version its records moved to. A template replace answers with
 * the template's version, which is no state's, so {@link TemplateSavedLine} names the template.
 */
import { type ReactNode } from 'react';

/** What a schema change's answer says about its migration. */
export interface MigrationSaved {
  readonly version: number;
  /** How many records the migration rewrote; `null` when the change carried none. */
  readonly migrated: number | null;
}

interface SavedLineProps {
  readonly saved: MigrationSaved | null;
}

function SavedLine({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <p role="status" style={{ margin: 0 }}>
      {children}
    </p>
  );
}

/** "1 record rewritten", "2 records rewritten". */
function rewritten(count: number): string {
  return `${String(count)} ${count === 1 ? 'record' : 'records'} rewritten`;
}

export function MigrationSavedLine({ saved }: SavedLineProps): ReactNode {
  if (!saved?.migrated) return null;
  return (
    <SavedLine>{`Saved. ${rewritten(saved.migrated)} to version ${String(saved.version)}.`}</SavedLine>
  );
}

export function TemplateSavedLine({ saved }: SavedLineProps): ReactNode {
  if (!saved?.migrated) return null;
  return (
    <SavedLine>
      {`Template saved as version ${String(saved.version)}. ${rewritten(saved.migrated)}.`}
    </SavedLine>
  );
}
