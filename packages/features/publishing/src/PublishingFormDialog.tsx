/**
 * A dialog whose form needs the deployment's publishing facts. Until they are read, and while
 * publishing is off, what stands in the form's place has Cancel as its one act.
 */
import type { PublishingFacts } from '@tai42/api-client';
import {
  Button,
  Dialog,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  publishingQuery,
  Skeleton,
  useApi,
  useCloseOnce,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export interface PublishingFormDialogProps {
  readonly title: string;
  readonly onClose: () => void;
  /** The form over the facts; `close` is the dialog's one close. */
  readonly children: (facts: PublishingFacts, close: () => void) => ReactNode;
}

/** What stands in the form's place; `null` once the facts are there. */
function insteadOfForm(publishing: UseQueryResult<PublishingFacts>): ReactNode {
  if (isFeatureDisabled(publishing.error)) {
    return (
      <FeatureDisabled feature="Publishing" message={featureDisabledMessage(publishing.error)} />
    );
  }
  if (publishing.isPending) {
    return (
      <div className="tai-stack" data-testid="publishing-form-loading">
        <Skeleton height={64} />
        <Skeleton height={64} />
      </div>
    );
  }
  if (publishing.isLoadingError) {
    return (
      <ErrorState
        message={errorMessage(publishing.error)}
        onRetry={() => void publishing.refetch()}
      />
    );
  }
  return null;
}

export function PublishingFormDialog({
  title,
  onClose,
  children,
}: PublishingFormDialogProps): ReactNode {
  const api = useApi();
  const publishing = useQuery(publishingQuery(api));
  const close = useCloseOnce(onClose);
  const instead = insteadOfForm(publishing);
  return (
    <Dialog
      title={title}
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
      refreshReads={isFeatureDisabled(publishing.error) ? [] : [publishing]}
    >
      {publishing.data !== undefined && instead === null ? (
        children(publishing.data, close)
      ) : (
        <>
          {instead}
          <div className="tai-dialog-actions">
            <Button type="button" onClick={close}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
