/**
 * The trigger-links section on the hooks page: a table of live links (each row a
 * {@link TriggerLinkRow}) plus a "Create trigger link" button that opens the
 * create/QR flow. A per-row revoke opens {@link RevokeTriggerLinkDialog}.
 *
 * Server state is surfaced loudly: loading → `Skeleton`, empty → `EmptyState`, and
 * any failed request → an always-visible `ErrorState` (a swallowed list error would
 * hide the whole revocation surface).
 *
 * Each mutating control gates on the caller's capability for its own route: create on
 * the collection `POST`, revoke on the templated `DELETE /api/hooks/trigger-links/{name}`.
 * A `read`-only grantee sees the list without controls that would 403 on submit.
 */
import { apiRoutes, type TriggerLinkRecord } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  ownsRecord,
  ScrollRegion,
  type ShareRefusal,
  shareRefusalLine,
  Skeleton,
  Table,
  TBody,
  TH,
  THead,
  TR,
  useApi,
  useCanWrite,
  useCapabilities,
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';

import { CreateTriggerLinkDialog } from './CreateTriggerLinkDialog';
import { HooksShareDialog } from './HooksShareDialog';
import { triggerLinksListKey } from './keys';
import { RevokeTriggerLinkDialog } from './RevokeTriggerLinkDialog';
import { TriggerLinkRow } from './TriggerLinkRow';

/** The routes the create and the revoke controls gate on (see the header). */
const CREATE_ROUTE = apiRoutes.post_api_hooks_trigger_links;
const REVOKE_ROUTE = apiRoutes.delete_api_hooks_trigger_links_name;

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-3)',
  margin: '0 0 var(--tai-space-4)',
};

/** The dialog the list holds open. */
type TriggerLinkDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'share'; readonly link: TriggerLinkRecord }
  | { readonly kind: 'revoke'; readonly name: string };

/** The dialog the list holds open, and where a refusal of its write lands: in the dialog
 *  while it is open, on the page's line once it is gone. */
function OpenTriggerLinkDialog({
  dialogs,
  lineEnds,
}: {
  readonly dialogs: ReturnType<typeof useOpenDialog<TriggerLinkDialog>>;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const { dialog, key } = dialogs;
  if (dialog === null) return null;
  const close = (): void => {
    dialogs.close(dialog);
  };
  const failedAfterClose = (scope: string, about: string) =>
    dialogs.failureOfDialogAct(dialog, (error: unknown) => {
      lineEnds.failed({ error, scope, about });
    });
  switch (dialog.kind) {
    case 'create':
      return (
        <CreateTriggerLinkDialog
          key={key}
          onFailed={failedAfterClose('create trigger link', 'create the trigger link')}
          onClose={close}
        />
      );
    case 'share':
      return (
        <HooksShareDialog
          key={key}
          kind="trigger_link"
          name={dialog.link.name}
          sharedWith={dialog.link.shared_with}
          onFailed={dialogs.failureOfDialogAct(dialog, (refusal: ShareRefusal) => {
            lineEnds.failed(shareRefusalLine(refusal, `trigger link ${dialog.link.name}`));
          })}
          onClose={close}
        />
      );
    case 'revoke':
      return (
        <RevokeTriggerLinkDialog
          key={key}
          name={dialog.name}
          onFailed={failedAfterClose('revoke trigger link', `revoke trigger link ${dialog.name}`)}
          onClose={close}
        />
      );
  }
}

export function TriggerLinksList({
  lineEnds,
}: {
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const canCreate = useCanWrite(CREATE_ROUTE.path, CREATE_ROUTE.method);
  const canRevoke = useCanWrite(REVOKE_ROUTE.path, REVOKE_ROUTE.method);

  const dialogs = useOpenDialog<TriggerLinkDialog>();
  const open = (next: TriggerLinkDialog): void => {
    lineEnds.opened();
    dialogs.open(next);
  };
  const { state } = useCapabilities();

  const query = useQuery({
    queryKey: triggerLinksListKey(),
    queryFn: ({ signal }) => api.listTriggerLinks(signal),
  });
  useRegisterRefreshableRead(query);

  let body: ReactNode;
  if (query.isPending) {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <Skeleton height={40} />
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  } else if (query.isLoadingError) {
    body = <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  } else if (query.data.items.length === 0) {
    body = (
      <EmptyState
        title="No trigger links"
        description="Create a trigger link to fire a hook topic from a scannable QR or shared URL."
      />
    );
  } else {
    body = (
      <ScrollRegion label="Trigger links">
        <Table>
          <THead>
            <TR>
              <TH>Name</TH>
              <TH>Topic</TH>
              <TH>Runs as</TH>
              <TH>Trigger auth</TH>
              <TH>Expiry</TH>
              <TH>Params</TH>
              <TH>Hash</TH>
              <TH>Visibility</TH>
              <TH aria-label="Actions" />
            </TR>
          </THead>
          <TBody>
            {query.data.items.map((record) => (
              <TriggerLinkRow
                key={record.name}
                record={record}
                canRevoke={canRevoke}
                owned={ownsRecord(state, record.owner)}
                onShare={(shared) => {
                  open({ kind: 'share', link: shared });
                }}
                onRevoke={(name) => {
                  open({ kind: 'revoke', name });
                }}
              />
            ))}
          </TBody>
        </Table>
      </ScrollRegion>
    );
  }

  return (
    <Card>
      <div style={headerStyle}>
        <h2 style={{ margin: 0, fontSize: 'var(--tai-text-lg)' }}>Trigger links</h2>
        {canCreate ? (
          <Button
            variant="primary"
            onClick={() => {
              open({ kind: 'create' });
            }}
          >
            Create trigger link
          </Button>
        ) : null}
      </div>
      {body}
      <OpenTriggerLinkDialog dialogs={dialogs} lineEnds={lineEnds} />
    </Card>
  );
}
