/** What a copy button tells once pressed: the spoken outcome, and the failure drawn under it. */
import type { ReactNode } from 'react';

import { XCircleIcon } from './icons';

export function CopyAnnouncement({ text }: { readonly text: string }): ReactNode {
  return (
    <span aria-live="polite" className="tai-visually-hidden">
      {text}
    </span>
  );
}

export function CopyFailure({ error }: { readonly error: string | undefined }): ReactNode {
  if (error === undefined) return null;
  return (
    <span role="alert" className="tai-field-error">
      <XCircleIcon />
      {error}
    </span>
  );
}
