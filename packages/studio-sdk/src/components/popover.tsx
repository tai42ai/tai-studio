/**
 * `Popover` — a design-system wrapper over Radix Popover: a small non-modal surface (role
 * `dialog`) anchored to its trigger and named by its label, for content a person acts in
 * without leaving the page.
 *
 * Radix owns the behaviour: Escape and a press outside close it, focus moves into the content
 * on open and returns to the trigger on close unless a press or a focus outside closed it, and
 * the content is mounted only while open.
 */
import * as RadixPopover from '@radix-ui/react-popover';
import type { ReactElement, ReactNode } from 'react';

import { assertSlotElement } from '../element-slot';

export interface PopoverProps {
  /** The element that opens it: a single element, which takes Radix's props and ref. */
  readonly trigger: ReactElement;
  /** The accessible name of the surface. */
  readonly label: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly children?: ReactNode;
  /** The trigger's edge the surface lines up with. */
  readonly align?: 'start' | 'center' | 'end';
}

export function Popover({
  trigger,
  label,
  open,
  onOpenChange,
  children,
  align = 'start',
}: PopoverProps): ReactNode {
  assertSlotElement(trigger, 'Popover `trigger`');
  return (
    <RadixPopover.Root open={open} onOpenChange={onOpenChange}>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content
          className="tai-popover"
          aria-label={label}
          align={align}
          sideOffset={4}
        >
          {children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
