/**
 * One draggable URL chip in the access-control mapper. The chip's label area is
 * the drag handle (a `role="button"` element dnd-kit makes pointer- AND
 * keyboard-operable); an optional inline remove control sits beside it as a
 * separate button so no interactive element is nested inside another.
 *
 * A chip carries a `route` or a `sub-mcp` url. Route chips surfaced from the
 * unassigned bucket also render their HTTP methods as a secondary label.
 */
import { useDraggable } from '@dnd-kit/core';
import { ActionButton, CloseIcon } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';

/** Where a chip currently lives — its origin zone. */
export type ZoneRef =
  | { readonly kind: 'scope'; readonly scopeId: string }
  | { readonly kind: 'unassigned' }
  | { readonly kind: 'public' };

/** The typed payload a chip carries through a drag. */
export interface ChipData {
  readonly url: string;
  readonly itemType: 'route' | 'sub-mcp';
  /** The mount's served access pattern when `itemType === 'sub-mcp'`, else `null`. */
  readonly accessPattern: string | null;
  readonly origin: ZoneRef;
  /** The HTTP methods for an unassigned route chip; empty otherwise. */
  readonly methods: readonly string[];
}

/** A chip reads; it is not a control. The mono face is the only local addition. */
const chipStyle: CSSProperties = { fontFamily: 'var(--tai-font-mono)' };

const handleStyle: CSSProperties = {
  display: 'inline-flex',
  flexDirection: 'column',
  gap: '2px',
  background: 'transparent',
  border: 'none',
  padding: 0,
  color: 'var(--tai-color-text)',
  textAlign: 'left',
  font: 'inherit',
};

const methodsStyle: CSSProperties = {
  fontSize: 'var(--tai-text-xs)',
  color: 'var(--tai-color-text-muted)',
  fontFamily: 'var(--tai-font-sans)',
};

const removeStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '1.25rem',
  height: '1.25rem',
  // Transparent ground: this edge is the button's ONLY boundary, so it takes the
  // contrast-safe control token rather than the decorative one.
  border: '1px solid var(--tai-color-control-border)',
  borderRadius: 'var(--tai-radius-sm)',
  background: 'transparent',
  color: 'var(--tai-color-text-muted)',
  cursor: 'pointer',
  lineHeight: 1,
};

export function ScopeItemChip({
  data,
  interactive,
  onRemove,
  removeLabel,
}: {
  readonly data: ChipData;
  readonly interactive: boolean;
  /** When present, renders the inline remove control, held while not `interactive`. */
  readonly onRemove?: (data: ChipData) => void;
  readonly removeLabel?: string;
}): ReactNode {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: data.url,
    data,
    disabled: !interactive,
  });

  const dragStyle: CSSProperties = {
    ...handleStyle,
    cursor: interactive ? 'grab' : 'default',
    transform:
      transform === null
        ? undefined
        : `translate3d(${String(transform.x)}px, ${String(transform.y)}px, 0)`,
    opacity: isDragging ? 0.5 : 1,
  };

  const kindLabel = data.itemType === 'sub-mcp' ? 'sub-MCP mount' : data.methods.join(' ');

  return (
    <span className="tai-chip tai-chip-static" style={chipStyle}>
      <ActionButton
        ref={setNodeRef}
        type="button"
        style={dragStyle}
        aria-label={`${data.url}${kindLabel === '' ? '' : ` (${kindLabel})`}`}
        {...attributes}
        {...listeners}
      >
        <span>{data.url}</span>
        {kindLabel === '' ? null : <span style={methodsStyle}>{kindLabel}</span>}
      </ActionButton>
      {onRemove !== undefined ? (
        <ActionButton
          type="button"
          style={removeStyle}
          aria-label={removeLabel ?? `Remove ${data.url}`}
          aria-disabled={!interactive}
          onClick={() => {
            onRemove(data);
          }}
        >
          <CloseIcon />
        </ActionButton>
      ) : null}
    </span>
  );
}
