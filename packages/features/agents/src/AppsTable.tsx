/**
 * The apps as one table, in the server's order. A row's name is the link that opens the app's
 * page; a pointer click anywhere else on the row opens it too.
 */
import { apiRoutes, type PublicationEntry } from '@tai42/api-client';
import {
  ActionMenu,
  type ActionMenuItem,
  AppLink,
  coversOwnerAct,
  openTargetProps,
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

const COLUMNS = ['Name', 'Address', 'Version', 'App', 'Visibility', 'Actions'];

export interface AppsTableProps {
  readonly apps: readonly PublicationEntry[];
  /** The tab's address, whose search every link of a row keeps. */
  readonly search: RouteSearch<'agents'>;
  readonly onDelete: (name: string) => void;
}

interface AppProps {
  readonly app: PublicationEntry;
  readonly onDelete: AppsTableProps['onDelete'];
}

function AppActionMenu({ app: { name, address, owner }, onDelete }: AppProps): ReactNode {
  const { state: access } = useCapabilities();
  const items: ActionMenuItem[] = [
    {
      id: 'open',
      label: 'Open',
      onSelect: () => {
        window.open(address, '_blank', 'noopener,noreferrer');
      },
    },
  ];
  if (coversOwnerAct(access, owner, apiRoutes.delete_api_publications_name)) {
    items.push({
      id: 'delete',
      label: 'Delete…',
      danger: true,
      onSelect: () => {
        onDelete(name);
      },
    });
  }
  return <ActionMenu label={`Actions for ${name}`} items={items} />;
}

function AppRow({ app, search, onDelete }: AppProps & Pick<AppsTableProps, 'search'>): ReactNode {
  const navigate = useAppNavigate();
  const { name, address } = app;
  const target = { ...search, app: name };
  return (
    <TR
      {...openTargetProps({
        onOpen: () => {
          navigate('agents', target);
        },
      })}
    >
      <TD>
        <AppLink
          to="agents"
          search={target}
          className="tai-link tai-mono"
          aria-label={`Open app ${name}`}
        >
          {name}
        </AppLink>
      </TD>
      <TD>
        <a className="tai-link" href={address} target="_blank" rel="noopener noreferrer external">
          {address}
        </a>
      </TD>
      <TD>
        <PublicationVersionCell live_version={app.live_version} test_version={app.test_version} />
      </TD>
      <TD>{publicationStateLabel(app)}</TD>
      <TD>
        <VisibilityBadge sharedWith={app.shared_with} />
      </TD>
      <TD>
        <AppActionMenu app={app} onDelete={onDelete} />
      </TD>
    </TR>
  );
}

export function AppsTable({ apps, ...row }: AppsTableProps): ReactNode {
  return (
    <ScrollRegion label="Apps">
      <Table>
        <THead>
          <TR>
            {COLUMNS.map((column) => (
              <TH key={column}>{column}</TH>
            ))}
          </TR>
        </THead>
        <TBody>
          {apps.map((app) => (
            <AppRow key={app.name} app={app} {...row} />
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}
