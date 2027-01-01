/**
 * The Apps tab: the apps in the caller's reach, "New app…" where the caller may create one, the
 * apps' limit line, and the page of the app the address names. The dialogs and that page are the
 * publishing feature's, handed in by the shell.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Button,
  FailedRefreshBoundary,
  type HandedTab,
  type HandedTabPageProps,
  type HandedTabProps,
  OutsideAccessNote,
  type RouteSearch,
  useAppNavigate,
  useCanWrite,
  useOpenDialog,
  type WriteFailureProps,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import type { ComponentType, ReactNode, RefObject } from 'react';

import { useMyLimits } from './agent-reads';
import { useApps } from './app-reads';
import { AppsList } from './AppsList';
import { AppLimitLine } from './limit-lines';

interface DialogEnds {
  /** Told each refusal, for the page's line once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

/** What the tab draws of a publication that another feature owns. */
export interface AppsTabPieces {
  readonly NewPublicationDialog: ComponentType<
    DialogEnds & { readonly kind: 'app'; readonly onCreated: (name: string) => void }
  >;
  readonly DeletePublicationDialog: ComponentType<DialogEnds & { readonly name: string }>;
  readonly PublicationPage: ComponentType<{
    readonly name: string;
    readonly back: {
      readonly label: string;
      readonly to: 'agents';
      readonly search: RouteSearch<'agents'>;
    };
    readonly titleRef: RefObject<HTMLHeadingElement | null>;
    readonly onRenamed: (newName: string) => void;
    readonly onDeleted: () => void;
    readonly lineEnds: WriteLineEnds;
    readonly refusalLine: WriteFailureProps | null;
  }>;
}

/** "New app…", or the line in its place, once the apps are read. */
function NewAppControl({ onOpen }: { readonly onOpen: () => void }): ReactNode {
  const { list, off } = useApps();
  const canCreate = useCanWrite(apiRoutes.post_api_publications.path);
  if (off || list.data === undefined) return null;
  if (!canCreate) {
    return (
      <OutsideAccessNote>
        Creating apps is outside your access — it needs write access to publications.
      </OutsideAccessNote>
    );
  }
  return (
    <Button type="button" variant="primary" onClick={onOpen}>
      New app…
    </Button>
  );
}

function AppsActions({
  ends,
  NewPublicationDialog,
}: HandedTabProps & Pick<AppsTabPieces, 'NewPublicationDialog'>): ReactNode {
  const navigate = useAppNavigate();
  const dialogs = useOpenDialog<{ readonly act: 'create' }>();
  const { dialog, key } = dialogs;
  return (
    <>
      <NewAppControl
        onOpen={() => {
          ends.opened();
          dialogs.open({ act: 'create' });
        }}
      />
      {dialog === null ? null : (
        <NewPublicationDialog
          key={key}
          kind="app"
          onCreated={(name) => {
            // A person who left the dialog before the answer stays where they are.
            if (dialogs.close(dialog)) navigate('agents', { tab: 'apps', app: name });
          }}
          onFailed={dialogs.failureOfDialogAct(dialog, ends.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      )}
    </>
  );
}

function AppsContent({
  search,
  ends,
  DeletePublicationDialog,
}: HandedTabProps & Pick<AppsTabPieces, 'DeletePublicationDialog'>): ReactNode {
  const apps = useApps();
  const limits = useMyLimits();
  const dialogs = useOpenDialog<{ readonly name: string }>();
  const { dialog, key } = dialogs;
  return (
    <>
      <FailedRefreshBoundary noun="apps" reads={apps.off ? [limits] : [apps.list, limits]}>
        <AppsList
          apps={apps}
          search={search}
          onDelete={(name) => {
            ends.opened();
            dialogs.open({ name });
          }}
        />
      </FailedRefreshBoundary>
      {dialog === null ? null : (
        <DeletePublicationDialog
          key={key}
          name={dialog.name}
          onFailed={dialogs.failureOfDialogAct(dialog, ends.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      )}
    </>
  );
}

function AppPage({
  search: { app, ...list },
  ends,
  titleRef,
  refusalLine,
  PublicationPage,
}: HandedTabPageProps & Pick<AppsTabPieces, 'PublicationPage'>): ReactNode {
  const navigate = useAppNavigate();
  if (app === undefined)
    throw new Error('The page of an app is drawn where the address names one.');
  return (
    <PublicationPage
      name={app}
      back={{ label: 'Back to apps', to: 'agents', search: list }}
      titleRef={titleRef}
      // The address left names nothing any more, so Back must not return to it.
      onRenamed={(newName) => {
        navigate('agents', { ...list, app: newName }, { replace: true });
      }}
      onDeleted={() => {
        navigate('agents', list, { replace: true });
      }}
      lineEnds={ends}
      refusalLine={refusalLine}
    />
  );
}

/** The tab over the publishing feature's pieces. Made once, outside a render: it makes components. */
export function appsTab({
  NewPublicationDialog,
  DeletePublicationDialog,
  PublicationPage,
}: AppsTabPieces): HandedTab {
  return {
    Description: AppLimitLine,
    Actions: (props) => <AppsActions {...props} NewPublicationDialog={NewPublicationDialog} />,
    Content: (props) => (
      <AppsContent {...props} DeletePublicationDialog={DeletePublicationDialog} />
    ),
    Page: (props) => <AppPage {...props} PublicationPage={PublicationPage} />,
  };
}
