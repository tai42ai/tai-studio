/** The states master table: header columns (trimmed in split mode) and one row per state. */
import type { StateListItem } from '@tai42/api-client';
import { TableFrame } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { OwnershipHeaders } from './OwnershipCells';
import { StateRow } from './StateRow';

export interface StatesTableProps {
  readonly states: readonly StateListItem[];
  readonly selected: string | undefined;
  readonly compact: boolean;
}

export function StatesTable({ states, selected, compact }: StatesTableProps): ReactNode {
  return (
    <TableFrame
      label="States"
      columns={[
        'Name',
        'Subject kinds',
        <OwnershipHeaders key="ownership" />,
        ...(compact ? [] : ['Records', 'Templates', 'Consumers', 'Updated']),
      ]}
    >
      {states.map((state) => (
        <StateRow
          key={state.name}
          state={state}
          selected={state.name === selected}
          compact={compact}
        />
      ))}
    </TableFrame>
  );
}
