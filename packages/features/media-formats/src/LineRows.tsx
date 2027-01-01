/** The rows of the lines dialog: per line its two format boxes and Remove, then Add line. */
import type { ConversionLine, MediaFormat } from '@tai42/api-client';
import { Button, Field, Select, type SelectGroup, useBreakpoint } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode, Ref } from 'react';

import { formatGroups } from './formats';
import {
  type DraftLine,
  fromChoices,
  heldByOthers,
  type LineSide,
  newLine,
  toChoices,
  withFrom,
  withTo,
} from './lines-draft';
import type { LineFocus } from './useLineFocus';

const HALF_FILLED = 'Choose both formats, or remove the line.';

const COLUMN: Record<LineSide, string> = { from: 'From', to: 'To' };

/** The heads and each row are grids of their own, so the last column has a fixed width. */
const wideStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) 6.5rem',
  gap: 'var(--tai-space-3)',
  alignItems: 'center',
};

const narrowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 'var(--tai-space-2)',
};

function FormatBox({
  position,
  side,
  labelled,
  value,
  groups,
  disabled = false,
  boxRef,
  onChange,
}: {
  readonly position: number;
  readonly side: LineSide;
  /** Whether the box carries its column's name itself. */
  readonly labelled: boolean;
  readonly value: string;
  readonly groups: readonly SelectGroup[];
  readonly disabled?: boolean;
  readonly boxRef: Ref<HTMLDivElement>;
  readonly onChange: (format: string) => void;
}): ReactNode {
  return (
    <div ref={boxRef} className="tai-stack tai-stack-1">
      {labelled ? (
        <span aria-hidden="true" className="tai-field-label">
          {COLUMN[side]}
        </span>
      ) : null}
      <Select
        aria-label={`Line ${String(position)}, ${side}`}
        value={value}
        groups={groups}
        disabled={disabled}
        onValueChange={onChange}
      />
    </div>
  );
}

export interface LineRowsProps {
  readonly lines: readonly DraftLine[];
  readonly formats: readonly MediaFormat[];
  /** The pairs a line may take. */
  readonly offered: readonly ConversionLine[];
  readonly focus: LineFocus;
  readonly onChange: (lines: readonly DraftLine[]) => void;
}

export function LineRows({ lines, formats, offered, focus, onChange }: LineRowsProps): ReactNode {
  const { isPhone } = useBreakpoint();
  const { addRef, boxRef, toBox, toAdd } = focus;
  const change = (next: DraftLine): void => {
    onChange(lines.map((line) => (line.id === next.id ? next : line)));
  };
  const add = (): void => {
    const line = newLine(lines);
    toBox(line.id, 'from');
    onChange([...lines, line]);
  };
  const remove = (index: number): void => {
    const following = lines[index + 1];
    if (following === undefined) toAdd();
    else toBox(following.id, 'from');
    onChange(lines.filter((_, at) => at !== index));
  };
  return (
    <div className="tai-stack tai-stack-3">
      {isPhone || lines.length === 0 ? null : (
        <div aria-hidden="true" style={wideStyle}>
          <span className="tai-field-label">{COLUMN.from}</span>
          <span className="tai-field-label">{COLUMN.to}</span>
        </div>
      )}
      {lines.map((line, index) => {
        const position = index + 1;
        const box = { position, labelled: isPhone };
        return (
          <Field
            key={line.id}
            label={`Line ${String(position)}`}
            hideLabel
            group
            error={line.told ? HALF_FILLED : undefined}
          >
            <div style={isPhone ? narrowStyle : wideStyle}>
              <FormatBox
                {...box}
                side="from"
                value={line.from}
                groups={formatGroups(
                  formats,
                  fromChoices(offered, line),
                  'from',
                  heldByOthers(lines, line),
                )}
                boxRef={boxRef(line.id, 'from')}
                onChange={(from) => {
                  change(withFrom(line, from, offered));
                }}
              />
              <FormatBox
                {...box}
                side="to"
                value={line.to}
                groups={formatGroups(formats, toChoices(offered, line), 'to')}
                disabled={line.from === ''}
                boxRef={boxRef(line.id, 'to')}
                onChange={(to) => {
                  change(withTo(line, to));
                }}
              />
              <div>
                <Button
                  type="button"
                  aria-label={`Remove line ${String(position)}`}
                  onClick={() => {
                    remove(index);
                  }}
                >
                  Remove
                </Button>
              </div>
            </div>
          </Field>
        );
      })}
      <div>
        <Button ref={addRef} type="button" onClick={add}>
          Add line
        </Button>
      </div>
    </div>
  );
}
