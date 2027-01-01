/** One list of conversions, the one for everyone or the reader's own, and the acts on it. */
import { apiRoutes, type MediaConversion, type MediaFormat } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  Skeleton,
  useCanWrite,
  useOpenDialog,
  useWriteLine,
  WriteFailure,
} from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';

import { AddConversionDialog } from './AddConversionDialog';
import { type ConversionList, conversionsOf } from './conversion-pairs';
import { ConversionsTable, removeTargetAfter, rowTarget } from './ConversionsTable';
import { compareFormats } from './formats';
import { RemoveConversionDialog } from './RemoveConversionDialog';
import { useFocusTargets } from './useFocusTargets';

const TITLE: Record<ConversionList, string> = {
  everyone: 'Conversions for everyone',
  own: 'Your conversions',
};

const OWN_DESCRIPTION =
  'For the routes, agent templates and presets you own, a conversion here is used instead of the same one for everyone.';

const headStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 'var(--tai-space-3)',
};

/** The name `Add conversion` takes the focus under. */
const ADD = 'add';

type ConversionDialog =
  { readonly act: 'add' } | { readonly act: 'remove'; readonly conversion: MediaConversion };

/** The list's conversions by the from-label, the to-label, then the tool's name. */
function inOrder(
  formats: readonly MediaFormat[],
  conversions: readonly MediaConversion[],
  list: ConversionList,
): MediaConversion[] {
  return conversionsOf(conversions, list).sort(
    (a, b) =>
      compareFormats(formats, a.from_format, b.from_format) ||
      compareFormats(formats, a.to_format, b.to_format) ||
      a.tool.localeCompare(b.tool),
  );
}

function emptyWords(list: ConversionList, canWrite: boolean): string {
  if (list === 'own') return 'No conversions of your own yet. Add one to use a tool you choose.';
  return canWrite
    ? 'No conversions yet. Add one so that files can be converted.'
    : 'No conversions yet. An administrator can add one.';
}

function CardHead({
  list,
  action,
}: {
  readonly list: ConversionList;
  readonly action?: ReactNode;
}): ReactNode {
  return (
    <div className="tai-stack tai-stack-1">
      <div style={headStyle}>
        <h2 className="tai-card-title">{TITLE[list]}</h2>
        {action}
      </div>
      {list === 'own' ? (
        <p className="tai-muted" style={{ margin: 0 }}>
          {OWN_DESCRIPTION}
        </p>
      ) : null}
    </div>
  );
}

function Conversions({
  list,
  formats,
  conversions,
  announce,
}: {
  readonly list: ConversionList;
  readonly formats: readonly MediaFormat[];
  readonly conversions: readonly MediaConversion[];
  readonly announce: (message: string) => void;
}): ReactNode {
  const { path, method } = apiRoutes.post_api_media_formats_conversions;
  const writesForEveryone = useCanWrite(path, method);
  const canWrite = list === 'own' || writesForEveryone;
  const focus = useFocusTargets();
  const { ends: lineEnds, line: refusalLine } = useWriteLine(null);
  const dialogs = useOpenDialog<ConversionDialog>();
  const { dialog } = dialogs;
  const open = (next: ConversionDialog): void => {
    lineEnds.opened();
    dialogs.open(next);
  };
  const rows = inOrder(formats, conversions, list);
  const addButton = canWrite ? (
    <Button
      ref={focus.targetRef(ADD)}
      type="button"
      variant="primary"
      onClick={() => {
        open({ act: 'add' });
      }}
    >
      Add conversion
    </Button>
  ) : undefined;
  return (
    <>
      <CardHead list={list} action={rows.length === 0 ? undefined : addButton} />
      {rows.length === 0 ? (
        <EmptyState title={emptyWords(list, canWrite)} action={addButton} />
      ) : (
        <ConversionsTable
          title={TITLE[list]}
          list={list}
          rows={rows}
          formats={formats}
          canWrite={canWrite}
          focus={focus}
          lineEnds={lineEnds}
          announce={announce}
          onRemove={(conversion) => {
            open({ act: 'remove', conversion });
          }}
        />
      )}
      {refusalLine === null ? null : (
        <WriteFailure error={refusalLine.error} scope={refusalLine.scope} />
      )}
      {dialog?.act === 'add' ? (
        <AddConversionDialog
          key={dialogs.key}
          list={list}
          formats={formats}
          conversions={conversions}
          announce={announce}
          onAdded={(added: MediaConversion) => {
            if (dialogs.close(dialog)) focus.focusOn(rowTarget(added));
          }}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
      {dialog?.act === 'remove' ? (
        <RemoveConversionDialog
          key={dialogs.key}
          list={list}
          conversion={dialog.conversion}
          formats={formats}
          conversions={conversions}
          onRemoved={() => {
            const next = removeTargetAfter(rows, dialog.conversion) ?? ADD;
            if (dialogs.close(dialog)) focus.focusOn(next);
          }}
          onFailed={(error) => {
            dialogs.close(dialog);
            lineEnds.failed({
              error,
              scope: 'remove conversion',
              about: `remove ${dialog.conversion.tool}`,
            });
          }}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </>
  );
}

export interface ConversionsCardProps {
  readonly list: ConversionList;
  readonly formats: UseQueryResult<MediaFormat[]>;
  /** The read of both lists. */
  readonly conversions: UseQueryResult<MediaConversion[]>;
  /** Says a save in the page's live region. */
  readonly announce: (message: string) => void;
}

export function ConversionsCard({
  list,
  formats,
  conversions,
  announce,
}: ConversionsCardProps): ReactNode {
  let body: ReactNode;
  if (formats.data !== undefined && conversions.data !== undefined) {
    body = (
      <Conversions
        list={list}
        formats={formats.data}
        conversions={conversions.data}
        announce={announce}
      />
    );
  } else {
    const failed = [formats, conversions].filter((read) => read.isLoadingError);
    const messages = new Set(failed.map((read) => errorMessage(read.error)));
    body = (
      <>
        <CardHead list={list} />
        {failed.length === 0 ? (
          <div className="tai-stack tai-stack-2" data-testid={`conversions-${list}-loading`}>
            <Skeleton height={40} />
            <Skeleton height={40} />
            <Skeleton height={40} />
          </div>
        ) : (
          <ErrorState
            message={[...messages].join('; ')}
            onRetry={() => void Promise.all(failed.map((read) => read.refetch()))}
          />
        )}
      </>
    );
  }
  return (
    <Card>
      <div className="tai-stack" data-testid={`conversions-${list}`}>
        {body}
      </div>
    </Card>
  );
}
