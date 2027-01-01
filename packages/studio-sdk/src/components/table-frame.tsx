import type { ReactElement, ReactNode } from 'react';

import { Skeleton } from './primitives';
import { ScrollRegion } from './scroll-region';
import { Table, TBody, TD, TH, THead, TR } from './table';

export interface TableFrameProps {
  /** The accessible name of the scrolling region around the table. */
  readonly label: string;
  /** The headers in order: a text, or a keyed element that draws its own `TH` cells. */
  readonly columns: readonly (string | ReactElement)[];
  /** The name of the table itself, where it has one beside its region's. */
  readonly tableLabel?: string;
  readonly 'data-testid'?: string;
  readonly children: ReactNode;
}

/** A scrolling table: its column headers over `children`, its rows. */
export function TableFrame({
  label,
  columns,
  tableLabel,
  'data-testid': testId,
  children,
}: TableFrameProps): ReactNode {
  return (
    <ScrollRegion label={label}>
      <Table aria-label={tableLabel} data-testid={testId}>
        <THead>
          <TR>
            {columns.map((column) =>
              typeof column === 'string' ? <TH key={column}>{column}</TH> : column,
            )}
          </TR>
        </THead>
        <TBody>{children}</TBody>
      </Table>
    </ScrollRegion>
  );
}

/** A `TableFrame` whose rows are still being read. */
export function LoadingTableFrame({
  label,
  columns,
}: Pick<TableFrameProps, 'label' | 'columns'>): ReactNode {
  return (
    <TableFrame label={label} columns={columns}>
      <TR>
        <TD colSpan={columns.length}>
          <Skeleton height={120} />
        </TD>
      </TR>
    </TableFrame>
  );
}
