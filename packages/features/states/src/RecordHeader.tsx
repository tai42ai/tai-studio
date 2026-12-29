/**
 * The head of a state's and a template's detail: its name, whom it is shared with, `Share…` for
 * its owner where their access reaches the share, and what else the detail puts there. The share
 * dialog is held here; a share refused once it is gone is said on the page's write line.
 */
import type { StateListItem, StateTemplateListItem } from '@tai42/api-client';
import { apiRoutes } from '@tai42/api-client';
import {
  Button,
  coversOwnerAct,
  OwnershipBadges,
  useCapabilities,
  useOpenDialog,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { StateShareDialog, type StateShareDialogProps } from './StateShareDialog';

const SHARE_ROUTE = {
  state: apiRoutes.post_api_states_name_share,
  'state template': apiRoutes.post_api_state_templates_name_share,
} as const;

export interface RecordHeaderProps {
  readonly kind: StateShareDialogProps['kind'];
  readonly name: string;
  readonly description: string;
  /** The record as its list serves it; `undefined` until that is read. */
  readonly record: StateListItem | StateTemplateListItem | undefined;
  /** The page's write line, told of a refused share once its dialog is gone. */
  readonly writeEnds: WriteLineEnds;
  /** The detail's further acts, after `Share…`. */
  readonly acts?: ReactNode;
  /** What stands under the description. */
  readonly children?: ReactNode;
}

export function RecordHeader({
  kind,
  name,
  description,
  record,
  writeEnds,
  acts,
  children,
}: RecordHeaderProps): ReactNode {
  const { state: access } = useCapabilities();
  const dialogs = useOpenDialog<{ readonly act: 'share' }>();
  const { dialog } = dialogs;
  const canShare = record !== undefined && coversOwnerAct(access, record.owner, SHARE_ROUTE[kind]);
  return (
    <header style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 'var(--tai-space-2)',
        }}
      >
        <div className="tai-row">
          <h2 style={{ margin: 0, fontSize: 'var(--tai-text-lg)', overflowWrap: 'anywhere' }}>
            {name}
          </h2>
          {record === undefined ? null : (
            <OwnershipBadges sharedWith={record.shared_with} enabled={record.enabled} />
          )}
        </div>
        <div className="tai-row">
          {canShare ? (
            <Button
              type="button"
              aria-label={`Share ${kind} ${name}`}
              onClick={() => {
                writeEnds.opened();
                dialogs.open({ act: 'share' });
              }}
            >
              Share…
            </Button>
          ) : null}
          {acts}
        </div>
      </div>
      {description !== '' ? (
        <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>{description}</p>
      ) : null}
      {children}
      {dialog !== null && record !== undefined ? (
        <StateShareDialog
          key={dialogs.key}
          kind={kind}
          name={name}
          sharedWith={record.shared_with}
          onFailed={dialogs.failureOfDialogAct(dialog, writeEnds.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </header>
  );
}
