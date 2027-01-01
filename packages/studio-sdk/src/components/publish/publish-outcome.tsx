/** What a publish made: the version, where it answers, and the acts on it. */
import type { PublishedVersion } from '@tai42/api-client';
import { type MouseEvent, type ReactNode, useState } from 'react';

import { COPIED_LABEL, copyFailureWords, useClipboardCopy } from '../../hooks/useClipboardCopy';
import { AppLink } from '../../navigation/app-link';
import { isPlainClick } from '../../navigation/plain-click';
import { GoLiveDialog } from '../go-live-dialog';
import { Button } from '../primitives';

const COPY_FAILURES = copyFailureWords('Select the address above and copy it.');

export interface PublishOutcomeProps {
  readonly name: string;
  readonly published: PublishedVersion;
  readonly goLive: () => Promise<unknown>;
  readonly onClose: () => void;
}

export function PublishOutcome({
  name,
  published,
  goLive,
  onClose,
}: PublishOutcomeProps): ReactNode {
  const { copied, error, announcement, copy } = useClipboardCopy(COPY_FAILURES);
  const [asksGoLive, setAsksGoLive] = useState(false);
  const { address, version, is_live: isLive, preview_address: preview } = published;
  const label = `v${String(version)}`;

  /** A plain press leaves the dialog; one that opens a tab keeps it. */
  const leave = (event: MouseEvent): void => {
    if (isPlainClick(event)) onClose();
  };

  return (
    <>
      <p role="status" style={{ margin: 0, overflowWrap: 'anywhere' }}>
        {isLive ? `Published ${label} at ${address}` : `Published ${label}, not live`}
      </p>
      {error === undefined ? null : (
        <p role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
      <span role="status" className="tai-visually-hidden">
        {announcement}
      </span>
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Close
        </Button>
        <AppLink
          to="publishing"
          search={{ publication: name }}
          className="tai-btn tai-btn-secondary"
          onClick={leave}
        >
          Publication page
        </AppLink>
        {preview !== null && published.preview_answers ? (
          <Button href={preview}>Preview</Button>
        ) : null}
        {isLive ? (
          <>
            <Button type="button" onClick={() => void copy(() => address)}>
              {copied ? COPIED_LABEL : 'Copy address'}
            </Button>
            <Button href={address} variant="primary">
              Open
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              setAsksGoLive(true);
            }}
          >
            Go live
          </Button>
        )}
      </div>
      {asksGoLive ? (
        <GoLiveDialog
          version={version}
          kind={published.body.kind}
          goLive={goLive}
          onClose={() => {
            setAsksGoLive(false);
          }}
        />
      ) : null}
    </>
  );
}
