/**
 * The publications as one table, in the server's order. A row's name is the link that opens the
 * publication; a pointer click anywhere else on the row opens it too.
 */
import type { PublicationEntry } from '@tai42/api-client';
import {
  AppLink,
  openTargetProps,
  ownsRecord,
  publicationStateLabel,
  PublicationVersionCell,
  type RouteSearch,
  ScrollRegion,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useAppNavigate,
  useCapabilities,
  VisibilityBadge,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { PublicationAct } from './PublicationActDialog';
import { PublicationActions } from './PublicationActions';

const COLUMNS = ['Name', 'Kind', 'Address', 'Version', 'State', 'Owner', 'Visibility', 'Actions'];

/** The accessible name of the link that opens the publication `name`. */
export function publicationLinkLabel(name: string): string {
  return `Open publication ${name}`;
}

export interface PublicationsTableProps {
  readonly publications: readonly PublicationEntry[];
  readonly kindLabel: (kind: string) => string;
  /** The list's address, whose filters every link of a row keeps. */
  readonly search: RouteSearch<'publishing'>;
  readonly onAct: (act: PublicationAct) => void;
}

function PublicationRow({
  publication,
  kindLabel,
  search,
  onAct,
}: Omit<PublicationsTableProps, 'publications'> & {
  readonly publication: PublicationEntry;
}): ReactNode {
  const navigate = useAppNavigate();
  const { state: access } = useCapabilities();
  const { name, address, owner } = publication;
  const target = { ...search, publication: name };
  return (
    <TR
      {...openTargetProps({
        onOpen: () => {
          navigate('publishing', target);
        },
      })}
    >
      <TD>
        <AppLink
          to="publishing"
          search={target}
          className="tai-link tai-mono"
          aria-label={publicationLinkLabel(name)}
        >
          {name}
        </AppLink>
      </TD>
      <TD>{kindLabel(publication.kind)}</TD>
      <TD>
        <a className="tai-link" href={address} target="_blank" rel="noopener noreferrer external">
          {address}
        </a>
      </TD>
      <TD>
        <PublicationVersionCell
          live_version={publication.live_version}
          test_version={publication.test_version}
        />
      </TD>
      <TD>{publicationStateLabel(publication)}</TD>
      <TD>{ownsRecord(access, owner) ? 'You' : publication.owner_display_name}</TD>
      <TD>
        <VisibilityBadge sharedWith={publication.shared_with} />
      </TD>
      <TD>
        <PublicationActions publication={publication} onAct={onAct} />
      </TD>
    </TR>
  );
}

export function PublicationsTable({ publications, ...row }: PublicationsTableProps): ReactNode {
  return (
    <ScrollRegion label="Publications">
      <Table>
        <THead>
          <TR>
            {COLUMNS.map((column) => (
              <TH key={column}>{column}</TH>
            ))}
          </TR>
        </THead>
        <TBody>
          {publications.map((publication) => (
            <PublicationRow key={publication.name} publication={publication} {...row} />
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}
