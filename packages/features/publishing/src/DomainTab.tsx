/**
 * The Domain tab: the publish domain in force with an administrator's field to change it, what the
 * front door needs, and the kinds the deployment publishes. While publishing is off its note stands
 * above the field, which reads nothing of publishing, and the other two cards are not drawn.
 */
import { apiRoutes, type PublishingFacts } from '@tai42/api-client';
import {
  Card,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  publishingQuery,
  Skeleton,
  Stack,
  useApi,
  useCanWrite,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { Code } from './Code';
import { FrontDoorNeeds } from './FrontDoorNeeds';
import { KindsCard } from './KindsCard';
import { DOMAIN_VARIABLE, PublishDomainField } from './PublishDomainField';

/** The domain in force and where it comes from. */
function DomainInForce({ facts }: { readonly facts: PublishingFacts }): ReactNode {
  if (facts.source === 'setting') {
    return (
      <p style={{ margin: 0 }}>
        <Code>{facts.domain}</Code>, set by <Code>{DOMAIN_VARIABLE}</Code>.
      </p>
    );
  }
  return (
    <p style={{ margin: 0 }}>
      <Code>{facts.platform_host}</Code>, the platform&apos;s own host (
      <Code>TAI_PUBLIC_BASE_URL</Code>). Set <Code>{DOMAIN_VARIABLE}</Code> to publish under a
      domain of its own.
    </p>
  );
}

/** The card's line: the domain in force, or why there is none to show. */
function DomainLine({
  publishing,
  off,
}: {
  readonly publishing: UseQueryResult<PublishingFacts>;
  readonly off: boolean;
}): ReactNode {
  if (off) {
    return (
      <FeatureDisabled feature="Publishing" message={featureDisabledMessage(publishing.error)} />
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
  if (publishing.data === undefined) return <Skeleton width="60%" />;
  return <DomainInForce facts={publishing.data} />;
}

export interface DomainTabProps {
  /** The page's line of a write refused once this tab is gone. */
  readonly lineEnds: WriteLineEnds;
}

export function DomainTab({ lineEnds }: DomainTabProps): ReactNode {
  const api = useApi();
  const publishing = useQuery(publishingQuery(api));
  const mayWriteDomain = useCanWrite(apiRoutes.post_api_config_env.path);
  // Publishing can go off under facts already read: the refusal then takes their place.
  const off = publishing.isError && isFeatureDisabled(publishing.error);
  useRegisterRefreshableRead({
    isRefetchError: publishing.isRefetchError && !off,
    error: publishing.error,
    refetch: publishing.refetch,
  });
  const facts = off ? undefined : publishing.data;

  return (
    <Stack>
      <Card>
        <div className="tai-stack tai-stack-3">
          <h2 className="tai-card-title">Publish domain</h2>
          <DomainLine publishing={publishing} off={off} />
          {mayWriteDomain ? <PublishDomainField lineEnds={lineEnds} /> : null}
        </div>
      </Card>
      {publishing.isPending ? (
        <>
          <Skeleton height={240} />
          <Skeleton height={120} />
        </>
      ) : null}
      {facts === undefined ? null : (
        <>
          <FrontDoorNeeds facts={facts} />
          <KindsCard pageKinds={facts.kinds} />
        </>
      )}
    </Stack>
  );
}
