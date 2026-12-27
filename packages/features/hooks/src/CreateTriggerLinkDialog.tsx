/**
 * The create-trigger-link flow: a form that, on success, becomes a shown-once QR
 * dialog for the minted link. The link is shown only here, so neither a dismiss nor Back
 * leaves the dialog while the create runs or during the reveal, which only the explicit
 * Done button closes; the form phase is otherwise an ordinary dismissable modal.
 */
import { Dialog, useNavigationGuard } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { MintedLinkReveal } from './MintedLinkReveal';
import { TriggerLinkForm } from './TriggerLinkForm';
import { useCreateTriggerLink } from './useCreateTriggerLink';

export function CreateTriggerLinkDialog({ onClose }: { readonly onClose: () => void }): ReactNode {
  const form = useCreateTriggerLink();
  const held = form.mutation.isPending || form.link !== null;
  useNavigationGuard(held, () => false);

  return (
    <Dialog
      title="Create trigger link"
      refreshNoun="this form"
      open
      dismissable={!held}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {form.url !== null && form.link !== null && form.qr !== null ? (
        <MintedLinkReveal
          url={form.url}
          link={form.link}
          needsApiKey={form.linkNeedsApiKey}
          qr={form.qr}
          onClose={onClose}
        />
      ) : (
        <TriggerLinkForm form={form} onClose={onClose} />
      )}
    </Dialog>
  );
}
