/**
 * The detail pane of one states record (a state, a template): the way back to the list over what the
 * record draws, or an empty state where no record has the name.
 */
import { AppLink, ArrowLeftIcon, EmptyState } from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { StatesRead } from './StatesRead';
import { isMissingStatesRecord } from './useRegisterStatesRead';

export interface RecordPaneProps<Data> {
  /** What the record is called where none has the name. */
  readonly noun: 'state' | 'template';
  readonly name: string;
  readonly query: UseQueryResult<Data>;
  /** What a failed opening read says; the error's own message where absent. */
  readonly failure?: string;
  readonly testId: string;
  readonly children: (data: Data) => ReactNode;
}

export function RecordPane<Data>({
  noun,
  name,
  query,
  failure,
  testId,
  children,
}: RecordPaneProps<Data>): ReactNode {
  return (
    <StatesRead
      query={query}
      height={240}
      carded
      failure={failure}
      refused={
        isMissingStatesRecord(query.error) ? (
          <EmptyState
            title={`No ${noun} named '${name}'`}
            description={`It may have been deleted. Choose another ${noun} from the list.`}
          />
        ) : undefined
      }
    >
      {(data) => (
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}
          data-testid={testId}
        >
          <div>
            <AppLink
              to="states"
              search={{}}
              className="tai-btn tai-btn-ghost"
              aria-label="Back to states"
            >
              <ArrowLeftIcon />
              Back to states
            </AppLink>
          </div>
          {children(data)}
        </div>
      )}
    </StatesRead>
  );
}
