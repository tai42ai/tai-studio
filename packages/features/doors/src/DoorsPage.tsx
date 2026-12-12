/**
 * The Doors page: the door registry (`GET /api/doors`) as one read-only table — each
 * door's name, who an act through it runs as, what a request on it may continue, the
 * runs it starts at entry, the Studio page that lists its records and what registered it.
 * The core registers its own doors, so a loaded registry is never empty and the page has
 * no empty state.
 *
 * SAFETY: every cell is a server-supplied string rendered as ESCAPED text through the DS
 * components, never an HTML sink.
 */
import type { DoorDeclaration } from '@tai42/api-client';
import {
  AppLink,
  Badge,
  doorsListKey,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  isPageToken,
  noPageLabel,
  PageHeader,
  type PageProps,
  ROUTE_LABELS,
  ScrollRegion,
  Skeleton,
  Stack,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const DESCRIPTION =
  'Every place a request — or a start no request makes — enters the platform. The identity column says who an act through that door runs as.';

/** What a cell shows where the door declares nothing. */
const NONE = '—';

const IDENTITY_LABELS: Readonly<Record<DoorDeclaration['identity'], string>> = {
  caller: 'Caller',
  record: 'Record',
  continuation: 'Continuation',
  platform: 'Platform',
  public: 'Public',
};

const THREAD_LABELS: Readonly<Record<DoorDeclaration['thread'], string>> = {
  session: 'Session',
  'one-shot': 'One-shot',
  none: 'None',
};

/** The door's Studio page: a link to a page this Studio holds, else the token itself. */
function StudioPageCell({ token }: { readonly token: string | null }): ReactNode {
  if (token === null) return NONE;
  if (!isPageToken(token)) return noPageLabel(token);
  return <AppLink to={token}>{ROUTE_LABELS[token]}</AppLink>;
}

function DoorRow({ door }: { readonly door: DoorDeclaration }): ReactNode {
  return (
    <TR>
      <TD className="tai-mono">{door.name}</TD>
      <TD>{IDENTITY_LABELS[door.identity]}</TD>
      <TD>{THREAD_LABELS[door.thread]}</TD>
      <TD>
        {door.may_start.length === 0 ? (
          NONE
        ) : (
          <div className="tai-row">
            {door.may_start.map((run) => (
              <Badge key={run}>{run}</Badge>
            ))}
          </div>
        )}
      </TD>
      <TD>
        <StudioPageCell token={door.studio_page} />
      </TD>
      <TD>{door.owner}</TD>
    </TR>
  );
}

function DoorsTable({ doors }: { readonly doors: readonly DoorDeclaration[] }): ReactNode {
  return (
    <ScrollRegion label="Doors">
      <Table>
        <THead>
          <TR>
            <TH>Name</TH>
            <TH>Identity</TH>
            <TH>Thread</TH>
            <TH>May start</TH>
            <TH>Studio page</TH>
            <TH>Registered by</TH>
          </TR>
        </THead>
        <TBody>
          {doors.map((door) => (
            <DoorRow key={door.name} door={door} />
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

export function DoorsPage(_props: PageProps<'doors'>): ReactNode {
  const api = useApi();
  const doors = useQuery({
    queryKey: doorsListKey,
    queryFn: ({ signal }) => api.listDoors(signal),
  });

  let body: ReactNode;
  if (doors.isPending) {
    body = <Skeleton height={240} />;
  } else if (doors.isLoadingError) {
    body = <ErrorState message={errorMessage(doors.error)} onRetry={() => void doors.refetch()} />;
  } else {
    body = <DoorsTable doors={doors.data.doors} />;
  }

  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Doors" title="Doors" description={DESCRIPTION} />
      <FailedRefreshBoundary noun="doors" reads={[doors]}>
        {body}
      </FailedRefreshBoundary>
    </Stack>
  );
}
