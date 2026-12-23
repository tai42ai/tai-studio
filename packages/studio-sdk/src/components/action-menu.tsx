/**
 * `ActionMenu` — a row's or a card's overflow menu: a ghost "Actions" button
 * whose accessible name the caller completes ("Actions for <name>", which keeps
 * the visible word at its start) that opens a `role="menu"` list of
 * `role="menuitem"` buttons, the WAI-ARIA menu-button pattern. The list is drawn
 * in a portal and positioned beside the trigger, so no scrolling box around the
 * menu cuts it.
 *
 * Opening moves focus to the first item; ArrowDown/ArrowUp move between items
 * (wrapping), Home/End jump to the ends, Escape and Tab close and return focus to
 * the trigger. Activating an item closes the menu, returns focus to the trigger,
 * then runs the item's action, so a dialog the action opens takes focus from a
 * settled trigger. A pointer press outside the menu closes it.
 *
 * While the write an item started is in flight the trigger is a `Button` in its pending
 * state, reading `pendingLabel` alone, and opens nothing; a menu whose items write carries
 * its `pendingLabel` from its first render, as `Button` asks.
 *
 * The caller passes only the items the session may use; with none the menu is
 * not drawn at all (a hidden control takes no line).
 */
import * as RadixPopover from '@radix-ui/react-popover';
import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';

import { ChevronDownIcon } from './icons';
import { Button, type ButtonProps } from './primitives';

export interface ActionMenuItem {
  readonly id: string;
  readonly label: string;
  readonly onSelect: () => void;
  /** Paints the item in the error tone (a destructive action). */
  readonly danger?: boolean;
}

export interface ActionMenuProps extends Pick<ButtonProps, 'pending' | 'pendingLabel'> {
  /** The trigger's accessible name, e.g. "Actions for Acme". */
  readonly label: string;
  readonly items: readonly ActionMenuItem[];
}

export function ActionMenu({ label, items, pending, pendingLabel }: ActionMenuProps): ReactNode {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  if (items.length === 0) return null;

  /** Closes with focus on the trigger before the caller goes on. */
  const close = (): void => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const focusItem = (index: number): void => {
    const count = items.length;
    itemRefs.current[((index % count) + count) % count]?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const current = itemRefs.current.findIndex((item) => item === document.activeElement);
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusItem(current + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusItem(current - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusItem(0);
        break;
      case 'End':
        event.preventDefault();
        focusItem(items.length - 1);
        break;
      case 'Tab':
        event.preventDefault();
        close();
        break;
      default:
        break;
    }
  };

  return (
    <RadixPopover.Root open={open} onOpenChange={setOpen}>
      <RadixPopover.Trigger asChild>
        <Button
          ref={triggerRef}
          type="button"
          variant="ghost"
          pending={pending}
          pendingLabel={pendingLabel}
          aria-label={pending === true ? undefined : label}
          aria-haspopup="menu"
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && !open && pending !== true) {
              event.preventDefault();
              setOpen(true);
            }
          }}
        >
          Actions
          <ChevronDownIcon />
        </Button>
      </RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content
          role="menu"
          aria-label={label}
          className="tai-action-menu-list"
          align="end"
          sideOffset={4}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            focusItem(0);
          }}
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item, index) => (
            <button
              key={item.id}
              ref={(node) => {
                itemRefs.current[index] = node;
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={
                item.danger === true
                  ? 'tai-action-menu-item tai-action-menu-item-danger'
                  : 'tai-action-menu-item'
              }
              onClick={() => {
                close();
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
