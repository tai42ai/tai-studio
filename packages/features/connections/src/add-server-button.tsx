/** The header's "Add MCP server", for a session that may install from the marketplace. */
import { apiRoutes } from '@tai42/api-client';
import { Button, useCanWrite } from '@tai42/studio-sdk';
import { type ReactNode, type RefObject, useEffect, useRef } from 'react';

/**
 * The button's focus across the add's hand-off: the client credentials dialog takes the
 * place of the add's, so it opens with no opener to return the focus to, and the button
 * takes the focus back once no dialog is open.
 */
export function useAddServerFocus(dialogOpen: boolean): {
  readonly buttonRef: RefObject<HTMLButtonElement | null>;
  /** The add's dialog gives way to another. */
  readonly onHandOff: () => void;
} {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const handedOff = useRef(false);
  useEffect(() => {
    if (dialogOpen || !handedOff.current) return;
    handedOff.current = false;
    buttonRef.current?.focus();
  }, [dialogOpen]);
  return {
    buttonRef,
    onHandOff: (): void => {
      handedOff.current = true;
    },
  };
}

export function AddServerButton({
  ref,
  onOpen,
}: {
  readonly ref: RefObject<HTMLButtonElement | null>;
  readonly onOpen: () => void;
}): ReactNode {
  const canInstall = useCanWrite(apiRoutes.post_api_marketplace_install.path);
  if (!canInstall) return null;
  return (
    <Button ref={ref} type="button" variant="primary" onClick={onOpen}>
      Add MCP server
    </Button>
  );
}
