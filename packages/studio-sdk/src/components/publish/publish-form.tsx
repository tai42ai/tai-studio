/** The fields of a publish, and the publish they make. */
import type { PublishedVersion } from '@tai42/api-client';
import { type ReactNode, useId, useState } from 'react';

import { ownsRecord, useCapabilities } from '../../hooks/useCapabilities';
import { Checkbox } from '../checkbox';
import { DialogForm } from '../form-dialog';
import { ErrorState } from '../primitives';
import { isContentKind } from '../publication-words';
import { AppFields } from './app-fields';
import { PublicationFields } from './publication-fields';
import type { PublishDialogProps } from './publish-dialog-props';
import { openingDraft, publishBody, takesContent, targetOf } from './publish-draft';
import { SourceFields } from './source-fields';

/** The name of the write a refused publish is reported under. */
export const PUBLISH_SCOPE = 'publish';

const APP_FROM_SESSION =
  'An app is published from a session: open the session and publish from its workspace.';

const NOT_LIVE_HELP =
  'Visitors keep the current version. You get a preview link; make it live when it is right.';
const APP_NOT_LIVE_HELP = `${NOT_LIVE_HELP} An app has one test copy: a new one replaces it.`;

function NotLiveSwitch({
  kind,
  checked,
  onChange,
}: {
  readonly kind: string;
  readonly checked: boolean;
  readonly onChange: (notLive: boolean) => void;
}): ReactNode {
  const helpId = useId();
  return (
    <div className="tai-stack tai-stack-2">
      <Checkbox
        label="Publish without going live"
        checked={checked}
        onCheckedChange={onChange}
        aria-describedby={helpId}
      />
      <p id={helpId} className="tai-field-hint" style={{ margin: 0 }}>
        {kind === 'app' ? APP_NOT_LIVE_HELP : NOT_LIVE_HELP}
      </p>
    </div>
  );
}

export interface PublishFormProps extends Pick<
  PublishDialogProps,
  'source' | 'publication' | 'usePublication' | 'publish' | 'onClose'
> {
  readonly publications: NonNullable<PublishDialogProps['publications']['data']>['items'];
  readonly domain: string;
  /** The caller's limits grant a publish that does not go live. */
  readonly mayHoldBack: boolean;
  readonly onPublished: (name: string, published: PublishedVersion) => void;
}

export function PublishForm({
  source,
  publication,
  publications,
  domain,
  mayHoldBack,
  usePublication,
  publish,
  onPublished,
  onClose,
}: PublishFormProps): ReactNode {
  const { state } = useCapabilities();
  const [draft, setDraft] = useState(() => openingDraft(source, publication));
  const change = (changes: Partial<typeof draft>): void => {
    setDraft((held) => ({ ...held, ...changes }));
  };
  const target = targetOf(draft, publications);
  const onlyFiles = source.kind === 'stored';
  const names = publications
    .filter(
      ({ kind, owner }) =>
        (onlyFiles ? kind === 'files' : isContentKind(kind)) && ownsRecord(state, owner),
    )
    .map(({ name }) => name);
  const body = target && publishBody(draft, source, target);

  return (
    <DialogForm
      submitLabel="Publish"
      pendingLabel="Publishing"
      errorScope={PUBLISH_SCOPE}
      submitDisabled={body === undefined}
      closesOnSubmit={false}
      onSubmit={async () => {
        if (target === undefined || body === undefined) return;
        onPublished(target.name, await publish(target.name, body));
      }}
      onClose={onClose}
    >
      <div className="tai-stack">
        {target === undefined ? (
          <ErrorState message={`There is no publication ${draft.chosen}.`} />
        ) : (
          <>
            <PublicationFields
              draft={draft}
              onChange={change}
              target={target}
              names={names}
              fixed={publication !== undefined}
              onlyFiles={onlyFiles}
              domain={domain}
            />
            {takesContent(source, target.kind) ? (
              <>
                <SourceFields source={source} kind={target.kind} draft={draft} onChange={change} />
                {target.kind === 'app' ? (
                  <AppFields
                    target={target}
                    draft={draft}
                    onChange={change}
                    usePublication={usePublication}
                  />
                ) : null}
                {mayHoldBack ? (
                  <NotLiveSwitch
                    kind={target.kind}
                    checked={draft.notLive}
                    onChange={(notLive) => {
                      change({ notLive });
                    }}
                  />
                ) : null}
              </>
            ) : (
              <p style={{ margin: 0 }}>{APP_FROM_SESSION}</p>
            )}
          </>
        )}
      </div>
    </DialogForm>
  );
}
