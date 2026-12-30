import { ScrollRegion, Table, TBody, TH, THead, TR } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export interface TableFrameProps {
  /** The table's accessible name. */
  readonly label: string;
  readonly columns: readonly string[];
  readonly children: ReactNode;
}

/** A tab's table: its column headers over `children`, its rows. */
export function TableFrame({ label, columns, children }: TableFrameProps): ReactNode {
  return (
    <ScrollRegion label={label}>
      <Table>
        <THead>
          <TR>
            {columns.map((column) => (
              <TH key={column}>{column}</TH>
            ))}
          </TR>
        </THead>
        <TBody>{children}</TBody>
      </Table>
    </ScrollRegion>
  );
}
