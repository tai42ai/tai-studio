/**
 * The runs table's Load-more control and its own retry: a next-page fetch, plus a
 * loud inline error when a Load-more fails (kept separate from a background-refresh
 * error so each retries the right fetch). The keyboard focus stays at the end of the
 * rows where the control pressed leaves the page.
 */
import { Button, errorMessage, useFocusReturnOnLeave } from '@tai42/studio-sdk';
import { type ReactNode, useRef } from 'react';

export interface RunsPaginationProps {
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchNextPageError: boolean;
  readonly error: unknown;
  readonly onFetchNext: () => void;
}

function LoadMore({
  isFetchingNextPage,
  onFetchNext,
}: Pick<RunsPaginationProps, 'isFetchingNextPage' | 'onFetchNext'>): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <div
      ref={root}
      style={{ display: 'flex', justifyContent: 'center', marginTop: 'var(--tai-space-3)' }}
    >
      <Button onClick={onFetchNext} pending={isFetchingNextPage} pendingLabel="Loading">
        Load more
      </Button>
    </div>
  );
}

function FailedLoadMore({
  error,
  onFetchNext,
}: Pick<RunsPaginationProps, 'error' | 'onFetchNext'>): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <div
      ref={root}
      role="alert"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'var(--tai-space-2)',
        marginTop: 'var(--tai-space-2)',
      }}
    >
      <span style={{ color: 'var(--tai-color-err-text)' }}>
        Could not load more runs: {errorMessage(error)}
      </span>
      <Button onClick={onFetchNext}>Retry</Button>
    </div>
  );
}

export function RunsPagination({
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  error,
  onFetchNext,
}: RunsPaginationProps): ReactNode {
  return (
    <div>
      {hasNextPage ? (
        <LoadMore isFetchingNextPage={isFetchingNextPage} onFetchNext={onFetchNext} />
      ) : null}
      {isFetchNextPageError ? <FailedLoadMore error={error} onFetchNext={onFetchNext} /> : null}
    </div>
  );
}
