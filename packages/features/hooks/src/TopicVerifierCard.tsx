/**
 * The bind card of the hooks page: the {@link TopicVerifierForm} for a caller who may bind a
 * verifier to a topic, else the line that says it is outside their access, and none of the form's
 * reads.
 */
import { apiRoutes } from '@tai42/api-client';
import { Card, OutsideAccessNote, useCanWrite } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { TopicVerifierForm } from './TopicVerifierForm';

export function TopicVerifierCard(): ReactNode {
  const canBind = useCanWrite(apiRoutes.put_api_hooks_topics_topic_verifier.path, 'PUT');
  return (
    <Card>
      <h2 style={{ margin: '0 0 var(--tai-space-4)', fontSize: 'var(--tai-text-lg)' }}>
        Bind topic verifier
      </h2>
      {canBind ? (
        <TopicVerifierForm />
      ) : (
        <OutsideAccessNote>
          Binding a topic verifier is outside your access — it needs an administrator.
        </OutsideAccessNote>
      )}
    </Card>
  );
}
