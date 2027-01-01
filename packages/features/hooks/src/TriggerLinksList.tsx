/**
 * The trigger-links section on the hooks page: a table of live links (each row a
 * {@link TriggerLinkRow}) plus a "Create trigger link" button that opens the
 * create/QR flow. A per-row revoke opens {@link RevokeTriggerLinkDialog}.
 *
 * Server state is surfaced loudly: loading → `Skeleton`, empty → `EmptyState`, and
 * any failed request → an always-visible `ErrorState` (a swallowed list error would
 * hide the whole revocation surface).
 *
 * Create gates on the caller's capability for the collection `POST`; a link's own acts are
 * its row's. A `read`-only grantee sees the list without controls that would 403 on submit,
 * and a line in place of Create.
 */
import { apiRoutes, type TriggerLinkList, type TriggerLinkRecord } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  type HeldDialog,
  heldDialog,
  OutsideAccessNote,
  TableFrame,
  TH,
  useApi,
  useCanWrite,
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';

import { CreateTriggerLinkDialog } from './CreateTriggerLinkDialog';
import { HooksShareDialog } from './HooksShareDialog';
import { triggerLinksListKey } from './keys';
import { ListRead } from './ListRead';
import { RevokeTriggerLinkDialog } from './RevokeTriggerLinkDialog';
import { TriggerLinkRow } from './TriggerLinkRow';

/** The route the create control gates on (see the header). */
const CREATE_ROUTE = apiRoutes.post_api_hooks_trigger_links;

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

/** The dialog the list holds open. */
function OpenTriggerLinkDialog({
  held: { dialog, onFailed, onClose },
}: {
  readonly held: HeldDialog<TriggerLinkDialog>;
}): ReactNode {
  switch (dialog.kind) {
    case 'create':
      return <CreateTriggerLinkDialog onClose={onClose} />;
    case 'share':
      return (
        <HooksShareDialog
          kind="trigger_link"
          name={dialog.link.name}
          sharedWith={dialog.link.shared_with}
          onFailed={onFailed}
          onClose={onClose}
        />
      );
    case 'revoke':
      return <RevokeTriggerLinkDialog name={dialog.name} onFailed={onFailed} onClose={onClose} />;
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

  const dialogs = useOpenDialog<TriggerLinkDialog>();
  const held = heldDialog(dialogs, lineEnds.failed);
  const open = (next: TriggerLinkDialog): void => {
    lineEnds.opened();
    dialogs.open(next);
  };

  const query = useQuery({
    queryKey: triggerLinksListKey(),
    queryFn: ({ signal }) => api.listTriggerLinks(signal),
  });
  useRegisterRefreshableRead(query);

  const rows = (links: TriggerLinkList): ReactNode => {
    if (links.items.length === 0) {
      return (
        <EmptyState
          title="No trigger links"
          description={
            canCreate
              ? 'Create a trigger link to fire a hook topic from a scannable QR or shared URL.'
              : undefined
          }
        />
      );
    }
    return (
      <TableFrame
        label="Trigger links"
        columns={[
          'Name',
          'Topic',
          'Runs as',
          'Trigger auth',
          'Expiry',
          'Params',
          'Hash',
          'Visibility',
          <TH key="actions" aria-label="Actions" />,
        ]}
      >
        {links.items.map((record) => (
          <TriggerLinkRow
            key={record.name}
            record={record}
            onShare={(shared) => {
              open({ kind: 'share', link: shared });
            }}
            onRevoke={(name) => {
              open({ kind: 'revoke', name });
            }}
          />
        ))}
      </TableFrame>
    );
  };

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
      <div className="tai-stack tai-stack-3">
        {canCreate ? null : (
          <OutsideAccessNote>Creating a trigger link is outside your access.</OutsideAccessNote>
        )}
        <ListRead query={query}>{rows}</ListRead>
      </div>
      {held === null ? null : <OpenTriggerLinkDialog key={held.key} held={held} />}
    </Card>
  );
}
