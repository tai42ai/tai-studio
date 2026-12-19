import { type ReactNode, useRef } from 'react';

import { useFocusReturnOnLeave } from './focus-return';
import { Button, type ButtonProps } from './primitives';

export type LeavingButtonProps = Omit<ButtonProps, 'ref' | 'type'>;

/**
 * A button its own press can take off the page: the keyboard focus stays with the nearest
 * element around it that is still there.
 */
export function LeavingButton(props: LeavingButtonProps): ReactNode {
  const root = useRef<HTMLButtonElement>(null);
  useFocusReturnOnLeave(root);
  return <Button {...props} type="button" ref={root} />;
}
