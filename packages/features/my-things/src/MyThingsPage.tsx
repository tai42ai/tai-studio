/**
 * The My things page: everything the caller owns, of every kind or of the one picked, and whom
 * each is shared with. `Share…` stands on a thing whose kind's share route the caller's access
 * reaches; an open share dialog reads its thing from the list, so it follows every re-read.
 */
import type { MyThing, MyThingKind } from '@tai42/api-client';
import {
  Button,
  Card,
  coversWrite,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  Field,
  PageHeader,
  type PageProps,
  SearchableSelect,
  Skeleton,
  Stack,
  useCapabilities,
  useOpenDialog,
  useWriteLine,
  WriteFailure,
} from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { isShareable, MyThingShareDialog, type ShareableThing } from './MyThingShareDialog';
import { MyThingsList, type MyThingsListProps } from './MyThingsList';
import { type MyThingsRead, useMyThings } from './use-my-things';

const DESCRIPTION =
  'Everything you own, of every kind, and who it is shared with. A thing is edited where it was made.';

/** The Kind value that stands for no filter: no kind has an empty key. */
const ALL_KINDS = '';

/** The thing `held` names, as the list reads it now. */
function asListed(things: readonly MyThing[], held: ShareableThing): ShareableThing {
  const listed = things.find(({ kind, name }) => kind === held.kind && name === held.name);
  return listed !== undefined && isShareable(listed) ? listed : held;
}

function KindFilter({
  picked,
  kinds,
  onPick,
}: {
  readonly picked: MyThingKind | null;
  readonly kinds: readonly MyThingKind[];
  readonly onPick: (kind: MyThingKind | null) => void;
}): ReactNode {
  // The picked kind stays named while its own read holds no page.
  const offered = kinds.length === 0 && picked !== null ? [picked] : kinds;
  return (
    <div className="tai-row" role="group" aria-label="Filter my things">
      <Field label="Kind">
        <SearchableSelect
          value={picked?.kind ?? ALL_KINDS}
          searchLabel="Search kinds"
          onValueChange={(next) => {
            onPick(offered.find(({ kind }) => kind === next) ?? null);
          }}
          options={[
            { value: ALL_KINDS, label: 'All kinds' },
            ...offered.map(({ kind, noun }) => ({ value: kind, label: noun.one })),
          ]}
        />
      </Field>
    </div>
  );
}

function Things({
  read: { query, things },
  picked,
  ...acts
}: Omit<MyThingsListProps, 'things'> & {
  readonly read: MyThingsRead;
  readonly picked: MyThingKind | null;
}): ReactNode {
  if (query.isPending) {
    return (
      <div className="tai-stack tai-stack-2" data-testid="my-things-loading">
        <Skeleton height={40} />
        <Skeleton height={40} />
        <Skeleton height={40} />
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  }
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  if (things.length === 0 && !query.hasNextPage) {
    return (
      <EmptyState
        title={picked === null ? 'You own nothing yet.' : `You own no ${picked.noun.many}.`}
      />
    );
  }
  return (
    <Stack>
      <MyThingsList things={things} {...acts} />
      {query.isFetchNextPageError ? (
        <ErrorState
          message={errorMessage(query.error)}
          onRetry={() => void query.fetchNextPage()}
        />
      ) : query.hasNextPage ? (
        <div>
          <Button
            type="button"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            Show more
          </Button>
        </div>
      ) : null}
    </Stack>
  );
}

export function MyThingsPage(_props: PageProps<'myThings'>): ReactNode {
  const [picked, setPicked] = useState<MyThingKind | null>(null);
  const read = useMyThings(picked?.kind);
  const { state } = useCapabilities();
  const dialogs = useOpenDialog<ShareableThing>();
  const { dialog: sharing } = dialogs;
  // A write the server refused once its dialog is gone stands under the header.
  const { ends: lineEnds, line: refusalLine } = useWriteLine(null);

  const shareRoutes = new Map(read.kinds.map((kind) => [kind.kind, kind.share_route]));
  const mayShare = (thing: MyThing): thing is ShareableThing => {
    const route = shareRoutes.get(thing.kind) ?? null;
    return route !== null && isShareable(thing) && coversWrite(state, route, 'POST');
  };

  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Capabilities" title="My things" description={DESCRIPTION} />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <FailedRefreshBoundary noun="my things" reads={[read.query]}>
        <KindFilter picked={picked} kinds={read.kinds} onPick={setPicked} />
        <Card>
          <Things
            read={read}
            picked={picked}
            mayShare={mayShare}
            onShare={(thing) => {
              lineEnds.opened();
              dialogs.open(thing);
            }}
          />
        </Card>
      </FailedRefreshBoundary>
      {sharing === null ? null : (
        <MyThingShareDialog
          key={dialogs.key}
          thing={asListed(read.things, sharing)}
          onFailed={dialogs.failureOfDialogAct(sharing, lineEnds.failed)}
          onClose={() => {
            dialogs.close(sharing);
          }}
        />
      )}
    </Stack>
  );
}
