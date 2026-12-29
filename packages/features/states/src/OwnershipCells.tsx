/** The Owner and Visibility columns of the states table and the template catalog. */
import type { StateListItem, StateTemplateListItem } from '@tai42/api-client';
import { OwnershipBadges, ownsRecord, TD, TH, useCapabilities } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function OwnershipHeaders(): ReactNode {
  return (
    <>
      <TH>Owner</TH>
      <TH>Visibility</TH>
    </>
  );
}

/** The record's owner (`You` for the reader's own), then whom it is shared with. */
export function OwnershipCells({
  record,
}: {
  readonly record: StateListItem | StateTemplateListItem;
}): ReactNode {
  const { state: access } = useCapabilities();
  return (
    <>
      <TD>{ownsRecord(access, record.owner) ? 'You' : record.owner_display_name}</TD>
      <TD>
        <OwnershipBadges sharedWith={record.shared_with} enabled={record.enabled} />
      </TD>
    </>
  );
}
