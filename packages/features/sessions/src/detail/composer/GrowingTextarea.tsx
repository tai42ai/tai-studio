/**
 * A `Textarea` as tall as its text, wrapped lines counted, between two and eight lines; past
 * eight it scrolls. An unseen copy of the text, in the same class and grid cell, sets the height,
 * so it follows the column's width as well as the typing.
 */
import { Textarea, type TextareaProps } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';

// A border-box height holds the class's block padding and its border beside the lines.
const heightOf = (lines: number): string =>
  `calc(${String(lines)}lh + 2 * var(--tai-space-2) + 2px)`;

const cellStyle: CSSProperties = {
  gridArea: '1 / 1',
  minWidth: 0,
  minHeight: heightOf(2),
  maxHeight: heightOf(8),
};

const copyStyle: CSSProperties = {
  ...cellStyle,
  visibility: 'hidden',
  overflow: 'hidden',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'break-word',
};

export type GrowingTextareaProps = Omit<TextareaProps, 'rows' | 'style' | 'value'> & {
  readonly value: string;
};

export function GrowingTextarea({ value, ...props }: GrowingTextareaProps): ReactNode {
  return (
    <div style={{ display: 'grid' }}>
      <div aria-hidden="true" className="tai-textarea" style={copyStyle}>
        {/* A last line break draws no line of its own without one after it. */}
        {`${value}\n`}
      </div>
      <Textarea {...props} value={value} rows={2} style={{ ...cellStyle, resize: 'none' }} />
    </div>
  );
}
