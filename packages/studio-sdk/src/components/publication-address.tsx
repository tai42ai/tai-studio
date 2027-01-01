import type { ReactNode } from 'react';

/** The address a publication answers at, as a link that opens it in a tab of its own. */
export function PublicationAddress({ address }: { readonly address: string }): ReactNode {
  return (
    <a className="tai-link" href={address} target="_blank" rel="noopener noreferrer external">
      {address}
    </a>
  );
}
