/** One act of a menu as a button of its own: held while it runs, or refused with its reason. */
import { type ActionMenuItem, Button, type ButtonProps, Tooltip } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useId } from 'react';

export function ActButton({
  item,
  label = item.label,
  pending,
  pendingLabel,
}: {
  readonly item: ActionMenuItem;
  /** What the button reads, where the item's own label does not say enough here. */
  readonly label?: string;
} & Pick<ButtonProps, 'pending' | 'pendingLabel'>): ReactNode {
  const refusalId = useId();
  const { refusal, danger, onSelect } = item;
  if (refusal === undefined) {
    return (
      <Button
        variant={danger === true ? 'danger' : 'secondary'}
        pending={pending}
        pendingLabel={pendingLabel}
        onClick={onSelect}
      >
        {label}
      </Button>
    );
  }
  return (
    <>
      <Tooltip content={refusal}>
        <Button aria-disabled aria-describedby={refusalId}>
          {label}
        </Button>
      </Tooltip>
      <span id={refusalId} className="tai-visually-hidden">
        {refusal}
      </span>
    </>
  );
}
