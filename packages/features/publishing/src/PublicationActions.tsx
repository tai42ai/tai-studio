/**
 * A publication's menu: its address opened and copied, for everyone who reaches it, and its
 * owner's acts. A copy's outcome stands beside the menu.
 */
import { apiRoutes, type PublicationEntry } from '@tai42/api-client';
import {
  ActionMenu,
  type ActionMenuItem,
  COPIED_LABEL,
  copyFailureWords,
  coversOwnerAct,
  useCapabilities,
  useClipboardCopy,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { PublicationAct } from './PublicationActDialog';

/** The owner's acts in the menu's order, each with the route its grant is read from. */
const OWNER_ACTS = [
  { act: 'rename', label: 'Rename…', route: apiRoutes.post_api_publications_name_rename },
  { act: 'share', label: 'Share…', route: apiRoutes.post_api_publications_name_share },
  {
    act: 'delete',
    label: 'Delete…',
    route: apiRoutes.delete_api_publications_name,
    danger: true,
  },
] as const;

const COPY_FAILURES = copyFailureWords('Select the address and copy it.');

export function PublicationActions({
  publication,
  onAct,
}: {
  readonly publication: PublicationEntry;
  readonly onAct: (act: PublicationAct) => void;
}): ReactNode {
  const { state: access } = useCapabilities();
  const { copied, error, copy } = useClipboardCopy(COPY_FAILURES);
  const { name, address, owner } = publication;
  const items: ActionMenuItem[] = [
    {
      id: 'open',
      label: 'Open',
      onSelect: () => {
        window.open(address, '_blank', 'noopener,noreferrer');
      },
    },
    { id: 'copy', label: 'Copy address', onSelect: () => void copy(() => address) },
    ...OWNER_ACTS.filter(({ route }) => coversOwnerAct(access, owner, route)).map(
      ({ act, route: _route, ...item }) => ({
        ...item,
        id: act,
        onSelect: () => {
          onAct({ act, publication });
        },
      }),
    ),
  ];
  return (
    <>
      <ActionMenu label={`Actions for ${name}`} items={items} />
      <span role="status" className="tai-muted">
        {copied ? COPIED_LABEL : null}
      </span>
      {error === undefined ? null : (
        <span role="alert" className="tai-field-error">
          {error}
        </span>
      )}
    </>
  );
}
