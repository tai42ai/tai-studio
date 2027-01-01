/**
 * `PublishDialog` — publishes a version of a publication, its content from a session's
 * workspace, a stored file or folder, or an upload, and shows what the publish made in the place
 * of its fields. Its reads and writes are its opener's. Mount it only while open.
 */
import type { PublishedVersion } from '@tai42/api-client';
import { type ReactNode, useState } from 'react';

import { errorMessage } from '../../errors';
import { FeatureDisabled, featureDisabledMessage, isFeatureDisabled } from '../../feature-disabled';
import { retryOf } from '../../retry-of';
import { Dialog } from '../dialog';
import { goLiveRefusalLine } from '../go-live-dialog';
import { Button, ErrorState, Skeleton } from '../primitives';
import type { WriteFailureProps } from '../write-failure';
import type { PublishDialogProps } from './publish-dialog-props';
import { PUBLISH_SCOPE, PublishForm } from './publish-form';
import { PublishOutcome } from './publish-outcome';

interface Outcome {
  readonly name: string;
  readonly published: PublishedVersion;
}

function Fieldless({
  children,
  onClose,
}: {
  readonly children: ReactNode;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <>
      {children}
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </>
  );
}

function PublishBody({
  offRefusal,
  publishing,
  publications,
  limits,
  goLive,
  onLanded,
  onFailed,
  ...form
}: Omit<PublishDialogProps, 'title'> & { readonly offRefusal: unknown }): ReactNode {
  const [outcome, setOutcome] = useState<Outcome>();
  const { publish, onClose } = form;

  /**
   * A write that answered an error may still have landed, so the reads run after it too. The host
   * is told of a refusal after them, when the dialog would show it: it may be closed meanwhile.
   */
  const landing = async <T,>(
    name: string,
    write: Promise<T>,
    refusalLine: (error: unknown) => Required<WriteFailureProps>,
  ): Promise<T> => {
    try {
      return await write.finally(() => onLanded(name));
    } catch (error) {
      onFailed(refusalLine(error));
      throw error;
    }
  };

  if (outcome !== undefined) {
    const { name, published } = outcome;
    return (
      <PublishOutcome
        name={name}
        published={published}
        goLive={async () => {
          await landing(name, goLive(name, published.version), (error) =>
            goLiveRefusalLine(error, name, published.version),
          );
          setOutcome({ name, published: madeLive(published) });
        }}
        onClose={onClose}
      />
    );
  }
  if (offRefusal !== undefined) {
    return (
      <Fieldless onClose={onClose}>
        <FeatureDisabled feature="Publishing" message={featureDisabledMessage(offRefusal)} />
      </Fieldless>
    );
  }
  const failed = [publishing, publications, limits].filter((read) => read.isLoadingError);
  const [firstFailed] = failed;
  if (firstFailed !== undefined) {
    return (
      <Fieldless onClose={onClose}>
        <ErrorState message={errorMessage(firstFailed.error)} onRetry={retryOf(failed)} />
      </Fieldless>
    );
  }
  if (
    publishing.data === undefined ||
    publications.data === undefined ||
    limits.data === undefined
  ) {
    return (
      <Fieldless onClose={onClose}>
        <Skeleton height={240} />
      </Fieldless>
    );
  }
  return (
    <PublishForm
      {...form}
      publications={publications.data.items}
      domain={publishing.data.domain}
      mayHoldBack={limits.data.publish_not_live}
      publish={(name, body) =>
        landing(name, publish(name, body), (error) => ({
          error,
          scope: PUBLISH_SCOPE,
          about: `${PUBLISH_SCOPE} ${name}`,
        }))
      }
      onPublished={(name, published) => {
        setOutcome({ name, published });
      }}
    />
  );
}

/** The version once it went live; an app's preview address answers its test copy alone. */
function madeLive(published: PublishedVersion): PublishedVersion {
  return {
    ...published,
    is_live: true,
    is_test: false,
    preview_answers: published.preview_answers && published.body.kind !== 'app',
  };
}

export function PublishDialog({ title, ...body }: PublishDialogProps): ReactNode {
  const { publishing, publications, limits } = body;
  // Either read can be the first to answer that publishing went off.
  const offRefusal = [publishing.error, publications.error].find(isFeatureDisabled);
  return (
    <Dialog
      title={title}
      open
      onOpenChange={(next) => {
        if (!next) body.onClose();
      }}
      refreshReads={offRefusal === undefined ? [publishing, publications, limits] : []}
    >
      <PublishBody {...body} offRefusal={offRefusal} />
    </Dialog>
  );
}
