/**
 * An app's two lanes on its page: the live and the test sandbox, each with its state line and
 * the output of its last start. A failed re-read is said by the page's `FailedRefreshBoundary`.
 */
import type { PublicationAppLane } from '@tai42/api-client';
import {
  Button,
  CodeBlock,
  errorMessage,
  ErrorState,
  Skeleton,
  Stack,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useId } from 'react';

import { publicationAppKey } from './keys';
import { laneLine } from './lane-line';

export interface AppLanesProps {
  /** The app's name. */
  readonly name: string;
}

interface LaneProps {
  readonly label: string;
  readonly line: string;
  readonly startOutput: PublicationAppLane['start_output'];
  /** A line under the state line. */
  readonly note?: string;
}

function Lane({ label, line, startOutput, note }: LaneProps): ReactNode {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId}>
      <Stack gap={2}>
        <p style={{ margin: 0, overflowWrap: 'anywhere' }}>
          <strong id={labelId}>{label}</strong> {line}
        </p>
        {note === undefined ? null : (
          <p className="tai-muted" style={{ margin: 0 }}>
            {note}
          </p>
        )}
        {startOutput === null || startOutput === '' ? null : (
          <CodeBlock code={startOutput} language="Start output" />
        )}
      </Stack>
    </div>
  );
}

export function AppLanes({ name }: AppLanesProps): ReactNode {
  const api = useApi();
  const app = useQuery({
    queryKey: publicationAppKey(name),
    queryFn: ({ signal }) => api.getPublicationApp(name, signal),
  });
  useRegisterRefreshableRead(app);

  if (app.isPending) {
    return (
      <Stack gap={2}>
        <Skeleton height={20} />
        <Skeleton height={20} />
      </Stack>
    );
  }
  if (app.isLoadingError) {
    return <ErrorState message={errorMessage(app.error)} onRetry={() => void app.refetch()} />;
  }

  const { live, test, sandbox_profile: savedProfile } = app.data;
  return (
    <Stack gap={3}>
      <Lane
        label="Live:"
        line={laneLine(live, savedProfile, 'Nothing published yet.')}
        startOutput={live.start_output}
      />
      <Lane
        label="Test:"
        line={laneLine(test, savedProfile, 'No test version.')}
        note="The test copy is not counted in your limits."
        startOutput={test.start_output}
      />
      <div className="tai-row">
        <Button
          onClick={() => void app.refetch()}
          pending={app.isFetching}
          pendingLabel="Refreshing"
        >
          Refresh
        </Button>
      </div>
    </Stack>
  );
}
