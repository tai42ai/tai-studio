/** What the deployment's front door has to give for published addresses to answer. */
import type { PublishingFacts } from '@tai42/api-client';
import { Card, ExternalLinkButton } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { Code } from './Code';

const SETUP_GUIDE_URL = 'https://docs.tai42.ai/operate/publications#the-front-door';

export function FrontDoorNeeds({
  facts,
}: {
  readonly facts: Pick<PublishingFacts, 'domain' | 'base_url'>;
}): ReactNode {
  const everyName = <Code>{`*.${facts.domain}`}</Code>;
  return (
    <Card>
      <div className="tai-stack tai-stack-3">
        <h2 className="tai-card-title">What the front door needs</h2>
        <ul
          className="tai-stack tai-stack-2"
          style={{ margin: 0, paddingLeft: 'var(--tai-space-4)' }}
        >
          <li>A DNS record for {everyName} pointing at this platform.</li>
          <li>
            Each request&apos;s <Code>Host</Code> header passed to the platform unchanged.
          </li>
          <li>A certificate for {everyName}; preview links are names under it too.</li>
          <li>
            For a custom domain, a certificate obtained on demand: the front door may ask{' '}
            <Code>{`${facts.base_url}/api/publishing/tls-ask?domain=`}</Code> and receives 200 for a
            domain a publication carries.
          </li>
          <li>
            The front door declared as the proxy this platform trusts,{' '}
            <Code>TAI_RATE_LIMIT_TRUSTED_PROXIES</Code> or <Code>TAI_RATE_LIMIT_TRUSTED_HOPS</Code>,
            so each visitor has a flood budget of their own; undeclared, all visitors of all
            publications share one.
          </li>
        </ul>
        <div className="tai-row">
          <ExternalLinkButton url={SETUP_GUIDE_URL}>
            How to set up the front door
          </ExternalLinkButton>
        </div>
      </div>
    </Card>
  );
}
